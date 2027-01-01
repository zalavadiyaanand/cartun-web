import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const csvFiles = ['import-catalog.csv', 'import-desk-mats.csv', 'import-phone-cases.csv', 'import-multidesign-cases.csv']
  .map((f) => path.join(__dirname, f))
  .filter((p) => fs.existsSync(p));
const outPath = path.join(__dirname, 'imported-products.json');

// RFC-4180 compliant CSV parser supporting multi-line quoted fields
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\r' && next === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; i++; }
      else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

function decodeHtml(str) {
  return String(str || '')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&rsquo;/g, "'")
    .replace(/&lsquo;/g, "'")
    .replace(/&ldquo;/g, '"')
    .replace(/&rdquo;/g, '"')
    .trim();
}

function detectCategory(title, desc) {
  const t = `${title} ${desc.slice(0, 180)}`.toLowerCase();
  if (t.includes('phone case') || t.includes('iphone') || t.includes('tough case')) return 'Phone Case';
  if (t.includes('blanket') || t.includes('tapestry') || t.includes('fleece throw') || t.includes('flannel throw')) return 'Blanket';
  if (t.includes('desk mat') || t.includes('mouse pad') || t.includes('mousepad')) return 'Desk Mat';
  return 'Desk Mat';
}

function detectVendor(title, tags) {
  const s = `${title} ${tags}`.toLowerCase();
  if (s.includes('snoopy') || s.includes('snoppy') || s.includes('charlie brown') || s.includes('woodstock') || s.includes('peanuts') || s.includes('cartoon dog') || s.includes('carton dog')) return 'Snoopy / Peanuts';
  if (s.includes('pokemon') || s.includes('pikachu')) return 'Pokémon';
  if (s.includes('mickey')) return 'Mickey Mouse';
  if (
    s.includes('spider-man') || s.includes('spider man') || s.includes('spiderman') ||
    s.includes('venom') || s.includes('iron man') || s.includes('tony stark') ||
    s.includes('captain america') || s.includes('steve rogers') || s.includes('loki') ||
    s.includes('scarlet witch') || s.includes('wanda') || s.includes('moon knight') ||
    s.includes('groot') || s.includes('fantastic four') || s.includes('marvel')
  ) return 'Marvel';
  if (
    s.includes('star wars') || s.includes('darth vader') || s.includes('darth maul') ||
    s.includes('grogu') || s.includes('baby yoda') || s.includes('mandalorian') ||
    s.includes('boba fett') || s.includes('obi-wan') || s.includes('obi wan') ||
    s.includes('ahsoka') || s.includes('stormtrooper') || s.includes('clone wars') ||
    s.includes('death star') || s.includes('empire strikes') || s.includes('revenge of the sith')
  ) return 'Star Wars';
  if (
    s.includes('winnie') || s.includes('pooh') || s.includes('eeyore') || s.includes('bambi') ||
    s.includes('cinderella') || s.includes('peter pan') || s.includes('lion king') ||
    s.includes('simba') || s.includes('princess and the frog') || s.includes('tiana') ||
    s.includes('aladdin') || s.includes('hercules') || s.includes('stitch') ||
    s.includes('mcqueen') || s.includes('treasure planet') || s.includes('disney')
  ) return 'Disney Classics';
  if (
    s.includes('attack on titan') || s.includes('aot') || s.includes('eren') ||
    s.includes('black clover') || s.includes('asta') || s.includes('berserk') ||
    s.includes('guts') || s.includes('persona') || s.includes('kingdom hearts') ||
    s.includes('sonic') || s.includes('shadow') || s.includes('tails') || s.includes('amy rose') ||
    s.includes('vinland saga') || s.includes('hellsing') || s.includes('alucard') ||
    s.includes('cowboy bebop') || s.includes('apothecary') || s.includes('maomao') || s.includes('mao mao') ||
    s.includes('resident evil') || s.includes('leon') || s.includes('ada wong') || s.includes('wesker') || s.includes('claire redfield') || s.includes('chris redfield') ||
    s.includes('elden ring') || s.includes('roblox') || s.includes('dandy') ||
    s.includes('pixel art') || s.includes('lofi') || s.includes('ghibli') || s.includes('totoro') ||
    s.includes('re zero') || s.includes('hollow knight')
  ) return 'Anime & Gaming';
  if (s.includes('f1') || s.includes('formula') || s.includes('lando norris') || s.includes('antonelli') || s.includes('jdm') || s.includes('skyline') || s.includes('supra')) return 'Racing & Motorsport';
  if (s.includes('knicks') || s.includes('timberwolves') || s.includes('vikings') || s.includes('ravens') || s.includes('bears') || s.includes('bills')) return 'Sports & NFL';
  if (s.includes('acotar') || s.includes('silver flames') || s.includes('powerless') || s.includes('crescent city') || s.includes('cruel prince') || s.includes('throne of glass') || s.includes('percy jackson') || s.includes('pride and prejudice') || s.includes('fireheart')) return 'Fantasy & Books';
  if (s.includes('military') || s.includes('fighter jet') || s.includes('navy') || s.includes('warship') || s.includes('battleship')) return 'Tactical & Military';
  if (s.includes('banksy') || s.includes('frida kahlo') || s.includes('yoshitomo nara') || s.includes('aya takano') || s.includes('betty boop') || s.includes('elvis') || s.includes('michael jackson') || s.includes('juice wrld') || s.includes('walkman') || s.includes('kodak') || s.includes('vaporwave') || s.includes('hamilton') || s.includes('pirate') || s.includes('jack sparrow')) return 'Street Art & Pop';
  return 'Collector Studio';
}

function cleanClause(clause) {
  return clause
    .replace(/\bsnoppy\}?/gi, 'Snoopy')
    .replace(/\bchristamas\b/gi, 'Christmas')
    .replace(/\bcarton\s*dog\b/gi, 'Cartoon Dog')
    .replace(/\bcartoondog\b/gi, 'Cartoon Dog')
    .replace(/\b(cover\s+)?(fits|for)\s+(iphone|samsung|pixel|google)[\w\s,&+\-\/]*/gi, '')
    .replace(/\b(iphone|samsung|galaxy|google\s*pixel|pixel)\s*[\w\s,&+\-\/]*/gi, '')
    .replace(/\b(tough\s+phone\s+case|soft\s+gel\s+tpu\s+cover|protective\s+tpu\s+gel\s+cover|protective\s+tpu\s+gel|tpu\s+gel\s+cover|gel\s+tpu\s+cover|tpu\s+phone\s+case|tpu\s+cover|gel\s+cover|magsafe\s+cover|snap\s+cover|protective\s+phone\s+cases?|protective\s+cases?|phone\s+cases?|phone\s+cover|protective\s+cover|slim\s+gel\s+cover|ultra-thin|lightweight)\b/gi, '')
    .replace(/\b(s24|s23|s22|s21|a25|a15|a54|a53|a52|a34|a33|a32|a14|a13|4g|5g|models)\b/gi, '')
    .replace(/\b(xxl|extended|gaming|custom)\s+(mouse\s*pad|desk\s*mat|mouse\s*mat)\b/gi, '')
    .replace(/\b(mouse\s*pad|mousepad|desk\s*mat|mouse\s*mat|fleece\s*throw|flannel\s*throw|woven\s*blanket|blanket)\b/gi, '')
    .replace(/\b(gamer\s*gift|fan\s*gift|lover\s*gift|gift\s*idea|gift|desk\s*decor|room\s*decor|gaming\s*decor|gaming\s*setup|office\s*setup|desk\s*accessory|workspace\s*decor)\b/gi, '')
    .replace(/\bfor\s+(anime|gaming|office|military|motorsport|comic|fantasy|book|music|racing|sim|kids|adults|men|women|gamers|fans)[\w\s,&-]*/gi, '')
    .replace(/\b(inspired|themed|styled)\b/gi, '')
    .replace(/[–—|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function rewriteTitle(rawTitle, type, sku, seenTitles) {
  const decoded = decodeHtml(rawTitle);
  // Keep S-* titles tidy if they aren't Mouse Pad spam, or clean them gently too
  const parts = decoded.split(/[,–—|]/).map((s) => s.trim()).filter(Boolean);
  const cleanedParts = [];
  const seenWords = new Set();

  for (const part of parts) {
    const c = cleanClause(part);
    if (!c || c.length < 3) continue;
    const norm = c.toLowerCase();
    // Skip if almost all words are already in cleanedParts
    const words = norm.split(/\s+/).filter((w) => w.length > 2);
    const novel = words.filter((w) => !seenWords.has(w));
    if (novel.length === 0) continue;
    words.forEach((w) => seenWords.add(w));
    cleanedParts.push(c);
    if (cleanedParts.length >= 2 || cleanedParts.join(' ').length >= 40) break;
  }

  let base = cleanedParts.join(' — ');
  if (!base || base.length < 4) {
    base = cleanClause(decoded).slice(0, 52) || decoded.slice(0, 52);
  }
  if (base.length > 56) {
    base = base.slice(0, 56).replace(/\s+\S*$/, '').trim();
  }

  const suffix = type === 'Phone Case' ? 'Phone Case' : (type === 'Blanket' ? 'Blanket' : 'Desk Mat');
  let finalTitle = base.toLowerCase().endsWith(suffix.toLowerCase()) ? base : `${base} ${suffix}`;

  if (seenTitles.has(finalTitle.toLowerCase())) {
    // Try adding a 3rd distinguishing clause or edition tag
    const extra = parts.slice(2).map(cleanClause).find((x) => x.length >= 4 && !finalTitle.toLowerCase().includes(x.toLowerCase()));
    if (extra) {
      finalTitle = `${base} (${extra.slice(0, 22).trim()}) ${suffix}`;
    }
    let counter = 2;
    const candidateBase = finalTitle;
    while (seenTitles.has(finalTitle.toLowerCase())) {
      finalTitle = `${candidateBase} — Edition ${counter}`;
      counter++;
    }
  }
  seenTitles.add(finalTitle.toLowerCase());
  return finalTitle;
}

function rewriteDescription(rawDesc, cleanTitle, type) {
  const clean = decodeHtml(rawDesc)
    .replace(/EU representative:[\s\S]*/i, '')
    .replace(/PRODUCT INFORMATION[\s\S]*/i, '')
    .replace(/Superior Protection with[\s\S]*/i, '')
    .replace(/Durable Design with[\s\S]*/i, '')
    .replace(/Discover ultimate protection with our Soft Silicone Case[\s\S]*?(?=\n\n|$)/i, '')
    .replace(/Key Features:[\s\S]*/i, '')
    .replace(/Compatible Models:[\s\S]*/i, '')
    .replace(/SHIPPING\s*📦[\s\S]*/i, '')
    .replace(/The design artwork in this listing[\s\S]*/i, '')
    .replace(/For more interesting product designs[\s\S]*/i, '')
    .replace(/#[A-Za-z0-9_]+[\s\S]*/i, '')
    .replace(/💻\s*Digital Download Available[\s\S]*/i, '')
    .replace(/🎁[\s\S]*/i, '')
    .replace(/🧸[\s\S]*/i, '')
    .replace(/💝[\s\S]*/i, '')
    .replace(/🎨[\s\S]*/i, '')
    .replace(/🌍[\s\S]*/i, '')
    .replace(/⚡\s*Make It Yours![\s\S]*/i, '')
    .replace(/🌸\s*Make It Personal![\s\S]*/i, '')
    .replace(/🖤\s*Make It Personal![\s\S]*/i, '')
    .replace(/🌿\s*Make It Yours![\s\S]*/i, '')
    .replace(/✨\s*Make It Personal![\s\S]*/i, '')
    .replace(/Available Sizes:[\s\S]*/i, '')
    .replace(/Tags[\s\S]*/i, '')
    .replace(/\*\*Features:\*\*[\s\S]*/i, '')
    .replace(/Features?:[\s\S]*/i, '')
    .replace(/Feature list:[\s\S]*/i, '')
    .replace(/Product features:[\s\S]*/i, '')
    .replace(/(?:^|\n|\.\s+)Perfect for[\s\S]*?(?=\n\n|$)/gi, '.')
    .replace(/[•\-]\s*Smooth premium cloth[\s\S]*/i, '')
    .replace(/Smooth premium cloth surface[\s\S]*/i, '')
    .replace(/\*\*/g, '')
    .replace(/\s+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const paras = clean.split(/\n\n+/).map((p) => p.replace(/\n+/g, ' ').trim()).filter((p) => p.length > 25);
  let lead = paras.find((p) => !/^Protect Your Phone in Style/i.test(p) && !/^Discover ultimate protection/i.test(p)) || `${cleanTitle} showcases vivid collector artwork on a slim, impact-ready shell.`;
  lead = lead
    .replace(/\bSnoppy\b/g, 'Snoopy')
    .replace(/\bCarton Dog\b/gi, 'Cartoon Dog')
    .replace(/\bChristamas\b/gi, 'Christmas')
    .replace(/,\s*(making it|this design is|which makes it)\s*$/i, '.')
    .replace(/\.\.+/g, '.')
    .trim();
  if (!/[.!?]$/.test(lead) && lead.includes('. ')) {
    lead = lead.slice(0, lead.lastIndexOf('.') + 1).trim();
  }
  if (lead.length > 320) {
    lead = lead.slice(0, 317).replace(/\s+\S*$/, '') + '...';
  }

  const studioNote =
    type === 'Desk Mat'
      ? 'Finished with a micro-woven smooth cloth surface for precise tracking, a non-slip natural rubber base, and anti-fray stitched edges.'
      : type === 'Blanket'
      ? 'Crafted with ultra-soft, fade-resistant fibers for rich color depth and everyday comfort.'
      : 'Engineered with impact-resistant protection, precision-cut ports, and fade-resistant HD artwork for iPhone and Samsung Galaxy.';

  return `${lead} ${studioNote}`.trim();
}

function extractDetails(desc, type) {
  const clean = decodeHtml(desc).replace(/EU representative:[\s\S]*/i, '').trim();

  const careMatch = clean.match(/Care instructions[:\s*]*([\s\S]*?)(?=\n\n|$)/i);
  const rawCare = careMatch ? careMatch[1].replace(/\*\*/g, '').replace(/\n+/g, ' ').trim() : '';
  const care = rawCare.length >= 15
    ? rawCare
    : (type === 'Blanket'
      ? 'Machine wash cold (max 30°C / 90°F) on gentle cycle with mild detergent. Non-chlorine bleach as needed. Tumble dry low.'
      : type === 'Desk Mat'
      ? 'Spot clean gently with mild soap and cold water using a soft cloth. Air dry flat; do not machine wash or tumble dry.'
      : 'Clean with a soft damp cotton or microfiber cloth (add a drop of dish soap if needed).');

  const featMatch = clean.match(/(?:Product features|DESIGN DETAILS|PRODUCT DETAILS)[:\s*]*([\s\S]*?)(?=\n\n|\*\*CARE|Care instructions|$)/i);
  const rawSpecs = featMatch ? featMatch[1].replace(/\*\*/g, '').replace(/\n+/g, ' · ').trim().slice(0, 420) : '';
  const specs = rawSpecs.length >= 15
    ? rawSpecs
    : (type === 'Blanket'
      ? 'Ultra-soft fade-resistant textile with rich color depth. Available in Velveteen, Sherpa, and Woven sizes.'
      : type === 'Desk Mat'
      ? '3mm cushioned thickness · Smooth micro-woven cloth top · Anti-slip natural rubber base · Reinforced stitched edges · Fade-resistant HD print.'
      : '3D full-wrap UV-protected print with dual-layer polycarbonate shell and shock-absorbing TPU silicone liner. Wireless charging compatible.');

  const materials = type === 'Blanket'
    ? '100% heavyweight woven cotton jacquard or ultra-plush fleece fibers.'
    : type === 'Desk Mat'
    ? 'High-density micro-woven polyester cloth surface bonded to an eco-friendly natural rubber base.'
    : '100% rigid polycarbonate outer shell with shock-absorbing TPU silicone inner liner (RoHS, REACH & Intertek certified).';

  const shipping = 'Produced to order within 2–4 business days. Tracked worldwide shipping arrives in 5–9 business days.';

  return { specs, materials, shipping, care };
}

function detectPersonalization(title, desc) {
  const t = title.toLowerCase();
  const d = desc.toLowerCase();
  if (d.includes('does not require personalization') || d.includes('is not personalized')) {
    return { enabled: false, fields: [] };
  }
  if (t.includes('music plaque') || t.includes('music player')) {
    return {
      enabled: true,
      fields: [
        { label: 'Song & Artist Name', type: 'text' },
        { label: 'Upload Album Cover Photo', type: 'file' }
      ]
    };
  }
  if (
    t.includes('personalized') ||
    t.includes('custom') ||
    d.includes('add a name') ||
    d.includes('personalization box')
  ) {
    const fields = [];
    if (t.includes('photo') || t.includes('polaroid') || t.includes('pet') || t.includes('picture')) {
      fields.push({ label: 'Upload Your Photo', type: 'file' });
    }
    fields.push({ label: 'Custom Name', type: 'text' });
    return { enabled: true, fields };
  }
  return { enabled: false, fields: [] };
}

const recipes = [];
const seenSkus = new Set();
const seenTitles = new Set();
let nextId = 5001;

for (const csvPath of csvFiles) {
  const raw = fs.readFileSync(csvPath, 'utf8');
  const rows = parseCsv(raw);
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length < 8) continue;
    const sku = decodeHtml(r[0]);
    // Support both S-* (SKU at col 0) and D-* (SKU at col 5)
    let actualSku = sku;
    let rawTitle = decodeHtml(r[1]);
    let rawDesc = decodeHtml(r[2]);
    let tags = decodeHtml(r[5]);
    let images = [r[7], r[8], r[9], r[10], r[11]].map((x) => String(x || '').trim()).filter(Boolean);

    let designs = [];
    if (/^D-\d+$/i.test(decodeHtml(r[5]))) {
      // Desk mat CSV column layout: Product Title,Description,Quantity,Tags,Materials,SKU,Image 1..5
      rawTitle = decodeHtml(r[0]);
      rawDesc = decodeHtml(r[1]);
      tags = decodeHtml(r[3]);
      actualSku = decodeHtml(r[5]);
      images = [r[6], r[7], r[8], r[9], r[10]].map((x) => String(x || '').trim()).filter(Boolean);
    } else if (csvPath.endsWith('import-phone-cases.csv')) {
      // Phone case CSV layout: Product Title,Description,Price,Quantity,Tags,Materials,SKU,Image 1..5
      rawTitle = decodeHtml(r[0]);
      rawDesc = decodeHtml(r[1]);
      tags = decodeHtml(r[4]);
      actualSku = decodeHtml(r[6]) || `PHON-X${i}`;
      images = [r[7], r[8], r[9], r[10], r[11]].map((x) => String(x || '').trim()).filter(Boolean);
    } else if (csvPath.endsWith('import-multidesign-cases.csv')) {
      // Multi-design Phone case CSV layout: Product Title,Description,Tags,Materials,SKU,Image 1..14
      rawTitle = decodeHtml(r[0]);
      rawDesc = decodeHtml(r[1]);
      tags = decodeHtml(r[2]);
      actualSku = decodeHtml(r[4]) || `PHON-M${i}`;
      images = r.slice(5, 19).map((x) => String(x || '').trim()).filter((u) => u && !u.includes('5864417946_m62s.jpg'));
      designs = images.map((imgUrl, idx) => ({ label: `Design ${idx + 1}`, image: imgUrl }));
    }

    images = images.filter((u) => !u.includes('5864417946_m62s.jpg'));
    if (!rawTitle || !images.length || seenSkus.has(actualSku)) continue;
    seenSkus.add(actualSku);

    const type = detectCategory(rawTitle, rawDesc);
    const vendor = detectVendor(rawTitle, tags);
    const title = rewriteTitle(rawTitle, type, actualSku, seenTitles);
    const description = rewriteDescription(rawDesc, title, type);
    const details = extractDetails(rawDesc, type);
    const personalization = detectPersonalization(rawTitle, rawDesc);
    const handle = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 56) + '-' + actualSku.toLowerCase().replace(/[^a-z0-9]+/g, '');

    let price = 38;
    let compare_at_price = 46;
    let variantPrices = {};
    if (type === 'Blanket') {
      price = 32.68;
      compare_at_price = 44;
      variantPrices = {
        'Velveteen Blanket / 30 x 40 in': '32.68',
        'Velveteen Blanket / 50 x 60 in': '52.10',
        'Velveteen Blanket / 60 x 80 in': '66.96',
        'Sherpa Blanket / 30 x 40 in': '51.66',
        'Sherpa Blanket / 50 x 60 in': '60.10',
        'Sherpa Blanket / 60 x 80 in': '76.09',
        'Woven Blanket / 37 x 52 in': '68.10',
        'Woven Blanket / 50 x 60 in': '92.10',
        'Woven Blanket / 60 x 80 in': '120.68'
      };
    } else if (type === 'Desk Mat') {
      price = 14.96;
      compare_at_price = 22;
      variantPrices = {
        '9" x 8"': '14.96',
        '12" x 18"': '22.95',
        '12" x 22"': '25.95',
        '16" x 32"': '30.95'
      };
    }

    recipes.push({
      id: nextId++,
      handle,
      sku: actualSku,
      title,
      vendor,
      type,
      price,
      compare_at_price,
      image: images[0],
      images,
      description,
      specifications: details.specs,
      materials: details.materials,
      shipping: details.shipping,
      care: details.care,
      disabledOptions: [],
      variantPrices,
      designs,
      personalization
    });
  }
}

fs.writeFileSync(outPath, JSON.stringify(recipes, null, 2));
const counts = recipes.reduce((acc, p) => { acc[p.type] = (acc[p.type] || 0) + 1; return acc; }, {});
console.log(`Imported ${recipes.length} products into ${outPath}`, counts);
