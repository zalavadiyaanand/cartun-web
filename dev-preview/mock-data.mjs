// Mock Shopify Storefront Data for TOONPOP Local Preview

const IPHONE_MODELS = [
  'iPhone 18 Pro', 'iPhone 18 Pro Max',
  'iPhone 17', 'iPhone 17e', 'iPhone 17 Air', 'iPhone 17 Pro', 'iPhone 17 Pro Max',
  'iPhone 16', 'iPhone 16 Plus', 'iPhone 16 Pro', 'iPhone 16 Pro Max',
  'iPhone 15', 'iPhone 15 Plus', 'iPhone 15 Pro', 'iPhone 15 Pro Max',
  'iPhone 14', 'iPhone 14 Plus', 'iPhone 14 Pro', 'iPhone 14 Pro Max',
  'iPhone 13', 'iPhone 13 Mini', 'iPhone 13 Pro', 'iPhone 13 Pro Max',
  'iPhone 12', 'iPhone 12 Mini', 'iPhone 12 Pro', 'iPhone 12 Pro Max',
  'iPhone 11', 'iPhone 11 Pro', 'iPhone 11 Pro Max'
];

const SAMSUNG_MODELS = [
  'Samsung Galaxy S26', 'Galaxy S26 Plus', 'Galaxy S26 Ultra'
];

const ALL_PHONE_MODELS = [...IPHONE_MODELS, ...SAMSUNG_MODELS];
const CASE_TYPES = ['Tough Cases', 'MagSafe Cases'];

export function buildPhoneOptions() {
  return [
    { name: 'Phone Model', values: ALL_PHONE_MODELS },
    { name: 'Case Type', values: CASE_TYPES },
    { name: 'Finish', values: ['Glossy', 'Matte'] }
  ];
}

export function buildPhoneVariants(baseId, price, compareAt = null) {
  const list = [];
  let seq = 1;
  for (const model of ALL_PHONE_MODELS) {
    const finishes = SAMSUNG_MODELS.includes(model) ? ['Glossy'] : ['Glossy', 'Matte'];
    for (const caseType of CASE_TYPES) {
      const prefix = caseType.startsWith('MagSafe') ? 'MS' : 'TP';
      const modelSlug = model.replace(/\s+/g, '-');
      for (const finish of finishes) {
        list.push({
          id: Number(`${baseId}${String(seq++).padStart(3, '0')}`),
          sku: `${prefix}-${modelSlug}-${finish.toUpperCase()}`,
          title: `${model} / ${caseType} / ${finish}`,
          options: [model, caseType, finish],
          price,
          compare_at_price: compareAt,
          available: true
        });
      }
    }
  }
  return list;
}

export const PRODUCTS = [
  // === SNOOPY / PEANUTS ===
  {
    id: 1001,
    handle: 'snoopy-sunday-strip-desk-mat',
    title: 'Snoopy Sunday Strip Studio Desk Mat',
    vendor: 'Snoopy / Peanuts',
    type: 'Desk Mat',
    price: 4400,
    compare_at_price: 5400,
    available: true,
    featured_image: '/real-images/snoopy-desk-mat-1.jpg',
    images: ['/real-images/snoopy-desk-mat-1.jpg', '/real-images/snoopy-desk-mat-2.jpg'],
    description: 'Collector edition Peanuts extended desk mat featuring archival Sunday-strip panel artwork on a warm cream micro-woven surface with 4mm anti-slip rubber base.',
    options: [
      { name: 'Size', values: ['9" x 8"', '12" x 18"', '12" x 22"', '16" x 32"'] },
      { name: 'Colorway', values: ['Cream & Ink', 'Vintage Yellow'] }
    ],
    variants: [
      { id: 10011, sku: '9" x 8" DM', title: '9" x 8" / Cream & Ink', options: ['9" x 8"', 'Cream & Ink'], price: 1496, compare_at_price: 3000, available: true },
      { id: 10012, sku: '12" x 18" DM', title: '12" x 18" / Cream & Ink', options: ['12" x 18"', 'Cream & Ink'], price: 2295, compare_at_price: 4200, available: true },
      { id: 10013, sku: '12" x 22" DM', title: '12" x 22" / Cream & Ink', options: ['12" x 22"', 'Cream & Ink'], price: 2595, compare_at_price: 5000, available: true },
      { id: 10014, sku: '16" x 32" DM', title: '16" x 32" / Cream & Ink', options: ['16" x 32"', 'Cream & Ink'], price: 3095, compare_at_price: 6200, available: true },
      { id: 10015, sku: '9" x 8" DM-YLW', title: '9" x 8" / Vintage Yellow', options: ['9" x 8"', 'Vintage Yellow'], price: 1496, compare_at_price: null, available: true },
      { id: 10016, sku: '12" x 18" DM-YLW', title: '12" x 18" / Vintage Yellow', options: ['12" x 18"', 'Vintage Yellow'], price: 2295, compare_at_price: null, available: true },
      { id: 10017, sku: '12" x 22" DM-YLW', title: '12" x 22" / Vintage Yellow', options: ['12" x 22"', 'Vintage Yellow'], price: 2595, compare_at_price: null, available: true },
      { id: 10018, sku: '16" x 32" DM-YLW', title: '16" x 32" / Vintage Yellow', options: ['16" x 32"', 'Vintage Yellow'], price: 3095, compare_at_price: null, available: true }
    ]
  },
  {
    id: 1002,
    handle: 'snoopy-joe-cool-phone-case',
    title: 'Snoopy Joe Cool Matte Phone Case',
    vendor: 'Snoopy / Peanuts',
    type: 'Phone Case',
    price: 3800,
    compare_at_price: null,
    available: true,
    featured_image: '/real-images/snoopy-phone-case-1.jpg',
    images: ['/real-images/snoopy-phone-case-1.jpg', '/real-images/snoopy-phone-case-2.jpg'],
    description: 'Dual-layer impact-resistant polycarbonate case featuring Joe Cool minimal monochrome artwork on matte cream.',
    options: buildPhoneOptions(),
    variants: buildPhoneVariants(1002, 3800, null)
  },
  {
    id: 1003,
    handle: 'snoopy-doghouse-jacquard-blanket',
    title: 'Snoopy Red Doghouse Woven Blanket',
    vendor: 'Snoopy / Peanuts',
    type: 'Blanket',
    price: 3268,
    compare_at_price: null,
    available: true,
    featured_image: '/real-images/snoopy-blanket-3.jpg',
    images: ['/real-images/snoopy-blanket-3.jpg', '/real-images/snoopy-blanket-2.jpg'],
    description: 'Available in Velveteen, Sherpa, and 100% Cotton Woven Jacquard across all studio sizes.',
    options: [
      { name: 'Blanket Type', values: ['Velveteen Blanket', 'Sherpa Blanket', 'Woven Blanket'] },
      { name: 'Size', values: ['30 x 40 in', '37 x 52 in', '50 x 60 in', '60 x 80 in'] }
    ],
    variants: [
      { id: 10031, sku: 'Blank-V-30 x 40 in', title: 'Velveteen Blanket / 30 x 40 in', options: ['Velveteen Blanket', '30 x 40 in'], price: 3268, compare_at_price: null, available: true },
      { id: 10032, sku: 'Blank-V-50 x 60 in', title: 'Velveteen Blanket / 50 x 60 in', options: ['Velveteen Blanket', '50 x 60 in'], price: 5210, compare_at_price: null, available: true },
      { id: 10033, sku: 'Blank-V-60 x 80 in', title: 'Velveteen Blanket / 60 x 80 in', options: ['Velveteen Blanket', '60 x 80 in'], price: 6696, compare_at_price: null, available: true },
      { id: 10034, sku: 'Blank-S-30 x 40 in', title: 'Sherpa Blanket / 30 x 40 in', options: ['Sherpa Blanket', '30 x 40 in'], price: 5166, compare_at_price: null, available: true },
      { id: 10035, sku: 'Blank-S-50 x 60 in', title: 'Sherpa Blanket / 50 x 60 in', options: ['Sherpa Blanket', '50 x 60 in'], price: 6010, compare_at_price: null, available: true },
      { id: 10036, sku: 'Blank-S-60 x 80 in', title: 'Sherpa Blanket / 60 x 80 in', options: ['Sherpa Blanket', '60 x 80 in'], price: 7609, compare_at_price: null, available: true },
      { id: 10037, sku: 'Blank-W-37 x 52 in', title: 'Woven Blanket / 37 x 52 in', options: ['Woven Blanket', '37 x 52 in'], price: 6810, compare_at_price: null, available: true },
      { id: 10038, sku: 'Blank-W-50 x 60 in', title: 'Woven Blanket / 50 x 60 in', options: ['Woven Blanket', '50 x 60 in'], price: 9210, compare_at_price: null, available: true },
      { id: 10039, sku: 'Blank-W-60 x 80 in', title: 'Woven Blanket / 60 x 80 in', options: ['Woven Blanket', '60 x 80 in'], price: 12068, compare_at_price: null, available: true }
    ]
  },
  {
    id: 1004,
    handle: 'peanuts-woodstock-desk-mat',
    title: 'Peanuts Woodstock Sketch Desk Mat',
    vendor: 'Snoopy / Peanuts',
    type: 'Desk Mat',
    price: 4400,
    compare_at_price: null,
    available: true,
    featured_image: '/real-images/snoopy-desk-mat-3.jpg',
    images: ['/real-images/snoopy-desk-mat-3.jpg', '/real-images/snoopy-desk-mat-2.jpg'],
    description: 'Soft yellow archival print desk mat with precision stitched edges.',
    options: [{ name: 'Size', values: ['9" x 8"', '12" x 18"', '12" x 22"', '16" x 32"'] }],
    variants: [
      { id: 10041, sku: '9" x 8" DM', title: '9" x 8"', options: ['9" x 8"'], price: 1496, compare_at_price: null, available: true },
      { id: 10042, sku: '12" x 18" DM', title: '12" x 18"', options: ['12" x 18"'], price: 2295, compare_at_price: null, available: true },
      { id: 10043, sku: '12" x 22" DM', title: '12" x 22"', options: ['12" x 22"'], price: 2595, compare_at_price: null, available: true },
      { id: 10044, sku: '16" x 32" DM', title: '16" x 32"', options: ['16" x 32"'], price: 3095, compare_at_price: null, available: true }
    ]
  },

  // === POKÉMON ===
  {
    id: 2001,
    handle: 'pokemon-electric-comic-desk-mat',
    title: 'Pokémon Electric Comic Desk Mat',
    vendor: 'Pokémon',
    type: 'Desk Mat',
    price: 4600,
    compare_at_price: null,
    available: true,
    featured_image: '/real-images/pokemon-desk-mat-1.jpg',
    images: ['/real-images/pokemon-desk-mat-1.jpg', '/real-images/pokemon-desk-mat-2.jpg'],
    description: 'High-contrast vibrant yellow and electric blue retro comic-book desk mat with 4mm stitched neoprene base.',
    options: [{ name: 'Size', values: ['9" x 8"', '12" x 18"', '12" x 22"', '16" x 32"'] }],
    variants: [
      { id: 20011, sku: '9" x 8" DM', title: '9" x 8"', options: ['9" x 8"'], price: 1496, compare_at_price: null, available: true },
      { id: 20012, sku: '12" x 18" DM', title: '12" x 18"', options: ['12" x 18"'], price: 2295, compare_at_price: null, available: true },
      { id: 20013, sku: '12" x 22" DM', title: '12" x 22"', options: ['12" x 22"'], price: 2595, compare_at_price: null, available: true },
      { id: 20014, sku: '16" x 32" DM', title: '16" x 32"', options: ['16" x 32"'], price: 3095, compare_at_price: null, available: true }
    ]
  },
  {
    id: 2002,
    handle: 'pokemon-kanto-grid-phone-case',
    title: 'Pokémon Kanto Retro Phone Case',
    vendor: 'Pokémon',
    type: 'Phone Case',
    price: 4000,
    compare_at_price: 4800,
    available: true,
    featured_image: '/real-images/pokemon-phone-case-1.jpg',
    images: ['/real-images/pokemon-phone-case-1.jpg', '/real-images/pokemon-phone-case-2.jpg'],
    description: 'Electric blue & yellow MagSafe-compatible protective case inspired by classic Kanto comic panels.',
    options: buildPhoneOptions(),
    variants: buildPhoneVariants(2002, 4000, 4800)
  },
  {
    id: 2003,
    handle: 'pokemon-pikachu-bolt-blanket',
    title: 'Pokémon Volt Jacquard Throw Blanket',
    vendor: 'Pokémon',
    type: 'Blanket',
    price: 3268,
    compare_at_price: null,
    available: true,
    featured_image: '/real-images/pokemon-desk-mat-3.jpg',
    images: ['/real-images/pokemon-desk-mat-3.jpg', '/real-images/pokemon-desk-mat-2.jpg'],
    description: 'Pokémon Volt edition available in Velveteen, Sherpa, and Woven Jacquard blankets.',
    options: [
      { name: 'Blanket Type', values: ['Velveteen Blanket', 'Sherpa Blanket', 'Woven Blanket'] },
      { name: 'Size', values: ['30 x 40 in', '37 x 52 in', '50 x 60 in', '60 x 80 in'] }
    ],
    variants: [
      { id: 20031, sku: 'Blank-V-30 x 40 in', title: 'Velveteen Blanket / 30 x 40 in', options: ['Velveteen Blanket', '30 x 40 in'], price: 3268, compare_at_price: null, available: true },
      { id: 20032, sku: 'Blank-V-50 x 60 in', title: 'Velveteen Blanket / 50 x 60 in', options: ['Velveteen Blanket', '50 x 60 in'], price: 5210, compare_at_price: null, available: true },
      { id: 20033, sku: 'Blank-V-60 x 80 in', title: 'Velveteen Blanket / 60 x 80 in', options: ['Velveteen Blanket', '60 x 80 in'], price: 6696, compare_at_price: null, available: true },
      { id: 20034, sku: 'Blank-S-30 x 40 in', title: 'Sherpa Blanket / 30 x 40 in', options: ['Sherpa Blanket', '30 x 40 in'], price: 5166, compare_at_price: null, available: true },
      { id: 20035, sku: 'Blank-S-50 x 60 in', title: 'Sherpa Blanket / 50 x 60 in', options: ['Sherpa Blanket', '50 x 60 in'], price: 6010, compare_at_price: null, available: true },
      { id: 20036, sku: 'Blank-S-60 x 80 in', title: 'Sherpa Blanket / 60 x 80 in', options: ['Sherpa Blanket', '60 x 80 in'], price: 7609, compare_at_price: null, available: true },
      { id: 20037, sku: 'Blank-W-37 x 52 in', title: 'Woven Blanket / 37 x 52 in', options: ['Woven Blanket', '37 x 52 in'], price: 6810, compare_at_price: null, available: true },
      { id: 20038, sku: 'Blank-W-50 x 60 in', title: 'Woven Blanket / 50 x 60 in', options: ['Woven Blanket', '50 x 60 in'], price: 9210, compare_at_price: null, available: true },
      { id: 20039, sku: 'Blank-W-60 x 80 in', title: 'Woven Blanket / 60 x 80 in', options: ['Woven Blanket', '60 x 80 in'], price: 12068, compare_at_price: null, available: true }
    ]
  },
  {
    id: 2004,
    handle: 'pokemon-pokedex-studio-desk-mat',
    title: 'Pokémon Pokédex Grid Desk Mat',
    vendor: 'Pokémon',
    type: 'Desk Mat',
    price: 4600,
    compare_at_price: null,
    available: true,
    featured_image: '/real-images/pokemon-desk-mat-3.jpg',
    images: ['/real-images/pokemon-desk-mat-3.jpg', '/real-images/pokemon-desk-mat-1.jpg'],
    description: 'Minimalist technical schematic desk mat for collectors.',
    options: [{ name: 'Size', values: ['9" x 8"', '12" x 18"', '12" x 22"', '16" x 32"'] }],
    variants: [
      { id: 20041, sku: '9" x 8" DM', title: '9" x 8"', options: ['9" x 8"'], price: 1496, compare_at_price: null, available: true },
      { id: 20042, sku: '12" x 18" DM', title: '12" x 18"', options: ['12" x 18"'], price: 2295, compare_at_price: null, available: true },
      { id: 20043, sku: '12" x 22" DM', title: '12" x 22"', options: ['12" x 22"'], price: 2595, compare_at_price: null, available: true },
      { id: 20044, sku: '16" x 32" DM', title: '16" x 32"', options: ['16" x 32"'], price: 3095, compare_at_price: null, available: true }
    ]
  },

  // === MICKEY MOUSE ===
  {
    id: 3001,
    handle: 'mickey-classic-cel-desk-mat',
    title: 'Mickey Mouse Classic Cel Desk Mat',
    vendor: 'Mickey Mouse',
    type: 'Desk Mat',
    price: 4500,
    compare_at_price: null,
    available: true,
    featured_image: '/real-images/mickey-desk-mat-1.jpg',
    images: ['/real-images/mickey-desk-mat-1.jpg', '/real-images/mickey-desk-mat-2.jpg'],
    description: 'Classic red, black, and cream vintage animation cel grid desk mat.',
    options: [{ name: 'Size', values: ['9" x 8"', '12" x 18"', '12" x 22"', '16" x 32"'] }],
    variants: [
      { id: 30011, sku: '9" x 8" DM', title: '9" x 8"', options: ['9" x 8"'], price: 1496, compare_at_price: null, available: true },
      { id: 30012, sku: '12" x 18" DM', title: '12" x 18"', options: ['12" x 18"'], price: 2295, compare_at_price: null, available: true },
      { id: 30013, sku: '12" x 22" DM', title: '12" x 22"', options: ['12" x 22"'], price: 2595, compare_at_price: null, available: true },
      { id: 30014, sku: '16" x 32" DM', title: '16" x 32"', options: ['16" x 32"'], price: 3095, compare_at_price: null, available: true }
    ]
  },
  {
    id: 3002,
    handle: 'mickey-vintage-red-phone-case',
    title: 'Mickey Mouse Vintage Red Phone Case',
    vendor: 'Mickey Mouse',
    type: 'Phone Case',
    price: 3800,
    compare_at_price: null,
    available: true,
    featured_image: '/real-images/mickey-phone-case-1.jpg',
    images: ['/real-images/mickey-phone-case-1.jpg', '/real-images/mickey-phone-case-2.jpg'],
    description: 'Precision-molded matte protective case in classic crimson red and cream.',
    options: buildPhoneOptions(),
    variants: buildPhoneVariants(3002, 3800, null)
  },
  {
    id: 3003,
    handle: 'mickey-heirloom-jacquard-blanket',
    title: 'Mickey Mouse Heirloom Jacquard Blanket',
    vendor: 'Mickey Mouse',
    type: 'Blanket',
    price: 3268,
    compare_at_price: 4400,
    available: true,
    featured_image: '/real-images/mickey-blanket-1.jpg',
    images: ['/real-images/mickey-blanket-1.jpg', '/real-images/mickey-blanket-2.jpg'],
    description: 'Classic red, black, and cream Mickey Mouse blanket in Velveteen, Sherpa, and Woven Jacquard.',
    options: [
      { name: 'Blanket Type', values: ['Velveteen Blanket', 'Sherpa Blanket', 'Woven Blanket'] },
      { name: 'Size', values: ['30 x 40 in', '37 x 52 in', '50 x 60 in', '60 x 80 in'] }
    ],
    variants: [
      { id: 30031, sku: 'Blank-V-30 x 40 in', title: 'Velveteen Blanket / 30 x 40 in', options: ['Velveteen Blanket', '30 x 40 in'], price: 3268, compare_at_price: 4400, available: true },
      { id: 30032, sku: 'Blank-V-50 x 60 in', title: 'Velveteen Blanket / 50 x 60 in', options: ['Velveteen Blanket', '50 x 60 in'], price: 5210, compare_at_price: 6500, available: true },
      { id: 30033, sku: 'Blank-V-60 x 80 in', title: 'Velveteen Blanket / 60 x 80 in', options: ['Velveteen Blanket', '60 x 80 in'], price: 6696, compare_at_price: 8200, available: true },
      { id: 30034, sku: 'Blank-S-30 x 40 in', title: 'Sherpa Blanket / 30 x 40 in', options: ['Sherpa Blanket', '30 x 40 in'], price: 5166, compare_at_price: 6400, available: true },
      { id: 30035, sku: 'Blank-S-50 x 60 in', title: 'Sherpa Blanket / 50 x 60 in', options: ['Sherpa Blanket', '50 x 60 in'], price: 6010, compare_at_price: 7500, available: true },
      { id: 30036, sku: 'Blank-S-60 x 80 in', title: 'Sherpa Blanket / 60 x 80 in', options: ['Sherpa Blanket', '60 x 80 in'], price: 7609, compare_at_price: 9200, available: true },
      { id: 30037, sku: 'Blank-W-37 x 52 in', title: 'Woven Blanket / 37 x 52 in', options: ['Woven Blanket', '37 x 52 in'], price: 6810, compare_at_price: 8200, available: true },
      { id: 30038, sku: 'Blank-W-50 x 60 in', title: 'Woven Blanket / 50 x 60 in', options: ['Woven Blanket', '50 x 60 in'], price: 9210, compare_at_price: 11000, available: true },
      { id: 30039, sku: 'Blank-W-60 x 80 in', title: 'Woven Blanket / 60 x 80 in', options: ['Woven Blanket', '60 x 80 in'], price: 12068, compare_at_price: 14000, available: true }
    ]
  },
  {
    id: 3004,
    handle: 'mickey-steamboat-ink-desk-mat',
    title: 'Mickey 1928 Ink Archive Desk Mat',
    vendor: 'Mickey Mouse',
    type: 'Desk Mat',
    price: 4500,
    compare_at_price: null,
    available: true,
    featured_image: '/real-images/mickey-desk-mat-2.jpg',
    images: ['/real-images/mickey-desk-mat-2.jpg', '/real-images/mickey-desk-mat-1.jpg'],
    description: 'Monochrome halftone 1928 animation tribute desk mat.',
    options: [{ name: 'Size', values: ['9" x 8"', '12" x 18"', '12" x 22"', '16" x 32"'] }],
    variants: [
      { id: 30041, sku: '9" x 8" DM', title: '9" x 8"', options: ['9" x 8"'], price: 1496, compare_at_price: null, available: true },
      { id: 30042, sku: '12" x 18" DM', title: '12" x 18"', options: ['12" x 18"'], price: 2295, compare_at_price: null, available: true },
      { id: 30043, sku: '12" x 22" DM', title: '12" x 22"', options: ['12" x 22"'], price: 2595, compare_at_price: null, available: true },
      { id: 30044, sku: '16" x 32" DM', title: '16" x 32"', options: ['16" x 32"'], price: 3095, compare_at_price: null, available: true }
    ]
  }
];

export const COLLECTIONS = {
  all: {
    handle: 'all',
    title: 'All Character Editions',
    description: 'Explore collector edition Snoopy, Pokémon, and Mickey Mouse desk mats, phone cases, and blankets.',
    products: PRODUCTS
  },
  snoopy: {
    handle: 'snoopy',
    title: 'Snoopy / Peanuts Collection',
    description: 'Vintage comic-strip poise in cream, soft yellow, black, and red.',
    products: PRODUCTS.filter((p) => p.vendor.includes('Snoopy'))
  },
  pokemon: {
    handle: 'pokemon',
    title: 'Pokémon Collection',
    description: 'Vibrant yellow and electric blue retro comic-book aesthetics.',
    products: PRODUCTS.filter((p) => p.vendor.includes('Pokémon'))
  },
  'mickey-mouse': {
    handle: 'mickey-mouse',
    title: 'Mickey Mouse Collection',
    description: 'Classic red, black, and cream vintage animation heritage.',
    products: PRODUCTS.filter((p) => p.vendor.includes('Mickey'))
  },
  'desk-mats': {
    handle: 'desk-mats',
    title: 'Desk Mats',
    description: '4mm stitched-edge neoprene studio desk mats printed to order.',
    products: PRODUCTS.filter((p) => p.type === 'Desk Mat')
  },
  'phone-cases': {
    handle: 'phone-cases',
    title: 'Phone Cases',
    description: 'Dual-layer protective cases for iPhone, Samsung Galaxy, and Google Pixel.',
    products: PRODUCTS.filter((p) => p.type === 'Phone Case')
  },
  blankets: {
    handle: 'blankets',
    title: 'Blankets',
    description: 'Heavyweight woven jacquard collector throws.',
    products: PRODUCTS.filter((p) => p.type === 'Blanket')
  },
  trending: {
    handle: 'trending',
    title: 'Trending Products',
    description: 'Most-saved and most-ordered character pieces this week.',
    products: [PRODUCTS[0], PRODUCTS[5], PRODUCTS[10], PRODUCTS[4]]
  },
  'best-sellers': {
    handle: 'best-sellers',
    title: 'Best Sellers',
    description: 'Collector favorites across Snoopy, Pokémon, and Mickey Mouse.',
    products: [PRODUCTS[2], PRODUCTS[4], PRODUCTS[8], PRODUCTS[1]]
  },
  'new-arrivals': {
    handle: 'new-arrivals',
    title: 'New Arrivals',
    description: 'Freshly released character editions.',
    products: [PRODUCTS[3], PRODUCTS[7], PRODUCTS[11], PRODUCTS[6]]
  }
};
