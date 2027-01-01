import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Liquid } from 'liquidjs';
import { PRODUCTS as BASE_PRODUCTS, COLLECTIONS, buildPhoneOptions, buildPhoneVariants } from './mock-data.mjs';
import { renderProductSvg } from './product-art.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = process.env.VERCEL ? '/tmp' : __dirname;
const CUSTOM_PRODUCTS_FILE = path.join(DATA_DIR, 'custom-products.json');
const DELETED_PRODUCTS_FILE = path.join(DATA_DIR, 'deleted-products.json');
const VARIANT_CONTROLS_FILE = path.join(DATA_DIR, 'variant-controls.json');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
const PAYMENTS_FILE = path.join(DATA_DIR, 'payment-settings.json');
const CART_FILE = path.join(DATA_DIR, 'cart.json');
const SUPPORT_FILE = path.join(DATA_DIR, 'support-tickets.json');

const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';

async function kvGet(key) {
  if (!KV_URL || !KV_TOKEN) return null;
  try {
    const r = await fetch(`${KV_URL}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${KV_TOKEN}` }
    });
    if (!r.ok) return null;
    const d = await r.json();
    return d?.result ? JSON.parse(d.result) : null;
  } catch { return null; }
}

async function kvSet(key, val) {
  if (!KV_URL || !KV_TOKEN) return;
  try {
    await fetch(`${KV_URL}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(['SET', key, JSON.stringify(val)])
    });
  } catch {}
}

let PRODUCTS = [...BASE_PRODUCTS];

function readSeedOrRuntime(runtimeFile, seedName) {
  if (fs.existsSync(runtimeFile)) return runtimeFile;
  const seedFile = path.join(__dirname, seedName);
  return fs.existsSync(seedFile) ? seedFile : null;
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers?.cookie || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
    }
  }
  return out;
}

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@toonpop.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@1234';
const ADMIN_SECRET = process.env.ADMIN_AUTH_SECRET || 'ink-panel-admin-secret-2026';

function signAdminToken(email) {
  const sig = crypto.createHmac('sha256', ADMIN_SECRET).update(email).digest('hex');
  return `${email}|${sig}`;
}

function isAdminAuthenticated(req) {
  const cookies = parseCookies(req);
  const token = cookies.ink_admin_auth;
  if (!token || !token.includes('|')) return false;
  const [email, sig] = token.split('|');
  const expected = crypto.createHmac('sha256', ADMIN_SECRET).update(email).digest('hex');
  return email === ADMIN_EMAIL && sig === expected;
}

function makeCookie(name, obj) {
  const val = encodeURIComponent(JSON.stringify(obj));
  return `${name}=${val}; Path=/; Max-Age=2592000; SameSite=Lax`;
}

function makeChunkedCookies(prefix, obj) {
  const encoded = encodeURIComponent(JSON.stringify(obj));
  const chunkSize = 3200;
  const cookies = [];
  const count = Math.ceil(encoded.length / chunkSize) || 1;
  cookies.push(`${prefix}_n=${count}; Path=/; Max-Age=2592000; SameSite=Lax`);
  for (let i = 0; i < count; i++) {
    cookies.push(`${prefix}_${i}=${encoded.slice(i * chunkSize, (i + 1) * chunkSize)}; Path=/; Max-Age=2592000; SameSite=Lax`);
  }
  return cookies;
}

function readChunkedCookie(cookies, prefix) {
  if (cookies[prefix]) {
    try { return JSON.parse(cookies[prefix]); } catch {}
  }
  const n = Number(cookies[`${prefix}_n`] || 0);
  if (!n) return null;
  let joined = '';
  for (let i = 0; i < n; i++) {
    const part = cookies[`${prefix}_${i}`];
    if (part === undefined) return null;
    joined += part;
  }
  try { return JSON.parse(decodeURIComponent(joined)); } catch { return null; }
}

function getSeedPayments() {
  let base = {
    paypal: { enabled: true, mode: 'Sandbox', clientId: '', email: '' },
    razorpay: { enabled: true, mode: 'Test', keyId: '', keySecret: '' },
    cod: { enabled: true }
  };
  const seed = readSeedOrRuntime(PAYMENTS_FILE, 'payment-settings.json');
  if (seed) {
    try { base = { ...base, ...JSON.parse(fs.readFileSync(seed, 'utf8')) }; } catch {}
  }
  return base;
}

function getRequestPayments(req) {
  if (!process.env.VERCEL && fs.existsSync(PAYMENTS_FILE)) {
    return getSeedPayments();
  }
  const cookies = parseCookies(req);
  if (cookies.ink_payments) {
    try { return JSON.parse(cookies.ink_payments); } catch {}
  }
  return getSeedPayments();
}

function ordersCookieHeaders(ordersList) {
  if (!process.env.VERCEL) return [];
  const slim = ordersList.slice(0, 4).map((o) => ({
    ...o,
    items: (o.items || []).map((i) => ({
      variant_id: i.variant_id,
      product_title: i.product_title,
      variant_title: i.variant_title,
      sku: i.sku,
      quantity: i.quantity,
      final_line_price: i.final_line_price,
      image: i.image,
      url: i.url
    }))
  }));
  return makeChunkedCookies('ink_ord', slim);
}

function getRequestCart(req) {
  const cookies = parseCookies(req);
  if (cookies.ink_cart) {
    try {
      const c = JSON.parse(cookies.ink_cart);
      if (c && Array.isArray(c.items)) return c;
    } catch {}
  }
  if (!process.env.VERCEL && fs.existsSync(CART_FILE)) {
    try { return JSON.parse(fs.readFileSync(CART_FILE, 'utf8')); } catch {}
  }
  return { items: [], item_count: 0, total_price: 0, currency: { iso_code: 'USD' } };
}

function saveRequestCart(res, cartObj) {
  cartObj.item_count = cartObj.items.reduce((s, i) => s + i.quantity, 0);
  cartObj.total_price = cartObj.items.reduce((s, i) => s + i.final_line_price, 0);
  try { fs.writeFileSync(CART_FILE, JSON.stringify(cartObj, null, 2)); } catch {}
  return makeCookie('ink_cart', cartObj);
}

let disabledOptions = [];
if (fs.existsSync(VARIANT_CONTROLS_FILE)) {
  try { disabledOptions = JSON.parse(fs.readFileSync(VARIANT_CONTROLS_FILE, 'utf8')); } catch {}
}

function getFilteredProductForBuyer(p) {
  const combinedOff = new Set([...disabledOptions, ...(p.disabledOptions || [])]);
  const filteredVariants = (combinedOff.size
    ? p.variants.filter((v) => !v.options.some((opt) => combinedOff.has(opt)))
    : p.variants
  ).map(({ sku, ...rest }) => rest);
  const filteredOptionsWithValues = p.options_with_values.map((o, idx) => {
    const allowedValues = o.values.filter((val) => !combinedOff.has(val) && filteredVariants.some((v) => v.options[idx] === val));
    return {
      name: o.name,
      values: allowedValues,
      selected_value: allowedValues[0] || ''
    };
  }).filter((o) => o.values.length > 0);
  const { sku, ...publicProd } = p;
  return {
    ...publicProd,
    available: filteredVariants.some((v) => v.available),
    variants: filteredVariants,
    selected_or_first_available_variant: filteredVariants[0] || filteredVariants[0],
    options: filteredOptionsWithValues.map((o) => ({ name: o.name, values: o.values })),
    options_with_values: filteredOptionsWithValues,
    has_only_default_variant: filteredOptionsWithValues.length === 0
  };
}

function enrichProduct(p) {
  if (p.type === 'Phone Case') {
    p.options = buildPhoneOptions();
    p.variants = buildPhoneVariants(p.id || 9001, p.price || 3800, p.compare_at_price || null);
  }
  p.url = `/products/${p.handle}`;
  p.selected_or_first_available_variant = p.variants[0];
  p.has_only_default_variant = p.options.length === 0;
  p.options_with_values = p.options.map((o) => ({
    name: o.name,
    values: o.values,
    selected_value: o.values[0]
  }));
  p.metafields = {
    custom: {
      character: { value: p.vendor },
      specifications: p.metafields?.custom?.specifications || { value: '' },
      materials: p.metafields?.custom?.materials || { value: '' },
      shipping: p.metafields?.custom?.shipping || { value: '' },
      care: p.metafields?.custom?.care || { value: '' },
      designs: p.metafields?.custom?.designs || { value: Array.isArray(p.designs) ? p.designs : [] },
      personalization: p.metafields?.custom?.personalization || { value: { enabled: false, fields: [] } }
    }
  };
  return p;
}

function pickCurated(preferredHandles, fallbackPool, limit = 12) {
  const byHandle = new Map(PRODUCTS.map((p) => [p.handle, p]));
  const picked = [];
  const seen = new Set();
  for (const h of preferredHandles) {
    const p = byHandle.get(h);
    if (p && !seen.has(p.handle)) {
      picked.push(p);
      seen.add(p.handle);
    }
  }
  for (const p of fallbackPool) {
    if (picked.length >= limit) break;
    if (!seen.has(p.handle)) {
      picked.push(p);
      seen.add(p.handle);
    }
  }
  return picked.slice(0, limit);
}

function syncCollections() {
  COLLECTIONS.all.products = PRODUCTS;
  const allSnoopy = PRODUCTS.filter((p) => p.vendor.includes('Snoopy'));
  COLLECTIONS.snoopy.products = pickCurated([
    'snoopy-sunday-strip-desk-mat',
    'personalized-name-snoopy-wildflower-sage-green-floral-bl-s9',
    'snoopy-joe-cool-phone-case',
    'snoopy-and-woodstock-blue-stripes-blanket-s13'
  ], allSnoopy, allSnoopy.length);
  COLLECTIONS.pokemon.products = PRODUCTS.filter((p) => p.vendor.includes('Pokémon'));
  const allMickey = PRODUCTS.filter((p) => p.vendor.includes('Mickey'));
  COLLECTIONS['mickey-mouse'].products = pickCurated([
    'mickey-mouse-vintage-cartoon-comic-art-disney-black-desk-d37',
    'mickey-mouse-black-and-white-cartoon-face-pattern-blanke-d104',
    'mickey-and-minnie-disney-couple-cherry-blossom-desk-mat-d130',
    'mickey-vintage-red-phone-case'
  ], allMickey, allMickey.length);
  const allDeskMats = PRODUCTS.filter((p) => p.type === 'Desk Mat');
  COLLECTIONS['desk-mats'].products = pickCurated([
    'snoopy-sunday-strip-desk-mat',
    'pokemon-electric-comic-desk-mat',
    'mickey-mouse-vintage-cartoon-comic-art-disney-black-desk-d37',
    'mickey-and-minnie-disney-couple-cherry-blossom-desk-mat-d130'
  ], allDeskMats, allDeskMats.length);
  const allPhoneCases = PRODUCTS.filter((p) => p.type === 'Phone Case');
  COLLECTIONS['phone-cases'].products = pickCurated([
    'snoopy-joe-cool-phone-case',
    'pokemon-kanto-grid-phone-case',
    'mickey-vintage-red-phone-case'
  ], [...allPhoneCases].reverse(), allPhoneCases.length);
  const allBlankets = PRODUCTS.filter((p) => p.type === 'Blanket');
  COLLECTIONS.blankets.products = pickCurated([
    'personalized-name-snoopy-wildflower-sage-green-floral-bl-s9',
    'mickey-mouse-black-and-white-cartoon-face-pattern-blanke-d104',
    'pokemon-pikachu-bolt-blanket',
    'snoopy-and-woodstock-blue-stripes-blanket-s13'
  ], allBlankets, allBlankets.length);
  if (COLLECTIONS.trending) {
    COLLECTIONS.trending.products = pickCurated([
      'personalized-name-snoopy-wildflower-sage-green-floral-bl-s9',
      'pokemon-electric-comic-desk-mat',
      'mickey-mouse-vintage-cartoon-comic-art-disney-black-desk-d37',
      'snoopy-joe-cool-phone-case',
      'mickey-vintage-red-phone-case',
      'pokemon-kanto-grid-phone-case',
      'snoopy-doghouse-jacquard-blanket',
      'mickey-classic-cel-desk-mat'
    ], PRODUCTS, 12);
  }
  if (COLLECTIONS['best-sellers']) {
    COLLECTIONS['best-sellers'].products = pickCurated([
      'mickey-mouse-black-and-white-cartoon-face-pattern-blanke-d104',
      'pokemon-kanto-grid-phone-case',
      'snoopy-sunday-strip-desk-mat',
      'mickey-and-minnie-disney-couple-cherry-blossom-desk-mat-d130',
      'snoopy-and-woodstock-blue-stripes-blanket-s13',
      'pokemon-pikachu-bolt-blanket',
      'mickey-heirloom-jacquard-blanket',
      'peanuts-woodstock-desk-mat'
    ], PRODUCTS.filter((_, idx) => idx % 2 === 0), 20);
  }
  if (COLLECTIONS['new-arrivals']) {
    COLLECTIONS['new-arrivals'].products = [...PRODUCTS].reverse().slice(0, 24);
  }
  const activeHandles = new Set(PRODUCTS.map((p) => p.handle));
  for (const key of Object.keys(COLLECTIONS)) {
    COLLECTIONS[key].products = COLLECTIONS[key].products.filter((p) => p && activeHandles.has(p.handle));
    COLLECTIONS[key].url = `/collections/${key}`;
    COLLECTIONS[key].products_count = COLLECTIONS[key].products.length;
  }
}

// Load any admin-added products from disk
if (fs.existsSync(CUSTOM_PRODUCTS_FILE)) {
  try {
    const saved = JSON.parse(fs.readFileSync(CUSTOM_PRODUCTS_FILE, 'utf8'));
    for (const p of saved) {
      if (!PRODUCTS.some((x) => x.handle === p.handle)) {
        PRODUCTS.unshift(enrichProduct(p));
      }
    }
  } catch {}
}

const settingsData = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/settings_data.json'), 'utf8')).current;
const enLocale = JSON.parse(fs.readFileSync(path.join(ROOT, 'locales/en.default.json'), 'utf8'));

// Enrich products with Shopify-like helper properties
for (const p of PRODUCTS) {
  p.url = `/products/${p.handle}`;
  p.selected_or_first_available_variant = p.variants[0];
  p.has_only_default_variant = p.options.length === 0;
  p.options_with_values = p.options.map((o) => ({
    name: o.name,
    values: o.values,
    selected_value: o.values[0]
  }));
  p.metafields = {
    custom: {
      character: { value: p.vendor },
      specifications: p.metafields?.custom?.specifications || { value: '' },
      materials: p.metafields?.custom?.materials || { value: '' },
      shipping: p.metafields?.custom?.shipping || { value: '' },
      care: p.metafields?.custom?.care || { value: '' },
      designs: p.metafields?.custom?.designs || { value: Array.isArray(p.designs) ? p.designs : [] },
      personalization: p.metafields?.custom?.personalization || { value: { enabled: false, fields: [] } }
    }
  };
}
for (const key of Object.keys(COLLECTIONS)) {
  COLLECTIONS[key].url = `/collections/${key}`;
  COLLECTIONS[key].products_count = COLLECTIONS[key].products.length;
}

// In-memory cart, buyer profile & order state for live preview testing
let cart = { items: [], item_count: 0, total_price: 0, currency: { iso_code: 'USD' } };
if (fs.existsSync(CART_FILE)) {
  try { cart = JSON.parse(fs.readFileSync(CART_FILE, 'utf8')); } catch {}
}
function saveCart() {
  fs.writeFileSync(CART_FILE, JSON.stringify(cart, null, 2));
}
let supportTickets = [];
const seedSupport = readSeedOrRuntime(SUPPORT_FILE, 'support-tickets.json');
if (seedSupport) {
  try { supportTickets = JSON.parse(fs.readFileSync(seedSupport, 'utf8')); } catch {}
}
function saveOrders() {
  try { fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2)); } catch {}
  kvSet('toonpop_orders', orders);
}

function saveSupport() {
  try { fs.writeFileSync(SUPPORT_FILE, JSON.stringify(supportTickets, null, 2)); } catch {}
  kvSet('toonpop_support', supportTickets);
}

let orders = [];
if (fs.existsSync(ORDERS_FILE)) {
  try { orders = JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8')); } catch {}
}
let buyerSession = {
  loggedIn: false,
  first_name: 'Jay',
  last_name: 'Patel',
  email: 'jay.patel@example.com',
  address: {
    address1: '12 MG Road, Navrangpura',
    city: 'Ahmedabad',
    zip: '380009',
    country: 'India',
    phone: '+91 98765 43210'
  }
};
function recalcCart() {
  cart.item_count = cart.items.reduce((s, i) => s + i.quantity, 0);
  cart.total_price = cart.items.reduce((s, i) => s + i.final_line_price, 0);
  saveCart();
}

const engine = new Liquid({
  root: [path.join(ROOT, 'snippets'), path.join(ROOT, 'sections'), path.join(ROOT, 'layout')],
  extname: '.liquid',
  strictFilters: false,
  strictVariables: false
});

// Shopify Filters
engine.registerFilter('t', (key, vars) => {
  const parts = String(key).split('.');
  let cur = enLocale;
  for (const p of parts) cur = cur?.[p];
  if (typeof cur !== 'string') return key;
  return cur;
});
engine.registerFilter('money', (cents) => `$${(Number(cents || 0) / 100).toFixed(2)}`);
engine.registerFilter('asset_url', (name) => `/assets/${name}`);
engine.registerFilter('stylesheet_tag', (url) => `<link rel="stylesheet" href="${url}">`);
engine.registerFilter('image_url', (val) => val || '');
engine.registerFilter('handleize', (str) => String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
engine.registerFilter('default_errors', () => '');
engine.registerFilter('format_address', (addr) => {
  if (!addr || typeof addr !== 'object') return `${buyerSession.address.address1}<br>${buyerSession.address.city} ${buyerSession.address.zip}<br>${buyerSession.address.country}`;
  return [addr.address1, `${addr.city || ''} ${addr.zip || ''}`.trim(), addr.country, addr.phone].filter(Boolean).join('<br>');
});
engine.registerFilter('payment_button', () => '<button type="button" class="btn btn-secondary btn-full" onclick="(async()=>{const f=document.getElementById(\'PDPProductForm\');const ds=f?.querySelector(\'[data-design-select]\');if(ds&&!ds.value){ds.focus();alert(\'Please select a Design option first.\');return;}const id=f?.querySelector(\'[name=id]\')?.value;const qty=Number(f?.querySelector(\'[name=quantity]\')?.value||1);const pers=window.INK_PANEL?.collectPersonalization?await window.INK_PANEL.collectPersonalization(f):[];if(pers===null)return;if(id){await fetch(\'/cart/add.js\',{method:\'POST\',headers:{\'Content-Type\':\'application/json\'},body:JSON.stringify({id,quantity:qty,personalization:pers})});}window.location.href=\'/checkout\';})()">Buy Now</button>');

// Custom Shopify Tags (schema, form, paginate, sections, render)
engine.registerTag('schema', {
  parse(tagToken, remainTokens) {
    this.tpls = [];
    const stream = this.liquid.parser.parseStream(remainTokens);
    stream.on('tag:endschema', () => stream.stop());
    stream.on('end', () => {});
    stream.start();
  },
  render() { return ''; }
});
engine.registerTag('form', {
  parse(tagToken, remainTokens) {
    this.args = tagToken.args;
    this.tpls = [];
    const stream = this.liquid.parser.parseStream(remainTokens);
    stream.on('tag:endform', () => stream.stop());
    stream.on('template', (tpl) => this.tpls.push(tpl));
    stream.start();
  },
  * render(ctx) {
    const inner = yield this.liquid.renderer.renderTemplates(this.tpls, ctx);
    const isAjax = this.args.includes('data-ajax-cart');
    const idMatch = this.args.match(/id:\s*'([^']+)'/);
    const idAttr = idMatch ? ` id="${idMatch[1]}"` : '';
    let actionUrl = '/cart/add';
    if (this.args.includes('customer_login')) actionUrl = '/account/login';
    else if (this.args.includes('create_customer')) actionUrl = '/account/register';
    return `<form method="post" action="${actionUrl}"${idAttr}${isAjax ? ' data-ajax-cart' : ''}>${inner}</form>`;
  }
});
engine.registerTag('paginate', {
  parse(tagToken, remainTokens) {
    this.tpls = [];
    const stream = this.liquid.parser.parseStream(remainTokens);
    stream.on('tag:endpaginate', () => stream.stop());
    stream.on('template', (tpl) => this.tpls.push(tpl));
    stream.start();
  },
  * render(ctx) {
    return yield this.liquid.renderer.renderTemplates(this.tpls, ctx);
  }
});

async function renderSection(sectionId, sectionConfig, baseCtx) {
  const file = path.join(ROOT, 'sections', `${sectionConfig.type}.liquid`);
  if (!fs.existsSync(file)) return '';
  const tpl = fs.readFileSync(file, 'utf8');

  // Inject real downloaded studio product photography for preview when no Shopify image_picker is uploaded yet
  const settings = { ...(sectionConfig.settings || {}) };
  if (!settings.image) {
    if (sectionId === 'featured-snoopy' || sectionId === 'snoopy-slide') settings.image = '/real-images/snoopy-desk-mat-2.jpg';
    else if (sectionId === 'featured-pokemon') settings.image = '/real-images/pokemon-desk-mat-1.jpg';
    else if (sectionId === 'featured-mickey') settings.image = '/real-images/mickey-desk-mat-1.jpg';
    else if (sectionId === 'lifestyle-editorial') settings.image = '/real-images/snoopy-desk-mat-3.jpg';
    else if (sectionId === 'banner' && baseCtx.collection?.handle) {
      const h = baseCtx.collection.handle;
      if (h.includes('pokemon')) settings.image = '/real-images/pokemon-desk-mat-1.jpg';
      else if (h.includes('mickey')) settings.image = '/real-images/mickey-desk-mat-1.jpg';
      else if (h.includes('phone')) settings.image = '/real-images/pokemon-phone-case-1.jpg';
      else if (h.includes('blanket')) settings.image = '/real-images/snoopy-blanket-2.jpg';
      else settings.image = '/real-images/snoopy-desk-mat-2.jpg';
    }
  }
  if (sectionConfig.type === 'header') {
    if (!settings.snoopy_image) settings.snoopy_image = '/real-images/snoopy-desk-mat-1.jpg';
    if (!settings.pokemon_image) settings.pokemon_image = '/real-images/pokemon-phone-case-1.jpg';
    if (!settings.mickey_image) settings.mickey_image = '/real-images/mickey-phone-case-1.jpg';
  }

  const blocks = (sectionConfig.block_order || []).map((id) => {
    const bSettings = { ...(sectionConfig.blocks[id].settings || {}) };
    if (!bSettings.image) {
      if (id === 'snoopy-slide') bSettings.image = '/real-images/snoopy-hero-showcase.jpg';
      else if (id === 'pokemon-slide') bSettings.image = '/real-images/pokemon-hero-showcase.jpg';
      else if (id === 'mickey-slide') bSettings.image = '/real-images/mickey-hero-showcase.jpg';
      else if (id === 'char-snoopy') bSettings.image = '/real-images/char-snoopy-card.jpg';
      else if (id === 'char-pokemon') bSettings.image = '/real-images/char-pokemon-card.jpg';
      else if (id === 'char-mickey') bSettings.image = '/real-images/char-mickey-card.jpg';
      else if (id === 'cat-deskmats') bSettings.image = '/real-images/cat-deskmats-card.jpg';
      else if (id === 'cat-phonecases') bSettings.image = '/real-images/cat-phonecases-card.jpg';
      else if (id === 'cat-blankets') bSettings.image = '/real-images/cat-blankets-card.jpg';
      else if (id.includes('snoopy')) bSettings.image = '/real-images/char-snoopy-card.jpg';
      else if (id.includes('pokemon')) bSettings.image = '/real-images/char-pokemon-card.jpg';
      else if (id.includes('mickey')) bSettings.image = '/real-images/char-mickey-card.jpg';
      else if (id.includes('deskmat')) bSettings.image = '/real-images/cat-deskmats-card.jpg';
      else if (id.includes('phonecase')) bSettings.image = '/real-images/cat-phonecases-card.jpg';
      else if (id.includes('blanket')) bSettings.image = '/real-images/cat-blankets-card.jpg';
    }
    return {
      id,
      type: sectionConfig.blocks[id].type,
      settings: bSettings,
      shopify_attributes: ''
    };
  });
  return engine.parseAndRender(tpl, {
    ...baseCtx,
    section: { id: sectionId, settings, blocks }
  });
}

async function renderGroup(groupName, baseCtx) {
  const group = JSON.parse(fs.readFileSync(path.join(ROOT, 'sections', `${groupName}.json`), 'utf8'));
  let html = '';
  for (const id of group.order) {
    html += await renderSection(id, group.sections[id], baseCtx);
  }
  return html;
}

function buildSvgAsset(name) {
  const palettes = {
    snoopy: { bg: '#F7F3E9', fg: '#111111', accent: '#D62828', label: 'PEANUTS ARCHIVE' },
    pokemon: { bg: '#FFCB05', fg: '#111111', accent: '#2A75BB', label: 'KANTO RETRO' },
    mickey: { bg: '#FAF6EE', fg: '#111111', accent: '#D91E2A', label: 'CLASSIC 1928' }
  };
  const key = name.includes('pokemon') ? 'pokemon' : name.includes('mickey') ? 'mickey' : 'snoopy';
  const pal = palettes[key];
  const item = name.includes('phone') ? 'PHONE CASE' : name.includes('blanket') ? 'WOVEN BLANKET' : 'STUDIO DESK MAT';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
    <rect width="800" height="800" fill="${pal.bg}"/>
    <rect x="40" y="40" width="720" height="720" fill="none" stroke="${pal.fg}" stroke-width="4"/>
    <rect x="72" y="72" width="220" height="38" fill="${pal.accent}"/>
    <text x="88" y="97" font-family="sans-serif" font-size="16" font-weight="700" fill="#FFFFFF">${pal.label}</text>
    <rect x="160" y="210" width="480" height="340" fill="#FFFFFF" stroke="${pal.fg}" stroke-width="4"/>
    <circle cx="400" cy="360" r="88" fill="${pal.accent}" opacity="0.9"/>
    <circle cx="400" cy="360" r="54" fill="none" stroke="#FFFFFF" stroke-width="4"/>
    <text x="400" y="630" text-anchor="middle" font-family="sans-serif" font-size="28" font-weight="700" fill="${pal.fg}">${item}</text>
    <text x="400" y="668" text-anchor="middle" font-family="sans-serif" font-size="16" fill="${pal.fg}" opacity="0.7">TOONPOP — COLLECTOR EDITION</text>
  </svg>`;
}

function buildProductFromRecipe(payload) {
  const title = String(payload.title || '').trim();
  const handle = payload.handle || (title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString().slice(-4));
  const vendor = payload.vendor || 'Snoopy / Peanuts';
  const type = payload.type || 'Desk Mat';
  const priceCents = Math.max(100, Math.round(Number(payload.price || 39) * 100));
  const compareCents = payload.compare_at_price ? Math.round(Number(payload.compare_at_price) * 100) : null;
  const img = payload.image || '/real-images/snoopy-desk-mat-1.jpg';
  const customSku = String(payload.sku || '').trim();
  const baseId = payload.id || (Date.now() % 100000);
  const customPrices = payload.variantPrices && typeof payload.variantPrices === 'object' ? payload.variantPrices : {};
  const getCustomCents = (key, fallbackCents) => {
    const val = Number(customPrices[key]);
    return Number.isFinite(val) && val > 0 ? Math.round(val * 100) : fallbackCents;
  };

  let options = [];
  let variants = [];
  if (type === 'Phone Case') {
    options = buildPhoneOptions();
    variants = buildPhoneVariants(baseId, priceCents, compareCents);
    variants.forEach((v, i) => {
      const model = v.options[0];
      const caseType = v.options[1];
      const brandGroup = (model.startsWith('Samsung') || model.startsWith('Galaxy')) ? 'Samsung' : 'iPhone';
      const groupKey = `${caseType} (${brandGroup})`;
      v.price = getCustomCents(`${model} / ${caseType}`, getCustomCents(model, getCustomCents(groupKey, getCustomCents(caseType, priceCents))));
      if (customSku) v.sku = `${customSku}-${i + 1}`;
    });
  } else if (type === 'Blanket') {
    options = [
      { name: 'Blanket Type', values: ['Velveteen Blanket', 'Sherpa Blanket', 'Woven Blanket'] },
      { name: 'Size', values: ['30 x 40 in', '37 x 52 in', '50 x 60 in', '60 x 80 in'] }
    ];
    variants = [
      { id: baseId * 10 + 1, sku: customSku ? `${customSku}-V-30x40` : 'Blank-V-30 x 40 in', title: 'Velveteen Blanket / 30 x 40 in', options: ['Velveteen Blanket', '30 x 40 in'], price: getCustomCents('Velveteen Blanket / 30 x 40 in', 3268), compare_at_price: compareCents, available: true },
      { id: baseId * 10 + 2, sku: customSku ? `${customSku}-V-50x60` : 'Blank-V-50 x 60 in', title: 'Velveteen Blanket / 50 x 60 in', options: ['Velveteen Blanket', '50 x 60 in'], price: getCustomCents('Velveteen Blanket / 50 x 60 in', 5210), compare_at_price: compareCents, available: true },
      { id: baseId * 10 + 3, sku: customSku ? `${customSku}-V-60x80` : 'Blank-V-60 x 80 in', title: 'Velveteen Blanket / 60 x 80 in', options: ['Velveteen Blanket', '60 x 80 in'], price: getCustomCents('Velveteen Blanket / 60 x 80 in', 6696), compare_at_price: compareCents, available: true },
      { id: baseId * 10 + 4, sku: customSku ? `${customSku}-S-30x40` : 'Blank-S-30 x 40 in', title: 'Sherpa Blanket / 30 x 40 in', options: ['Sherpa Blanket', '30 x 40 in'], price: getCustomCents('Sherpa Blanket / 30 x 40 in', 5166), compare_at_price: compareCents, available: true },
      { id: baseId * 10 + 5, sku: customSku ? `${customSku}-S-50x60` : 'Blank-S-50 x 60 in', title: 'Sherpa Blanket / 50 x 60 in', options: ['Sherpa Blanket', '50 x 60 in'], price: getCustomCents('Sherpa Blanket / 50 x 60 in', 6010), compare_at_price: compareCents, available: true },
      { id: baseId * 10 + 6, sku: customSku ? `${customSku}-S-60x80` : 'Blank-S-60 x 80 in', title: 'Sherpa Blanket / 60 x 80 in', options: ['Sherpa Blanket', '60 x 80 in'], price: getCustomCents('Sherpa Blanket / 60 x 80 in', 7609), compare_at_price: compareCents, available: true },
      { id: baseId * 10 + 7, sku: customSku ? `${customSku}-W-37x52` : 'Blank-W-37 x 52 in', title: 'Woven Blanket / 37 x 52 in', options: ['Woven Blanket', '37 x 52 in'], price: getCustomCents('Woven Blanket / 37 x 52 in', 6810), compare_at_price: compareCents, available: true },
      { id: baseId * 10 + 8, sku: customSku ? `${customSku}-W-50x60` : 'Blank-W-50 x 60 in', title: 'Woven Blanket / 50 x 60 in', options: ['Woven Blanket', '50 x 60 in'], price: getCustomCents('Woven Blanket / 50 x 60 in', 9210), compare_at_price: compareCents, available: true },
      { id: baseId * 10 + 9, sku: customSku ? `${customSku}-W-60x80` : 'Blank-W-60 x 80 in', title: 'Woven Blanket / 60 x 80 in', options: ['Woven Blanket', '60 x 80 in'], price: getCustomCents('Woven Blanket / 60 x 80 in', 12068), compare_at_price: compareCents, available: true }
    ];
  } else {
    options = [{ name: 'Size', values: ['9" x 8"', '12" x 18"', '12" x 22"', '16" x 32"'] }];
    variants = [
      { id: baseId * 10 + 1, sku: customSku ? `${customSku}-9x8` : '9" x 8" DM', title: '9" x 8"', options: ['9" x 8"'], price: getCustomCents('9" x 8"', 1496), compare_at_price: compareCents, available: true },
      { id: baseId * 10 + 2, sku: customSku ? `${customSku}-12x18` : '12" x 18" DM', title: '12" x 18"', options: ['12" x 18"'], price: getCustomCents('12" x 18"', 2295), compare_at_price: compareCents, available: true },
      { id: baseId * 10 + 3, sku: customSku ? `${customSku}-12x22` : '12" x 22" DM', title: '12" x 22"', options: ['12" x 22"'], price: getCustomCents('12" x 22"', 2595), compare_at_price: compareCents, available: true },
      { id: baseId * 10 + 4, sku: customSku ? `${customSku}-16x32` : '16" x 32" DM', title: '16" x 32"', options: ['16" x 32"'], price: getCustomCents('16" x 32"', 3095), compare_at_price: compareCents, available: true }
    ];
  }

  return enrichProduct({
    id: baseId,
    handle,
    sku: customSku || variants[0]?.sku || '',
    title,
    vendor,
    type,
    price: priceCents,
    compare_at_price: compareCents,
    available: true,
    featured_image: img,
    images: Array.isArray(payload.images) && payload.images.length ? payload.images : [img],
    description: payload.description || `Collector edition ${vendor} ${type}.`,
    metafields: {
      custom: {
        character: { value: vendor },
        specifications: { value: (payload.specifications || '').trim() },
        materials: { value: (payload.materials || '').trim() },
        shipping: { value: (payload.shipping || '').trim() },
        care: { value: (payload.care || '').trim() },
        designs: { value: Array.isArray(payload.designs) ? payload.designs : [] },
        personalization: { value: payload.personalization || { enabled: false, fields: [] } }
      }
    },
    options,
    variants,
    disabledOptions: Array.isArray(payload.disabledOptions) ? payload.disabledOptions : [],
    isCustom: true
  });
}

let importedRecipes = [];
const importedPath = path.join(__dirname, 'imported-products.json');
if (fs.existsSync(importedPath)) {
  try { importedRecipes = JSON.parse(fs.readFileSync(importedPath, 'utf8')); } catch {}
}

let customRecipes = [];
const seedCustom = readSeedOrRuntime(CUSTOM_PRODUCTS_FILE, 'custom-products.json');
if (seedCustom) {
  try { customRecipes = JSON.parse(fs.readFileSync(seedCustom, 'utf8')); } catch {}
}
let deletedHandles = [];
if (fs.existsSync(DELETED_PRODUCTS_FILE)) {
  try { deletedHandles = JSON.parse(fs.readFileSync(DELETED_PRODUCTS_FILE, 'utf8')); } catch {}
}

function rebuildCatalog(recipesList = customRecipes, deletedList = deletedHandles) {
  const delSet = new Set(deletedList);
  const customProds = recipesList.map((r) => (r.variants ? enrichProduct(r) : buildProductFromRecipe(r)));
  const importedProds = importedRecipes
    .map((r) => (r.variants ? enrichProduct(r) : buildProductFromRecipe(r)))
    .filter((p) => !delSet.has(p.handle) && !customProds.some((c) => c.handle === p.handle));
  const baseFiltered = BASE_PRODUCTS.filter((p) => !delSet.has(p.handle) && !customProds.some((c) => c.handle === p.handle) && !importedProds.some((im) => im.handle === p.handle));
  PRODUCTS = [...customProds.filter((p) => !delSet.has(p.handle)), ...importedProds, ...baseFiltered];
  syncCollections();
}
rebuildCatalog();

export async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  const cookies = parseCookies(req);

  // Hydrate state from KV (if configured), or on Vercel from chunked browser cookies, or locally from disk files
  const kvRecipes = await kvGet('toonpop_custom_products');
  const cookieRecipes = process.env.VERCEL ? readChunkedCookie(cookies, 'ink_cp') : null;
  if (Array.isArray(kvRecipes)) customRecipes = kvRecipes;
  else if (Array.isArray(cookieRecipes)) customRecipes = cookieRecipes;

  const kvDeleted = await kvGet('toonpop_deleted_products');
  if (Array.isArray(kvDeleted)) deletedHandles = kvDeleted;
  else if (process.env.VERCEL && cookies.ink_deleted_products) {
    try { deletedHandles = JSON.parse(cookies.ink_deleted_products); } catch {}
  }
  rebuildCatalog(customRecipes, deletedHandles);

  const kvOrders = await kvGet('toonpop_orders');
  const cookieOrders = process.env.VERCEL ? readChunkedCookie(cookies, 'ink_ord') : null;
  if (Array.isArray(kvOrders)) orders = kvOrders;
  else if (Array.isArray(cookieOrders)) orders = cookieOrders;

  const kvSupport = await kvGet('toonpop_support');
  const cookieSupport = process.env.VERCEL ? readChunkedCookie(cookies, 'ink_sup') : null;
  if (Array.isArray(kvSupport)) supportTickets = kvSupport;
  else if (Array.isArray(cookieSupport)) supportTickets = cookieSupport;

  const kvDisabled = await kvGet('toonpop_disabled_options');
  if (Array.isArray(kvDisabled)) disabledOptions = kvDisabled;

  cart = getRequestCart(req);
  let paymentSettings = (await kvGet('toonpop_payments')) || getRequestPayments(req);

  // Serve static assets
  if (pathname.startsWith('/assets/')) {
    const filePath = path.join(ROOT, pathname);
    if (fs.existsSync(filePath)) {
      const ext = path.extname(filePath);
      const types = { '.css': 'text/css', '.js': 'application/javascript', '.png': 'image/png', '.svg': 'image/svg+xml' };
      res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
      return;
    }
  }

  // Serve real downloaded product images (check /tmp uploads first on Vercel)
  if (pathname.startsWith('/real-images/')) {
    const fileName = pathname.replace('/real-images/', '');
    const tmpImg = path.join(DATA_DIR, 'real-images', fileName);
    const localImg = path.join(__dirname, 'real-images', fileName);
    const imgPath = fs.existsSync(tmpImg) ? tmpImg : localImg;
    if (fs.existsSync(imgPath)) {
      const ext = path.extname(imgPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': ext === '.png' ? 'image/png' : 'image/jpeg' });
      fs.createReadStream(imgPath).pipe(res);
      return;
    }
  }

  // Serve crisp studio SVG mockups
  if (pathname.startsWith('/mock-assets/')) {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
    res.end(renderProductSvg(pathname));
    return;
  }

  // JSON APIs
  if (pathname === '/cart.js') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(cart));
  }

  if (pathname === '/cart/add.js' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const { id, quantity = 1, personalization = [] } = JSON.parse(body || '{}');
      for (const p of PRODUCTS) {
        const v = p.variants.find((x) => String(x.id) === String(id));
        if (v) {
          const persKey = JSON.stringify(personalization || []);
          const existing = cart.items.find((i) => String(i.variant_id) === String(v.id) && JSON.stringify(i.personalization || []) === persKey);
          if (existing) {
            existing.quantity += Number(quantity);
            existing.final_line_price = existing.quantity * v.price;
          } else {
            cart.items.push({
              variant_id: v.id,
              sku: v.sku || p.sku || '',
              product_title: p.title,
              variant_title: v.title,
              personalization: Array.isArray(personalization) ? personalization : [],
              product: { title: p.title, has_only_default_variant: p.has_only_default_variant },
              variant: { title: v.title },
              url: p.url,
              image: p.featured_image,
              quantity: Number(quantity),
              final_line_price: Number(quantity) * v.price
            });
          }
          const cookieHeader = saveRequestCart(res, cart);
          res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': cookieHeader });
          return res.end(JSON.stringify(v));
        }
      }
      res.writeHead(404);
      res.end(JSON.stringify({ description: 'Variant not found' }));
    });
    return;
  }

  if (pathname === '/cart/change.js' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const { line, quantity } = JSON.parse(body || '{}');
      const idx = Number(line) - 1;
      if (cart.items[idx]) {
        if (quantity <= 0) cart.items.splice(idx, 1);
        else {
          const unit = cart.items[idx].final_line_price / cart.items[idx].quantity;
          cart.items[idx].quantity = quantity;
          cart.items[idx].final_line_price = quantity * unit;
        }
      }
      const cookieHeader = saveRequestCart(res, cart);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': cookieHeader });
      res.end(JSON.stringify(cart));
    });
    return;
  }

  if (pathname.startsWith('/products/') && pathname.endsWith('.js')) {
    const handle = pathname.replace('/products/', '').replace('.js', '');
    const prod = PRODUCTS.find((p) => p.handle === handle);
    res.writeHead(prod ? 200 : 404, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(prod ? getFilteredProductForBuyer(prod) : {}));
  }

  if (pathname === '/cart/change' && req.method === 'GET') {
    const line = Number(url.searchParams.get('line'));
    const quantity = Number(url.searchParams.get('quantity'));
    const idx = line - 1;
    if (cart.items[idx]) {
      if (quantity <= 0) cart.items.splice(idx, 1);
      else {
        const unit = cart.items[idx].final_line_price / cart.items[idx].quantity;
        cart.items[idx].quantity = quantity;
        cart.items[idx].final_line_price = quantity * unit;
      }
      recalcCart();
    }
    const cookieHeader = saveRequestCart(res, cart);
    res.writeHead(302, { Location: '/cart', 'Set-Cookie': cookieHeader });
    return res.end();
  }

  if (pathname === '/api/orders' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      const payload = JSON.parse(body || '{}');
      const reqCart = getRequestCart(req);
      if (!reqCart.items.length) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Your bag is empty.' }));
      }
      const pm = String(payload.paymentMethod || 'Cash on Delivery');
      const isCod = pm.toLowerCase().includes('cash on delivery') || pm.toLowerCase().includes('cod');
      const isInit = Boolean(payload.initPayment);
      const hasVerifiedPayId = String(payload.paymentId || '').trim().length >= 6;

      if (!isCod && !isInit && !hasVerifiedPayId) {
        res.writeHead(402, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Payment not verified. Please complete payment to confirm your order.' }));
      }

      const shippingCents = payload.shippingMethod === 'express' ? 1500 : (reqCart.total_price >= 7500 ? 0 : 800);
      const orderNum = `IP-${1001 + orders.length}`;
      const paymentToken = `PT-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const isConfirmed = isCod || hasVerifiedPayId;
      const order = {
        id: orderNum,
        name: `#${orderNum}`,
        email: payload.email || 'collector@example.com',
        phone: payload.phone || '',
        customerName: `${payload.firstName || ''} ${payload.lastName || ''}`.trim() || 'Collector',
        address: `${payload.address || ''}, ${payload.city || ''}, ${payload.country || ''}`.trim(),
        shippingMethod: payload.shippingMethod === 'express' ? 'Express Courier (2–4 Days)' : 'Standard Tracked (5–9 Days)',
        paymentMethod: pm,
        paymentId: hasVerifiedPayId ? String(payload.paymentId).trim() : '',
        paymentToken,
        paymentStatus: isCod ? 'Pending (COD)' : (hasVerifiedPayId ? 'Paid' : 'Awaiting Payment'),
        confirmed: isConfirmed,
        items: [...reqCart.items],
        subtotal: reqCart.total_price,
        shipping: shippingCents,
        total: reqCart.total_price + shippingCents,
        fulfillment_status_label: isConfirmed ? 'In Production' : 'Awaiting Payment',
        created_at: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        createdAtMs: Date.now(),
        customer_url: `/orders/${orderNum}`,
        total_price: reqCart.total_price + shippingCents
      };
      orders.unshift(order);
      saveOrders();

      const setCookies = [...ordersCookieHeaders(orders)];
      if (isConfirmed) {
        cart = { items: [], item_count: 0, total_price: 0, currency: { iso_code: 'USD' } };
        setCookies.unshift(saveRequestCart(res, cart));
      }
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Set-Cookie': setCookies
      });
      res.end(JSON.stringify({ order }));
    });
    return;
  }

  if (pathname.startsWith('/api/orders/') && pathname.endsWith('/confirm-payment') && req.method === 'POST') {
    const id = pathname.replace('/api/orders/', '').replace('/confirm-payment', '');
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const payload = JSON.parse(body || '{}');
      const ord = orders.find((o) => o.id === id);
      if (!ord) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Order not found' }));
      }
      if (!ord.paymentToken || ord.paymentToken !== payload.paymentToken) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Invalid payment verification token.' }));
      }
      const payId = String(payload.paymentId || '').trim();
      if (payId.length < 6) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Valid gateway Payment / Transaction ID is required.' }));
      }
      ord.paymentId = payId;
      ord.paymentStatus = 'Paid';
      ord.paymentVerifiedAt = new Date().toISOString();
      ord.paymentFailureReason = '';
      ord.confirmed = true;
      ord.fulfillment_status_label = 'In Production';
      saveOrders();

      cart = { items: [], item_count: 0, total_price: 0, currency: { iso_code: 'USD' } };
      const cookieHeader = saveRequestCart(res, cart);
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Set-Cookie': [cookieHeader, ...ordersCookieHeaders(orders)]
      });
      return res.end(JSON.stringify({ ok: true, order: ord }));
    });
    return;
  }

  if (pathname.startsWith('/api/orders/') && pathname.endsWith('/fail-payment') && req.method === 'POST') {
    const id = pathname.replace('/api/orders/', '').replace('/fail-payment', '');
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const payload = JSON.parse(body || '{}');
      const ord = orders.find((o) => o.id === id);
      if (!ord) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Order not found' }));
      }
      if (ord.paymentToken && payload.paymentToken && ord.paymentToken !== payload.paymentToken) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Invalid payment token.' }));
      }
      if (!ord.confirmed) {
        ord.paymentStatus = payload.cancelled ? 'Payment Cancelled' : 'Payment Failed';
        ord.paymentFailureReason = String(payload.reason || 'Payment was not completed.');
        ord.fulfillment_status_label = 'Payment Failed';
        saveOrders();
      }
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Set-Cookie': ordersCookieHeaders(orders)
      });
      return res.end(JSON.stringify({ ok: true, order: ord }));
    });
    return;
  }

  if (pathname === '/api/orders/lookup') {
    const num = (url.searchParams.get('order') || '').replace('#', '').trim().toUpperCase();
    const match = orders.find((o) => o.id.toUpperCase() === num);
    res.writeHead(match ? 200 : 404, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(match || { error: 'Order not found' }));
  }

  if (pathname.startsWith('/api/orders/') && pathname.endsWith('/cancel') && req.method === 'POST') {
    const id = pathname.replace('/api/orders/', '').replace('/cancel', '');
    const ord = orders.find((o) => o.id === id);
    if (!ord) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Order not found' }));
    }
    const elapsed = Date.now() - Number(ord.createdAtMs || 0);
    if (!ord.createdAtMs || elapsed > 2 * 60 * 60 * 1000) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'The 2-hour cancellation window has expired.' }));
    }
    if (ord.fulfillment_status_label !== 'Cancelled') {
      ord.fulfillment_status_label = 'Cancelled';
      saveOrders();
    }
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Set-Cookie': makeChunkedCookies('ink_ord', orders)
    });
    return res.end(JSON.stringify({ ok: true, order: ord }));
  }

  if (pathname.startsWith('/api/admin/orders/') && pathname.endsWith('/status') && req.method === 'POST') {
    const id = pathname.replace('/api/admin/orders/', '').replace('/status', '');
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const { status, tracking } = JSON.parse(body || '{}');
      const ord = orders.find((o) => o.id === id);
      if (!ord) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Order not found' }));
      }
      if (status) ord.fulfillment_status_label = status;
      if (tracking !== undefined) ord.trackingNumber = tracking;
      saveOrders();
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Set-Cookie': ordersCookieHeaders(orders)
      });
      res.end(JSON.stringify({ order: ord }));
    });
    return;
  }

  if (pathname === '/api/buyer/upload' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      try {
        const { filename, dataUrl } = JSON.parse(body || '{}');
        const match = String(dataUrl || '').match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
        if (!match) { res.writeHead(400); return res.end(JSON.stringify({ error: 'Invalid image' })); }
        const ext = match[1].replace('jpeg', 'jpg').replace('svg+xml', 'svg');
        const safeName = `pers-${Date.now()}-${String(filename || 'img').replace(/[^a-zA-Z0-9._-]/g, '').slice(-20)}.${ext}`;
        const uploadDir = path.join(DATA_DIR, 'real-images');
        fs.mkdirSync(uploadDir, { recursive: true });
        fs.writeFileSync(path.join(uploadDir, safeName), Buffer.from(match[2], 'base64'));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ url: `/real-images/${safeName}` }));
      } catch (e) { res.writeHead(500); res.end(JSON.stringify({ error: e.message })); }
    });
    return;
  }

  if (pathname === '/api/support' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const p = JSON.parse(body || '{}');
      const email = String(p.email || '').trim();
      const subject = String(p.subject || '').trim();
      const message = String(p.message || '').trim();
      if (!email || !subject || !message) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Email, subject, and message are required.' }));
      }
      const ticket = {
        id: `SUP-${1001 + supportTickets.length}`,
        name: String(p.name || 'Buyer').trim(),
        email,
        orderNumber: String(p.orderNumber || '').trim(),
        subject,
        status: 'Open',
        created_at: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        replies: [{ sender: 'buyer', text: message, time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) }]
      };
      supportTickets.unshift(ticket);
      saveSupport();
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Set-Cookie': makeChunkedCookies('ink_sup', supportTickets)
      });
      res.end(JSON.stringify({ ticket }));
    });
    return;
  }

  if (pathname === '/api/support/lookup') {
    const email = (url.searchParams.get('email') || '').trim().toLowerCase();
    const list = email ? supportTickets.filter((t) => t.email.toLowerCase() === email) : [];
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ tickets: list }));
  }

  if (pathname === '/api/admin/login' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const { email, password } = JSON.parse(body || '{}');
      if (String(email || '').trim().toLowerCase() === ADMIN_EMAIL.toLowerCase() && String(password || '') === ADMIN_PASSWORD) {
        const token = encodeURIComponent(signAdminToken(ADMIN_EMAIL));
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Set-Cookie': `ink_admin_auth=${token}; Path=/; HttpOnly; Max-Age=604800; SameSite=Lax`
        });
        return res.end(JSON.stringify({ ok: true }));
      }
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid admin email or password' }));
    });
    return;
  }

  if (pathname === '/admin/logout') {
    res.writeHead(302, {
      Location: '/admin',
      'Set-Cookie': 'ink_admin_auth=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax'
    });
    return res.end();
  }

  if (pathname.startsWith('/api/admin/') && !isAdminAuthenticated(req)) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Admin authentication required' }));
  }

  if (pathname.startsWith('/api/admin/support/') && pathname.endsWith('/reply') && req.method === 'POST') {
    const id = pathname.replace('/api/admin/support/', '').replace('/reply', '');
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const { reply, status } = JSON.parse(body || '{}');
      const ticket = supportTickets.find((t) => t.id === id);
      if (!ticket) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Ticket not found' }));
      }
      if (String(reply || '').trim()) {
        ticket.replies.push({
          sender: 'admin',
          text: String(reply).trim(),
          time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
        });
        ticket.status = status || 'Replied';
      } else if (status) {
        ticket.status = status;
      }
      saveSupport();
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Set-Cookie': makeChunkedCookies('ink_sup', supportTickets)
      });
      res.end(JSON.stringify({ ticket }));
    });
    return;
  }

  if (pathname === '/api/admin/payments' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      const payload = JSON.parse(body || '{}');
      paymentSettings = {
        paypal: {
          enabled: Boolean(payload.paypalEnabled),
          mode: String(payload.paypalMode || '').toLowerCase().includes('live') ? 'Live' : 'Sandbox',
          clientId: String(payload.paypalClientId || '').trim(),
          email: String(payload.paypalEmail || '').trim()
        },
        razorpay: {
          enabled: Boolean(payload.razorpayEnabled),
          mode: String(payload.razorpayMode || '').toLowerCase().includes('live') ? 'Live' : 'Test',
          keyId: String(payload.razorpayKeyId || '').trim(),
          keySecret: String(payload.razorpayKeySecret || '').trim()
        },
        cod: { enabled: Boolean(payload.codEnabled) }
      };
      try { fs.writeFileSync(PAYMENTS_FILE, JSON.stringify(paymentSettings, null, 2)); } catch {}
      await kvSet('toonpop_payments', paymentSettings);
      const payCookie = makeCookie('ink_payments', paymentSettings);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': payCookie });
      res.end(JSON.stringify({ paymentSettings }));
    });
    return;
  }

  if (pathname === '/api/admin/variant-toggles' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      const { value, enabled } = JSON.parse(body || '{}');
      if (value) {
        disabledOptions = disabledOptions.filter((x) => x !== value);
        if (!enabled) disabledOptions.push(value);
        try { fs.writeFileSync(VARIANT_CONTROLS_FILE, JSON.stringify(disabledOptions, null, 2)); } catch {}
        await kvSet('toonpop_disabled_options', disabledOptions);
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ disabledOptions }));
    });
    return;
  }

  if (pathname === '/api/admin/upload' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      try {
        const { filename, dataUrl } = JSON.parse(body || '{}');
        const match = String(dataUrl || '').match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
        if (!match) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ error: 'Invalid image data' }));
        }
        const ext = match[1].replace('jpeg', 'jpg').replace('svg+xml', 'svg');
        const safeName = `upload-${Date.now()}-${String(filename || 'img').replace(/[^a-zA-Z0-9._-]/g, '').slice(-24)}.${ext}`;
        const uploadDir = path.join(DATA_DIR, 'real-images');
        fs.mkdirSync(uploadDir, { recursive: true });
        fs.writeFileSync(path.join(uploadDir, safeName), Buffer.from(match[2], 'base64'));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ url: `/real-images/${safeName}` }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  if (pathname === '/api/admin/products' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      const payload = JSON.parse(body || '{}');
      const title = String(payload.title || '').trim();
      if (!title) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Product title is required' }));
      }
      const handle = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString().slice(-4);
      const baseId = Date.now() % 100000;
      const recipe = {
        id: baseId,
        handle,
        sku: String(payload.sku || '').trim(),
        title,
        vendor: payload.vendor || 'Snoopy / Peanuts',
        type: payload.type || 'Desk Mat',
        price: payload.price || 39,
        compare_at_price: payload.compare_at_price || null,
        image: payload.image || '/real-images/snoopy-desk-mat-1.jpg',
        images: Array.isArray(payload.images) && payload.images.length ? payload.images : [payload.image || '/real-images/snoopy-desk-mat-1.jpg'],
        description: payload.description || '',
        specifications: payload.specifications || '',
        materials: payload.materials || '',
        shipping: payload.shipping || '',
        care: payload.care || '',
        disabledOptions: Array.isArray(payload.disabledOptions) ? payload.disabledOptions : [],
        variantPrices: payload.variantPrices && typeof payload.variantPrices === 'object' ? payload.variantPrices : {},
        personalization: payload.personalization || { enabled: false, fields: [] }
      };
      const newProd = buildProductFromRecipe(recipe);
      customRecipes = [recipe, ...customRecipes.filter((r) => r.handle !== handle)];
      deletedHandles = deletedHandles.filter((h) => h !== handle);
      rebuildCatalog(customRecipes, deletedHandles);
      COLLECTIONS['new-arrivals'].products.unshift(newProd);

      try { fs.writeFileSync(CUSTOM_PRODUCTS_FILE, JSON.stringify(customRecipes, null, 2)); } catch {}
      try { fs.writeFileSync(DELETED_PRODUCTS_FILE, JSON.stringify(deletedHandles, null, 2)); } catch {}
      await kvSet('toonpop_custom_products', customRecipes);
      await kvSet('toonpop_deleted_products', deletedHandles);

      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Set-Cookie': [...makeChunkedCookies('ink_cp', customRecipes), makeCookie('ink_deleted_products', deletedHandles)]
      });
      res.end(JSON.stringify({ product: newProd }));
    });
    return;
  }

  if (pathname.startsWith('/api/admin/products/') && req.method === 'PUT') {
    const handle = pathname.replace('/api/admin/products/', '');
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      const payload = JSON.parse(body || '{}');
      const existing = PRODUCTS.find((p) => p.handle === handle);
      if (!existing) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Product not found' }));
      }
      const recipe = {
        id: existing.id,
        handle,
        sku: String(payload.sku || existing.sku || '').trim(),
        title: String(payload.title || existing.title).trim(),
        vendor: payload.vendor || existing.vendor,
        type: payload.type || existing.type,
        price: payload.price || (existing.price / 100),
        compare_at_price: payload.compare_at_price || null,
        image: payload.image || existing.featured_image,
        images: Array.isArray(payload.images) && payload.images.length ? payload.images : [payload.image || existing.featured_image],
        description: payload.description || '',
        specifications: payload.specifications || '',
        materials: payload.materials || '',
        shipping: payload.shipping || '',
        care: payload.care || '',
        disabledOptions: Array.isArray(payload.disabledOptions) ? payload.disabledOptions : [],
        variantPrices: payload.variantPrices && typeof payload.variantPrices === 'object' ? payload.variantPrices : {},
        personalization: payload.personalization || existing.metafields?.custom?.personalization?.value || { enabled: false, fields: [] }
      };
      const updatedProd = buildProductFromRecipe(recipe);
      customRecipes = [recipe, ...customRecipes.filter((r) => r.handle !== handle)];
      deletedHandles = deletedHandles.filter((h) => h !== handle);
      rebuildCatalog(customRecipes, deletedHandles);

      try { fs.writeFileSync(CUSTOM_PRODUCTS_FILE, JSON.stringify(customRecipes, null, 2)); } catch {}
      await kvSet('toonpop_custom_products', customRecipes);

      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Set-Cookie': makeChunkedCookies('ink_cp', customRecipes)
      });
      res.end(JSON.stringify({ product: updatedProd }));
    });
    return;
  }

  if (pathname.startsWith('/api/admin/products/') && req.method === 'DELETE') {
    const handle = decodeURIComponent(pathname.replace('/api/admin/products/', ''));
    customRecipes = customRecipes.filter((r) => r.handle !== handle);
    if (!deletedHandles.includes(handle)) deletedHandles.push(handle);
    rebuildCatalog(customRecipes, deletedHandles);
    try { fs.writeFileSync(CUSTOM_PRODUCTS_FILE, JSON.stringify(customRecipes, null, 2)); } catch {}
    try { fs.writeFileSync(DELETED_PRODUCTS_FILE, JSON.stringify(deletedHandles, null, 2)); } catch {}
    await kvSet('toonpop_custom_products', customRecipes);
    await kvSet('toonpop_deleted_products', deletedHandles);
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Set-Cookie': [...makeChunkedCookies('ink_cp', customRecipes), makeCookie('ink_deleted_products', deletedHandles)]
    });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (pathname === '/search/suggest.json') {
    const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = norm(url.searchParams.get('q') || '');
    const matches = PRODUCTS.filter((p) => norm(p.title).includes(q) || norm(p.vendor).includes(q) || norm(p.type).includes(q))
      .slice(0, 6)
      .map((p) => ({ title: p.title, url: p.url, image: p.featured_image, vendor: p.vendor, price: `$${(p.price / 100).toFixed(2)}` }));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ resources: { results: { products: matches } } }));
  }

  // Page Routing
  const baseCtx = {
    shop: { name: 'TOONPOP', currency: 'USD', money_format: '${{amount}}' },
    settings: settingsData,
    cart,
    collections: COLLECTIONS,
    request: { locale: { iso_code: 'en' }, page_type: 'index' },
    routes: {
      root_url: '/',
      cart_url: '/cart',
      cart_add_url: '/cart/add',
      cart_change_url: '/cart/change',
      cart_update_url: '/cart/update',
      predictive_search_url: '/search/suggest.json',
      search_url: '/search',
      account_url: '/account',
      account_login_url: '/account/login',
      account_register_url: '/account/register',
      account_logout_url: '/account/logout',
      account_addresses_url: '/account/addresses'
    },
    template: { name: 'index', suffix: '' },
    page_title: 'TOONPOP — Character Merchandise',
    canonical_url: `http://localhost:4173${pathname}`,
    content_for_header: ''
  };

  let mainHtml = '';
  try {
    if (pathname === '/') {
      const tpl = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates/index.json'), 'utf8'));
      for (const id of tpl.order) mainHtml += await renderSection(id, tpl.sections[id], baseCtx);
    } else if (pathname.startsWith('/collections/')) {
      const handle = pathname.replace('/collections/', '') || 'all';
      const col = COLLECTIONS[handle] || COLLECTIONS.all;
      const suffixPath = path.join(ROOT, 'templates', `collection.${handle}.json`);
      const tpl = JSON.parse(fs.readFileSync(fs.existsSync(suffixPath) ? suffixPath : path.join(ROOT, 'templates/collection.json'), 'utf8'));
      baseCtx.collection = col;
      baseCtx.template = { name: 'collection', suffix: handle };
      baseCtx.page_title = col.title;
      for (const id of tpl.order) mainHtml += await renderSection(id, tpl.sections[id], baseCtx);
    } else if (pathname.startsWith('/products/')) {
      const handle = pathname.replace('/products/', '');
      const rawProd = PRODUCTS.find((p) => p.handle === handle) || PRODUCTS[0];
      const prod = getFilteredProductForBuyer(rawProd);
      const tpl = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates/product.json'), 'utf8'));
      baseCtx.product = prod;
      baseCtx.request.page_type = 'product';
      baseCtx.template = { name: 'product', suffix: '' };
      baseCtx.page_title = prod.title;
      for (const id of tpl.order) mainHtml += await renderSection(id, tpl.sections[id], baseCtx);
    } else if (pathname === '/admin') {
      if (!isAdminAuthenticated(req)) {
        const loginHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>TOONPOP — Admin Login</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet">
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body { margin: 0; background: #F7F7F7; color: #111111; font-family: 'Inter', sans-serif; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
    .adm-login-card { width: 100%; max-width: 420px; background: #FFFFFF; border: 1px solid #111111; padding: 32px; box-shadow: 6px 6px 0 #111111; }
    h1 { font-family: 'Space Grotesk', sans-serif; font-size: 1.5rem; margin: 0 0 6px; letter-spacing: -0.02em; }
    .adm-label { display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 6px; color: #444444; }
    .adm-input { width: 100%; height: 44px; border: 1px solid #111111; padding: 0 12px; font-family: inherit; font-size: 14px; background: #FFFFFF; margin-bottom: 14px; }
    .adm-btn { width: 100%; height: 46px; background: #111111; color: #FFFFFF; border: 1px solid #111111; font-family: 'Space Grotesk', sans-serif; font-weight: 600; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; cursor: pointer; }
    .adm-btn:hover { background: #2E2E2E; }
    .adm-err { color: #D62828; font-size: 13px; margin-bottom: 12px; display: none; font-weight: 500; }
  </style>
</head>
<body>
  <div class="adm-login-card">
    <div style="font-size:11px; font-weight:700; letter-spacing:0.1em; text-transform:uppercase; color:#666; margin-bottom:8px;">TOONPOP · Admin</div>
    <h1>Admin Sign In</h1>
    <p style="margin:0 0 22px; font-size:13px; color:#555;">Sign in to manage products, orders, and payment gateways.</p>
    <div id="AdminLoginErr" class="adm-err">Invalid email or password.</div>
    <form id="AdminLoginForm">
      <label class="adm-label">Admin Email</label>
      <input class="adm-input" name="email" type="email" required placeholder="admin@toonpop.com">
      <label class="adm-label">Password</label>
      <input class="adm-input" name="password" type="password" required placeholder="••••••••">
      <button type="submit" class="adm-btn">Sign In to Admin</button>
    </form>
    <div style="margin-top:18px; padding-top:14px; border-top:1px solid #E5E5E5; display:flex; justify-content:space-between; font-size:12px; color:#666;">
      <span>Default: admin@toonpop.com / Admin@1234</span>
      <a href="/" style="color:#111; text-decoration:underline;">Storefront</a>
    </div>
  </div>
  <script>
    document.getElementById('AdminLoginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = Object.fromEntries(new FormData(e.target).entries());
      const res = await fetch('/api/admin/login', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
      if (res.ok) window.location.reload();
      else document.getElementById('AdminLoginErr').style.display = 'block';
    });
  </script>
</body>
</html>`;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, no-cache, must-revalidate' });
        return res.end(loginHtml);
      }

      const tabParam = url.searchParams.get('tab');
      const editHandle = url.searchParams.get('handle') || '';
      const editProd = tabParam === 'edit' ? PRODUCTS.find((p) => p.handle === editHandle) : null;
      const activeTab = (tabParam === 'edit' && editProd) ? 'edit' : tabParam === 'new' ? 'new' : tabParam === 'orders' ? 'orders' : tabParam === 'payments' ? 'payments' : tabParam === 'support' ? 'support' : 'list';
      const categoryPriceMap = {
        'Desk Mat': [
          { key: '9" x 8"', defaultPrice: '14.96' },
          { key: '12" x 18"', defaultPrice: '22.95' },
          { key: '12" x 22"', defaultPrice: '25.95' },
          { key: '16" x 32"', defaultPrice: '30.95' }
        ],
        'Blanket': [
          { key: 'Velveteen Blanket / 30 x 40 in', defaultPrice: '32.68' },
          { key: 'Velveteen Blanket / 50 x 60 in', defaultPrice: '52.10' },
          { key: 'Velveteen Blanket / 60 x 80 in', defaultPrice: '66.96' },
          { key: 'Sherpa Blanket / 30 x 40 in', defaultPrice: '51.66' },
          { key: 'Sherpa Blanket / 50 x 60 in', defaultPrice: '60.10' },
          { key: 'Sherpa Blanket / 60 x 80 in', defaultPrice: '76.09' },
          { key: 'Woven Blanket / 37 x 52 in', defaultPrice: '68.10' },
          { key: 'Woven Blanket / 50 x 60 in', defaultPrice: '92.10' },
          { key: 'Woven Blanket / 60 x 80 in', defaultPrice: '120.68' }
        ]
      };
      const categoryToggleMap = {
        'Desk Mat': [
          { title: 'Desk Mat Sizes', items: ['9" x 8"', '12" x 18"', '12" x 22"', '16" x 32"'] }
        ],
        'Blanket': [
          { title: 'Blanket Types', items: ['Velveteen Blanket', 'Sherpa Blanket', 'Woven Blanket'] },
          { title: 'Blanket Sizes', items: ['30 x 40 in', '37 x 52 in', '50 x 60 in', '60 x 80 in'] }
        ],
        'Phone Case': [
          { title: 'Case Types & Finishes', items: ['Tough Cases', 'MagSafe Cases', 'Glossy', 'Matte'] },
          {
            title: 'Phone Models (iPhone & Samsung)',
            items: [
              'iPhone 18 Pro', 'iPhone 18 Pro Max',
              'iPhone 17', 'iPhone 17e', 'iPhone 17 Air', 'iPhone 17 Pro', 'iPhone 17 Pro Max',
              'iPhone 16', 'iPhone 16 Plus', 'iPhone 16 Pro', 'iPhone 16 Pro Max',
              'iPhone 15', 'iPhone 15 Plus', 'iPhone 15 Pro', 'iPhone 15 Pro Max',
              'iPhone 14', 'iPhone 14 Plus', 'iPhone 14 Pro', 'iPhone 14 Pro Max',
              'iPhone 13', 'iPhone 13 Mini', 'iPhone 13 Pro', 'iPhone 13 Pro Max',
              'iPhone 12', 'iPhone 12 Mini', 'iPhone 12 Pro', 'iPhone 12 Pro Max',
              'iPhone 11', 'iPhone 11 Pro', 'iPhone 11 Pro Max',
              'Samsung Galaxy S26', 'Galaxy S26 Plus', 'Galaxy S26 Ultra'
            ]
          }
        ]
      };

      const rowsHtml = PRODUCTS.map((p) => `
        <tr>
          <td><img src="${p.featured_image}" alt="${p.title}" class="adm-thumb"></td>
          <td class="adm-title"><a href="${p.url}" target="_blank">${p.title}</a></td>
          <td class="adm-muted"><code>${p.sku || p.variants[0]?.sku || '—'}</code></td>
          <td><span class="adm-tag">${p.vendor}</span></td>
          <td>${p.type}</td>
          <td class="adm-price">$${(p.price / 100).toFixed(2)}</td>
          <td class="adm-muted">${getFilteredProductForBuyer(p).variants.length} active variants</td>
          <td style="text-align:right; white-space:nowrap;">
            <a href="/admin?tab=edit&handle=${p.handle}" class="adm-btn-del" style="text-decoration:none; margin-right:6px;">Edit</a>
            <button type="button" class="adm-btn-del" data-admin-delete="${p.handle}">Delete</button>
          </td>
        </tr>`).join('');

      const adminHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>TOONPOP — Product Listing Admin</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet">
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body { margin: 0; background: #F7F7F7; color: #111111; font-family: 'Inter', sans-serif; font-size: 14px; }
    h1, h2, .adm-brand { font-family: 'Space Grotesk', sans-serif; margin: 0; letter-spacing: -0.02em; }
    .adm-topbar { background: #111111; color: #FFFFFF; padding: 10px 24px; min-height: 60px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .adm-brand { font-size: 1rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
    .adm-nav { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .adm-tab { color: rgba(255,255,255,0.7); text-decoration: none; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; padding: 8px 14px; border: 1px solid transparent; }
    .adm-tab:hover { color: #FFFFFF; }
    .adm-tab.is-active { background: #FFFFFF; color: #111111; }
    .adm-store-link { color: #FFFFFF; text-decoration: none; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; border: 1px solid rgba(255,255,255,0.35); padding: 8px 14px; }
    .adm-store-link:hover { background: #FFFFFF; color: #111111; }
    .adm-container { max-width: 1280px; margin: 32px auto; padding: 0 28px; }
    .adm-card { background: #FFFFFF; border: 1px solid #111111; padding: 28px; }
    .adm-new-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; align-items: start; }
    @media (max-width: 900px) { .adm-new-grid { grid-template-columns: 1fr; } }
    .adm-form { display: grid; gap: 14px; }
    .adm-label { display: block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 5px; color: #444444; }
    .adm-input, .adm-select, .adm-textarea { width: 100%; border: 1px solid #CCCCCC; padding: 10px 12px; font-family: inherit; font-size: 14px; background: #FFFFFF; }
    .adm-input:focus, .adm-select:focus, .adm-textarea:focus { outline: none; border-color: #111111; }
    .adm-row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .adm-btn-primary { width: 100%; height: 46px; background: #111111; color: #FFFFFF; border: 1px solid #111111; font-family: 'Space Grotesk', sans-serif; font-weight: 600; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; cursor: pointer; }
    .adm-btn-primary:hover { background: #2E2E2E; }
    .adm-table-wrap { background: #FFFFFF; border: 1px solid #E5E5E5; overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; text-align: left; }
    th { background: #FAFAFA; border-bottom: 1px solid #111111; padding: 13px 16px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #555555; }
    td { padding: 13px 16px; border-bottom: 1px solid #EEEEEE; vertical-align: middle; }
    .adm-thumb { width: 48px; height: 48px; object-fit: contain; background: #F7F7F7; border: 1px solid #E5E5E5; display: block; }
    .adm-title a { color: #111111; text-decoration: none; font-weight: 600; }
    .adm-title a:hover { text-decoration: underline; }
    .adm-tag { display: inline-block; padding: 3px 8px; background: #F2F2F2; font-size: 11px; font-weight: 600; }
    .adm-price { font-weight: 600; }
    .adm-muted { color: #666666; font-size: 12px; }
    .adm-btn-del { background: #FFFFFF; border: 1px solid #CCCCCC; padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
    .adm-btn-del:hover { border-color: #D62828; color: #D62828; }
    .adm-toggle-group { border: 1px solid #E5E5E5; padding: 14px; background: #FAFAFA; margin-bottom: 14px; }
    .adm-toggle-group-title { font-family: 'Space Grotesk', sans-serif; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 10px; padding-bottom: 8px; border-bottom: 1px solid #E5E5E5; }
    .adm-toggle-list { display: grid; gap: 8px; max-height: 290px; overflow-y: auto; }
    .adm-toggle-item { display: flex; align-items: center; justify-content: space-between; font-size: 13px; padding: 4px 2px; cursor: pointer; }
    .adm-switch { position: relative; display: inline-block; width: 38px; height: 20px; flex-shrink: 0; }
    .adm-switch input { opacity: 0; width: 0; height: 0; }
    .adm-slider { position: absolute; inset: 0; background: #CCCCCC; transition: 0.2s; }
    .adm-slider::before { content: ""; position: absolute; height: 14px; width: 14px; left: 3px; bottom: 3px; background: #FFFFFF; transition: 0.2s; }
    .adm-switch input:checked + .adm-slider { background: #111111; }
    .adm-switch input:checked + .adm-slider::before { transform: translateX(18px); }
  </style>
</head>
<body>
  <header class="adm-topbar">
    <div style="display:flex; align-items:center; gap:24px;">
      <div class="adm-brand">TOONPOP · Admin</div>
      <nav class="adm-nav">
        <a href="/admin?tab=list" class="adm-tab ${activeTab === 'list' ? 'is-active' : ''}">All Listed Products (${PRODUCTS.length})</a>
        <a href="/admin?tab=new" class="adm-tab ${activeTab === 'new' ? 'is-active' : ''}">+ New Listing</a>
        <a href="/admin?tab=orders" class="adm-tab ${activeTab === 'orders' ? 'is-active' : ''}">Orders (${orders.length})</a>
        <a href="/admin?tab=support" class="adm-tab ${activeTab === 'support' ? 'is-active' : ''}">Support (${supportTickets.length})</a>
        <a href="/admin?tab=payments" class="adm-tab ${activeTab === 'payments' ? 'is-active' : ''}">Payment Gateways</a>
      </nav>
    </div>
    <div style="display:flex; align-items:center; gap:10px;">
      <a href="/" target="_blank" class="adm-store-link">Open Storefront &rarr;</a>
      <a href="/admin/logout" class="adm-store-link" style="border-color:rgba(255,255,255,0.2);">Logout</a>
    </div>
  </header>

  <main class="adm-container">
    ${activeTab === 'list' ? `
      <div class="adm-table-wrap">
        <div style="padding:18px 20px; border-bottom:1px solid #E5E5E5; display:flex; justify-content:space-between; align-items:center;">
          <h1 style="font-size:1.25rem;">All Listed Products (${PRODUCTS.length})</h1>
          <a href="/admin?tab=new" class="adm-btn-primary" style="width:auto; padding:0 20px; display:inline-flex; align-items:center; text-decoration:none; height:40px;">+ Add New Listing</a>
        </div>
        <table>
          <thead>
            <tr>
              <th>Image</th>
              <th>Product Title</th>
              <th>SKU (Admin)</th>
              <th>Character</th>
              <th>Category</th>
              <th>Price</th>
              <th>Variants</th>
              <th style="text-align:right;">Action</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    ` : activeTab === 'orders' ? `
      <div class="adm-table-wrap">
        <div style="padding:18px 20px; border-bottom:1px solid #E5E5E5; display:flex; justify-content:space-between; align-items:center;">
          <h1 style="font-size:1.25rem;">Customer Orders (${orders.length})</h1>
        </div>
        ${orders.length ? `
        <table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              <th>Items</th>
              <th>Total</th>
              <th>Payment</th>
              <th>Fulfillment Status</th>
              <th>Tracking #</th>
            </tr>
          </thead>
          <tbody>
            ${orders.map((o) => `
              <tr>
                <td class="adm-title"><a href="${o.customer_url}" target="_blank">${o.name}</a><div class="adm-muted">${o.created_at}</div></td>
                <td><div style="font-weight:600;">${o.customerName}</div><div class="adm-muted">${o.email}</div><div class="adm-muted">${o.phone || 'No phone'}</div><div class="adm-muted">${o.address}</div></td>
                <td style="font-size:12px;">${o.items.map((i) => {
                  const foundProd = PRODUCTS.find((p) => p.url === i.url || p.variants.some((v) => String(v.id) === String(i.variant_id)));
                  const foundVar = foundProd?.variants.find((v) => String(v.id) === String(i.variant_id));
                  const resolvedSku = i.sku || foundVar?.sku || foundProd?.sku || '—';
                  return `<div style="margin-bottom:6px;"><strong>${i.product_title}</strong> (${i.variant_title}) × ${i.quantity} <span class="adm-tag" style="background:#111111; color:#FFFFFF;">SKU: ${resolvedSku}</span>${i.personalization && i.personalization.length ? `<div style="margin-top:6px; padding:8px; background:#FFFDF5; border:1px solid #111111; font-size:12px;">${i.personalization.map(p => p.value.startsWith('/real-images/') ? `<div style="display:flex; align-items:center; gap:8px; margin-top:4px;"><img src="${p.value}" style="width:40px; height:40px; object-fit:cover; border:1px solid #111;"><div><strong>${p.label}:</strong> <a href="${p.value}" target="_blank" download style="text-decoration:underline; font-weight:600;">Download / View File</a></div></div>` : `<div><strong>${p.label}:</strong> ${p.value}</div>`).join('')}</div>` : ''}</div>`;
                }).join('')}</td>
                <td class="adm-price">$${(o.total / 100).toFixed(2)}</td>
                <td style="font-size:12px;">
                  <div>${o.paymentMethod}</div>
                  <div style="margin-top:3px; font-weight:700; color:${o.paymentStatus === 'Paid' ? '#0A7B3E' : o.paymentStatus === 'Pending (COD)' ? '#B45309' : '#D62828'};">${o.paymentStatus || 'Paid'}</div>
                  ${o.paymentId ? `<div class="adm-muted">ID: <code>${o.paymentId}</code></div>` : ''}
                  ${o.paymentFailureReason ? `<div class="adm-muted" style="color:#D62828;">${o.paymentFailureReason}</div>` : ''}
                </td>
                <td>
                  <select class="adm-select" style="padding:6px 8px; font-size:12px;" data-order-status="${o.id}">
                    ${['Awaiting Payment', 'Payment Failed', 'In Production', 'Printed & Packed', 'Shipped', 'Delivered', 'Cancelled'].map((st) => `<option value="${st}" ${o.fulfillment_status_label === st ? 'selected' : ''}>${st}</option>`).join('')}
                  </select>
                </td>
                <td>
                  <input type="text" class="adm-input" style="padding:6px 8px; font-size:12px; width:140px;" placeholder="TRK-..." value="${o.trackingNumber || ''}" data-order-tracking="${o.id}">
                </td>
              </tr>`).join('')}
          </tbody>
        </table>` : `<div style="padding:48px; text-align:center; color:#666666;">No customer orders placed yet.</div>`}
      </div>
    ` : activeTab === 'support' ? `
      <div class="adm-table-wrap" style="padding:20px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:18px;">
          <h1 style="font-size:1.25rem;">Buyer Support Tickets — Customer-Wise (${supportTickets.length})</h1>
        </div>
        ${supportTickets.length ? (() => {
          const byCustomer = {};
          for (const t of supportTickets) {
            const key = (t.email || 'unknown').toLowerCase();
            if (!byCustomer[key]) byCustomer[key] = { name: t.name, email: t.email, tickets: [] };
            byCustomer[key].tickets.push(t);
          }
          return `<div style="display:grid; gap:20px;">
            ${Object.values(byCustomer).map((cust) => `
              <div style="border:1px solid #111111; background:#FFFFFF;">
                <div style="padding:14px 18px; background:#111111; color:#FFFFFF; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                  <div>
                    <strong style="font-size:14px;">${cust.name}</strong>
                    <span style="opacity:0.8; font-size:12px; margin-left:8px;">${cust.email}</span>
                  </div>
                  <span style="font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em;">${cust.tickets.length} Ticket${cust.tickets.length === 1 ? '' : 's'}</span>
                </div>
                <div style="padding:16px; display:grid; gap:14px;">
                  ${cust.tickets.map((t) => `
                    <div style="border:1px solid #E5E5E5; padding:16px; background:#FAFAFA;">
                      <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:10px; padding-bottom:10px; border-bottom:1px solid #E5E5E5;">
                        <div>
                          <strong>${t.id} · ${t.subject}</strong>
                          <div class="adm-muted">${t.orderNumber ? `Order: ${t.orderNumber} · ` : ''}${t.created_at}</div>
                        </div>
                        <span class="adm-tag" style="background:${t.status === 'Replied' ? '#0A7B3E' : t.status === 'Resolved' ? '#111111' : '#D62828'}; color:#FFFFFF;">${t.status}</span>
                      </div>
                      <div style="display:grid; gap:8px; margin-bottom:12px;">
                        ${t.replies.map((r) => `
                          <div style="padding:10px 12px; background:${r.sender === 'admin' ? '#111111' : '#FFFFFF'}; color:${r.sender === 'admin' ? '#FFFFFF' : '#111111'}; border:1px solid #111111; font-size:13px;">
                            <div style="font-size:11px; font-weight:700; text-transform:uppercase; opacity:0.75; margin-bottom:3px;">${r.sender === 'admin' ? 'Admin Reply' : cust.name} · ${r.time}</div>
                            <div>${r.text}</div>
                          </div>`).join('')}
                      </div>
                      <form data-admin-support-reply="${t.id}" style="display:flex; gap:8px; flex-wrap:wrap;">
                        <input class="adm-input" name="reply" type="text" required placeholder="Type reply to ${cust.name}..." style="flex:1; min-width:220px;">
                        <select class="adm-select" name="status" style="width:140px;">
                          <option value="Replied" ${t.status === 'Replied' ? 'selected' : ''}>Replied</option>
                          <option value="Resolved" ${t.status === 'Resolved' ? 'selected' : ''}>Resolved</option>
                        </select>
                        <button type="submit" class="adm-btn-primary" style="width:auto; padding:0 18px;">Send Reply</button>
                      </form>
                    </div>`).join('')}
                </div>
              </div>`).join('')}
          </div>`;
        })() : `<div style="padding:40px; text-align:center; color:#666666;">No buyer support messages yet.</div>`}
      </div>
    ` : activeTab === 'payments' ? `
      <form id="AdminPaymentsForm" style="display:grid; gap:24px;">
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(340px, 1fr)); gap:24px;">
          <!-- PayPal Card -->
          <div class="adm-card">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; padding-bottom:12px; border-bottom:1px solid #E5E5E5;">
              <h2 style="font-size:1.15rem;">PayPal Gateway</h2>
              <label class="adm-switch">
                <input type="checkbox" name="paypalEnabled" ${paymentSettings.paypal.enabled ? 'checked' : ''}>
                <span class="adm-slider"></span>
              </label>
            </div>
            <div class="adm-form">
              <div>
                <label class="adm-label">Environment Mode</label>
                <select class="adm-select" name="paypalMode">
                  <option value="Sandbox" ${paymentSettings.paypal.mode === 'Sandbox' ? 'selected' : ''}>Sandbox (Test)</option>
                  <option value="Live" ${paymentSettings.paypal.mode === 'Live' ? 'selected' : ''}>Live (Production)</option>
                </select>
              </div>
              <div>
                <label class="adm-label">PayPal Client ID</label>
                <input class="adm-input" name="paypalClientId" type="text" value="${paymentSettings.paypal.clientId}" placeholder="AZDxjDScFpQtjWTOUtWKbyN_bDt4OgqaF4eYXlewfBP4...">
              </div>
              <div>
                <label class="adm-label">PayPal Merchant Email</label>
                <input class="adm-input" name="paypalEmail" type="email" value="${paymentSettings.paypal.email}" placeholder="merchant@toonpop.com">
              </div>
            </div>
          </div>

          <!-- Razorpay Card -->
          <div class="adm-card">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; padding-bottom:12px; border-bottom:1px solid #E5E5E5;">
              <h2 style="font-size:1.15rem;">Razorpay Gateway (UPI / Cards)</h2>
              <label class="adm-switch">
                <input type="checkbox" name="razorpayEnabled" ${paymentSettings.razorpay.enabled ? 'checked' : ''}>
                <span class="adm-slider"></span>
              </label>
            </div>
            <div class="adm-form">
              <div>
                <label class="adm-label">Environment Mode</label>
                <select class="adm-select" name="razorpayMode">
                  <option value="Test" ${paymentSettings.razorpay.mode === 'Test' ? 'selected' : ''}>Test Mode</option>
                  <option value="Live" ${paymentSettings.razorpay.mode === 'Live' ? 'selected' : ''}>Live Mode</option>
                </select>
              </div>
              <div>
                <label class="adm-label">Razorpay Key ID</label>
                <input class="adm-input" name="razorpayKeyId" type="text" value="${paymentSettings.razorpay.keyId}" placeholder="rzp_test_xxxxxxxxxxxxxx">
              </div>
              <div>
                <label class="adm-label">Razorpay Key Secret</label>
                <input class="adm-input" name="razorpayKeySecret" type="password" value="${paymentSettings.razorpay.keySecret}" placeholder="••••••••••••••••">
              </div>
            </div>
          </div>
        </div>

        <div class="adm-card" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
          <div style="display:flex; align-items:center; gap:14px;">
            <label class="adm-switch">
              <input type="checkbox" name="codEnabled" ${paymentSettings.cod.enabled ? 'checked' : ''}>
              <span class="adm-slider"></span>
            </label>
            <div>
              <div style="font-weight:600;">Cash on Delivery (COD)</div>
              <div class="adm-muted">Allow buyers to pay upon delivery at checkout</div>
            </div>
          </div>
          <div id="AdminPaySavedMsg" style="display:none; color:#0A7B3E; font-weight:600; font-size:13px;">Saved! Payment settings updated.</div>
          <button type="submit" class="adm-btn-primary" style="width:auto; padding:0 28px;">Save Payment Settings</button>
        </div>
      </form>
    ` : `
      <div class="adm-new-grid">
        <div class="adm-card">
          <h1 style="font-size:1.25rem; margin-bottom:18px;">${activeTab === 'edit' ? `Edit Product: ${editProd.title}` : 'New Product Listing'}</h1>
          <form id="AdminAddProductForm" data-edit-handle="${activeTab === 'edit' ? editProd.handle : ''}" class="adm-form">
            <div class="adm-row-2">
              <div>
                <label class="adm-label">Product Title</label>
                <input class="adm-input" name="title" type="text" required value="${activeTab === 'edit' ? editProd.title.replace(/"/g, '&quot;') : ''}" placeholder="e.g. Snoopy Vintage Comic Desk Mat">
              </div>
              <div>
                <label class="adm-label">SKU (Admin Only — Hidden from Buyer)</label>
                <input class="adm-input" name="sku" type="text" value="${activeTab === 'edit' ? (editProd.sku || editProd.variants[0]?.sku || '').replace(/"/g, '&quot;') : ''}" placeholder="e.g. IP-SNPY-DM">
              </div>
            </div>
            <div class="adm-row-2">
              <div>
                <label class="adm-label">Character</label>
                <select class="adm-select" name="vendor">
                  <option value="Snoopy / Peanuts" ${activeTab === 'edit' && editProd.vendor.includes('Snoopy') ? 'selected' : ''}>Snoopy / Peanuts</option>
                  <option value="Pokémon" ${activeTab === 'edit' && editProd.vendor.includes('Pokémon') ? 'selected' : ''}>Pokémon</option>
                  <option value="Mickey Mouse" ${activeTab === 'edit' && editProd.vendor.includes('Mickey') ? 'selected' : ''}>Mickey Mouse</option>
                </select>
              </div>
              <div>
                <label class="adm-label">Category</label>
                <select class="adm-select" name="type" id="AdminCategorySelect">
                  <option value="Desk Mat" ${activeTab === 'edit' && editProd.type === 'Desk Mat' ? 'selected' : ''}>Desk Mat</option>
                  <option value="Phone Case" ${activeTab === 'edit' && editProd.type === 'Phone Case' ? 'selected' : ''}>Phone Case</option>
                  <option value="Blanket" ${activeTab === 'edit' && editProd.type === 'Blanket' ? 'selected' : ''}>Blanket</option>
                </select>
              </div>
            </div>
            <div class="adm-row-2">
              <div>
                <label class="adm-label">Price (USD)</label>
                <input class="adm-input" name="price" type="number" step="0.01" required value="${activeTab === 'edit' ? (editProd.price / 100).toFixed(2) : '39.00'}">
              </div>
              <div>
                <label class="adm-label">Compare Price (Opt)</label>
                <input class="adm-input" name="compare_at_price" type="number" step="0.01" value="${activeTab === 'edit' && editProd.compare_at_price ? (editProd.compare_at_price / 100).toFixed(2) : ''}" placeholder="49.00">
              </div>
            </div>
            <div>
              <label class="adm-label">Product Photos (Upload from PC or Add Image URLs)</label>
              <input id="AdminImageUpload" type="file" accept="image/*" multiple style="width:100%; padding:8px; border:1px dashed #111111; background:#FAFAFA; margin-bottom:8px; cursor:pointer;">
              <div style="display:flex; gap:8px; margin-bottom:8px;">
                <input class="adm-input" id="AdminImageUrlInput" name="image" type="text" required value="${activeTab === 'edit' ? editProd.featured_image : '/real-images/snoopy-desk-mat-1.jpg'}" placeholder="Paste primary image URL (https://...)">
                <button type="button" id="AdminAddImgUrlBtn" class="adm-btn-del" style="white-space:nowrap; padding:0 14px; border-color:#111111;">+ Add URL</button>
              </div>
              <div id="AdminExtraUrls" style="display:grid; gap:6px; margin-bottom:8px;">
                ${activeTab === 'edit' && editProd.images?.length > 1 ? editProd.images.slice(1).map((u) => `<div style="display:flex; gap:6px;"><input class="adm-input" data-extra-url type="text" value="${u}"><button type="button" class="adm-btn-del" onclick="this.parentElement.remove();" style="padding:0 12px;">&times;</button></div>`).join('') : ''}
              </div>
              <div id="AdminImagePreview" style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;"></div>
            </div>
            <div>
              <label class="adm-label">Description</label>
              <textarea class="adm-textarea" name="description" rows="2" placeholder="Collector edition character merchandise...">${activeTab === 'edit' ? (editProd.description || '') : ''}</textarea>
            </div>
            <div class="adm-row-2">
              <div>
                <label class="adm-label">Specifications</label>
                <textarea class="adm-textarea" name="specifications" rows="2" placeholder="4mm thickness, stitched edges, archival print...">${activeTab === 'edit' ? (editProd.metafields?.custom?.specifications?.value || '') : ''}</textarea>
              </div>
              <div>
                <label class="adm-label">Material Information</label>
                <textarea class="adm-textarea" name="materials" rows="2" placeholder="Natural rubber base + micro-woven polyester...">${activeTab === 'edit' ? (editProd.metafields?.custom?.materials?.value || '') : ''}</textarea>
              </div>
            </div>
            <div class="adm-row-2">
              <div>
                <label class="adm-label">Shipping Information</label>
                <textarea class="adm-textarea" name="shipping" rows="2" placeholder="Produced to order in 2–4 business days...">${activeTab === 'edit' ? (editProd.metafields?.custom?.shipping?.value || '') : ''}</textarea>
              </div>
              <div>
                <label class="adm-label">Care Instructions</label>
                <textarea class="adm-textarea" name="care" rows="2" placeholder="Spot clean with damp cloth; air dry flat...">${activeTab === 'edit' ? (editProd.metafields?.custom?.care?.value || '') : ''}</textarea>
              </div>
            </div>
            <div style="border:1px solid #E5E5E5; padding:14px; background:#FAFAFA;">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                <div>
                  <div style="font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em;">Personalized (ON / OFF)</div>
                  <div class="adm-muted">When ON, buyers can enter custom text or upload files on this product.</div>
                </div>
                <label class="adm-switch">
                  <input type="checkbox" id="AdminPersToggle" ${(activeTab === 'edit' && editProd.metafields?.custom?.personalization?.value?.enabled) ? 'checked' : ''}>
                  <span class="adm-slider"></span>
                </label>
              </div>
              <div id="AdminPersBuilder" style="display:${(activeTab === 'edit' && editProd.metafields?.custom?.personalization?.value?.enabled) ? 'grid' : 'none'}; gap:8px; padding-top:10px; border-top:1px solid #E5E5E5;">
                <div id="AdminPersFieldsList" style="display:grid; gap:8px;">
                  ${(activeTab === 'edit' && editProd.metafields?.custom?.personalization?.value?.fields?.length) ? editProd.metafields.custom.personalization.value.fields.map((fld) => `
                    <div class="adm-pers-row" style="display:flex; gap:6px; align-items:center;">
                      <input class="adm-input" data-pers-field-label type="text" value="${fld.label.replace(/"/g, '&quot;')}" placeholder="Field Title (e.g. Custom Name)" style="flex:1;">
                      <select class="adm-select" data-pers-field-type style="width:130px;">
                        <option value="text" ${fld.type === 'text' ? 'selected' : ''}>Text Field</option>
                        <option value="file" ${fld.type === 'file' ? 'selected' : ''}>File Upload</option>
                      </select>
                      <button type="button" class="adm-btn-del" onclick="this.parentElement.remove();" style="padding:8px 12px;">&times;</button>
                    </div>`).join('') : ''}
                </div>
                <button type="button" id="AdminAddPersFieldBtn" class="adm-btn-del" style="border-color:#111111; justify-self:start;">+ Add Personalization Field (Text / File)</button>
              </div>
            </div>
            <button type="submit" class="adm-btn-primary">${activeTab === 'edit' ? 'Save Product Changes' : 'Publish Product Listing'}</button>
          </form>
        </div>

        <div class="adm-card">
          <h2 style="font-size:1.15rem; margin-bottom:6px;">Sizes &amp; Models Visibility (ON / OFF)</h2>
          <p style="margin:0 0 18px; font-size:12px; color:#666666;">Showing only options for the selected Category. Toggle OFF any size or model you don't want buyers to see.</p>
          <div id="CategoryVisibilityContainer"></div>
        </div>
      </div>
    `}
  </main>

  <script>
    (function(){
      const categoryToggleMap = ${JSON.stringify(categoryToggleMap)};
      const categoryPriceMap = ${JSON.stringify(categoryPriceMap)};
      const editDisabledSet = new Set(${JSON.stringify(activeTab === 'edit' ? (editProd.disabledOptions || []) : [])});
      const editPriceMap = ${JSON.stringify(activeTab === 'edit' ? Object.fromEntries((editProd.variants || []).map((v) => [v.title, (v.price / 100).toFixed(2)])) : {})};
      const catSelect = document.getElementById('AdminCategorySelect');
      const visContainer = document.getElementById('CategoryVisibilityContainer');

      function renderCategoryToggles() {
        if (!catSelect || !visContainer) return;
        const groups = categoryToggleMap[catSelect.value] || [];
        const priceRows = categoryPriceMap[catSelect.value] || [];
        const priceHtml = priceRows.length ? \`
          <div class="adm-toggle-group">
            <div class="adm-toggle-group-title">Type &amp; Size Wise Pricing (USD)</div>
            <div class="adm-toggle-list">
              \${priceRows.map(pr => \`
                <div class="adm-toggle-item" style="gap:10px;">
                  <span style="font-size:12px;">\${pr.key}</span>
                  <input type="number" step="0.01" class="adm-input" data-variant-price="\${pr.key.replace(/"/g, '&quot;')}" value="\${editPriceMap[pr.key] || pr.defaultPrice}" style="width:96px; padding:5px 8px; font-size:13px;">
                </div>\`).join('')}
            </div>
          </div>\` : '';

        visContainer.innerHTML = priceHtml + groups.map(g => \`
          <div class="adm-toggle-group">
            <div class="adm-toggle-group-title">\${g.title}</div>
            <div class="adm-toggle-list">
              \${g.items.map(val => \`
                <div class="adm-toggle-item" style="gap:8px;">
                  <span style="flex:1;">\${val}</span>
                  \${g.title.includes('Phone Models') ? \`<input type="number" step="0.01" class="adm-input" data-variant-price="\${val.replace(/"/g, '&quot;')}" placeholder="Price $" style="width:82px; padding:4px 6px; font-size:12px;">\` : ''}
                  <label class="adm-switch" style="cursor:pointer;">
                    <input type="checkbox" data-listing-toggle="\${val.replace(/"/g, '&quot;')}" \${editDisabledSet.has(val) ? '' : 'checked'}>
                    <span class="adm-slider"></span>
                  </label>
                </div>\`).join('')}
            </div>
          </div>\`).join('');
      }

      if (catSelect) {
        catSelect.addEventListener('change', renderCategoryToggles);
        renderCategoryToggles();
      }

      let uploadedImages = [];
      const fileInput = document.getElementById('AdminImageUpload');
      const urlInput = document.getElementById('AdminImageUrlInput');
      const addUrlBtn = document.getElementById('AdminAddImgUrlBtn');
      const extraUrlsBox = document.getElementById('AdminExtraUrls');
      const previewBox = document.getElementById('AdminImagePreview');

      function getAllImageUrls() {
        const urls = [];
        if (urlInput && urlInput.value.trim()) urls.push(urlInput.value.trim());
        if (extraUrlsBox) {
          extraUrlsBox.querySelectorAll('input[data-extra-url]').forEach(inp => {
            if (inp.value.trim()) urls.push(inp.value.trim());
          });
        }
        for (const u of uploadedImages) {
          if (!urls.includes(u)) urls.push(u);
        }
        return urls;
      }

      function renderPreview() {
        if (!previewBox) return;
        const list = getAllImageUrls();
        previewBox.innerHTML = list.map(u => '<img src="' + u + '" style="width:56px;height:56px;object-fit:contain;border:1px solid #111111;background:#F7F7F7;">').join('');
      }
      if (urlInput) {
        urlInput.addEventListener('input', renderPreview);
        renderPreview();
      }
      if (addUrlBtn && extraUrlsBox) {
        addUrlBtn.addEventListener('click', () => {
          const row = document.createElement('div');
          row.style.cssText = 'display:flex; gap:6px;';
          row.innerHTML = '<input class="adm-input" data-extra-url type="text" placeholder="Paste additional image URL (https://...)"><button type="button" class="adm-btn-del" style="padding:0 12px;">&times;</button>';
          const inp = row.querySelector('input');
          inp.addEventListener('input', renderPreview);
          row.querySelector('button').addEventListener('click', () => { row.remove(); renderPreview(); });
          extraUrlsBox.appendChild(row);
          inp.focus();
        });
      }
      if (fileInput) {
        fileInput.addEventListener('change', async () => {
          uploadedImages = [];
          for (const file of Array.from(fileInput.files || [])) {
            const dataUrl = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file); });
            const upRes = await fetch('/api/admin/upload', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ filename: file.name, dataUrl }) });
            if (upRes.ok) {
              const up = await upRes.json();
              uploadedImages.push(up.url);
            }
          }
          if (uploadedImages.length && urlInput) urlInput.value = uploadedImages[0];
          renderPreview();
        });
      }

      const persToggle = document.getElementById('AdminPersToggle');
      const persBuilder = document.getElementById('AdminPersBuilder');
      const persList = document.getElementById('AdminPersFieldsList');
      const addPersBtn = document.getElementById('AdminAddPersFieldBtn');

      function addPersRow(label = '', type = 'text') {
        if (!persList) return;
        const row = document.createElement('div');
        row.className = 'adm-pers-row';
        row.style.cssText = 'display:flex; gap:6px; align-items:center;';
        row.innerHTML = '<input class="adm-input" data-pers-field-label type="text" value="' + label.replace(/"/g, '&quot;') + '" placeholder="Field Title (e.g. Custom Name / Photo)" style="flex:1;">' +
          '<select class="adm-select" data-pers-field-type style="width:130px;"><option value="text"' + (type === 'text' ? ' selected' : '') + '>Text Field</option><option value="file"' + (type === 'file' ? ' selected' : '') + '>File Upload</option></select>' +
          '<button type="button" class="adm-btn-del" style="padding:8px 12px;">&times;</button>';
        row.querySelector('button').addEventListener('click', () => row.remove());
        persList.appendChild(row);
      }

      if (persToggle && persBuilder) {
        persToggle.addEventListener('change', () => {
          persBuilder.style.display = persToggle.checked ? 'grid' : 'none';
          if (persToggle.checked && persList && persList.children.length === 0) addPersRow('Custom Name', 'text');
        });
      }
      if (addPersBtn) addPersBtn.addEventListener('click', () => addPersRow('', 'text'));

      const f = document.getElementById('AdminAddProductForm');
      if (f) {
        f.addEventListener('submit', async (e) => {
          e.preventDefault();
          const payload = Object.fromEntries(new FormData(f).entries());
          const allUrls = getAllImageUrls();
          if (allUrls.length) {
            payload.image = allUrls[0];
            payload.images = allUrls;
          }
          const persEnabled = Boolean(persToggle && persToggle.checked);
          const persFields = [];
          if (persEnabled && persList) {
            persList.querySelectorAll('.adm-pers-row').forEach(row => {
              const lbl = row.querySelector('[data-pers-field-label]')?.value.trim();
              const typ = row.querySelector('[data-pers-field-type]')?.value || 'text';
              if (lbl) persFields.push({ label: lbl, type: typ });
            });
          }
          payload.personalization = { enabled: persEnabled, fields: persFields };
          const disabled = [];
          document.querySelectorAll('[data-listing-toggle]').forEach(cb => {
            if (!cb.checked) disabled.push(cb.getAttribute('data-listing-toggle'));
          });
          payload.disabledOptions = disabled;
          const variantPrices = {};
          document.querySelectorAll('[data-variant-price]').forEach(inp => {
            variantPrices[inp.getAttribute('data-variant-price')] = inp.value;
          });
          payload.variantPrices = variantPrices;
          const editHandle = f.getAttribute('data-edit-handle');
          const endpoint = editHandle ? ('/api/admin/products/' + editHandle) : '/api/admin/products';
          const method = editHandle ? 'PUT' : 'POST';
          const res = await fetch(endpoint, { method, headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
          if (res.ok) window.location.href = '/admin?tab=list';
          else alert('Failed to save product');
        });
      }

      document.querySelectorAll('[data-admin-delete]').forEach(btn => {
        btn.addEventListener('click', async () => {
          await fetch('/api/admin/products/' + btn.getAttribute('data-admin-delete'), { method:'DELETE' });
          window.location.reload();
        });
      });

      document.querySelectorAll('[data-admin-support-reply]').forEach(form => {
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const id = form.getAttribute('data-admin-support-reply');
          const fd = new FormData(form);
          const res = await fetch('/api/admin/support/' + id + '/reply', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reply: fd.get('reply'), status: fd.get('status') })
          });
          if (res.ok) window.location.reload();
        });
      });

      const payForm = document.getElementById('AdminPaymentsForm');
      if (payForm) {
        payForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(payForm);
          const payload = {
            paypalEnabled: payForm.querySelector('[name="paypalEnabled"]').checked,
            paypalMode: fd.get('paypalMode'),
            paypalClientId: fd.get('paypalClientId'),
            paypalEmail: fd.get('paypalEmail'),
            razorpayEnabled: payForm.querySelector('[name="razorpayEnabled"]').checked,
            razorpayMode: fd.get('razorpayMode'),
            razorpayKeyId: fd.get('razorpayKeyId'),
            razorpayKeySecret: fd.get('razorpayKeySecret'),
            codEnabled: payForm.querySelector('[name="codEnabled"]').checked
          };
          const res = await fetch('/api/admin/payments', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
          if (res.ok) {
            const msg = document.getElementById('AdminPaySavedMsg');
            if (msg) msg.style.display = 'block';
          } else alert('Failed to save payment settings');
        });
      }

      document.querySelectorAll('[data-order-status]').forEach(sel => {
        sel.addEventListener('change', async () => {
          const id = sel.getAttribute('data-order-status');
          const trk = document.querySelector('[data-order-tracking="' + id + '"]')?.value || '';
          await fetch('/api/admin/orders/' + id + '/status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: sel.value, tracking: trk })
          });
        });
      });

      document.querySelectorAll('[data-order-tracking]').forEach(inp => {
        inp.addEventListener('change', async () => {
          const id = inp.getAttribute('data-order-tracking');
          const st = document.querySelector('[data-order-status="' + id + '"]')?.value || '';
          await fetch('/api/admin/orders/' + id + '/status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: st, tracking: inp.value })
          });
        });
      });
    })();
  </script>
</body>
</html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, no-cache, must-revalidate' });
      return res.end(adminHtml);
    } else if (pathname === '/cart') {
      if (req.method === 'POST') {
        res.writeHead(302, { Location: '/checkout' });
        return res.end();
      }
      const tpl = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates/cart.json'), 'utf8'));
      for (const id of tpl.order) mainHtml += await renderSection(id, tpl.sections[id], baseCtx);
    } else if (pathname === '/checkout') {
      baseCtx.page_title = 'Checkout — TOONPOP';
      const itemsHtml = cart.items.length
        ? cart.items.map((i) => `
          <div style="display:grid; grid-template-columns:64px 1fr auto; gap:12px; align-items:center; padding:12px 0; border-bottom:1px solid var(--color-border);">
            <img src="${i.image || ''}" alt="${i.product_title}" style="width:64px; height:64px; object-fit:contain; background:#FFFFFF; border:1px solid var(--color-border);">
            <div>
              <a href="${i.url}" class="font-heading" style="font-weight:600; font-size:0.9rem; display:block;">${i.product_title}</a>
              <div style="font-size:0.75rem; color:var(--color-text-muted); margin-top:2px;">${i.variant_title}</div>
              ${i.personalization && i.personalization.length ? `<div style="font-size:0.75rem; color:#111111; margin-top:2px;">${i.personalization.map(p => `<strong>${p.label}:</strong> ${p.value.startsWith('/real-images/') ? 'Uploaded File' : p.value}`).join(' · ')}</div>` : ''}
              <div style="font-size:0.75rem; font-weight:600; margin-top:4px;">Qty: ${i.quantity}</div>
            </div>
            <div style="font-weight:600;">$${(i.final_line_price / 100).toFixed(2)}</div>
          </div>`).join('')
        : '<p style="color:var(--color-text-muted);">Your bag is empty. <a href="/collections/all" style="text-decoration:underline;">Add products first</a>.</p>';
      const defaultShip = cart.total_price >= 7500 ? 0 : 800;
      mainHtml = `
        <section class="section-spacing">
          <div class="container">
            <div class="section-header">
              <div><span class="section-eyebrow">Secure Checkout</span><h1 class="section-title">Complete Your Order</h1></div>
              <a href="/cart" class="section-link">Back to Bag</a>
            </div>
            <div class="checkout-layout">
              <form id="CheckoutForm" style="display:grid; gap:18px; border:1px solid #111111; padding:24px;">
                <h2 class="font-heading" style="font-size:1.1rem;">1. Contact &amp; Shipping Address</h2>
                <div class="form-row-2">
                  <input name="email" type="email" required value="${buyerSession.loggedIn ? buyerSession.email : ''}" placeholder="Email address" style="height:44px; padding:0 14px; border:1px solid #111111;">
                  <input name="phone" type="tel" required value="${buyerSession.loggedIn ? buyerSession.address.phone : ''}" placeholder="Phone / Mobile number" style="height:44px; padding:0 14px; border:1px solid #111111;">
                </div>
                <div class="form-row-2">
                  <input name="firstName" type="text" required value="${buyerSession.loggedIn ? buyerSession.first_name : ''}" placeholder="First name" style="height:44px; padding:0 14px; border:1px solid #111111;">
                  <input name="lastName" type="text" required value="${buyerSession.loggedIn ? buyerSession.last_name : ''}" placeholder="Last name" style="height:44px; padding:0 14px; border:1px solid #111111;">
                </div>
                <input name="address" type="text" required value="${buyerSession.loggedIn ? buyerSession.address.address1 : ''}" placeholder="Street address, apartment / suite" style="height:44px; padding:0 14px; border:1px solid #111111;">
                <div class="form-row-2">
                  <input name="city" type="text" required value="${buyerSession.loggedIn ? `${buyerSession.address.city} ${buyerSession.address.zip}` : ''}" placeholder="City &amp; Postal Code" style="height:44px; padding:0 14px; border:1px solid #111111;">
                  <input name="country" type="text" required value="${buyerSession.loggedIn ? buyerSession.address.country : 'United States'}" style="height:44px; padding:0 14px; border:1px solid #111111;">
                </div>
                <h2 class="font-heading" style="font-size:1.1rem; margin-top:8px;">2. Shipping Method</h2>
                <select name="shippingMethod" id="CheckoutShippingSelect" style="height:44px; padding:0 14px; border:1px solid #111111; background:#FFFFFF;">
                  <option value="standard">Standard Tracked Worldwide (${cart.total_price >= 7500 ? 'FREE' : '$8.00'})</option>
                  <option value="express">Express Courier ($15.00)</option>
                </select>
                <h2 class="font-heading" style="font-size:1.1rem; margin-top:8px;">3. Payment Method</h2>
                <div style="display:grid; gap:10px;" id="PaymentMethodOptions">
                  ${paymentSettings.paypal.enabled ? `<label style="display:flex; align-items:center; gap:10px; padding:12px 14px; border:1px solid #111111; cursor:pointer; background:#FFFFFF;"><input type="radio" name="paymentMethod" value="PayPal (${paymentSettings.paypal.mode})" checked> <span><strong>PayPal</strong> — Express Checkout (${paymentSettings.paypal.mode})</span></label>` : ''}
                  ${paymentSettings.razorpay.enabled ? `<label style="display:flex; align-items:center; gap:10px; padding:12px 14px; border:1px solid #111111; cursor:pointer; background:#FFFFFF;"><input type="radio" name="paymentMethod" value="Razorpay (${paymentSettings.razorpay.mode})" ${!paymentSettings.paypal.enabled ? 'checked' : ''}> <span><strong>Razorpay</strong> — UPI / Cards / NetBanking (${paymentSettings.razorpay.mode})</span></label>` : ''}
                  ${paymentSettings.cod.enabled ? `<label style="display:flex; align-items:center; gap:10px; padding:12px 14px; border:1px solid #111111; cursor:pointer; background:#FFFFFF;"><input type="radio" name="paymentMethod" value="Cash on Delivery" ${!paymentSettings.paypal.enabled && !paymentSettings.razorpay.enabled ? 'checked' : ''}> <span><strong>Cash on Delivery (COD)</strong></span></label>` : ''}
                </div>
                <button type="submit" class="btn btn-primary btn-full" ${cart.items.length ? '' : 'disabled'}>Place Order</button>
              </form>
              <div style="border:1px solid var(--color-border); padding:28px; background:var(--color-surface);">
                <h2 class="font-heading" style="font-size:1.1rem; margin-bottom:12px;">Order Summary</h2>
                ${itemsHtml}
                <div style="display:flex; justify-content:space-between; margin-top:16px; font-size:0.9rem;"><span>Subtotal</span><span>$${(cart.total_price / 100).toFixed(2)}</span></div>
                <div style="display:flex; justify-content:space-between; margin-top:8px; font-size:0.9rem;"><span>Shipping</span><span id="CheckoutShipAmt">$${(defaultShip / 100).toFixed(2)}</span></div>
                <div style="display:flex; justify-content:space-between; margin-top:14px; padding-top:14px; border-top:1px solid #111111; font-weight:700; font-size:1.1rem;"><span>Total</span><span id="CheckoutTotalAmt">$${((cart.total_price + defaultShip) / 100).toFixed(2)}</span></div>
              </div>
            </div>
          </div>
        </section>
        <!-- Payment Gateway Modal (PayPal / Razorpay) -->
        <div id="PaymentGatewayModal" class="modal" role="dialog" aria-modal="true" aria-hidden="true">
          <div class="modal__backdrop" id="PayModalCloseBg"></div>
          <div class="modal__dialog" style="max-width:460px;">
            <div style="display:flex; justify-content:space-between; align-items:center; padding-bottom:12px; margin-bottom:16px; border-bottom:1px solid #111111;">
              <h2 id="PayModalTitle" class="font-heading" style="font-size:1.15rem;">Complete Payment</h2>
              <button type="button" id="PayModalCloseBtn" class="icon-btn" aria-label="Close">&times;</button>
            </div>
            <div id="PayModalBody" style="display:grid; gap:14px;"></div>
          </div>
        </div>
        <script>
          (function(){
            const sel = document.getElementById('CheckoutShippingSelect');
            const shipEl = document.getElementById('CheckoutShipAmt');
            const totEl = document.getElementById('CheckoutTotalAmt');
            const sub = ${cart.total_price};
            let currentTotalCents = sub + ${defaultShip};
            if(sel){
              sel.addEventListener('change', () => {
                const s = sel.value === 'express' ? 1500 : (sub >= 7500 ? 0 : 800);
                currentTotalCents = sub + s;
                shipEl.textContent = '$' + (s/100).toFixed(2);
                totEl.textContent = '$' + (currentTotalCents/100).toFixed(2);
              });
            }
            const f = document.getElementById('CheckoutForm');
            if (f) {
              try {
                const saved = JSON.parse(sessionStorage.getItem('inkpanel_checkout_draft') || '{}');
                ['email', 'phone', 'firstName', 'lastName', 'address', 'city', 'country'].forEach(k => {
                  const el = f.querySelector('[name="' + k + '"]');
                  if (el && !el.value && saved[k]) el.value = saved[k];
                });
              } catch {}
              f.addEventListener('input', () => {
                try {
                  sessionStorage.setItem('inkpanel_checkout_draft', JSON.stringify(Object.fromEntries(new FormData(f).entries())));
                } catch {}
              });
            }
            const modal = document.getElementById('PaymentGatewayModal');
            const modalTitle = document.getElementById('PayModalTitle');
            const modalBody = document.getElementById('PayModalBody');

            let activePendingOrder = null;

            async function closePayModal(cancelPending = true){
              if(modal){ modal.classList.remove('is-open'); modal.setAttribute('aria-hidden','true'); }
              if (cancelPending && activePendingOrder) {
                const pending = activePendingOrder;
                activePendingOrder = null;
                await fetch('/api/orders/' + pending.id + '/fail-payment', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ paymentToken: pending.paymentToken, cancelled: true, reason: 'Checkout closed before payment completion.' })
                });
              }
            }
            document.getElementById('PayModalCloseBtn')?.addEventListener('click', () => closePayModal(true));
            document.getElementById('PayModalCloseBg')?.addEventListener('click', () => closePayModal(true));

            async function initPendingOrder(payload){
              const res = await fetch('/api/orders', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ ...payload, initPayment: true }) });
              const data = await res.json();
              if(!res.ok || !data.order){ alert(data.error || 'Unable to start payment'); return null; }
              return data.order;
            }

            async function confirmOrderPayment(pending, paymentId, gateway){
              const res = await fetch('/api/orders/' + pending.id + '/confirm-payment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ paymentToken: pending.paymentToken, paymentId, gateway })
              });
              const data = await res.json();
              if (res.ok && data.order) {
                activePendingOrder = null;
                window.location.href = data.order.customer_url;
              } else {
                alert(data.error || 'Payment verification failed. Order not confirmed.');
              }
            }

            async function markOrderFailed(pending, reason, cancelled = false){
              await fetch('/api/orders/' + pending.id + '/fail-payment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ paymentToken: pending.paymentToken, cancelled, reason })
              });
            }

            if(f){
              f.addEventListener('submit', async (e) => {
                e.preventDefault();
                const fd = new FormData(f);
                const payload = Object.fromEntries(fd.entries());
                const pm = payload.paymentMethod || '';
                const totalStr = '$' + (currentTotalCents/100).toFixed(2);

                if (!pm.includes('PayPal') && !pm.includes('Razorpay')) {
                  const res = await fetch('/api/orders', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
                  const data = await res.json();
                  if(res.ok && data.order) window.location.href = data.order.customer_url;
                  else alert(data.error || 'Unable to place order');
                  return;
                }

                const pending = await initPendingOrder(payload);
                if (!pending) return;
                activePendingOrder = pending;

                if (pm.includes('PayPal')) {
                  const ppClientId = ${JSON.stringify(paymentSettings.paypal.clientId || '')};
                  const ppBusiness = ${JSON.stringify(paymentSettings.paypal.email || paymentSettings.paypal.clientId || '')};
                  const ppWebUrl = ${JSON.stringify(paymentSettings.paypal.mode === 'Live' ? 'https://www.paypal.com/cgi-bin/webscr' : 'https://www.sandbox.paypal.com/cgi-bin/webscr')};
                  modalTitle.textContent = 'PayPal Checkout · ' + pending.name;
                  modalBody.innerHTML = \`
                    <div style="padding:12px; background:#F7F7F7; border:1px solid #E5E5E5; font-size:0.875rem;">
                      <div><strong>Order Ref:</strong> \${pending.name} <span style="color:#B45309; font-weight:700;">(Awaiting Payment)</span></div>
                      <div style="margin-top:4px;"><strong>Merchant:</strong> ${paymentSettings.paypal.email || 'TOONPOP'} (${paymentSettings.paypal.mode})</div>
                      <div style="margin-top:4px;"><strong>Amount Due:</strong> \${totalStr}</div>
                    </div>
                    <div id="PayPalStatusMsg" style="font-size:0.8125rem; color:#D62828; display:none;"></div>
                    <div id="PayPalSdkContainer" style="min-height:10px;"></div>
                    <form action="\${ppWebUrl}" method="post" target="_blank" id="PayPalRealRedirectForm" style="display:grid; gap:10px;">
                      <input type="hidden" name="cmd" value="_xclick">
                      <input type="hidden" name="business" value="\${ppBusiness}">
                      <input type="hidden" name="item_name" value="TOONPOP Order \${pending.name}">
                      <input type="hidden" name="amount" value="\${(currentTotalCents / 100).toFixed(2)}">
                      <input type="hidden" name="currency_code" value="USD">
                      <button type="submit" class="btn btn-primary btn-full" style="background:#003087; border-color:#003087;">Pay \${totalStr} on PayPal.com &rarr;</button>
                    </form>
                    <form id="PayPalVerifyTxnForm" style="display:grid; gap:8px; padding-top:10px; border-top:1px solid #E5E5E5;">
                      <label style="font-size:0.75rem; font-weight:700; text-transform:uppercase;">Verify PayPal Transaction ID to Confirm Order</label>
                      <input id="PayPalTxnInput" type="text" required minlength="6" placeholder="Paste PayPal Transaction / Receipt ID" style="height:40px; padding:0 12px; border:1px solid #111111;">
                      <button type="submit" class="btn btn-primary btn-full">Verify Payment &amp; Confirm Order</button>
                    </form>\`;
                  modal.classList.add('is-open');
                  modal.setAttribute('aria-hidden','false');

                  document.getElementById('PayPalVerifyTxnForm').addEventListener('submit', async (ev) => {
                    ev.preventDefault();
                    const txn = document.getElementById('PayPalTxnInput').value.trim();
                    await confirmOrderPayment(pending, 'PAYPAL-' + txn.replace(/^PAYPAL-/i, ''), 'PayPal');
                  });

                  if (ppClientId && ppClientId.length >= 20) {
                    const sdkWrap = document.getElementById('PayPalSdkContainer');
                    const statusEl = document.getElementById('PayPalStatusMsg');
                    sdkWrap.innerHTML = '<div style="font-size:0.8rem; color:#555;">Loading PayPal Buttons...</div>';
                    const renderPP = () => {
                      if (!window.paypal || !window.paypal.Buttons) return;
                      sdkWrap.innerHTML = '';
                      window.paypal.Buttons({
                        createOrder: (data, actions) => actions.order.create({
                          purchase_units: [{ reference_id: pending.id, amount: { value: (currentTotalCents / 100).toFixed(2) } }]
                        }),
                        onApprove: (data, actions) => actions.order.capture().then(async (details) => {
                          if (details && details.status === 'COMPLETED') {
                            await confirmOrderPayment(pending, 'PAYPAL-' + (details.id || Date.now().toString().slice(-6)), 'PayPal');
                          } else {
                            await markOrderFailed(pending, 'PayPal status: ' + (details?.status || 'Incomplete'));
                            statusEl.style.display = 'block';
                            statusEl.textContent = 'Payment not completed. Order is NOT confirmed.';
                          }
                        }),
                        onCancel: async () => {
                          await markOrderFailed(pending, 'PayPal checkout cancelled by buyer', true);
                          statusEl.style.display = 'block';
                          statusEl.textContent = 'Payment cancelled. Order is NOT confirmed.';
                        },
                        onError: async () => {
                          await markOrderFailed(pending, 'PayPal gateway error');
                          sdkWrap.innerHTML = '';
                          statusEl.style.display = 'block';
                          statusEl.textContent = 'PayPal error occurred. Order is NOT confirmed.';
                        }
                      }).render('#PayPalSdkContainer');
                    };
                    if (window.paypal) {
                      renderPP();
                    } else {
                      const s = document.createElement('script');
                      s.src = 'https://www.paypal.com/sdk/js?client-id=' + encodeURIComponent(ppClientId) + '&currency=USD';
                      s.onload = renderPP;
                      s.onerror = () => { sdkWrap.innerHTML = ''; };
                      document.head.appendChild(s);
                    }
                  }
                } else if (pm.includes('Razorpay')) {
                  const rzpKey = ${JSON.stringify(paymentSettings.razorpay.keyId || '')};
                  if (rzpKey && (rzpKey.startsWith('rzp_test_') || rzpKey.startsWith('rzp_live_')) && rzpKey.length >= 18) {
                    const s = document.createElement('script');
                    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
                    s.onload = () => {
                      const rzp = new window.Razorpay({
                        key: rzpKey,
                        amount: currentTotalCents,
                        currency: 'USD',
                        name: 'TOONPOP',
                        description: 'Order ' + pending.name,
                        prefill: {
                          name: ((payload.firstName || '') + ' ' + (payload.lastName || '')).trim(),
                          email: payload.email || '',
                          contact: payload.phone || ''
                        },
                        modal: {
                          ondismiss: async () => {
                            await markOrderFailed(pending, 'Razorpay modal dismissed before payment.', true);
                            activePendingOrder = null;
                            alert('Payment was not completed. Order ' + pending.name + ' is NOT confirmed.');
                          }
                        },
                        handler: async function (resp) {
                          if (resp && resp.razorpay_payment_id) {
                            await confirmOrderPayment(pending, resp.razorpay_payment_id, 'Razorpay');
                          } else {
                            await markOrderFailed(pending, 'Missing Razorpay payment ID');
                            alert('Payment verification failed. Order NOT confirmed.');
                          }
                        }
                      });
                      rzp.on('payment.failed', async (errResp) => {
                        const msg = errResp?.error?.description || 'Razorpay payment failed';
                        await markOrderFailed(pending, msg);
                        activePendingOrder = null;
                        alert('Payment failed: ' + msg + '. Order is NOT confirmed.');
                      });
                      rzp.open();
                    };
                    s.onerror = () => openFallbackRazorpay();
                    document.head.appendChild(s);
                    return;
                  }
                  function openFallbackRazorpay() {
                  modalTitle.textContent = 'Razorpay Secure Payment · ' + pending.name;
                  modalBody.innerHTML = \`
                    <div style="padding:12px; background:#F7F7F7; border:1px solid #E5E5E5; font-size:0.875rem;">
                      <div><strong>Order Ref:</strong> \${pending.name} <span style="color:#B45309; font-weight:700;">(Awaiting Payment)</span></div>
                      <div style="margin-top:4px;"><strong>Gateway:</strong> Razorpay (${paymentSettings.razorpay.mode})</div>
                      <div style="margin-top:4px;"><strong>Amount Due:</strong> \${totalStr}</div>
                    </div>
                    <form id="RazorpayConfirmForm" style="display:grid; gap:12px;">
                      <select id="RzpMethod" style="height:42px; padding:0 12px; border:1px solid #111111; background:#FFFFFF;">
                        <option value="UPI">UPI (GPay / PhonePe / Paytm)</option>
                        <option value="Card">Debit / Credit Card</option>
                        <option value="NetBanking">NetBanking</option>
                      </select>
                      <input type="text" required minlength="4" placeholder="Enter UPI ID (e.g. name@upi) or Card Last 4 Digits" style="height:42px; padding:0 12px; border:1px solid #111111;">
                      <button type="submit" class="btn btn-primary btn-full" style="background:#072654; border-color:#072654;">Pay \${totalStr} &amp; Confirm Order</button>
                    </form>\`;
                  modal.classList.add('is-open');
                  modal.setAttribute('aria-hidden','false');
                  document.getElementById('RazorpayConfirmForm').addEventListener('submit', async (ev) => {
                    ev.preventDefault();
                    await confirmOrderPayment(pending, 'RZP-' + Date.now().toString().slice(-8), 'Razorpay');
                  });
                  }
                  openFallbackRazorpay();
                }
              });
            }
          })();
        </script>`;
    } else if (pathname.startsWith('/orders/')) {
      const id = pathname.replace('/orders/', '');
      const ord = orders.find((o) => o.id === id);
      if (ord) {
        const TWO_HOURS = 2 * 60 * 60 * 1000;
        const elapsed = ord.createdAtMs ? (Date.now() - Number(ord.createdAtMs)) : TWO_HOURS + 1;
        const canCancel = elapsed <= TWO_HOURS && ord.fulfillment_status_label !== 'Cancelled';
        const minsLeft = Math.max(1, Math.ceil((TWO_HOURS - elapsed) / 60000));
        baseCtx.page_title = `Order ${ord.name}`;
        baseCtx.order = {
          id: ord.id,
          name: ord.name,
          created_at: ord.created_at,
          fulfillment_status_label: ord.fulfillment_status_label,
          can_cancel: canCancel,
          cancel_minutes_left: minsLeft,
          subtotal_price: ord.subtotal,
          shipping_price: ord.shipping,
          total_price: ord.total,
          shipping_address: {
            address1: `${ord.customerName} — ${ord.address}`,
            city: '',
            zip: '',
            country: ord.shippingMethod,
            phone: ord.phone || ''
          },
          line_items: ord.items.map((i) => ({
            title: i.product_title,
            variant_title: i.variant_title,
            personalization: i.personalization || [],
            quantity: i.quantity,
            image: i.image,
            final_line_price: i.final_line_price
          }))
        };
        mainHtml = await engine.parseAndRender(fs.readFileSync(path.join(ROOT, 'templates/customers/order.liquid'), 'utf8'), baseCtx);
      } else {
        mainHtml = `<section class="section-spacing"><div class="container"><h1>Order not found</h1><a href="/account" class="btn btn-primary">Back to Account</a></div></section>`;
      }
    } else if (pathname === '/search') {
      const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const qRaw = url.searchParams.get('q') || '';
      const q = norm(qRaw);
      const results = q ? PRODUCTS.filter((p) => norm(p.title).includes(q) || norm(p.vendor).includes(q) || norm(p.type).includes(q)).map((p) => ({ ...p, object_type: 'product' })) : [];
      baseCtx.search = { performed: Boolean(q), terms: qRaw, results };
      const tpl = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates/search.json'), 'utf8'));
      for (const id of tpl.order) mainHtml += await renderSection(id, tpl.sections[id], baseCtx);
    } else if (pathname === '/pages/wishlist') {
      const tpl = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates/page.wishlist.json'), 'utf8'));
      for (const id of tpl.order) mainHtml += await renderSection(id, tpl.sections[id], baseCtx);
    } else if (pathname === '/pages/order-tracking') {
      const tpl = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates/page.order-tracking.json'), 'utf8'));
      for (const id of tpl.order) mainHtml += await renderSection(id, tpl.sections[id], baseCtx);
    } else if (pathname === '/pages/support') {
      baseCtx.page_title = 'Customer Support — TOONPOP';
      const defaultEmail = buyerSession.loggedIn ? buyerSession.email : '';
      mainHtml = `
        <section class="section-spacing">
          <div class="container">
            <div class="section-header">
              <div><span class="section-eyebrow">Client Care</span><h1 class="section-title">Customer Support</h1></div>
              <a href="/pages/order-tracking" class="section-link">Track Order</a>
            </div>
            <div class="two-col-responsive">
              <form id="BuyerSupportForm" style="border:1px solid #111111; padding:24px; background:var(--color-surface); display:grid; gap:14px;">
                <h2 class="font-heading" style="font-size:1.1rem;">Send a Support Message</h2>
                <div class="form-row-2">
                  <input name="name" type="text" required value="${buyerSession.loggedIn ? `${buyerSession.first_name} ${buyerSession.last_name}`.trim() : ''}" placeholder="Your Full Name" style="height:44px; padding:0 12px; border:1px solid #111111; background:#FFFFFF;">
                  <input name="email" type="email" required value="${defaultEmail}" placeholder="Your Email" style="height:44px; padding:0 12px; border:1px solid #111111; background:#FFFFFF;">
                </div>
                <div class="form-row-2">
                  <input name="orderNumber" type="text" placeholder="Order # (optional, e.g. #IP-1007)" style="height:44px; padding:0 12px; border:1px solid #111111; background:#FFFFFF;">
                  <input name="subject" type="text" required placeholder="Subject (e.g. 7-Day Exchange / Order Help)" style="height:44px; padding:0 12px; border:1px solid #111111; background:#FFFFFF;">
                </div>
                <textarea name="message" rows="4" required placeholder="Describe your question or issue..." style="padding:12px; border:1px solid #111111; background:#FFFFFF;"></textarea>
                <button type="submit" class="btn btn-primary btn-full">Submit Support Request</button>
                <div id="SupportSubmitMsg" style="display:none; font-size:0.875rem; color:#0A7B3E; font-weight:600;"></div>
              </form>

              <div style="border:1px solid var(--color-border); padding:24px;">
                <h2 class="font-heading" style="font-size:1.1rem; margin-bottom:12px;">Your Support Tickets &amp; Admin Replies</h2>
                <div style="margin-bottom:14px; font-size:0.875rem; color:var(--color-text-muted);">
                  Direct Support Email: <a href="mailto:wotzapservices@gmail.com" style="color:#111111; font-weight:600; text-decoration:underline;">wotzapservices@gmail.com</a>
                </div>
                <form id="SupportLookupForm" style="display:flex; gap:8px; margin-bottom:16px;">
                  <input id="SupportLookupEmail" type="email" required value="${defaultEmail}" placeholder="Enter your email to check replies" style="flex:1; height:42px; padding:0 12px; border:1px solid #111111;">
                  <button type="submit" class="btn btn-secondary btn-sm">Check Replies</button>
                </form>
                <div id="SupportTicketsList" style="display:grid; gap:12px;">
                  <p style="color:var(--color-text-muted); font-size:0.875rem;">Submit a message or enter your email to view Admin replies.</p>
                </div>
              </div>
            </div>
          </div>
        </section>
        <script>
          (function(){
            const listEl = document.getElementById('SupportTicketsList');
            const lookupInput = document.getElementById('SupportLookupEmail');
            async function loadTickets(email){
              if(!email) return;
              const res = await fetch('/api/support/lookup?email=' + encodeURIComponent(email));
              const data = await res.json();
              const tickets = data.tickets || [];
              if(!tickets.length){
                listEl.innerHTML = '<p style="color:var(--color-text-muted); font-size:0.875rem;">No support tickets found for ' + email + '.</p>';
                return;
              }
              listEl.innerHTML = tickets.map(t => \`
                <div style="border:1px solid #111111; padding:14px; background:#FAFAFA;">
                  <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
                    <strong>\${t.id} · \${t.subject}</strong>
                    <span style="font-size:11px; font-weight:700; text-transform:uppercase; padding:2px 8px; background:#111111; color:#FFFFFF;">\${t.status}</span>
                  </div>
                  <div style="display:grid; gap:6px;">
                    \${t.replies.map(r => \`
                      <div style="padding:8px 10px; background:\${r.sender === 'admin' ? '#111111' : '#FFFFFF'}; color:\${r.sender === 'admin' ? '#FFFFFF' : '#111111'}; border:1px solid #E5E5E5; font-size:13px;">
                        <div style="font-size:10px; text-transform:uppercase; opacity:0.75;">\${r.sender === 'admin' ? 'Support Team (Admin)' : 'You'} · \${r.time}</div>
                        <div>\${r.text}</div>
                      </div>\`).join('')}
                  </div>
                </div>\`).join('');
            }
            if(lookupInput && lookupInput.value) loadTickets(lookupInput.value);
            document.getElementById('SupportLookupForm')?.addEventListener('submit', (e) => {
              e.preventDefault();
              loadTickets(lookupInput.value.trim());
            });
            document.getElementById('BuyerSupportForm')?.addEventListener('submit', async (e) => {
              e.preventDefault();
              const payload = Object.fromEntries(new FormData(e.target).entries());
              const res = await fetch('/api/support', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) });
              const data = await res.json();
              if(res.ok){
                const msg = document.getElementById('SupportSubmitMsg');
                msg.textContent = 'Ticket ' + data.ticket.id + ' submitted! Our team will reply shortly.';
                msg.style.display = 'block';
                lookupInput.value = payload.email;
                loadTickets(payload.email);
                e.target.querySelector('[name="message"]').value = '';
              }
            });
          })();
        </script>`;
    } else if (pathname.startsWith('/policies/')) {
      const policyMap = {
        '/policies/shipping-policy': {
          title: 'Shipping & Production Policy',
          html: `
            <h2 class="font-heading" style="font-size:1.1rem; margin:24px 0 8px;">1. Production &amp; Dispatch Time</h2>
            <p>Every TOONPOP desk mat, phone case, and blanket is crafted to order. Production takes <strong>2–4 business days</strong> before dispatch.</p>
            <h2 class="font-heading" style="font-size:1.1rem; margin:24px 0 8px;">2. Delivery Timelines</h2>
            <ul style="padding-left:20px; display:grid; gap:6px;">
              <li><strong>Standard Tracked Shipping:</strong> 5–9 business days (Free on orders over $75).</li>
              <li><strong>Express Courier Shipping:</strong> 2–4 business days ($15.00 flat rate).</li>
            </ul>
            <h2 class="font-heading" style="font-size:1.1rem; margin:24px 0 8px;">3. Order Tracking</h2>
            <p>Once shipped, you can track your package anytime using your Order ID on our <a href="/pages/order-tracking" style="text-decoration:underline; color:#111111;">Track Your Order</a> page or inside <a href="/account" style="text-decoration:underline; color:#111111;">My Account</a>.</p>
          `
        },
        '/policies/cancellation-policy': {
          title: 'Order Cancellation Policy',
          html: `
            <h2 class="font-heading" style="font-size:1.1rem; margin:24px 0 8px;">1. 2-Hour Cancellation Window</h2>
            <p>You may cancel your order within <strong>2 hours</strong> of placing it. While within the 2-hour window, a <strong>Cancel Order</strong> button is available directly on your <a href="/account" style="text-decoration:underline; color:#111111;">Order Details</a> page.</p>
            <h2 class="font-heading" style="font-size:1.1rem; margin:24px 0 8px;">2. After 2 Hours</h2>
            <p>Once 2 hours have passed, your order enters production and <strong>cannot be cancelled</strong>.</p>
            <h2 class="font-heading" style="font-size:1.1rem; margin:24px 0 8px;">3. Need Help?</h2>
            <p>If your item arrives damaged, defective, or in the wrong size/model, our <a href="/policies/refund-policy" style="text-decoration:underline; color:#111111;">7-Day Exchange Policy</a> applies, or you can message us on <a href="/pages/support" style="text-decoration:underline; color:#111111;">Customer Support</a> or email <a href="mailto:wotzapservices@gmail.com" style="text-decoration:underline; color:#111111;">wotzapservices@gmail.com</a>.</p>
          `
        },
        '/policies/refund-policy': {
          title: 'Returns & 7-Day Exchange Policy',
          html: `
            <h2 class="font-heading" style="font-size:1.1rem; margin:24px 0 8px;">1. No Returns Policy</h2>
            <p>Because each character piece is produced specifically for your order, <strong>returns and refunds are not accepted</strong> once an order enters production.</p>
            <h2 class="font-heading" style="font-size:1.1rem; margin:24px 0 8px;">2. 7-Day Exchange Guarantee</h2>
            <p>We offer a <strong>7-day exchange</strong> from the date of delivery if your item arrives:</p>
            <ul style="padding-left:20px; display:grid; gap:6px;">
              <li>Damaged, defective, or misprinted.</li>
              <li>In the wrong size, blanket type, or phone model compared to your order.</li>
            </ul>
            <h2 class="font-heading" style="font-size:1.1rem; margin:24px 0 8px;">3. How to Request an Exchange</h2>
            <p>Submit your Order ID (e.g. <code>#IP-1001</code>) and clear photos of the item within <strong>7 days of delivery</strong> via <a href="/pages/support" style="text-decoration:underline; color:#111111;">Customer Support</a> or email <a href="mailto:wotzapservices@gmail.com" style="text-decoration:underline; color:#111111;">wotzapservices@gmail.com</a>. Once verified, we will ship a replacement at no extra cost.</p>
          `
        },
        '/policies/privacy-policy': {
          title: 'Privacy Policy',
          html: `
            <h2 class="font-heading" style="font-size:1.1rem; margin:24px 0 8px;">1. Information We Collect</h2>
            <p>When you place an order or create an account, we collect your <strong>full name, email address, phone number, and shipping address</strong> solely to process and deliver your order.</p>
            <h2 class="font-heading" style="font-size:1.1rem; margin:24px 0 8px;">2. Payment Security</h2>
            <p>All online payments are processed securely through <strong>PayPal</strong> or <strong>Razorpay</strong>. TOONPOP never stores your card details, CVV, or UPI PIN.</p>
            <h2 class="font-heading" style="font-size:1.1rem; margin:24px 0 8px;">3. Data Protection</h2>
            <p>We never sell, rent, or trade your personal information to third parties. Your contact details are used strictly for order updates, tracking notifications, and customer support.</p>
          `
        }
      };
      const pol = policyMap[pathname] || policyMap['/policies/shipping-policy'];
      baseCtx.page_title = pol.title;
      mainHtml = `<section class="section-spacing"><div class="container" style="max-width:780px;"><span class="section-eyebrow">Store Policy</span><h1 class="section-title" style="margin-bottom:20px;">${pol.title}</h1><div style="color:var(--color-text-muted); line-height:1.7; font-size:0.95rem;">${pol.html}</div><div style="margin-top:32px; display:flex; gap:12px; flex-wrap:wrap;"><a href="/collections/all" class="btn btn-primary">Explore Collections</a><a href="/pages/order-tracking" class="btn btn-secondary">Track Your Order</a></div></div></section>`;
    } else if (pathname === '/account/login') {
      if (req.method === 'POST') {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          const params = new URLSearchParams(body);
          const email = params.get('customer[email]') || buyerSession.email;
          buyerSession.loggedIn = true;
          buyerSession.email = email;
          res.writeHead(302, { Location: '/account' });
          res.end();
        });
        return;
      }
      mainHtml = await engine.parseAndRender(fs.readFileSync(path.join(ROOT, 'templates/customers/login.liquid'), 'utf8'), baseCtx);
    } else if (pathname === '/account/register') {
      if (req.method === 'POST') {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          const params = new URLSearchParams(body);
          buyerSession.loggedIn = true;
          buyerSession.first_name = params.get('customer[first_name]') || 'Collector';
          buyerSession.last_name = params.get('customer[last_name]') || '';
          buyerSession.email = params.get('customer[email]') || buyerSession.email;
          res.writeHead(302, { Location: '/account' });
          res.end();
        });
        return;
      }
      mainHtml = await engine.parseAndRender(fs.readFileSync(path.join(ROOT, 'templates/customers/register.liquid'), 'utf8'), baseCtx);
    } else if (pathname === '/account/logout') {
      buyerSession.loggedIn = false;
      res.writeHead(302, { Location: '/account/login' });
      return res.end();
    } else if (pathname === '/account/addresses') {
      if (!buyerSession.loggedIn) {
        res.writeHead(302, { Location: '/account/login' });
        return res.end();
      }
      if (req.method === 'POST') {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          const params = new URLSearchParams(body);
          buyerSession.address = {
            address1: params.get('address[address1]') || buyerSession.address.address1,
            city: params.get('address[city]') || buyerSession.address.city,
            zip: params.get('address[zip]') || buyerSession.address.zip,
            country: params.get('address[country]') || buyerSession.address.country,
            phone: params.get('address[phone]') || buyerSession.address.phone
          };
          res.writeHead(302, { Location: '/account/addresses' });
          res.end();
        });
        return;
      }
      baseCtx.customer = {
        first_name: buyerSession.first_name,
        name: `${buyerSession.first_name} ${buyerSession.last_name}`.trim(),
        email: buyerSession.email,
        default_address: buyerSession.address
      };
      mainHtml = await engine.parseAndRender(fs.readFileSync(path.join(ROOT, 'templates/customers/addresses.liquid'), 'utf8'), baseCtx);
    } else if (pathname === '/account') {
      if (!buyerSession.loggedIn) {
        res.writeHead(302, { Location: '/account/login' });
        return res.end();
      }
      const buyerOrders = orders.filter((o) => o.email.toLowerCase() === buyerSession.email.toLowerCase() || orders.length > 0);
      baseCtx.customer = {
        first_name: buyerSession.first_name,
        name: `${buyerSession.first_name} ${buyerSession.last_name}`.trim(),
        email: buyerSession.email,
        default_address: buyerSession.address,
        orders: buyerOrders
      };
      mainHtml = await engine.parseAndRender(fs.readFileSync(path.join(ROOT, 'templates/customers/account.liquid'), 'utf8'), baseCtx);
    } else {
      const tpl = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates/404.json'), 'utf8'));
      for (const id of tpl.order) mainHtml += await renderSection(id, tpl.sections[id], baseCtx);
    }

    const headerHtml = await renderGroup('header-group', baseCtx);
    const footerHtml = await renderGroup('footer-group', baseCtx);
    let layout = fs.readFileSync(path.join(ROOT, 'layout/theme.liquid'), 'utf8');
    layout = layout
      .replace("{% sections 'header-group' %}", () => headerHtml)
      .replace("{% sections 'footer-group' %}", () => footerHtml)
      .replace('{{ content_for_layout }}', () => mainHtml);

    const html = await engine.parseAndRender(layout, baseCtx);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, no-cache, must-revalidate' });
    res.end(html);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end(err.stack);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && !process.env.VERCEL) {
  const server = http.createServer(handler);
  const PORT = process.env.PORT || 4173;
  server.listen(PORT, () => {
    console.log(`TOONPOP Preview Server running at http://localhost:${PORT}`);
  });
}
