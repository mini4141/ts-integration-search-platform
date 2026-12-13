// Deterministic demo feeds. partner-a: JSON lines with price in cents; partner-b: CSV with a price string.
//   node dist/connectors/src/gen-feed.js partner-a 20000 > feeds/partner-a.jsonl
//   node dist/connectors/src/gen-feed.js partner-b 5000  > feeds/partner-b.csv
// partner-a carries 10 "hero" products (A-HERO-01..10) that the relevance judgments point at.

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOUNS: Record<string, string[]> = {
  electronics_tv: ['OLED TV', 'LED Television', 'Smart TV', 'QLED Television', '4K TV'],
  computing: ['Laptop', 'Notebook', 'Ultrabook', 'Gaming Laptop', '2-in-1 Laptop'],
  sound: ['Wireless Headphones', 'Earbuds', 'Bluetooth Speaker', 'Gaming Headset', 'Soundbar'],
  shoes: ['Running Sneakers', 'Trainers', 'Hiking Boots', 'Canvas Sneakers', 'Sandals'],
  home: ['Sofa', 'Corner Couch', 'Armchair', 'Standing Desk', 'Bookshelf'],
  kitchen: ['Espresso Machine', 'Blender', 'Electric Kettle', 'Toaster', 'Air Fryer'],
  mobile: ['Smartphone', 'Phone Case', 'Wireless Charger', 'Phone Stand'],
  photo: ['Mirrorless Camera', 'Action Camera', 'Camera Lens', 'Tripod'],
};
const ADJ = ['Compact', 'Pro', 'Ultra', 'Classic', 'Slim', 'Premium', 'Everyday', 'Max', 'Lite', 'Plus'];
const BRANDS = ['Aurora', 'Nordvik', 'Kestrel', 'Lumen', 'Brisa', 'Orbit', 'Tamarind', 'Vela', 'Corsa', 'Halden', 'Pinecrest', 'Solace'];
const FEATURES = ['long battery life', 'a two year warranty', 'fast setup', 'recycled materials', 'a slim design', 'a quiet motor', 'voice control'];

export const HEROES = [
  { sku: 'A-HERO-01', name: 'Aurora OLED Television 65 inch', brand: 'Aurora', dept: 'electronics_tv', reviews: 95000, stars: 4.9 },
  { sku: 'A-HERO-02', name: 'Lumen QLED TV 55 inch', brand: 'Lumen', dept: 'electronics_tv', reviews: 61000, stars: 4.8 },
  { sku: 'A-HERO-03', name: 'Kestrel Ultrabook Laptop 14', brand: 'Kestrel', dept: 'computing', reviews: 72000, stars: 4.8 },
  { sku: 'A-HERO-04', name: 'Brisa Running Sneakers', brand: 'Brisa', dept: 'shoes', reviews: 88000, stars: 4.7 },
  { sku: 'A-HERO-05', name: 'Halden Corner Sofa', brand: 'Halden', dept: 'home', reviews: 54000, stars: 4.8 },
  { sku: 'A-HERO-06', name: 'Vela Wireless Earbuds', brand: 'Vela', dept: 'sound', reviews: 91000, stars: 4.8 },
  { sku: 'A-HERO-07', name: 'Corsa Espresso Machine', brand: 'Corsa', dept: 'kitchen', reviews: 66000, stars: 4.9 },
  { sku: 'A-HERO-08', name: 'Nordvik Noise Cancelling Headphones', brand: 'Nordvik', dept: 'sound', reviews: 83000, stars: 4.8 },
  { sku: 'A-HERO-09', name: 'Orbit Mirrorless Camera Body', brand: 'Orbit', dept: 'photo', reviews: 47000, stars: 4.9 },
  { sku: 'A-HERO-10', name: 'Pinecrest Air Fryer XL', brand: 'Pinecrest', dept: 'kitchen', reviews: 79000, stars: 4.7 },
];

export function* products(n: number, seed: number) {
  const r = rng(seed);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const depts = Object.keys(NOUNS);
  for (let i = 0; i < n; i++) {
    const dept = pick(depts);
    const noun = pick(NOUNS[dept]);
    const brand = pick(BRANDS);
    const adj = pick(ADJ);
    const size = dept === 'electronics_tv' ? ` ${pick([43, 50, 55, 65, 75])} inch` : '';
    yield {
      i, dept, brand,
      name: `${brand} ${adj} ${noun}${size}`,
      desc: `${adj} ${noun.toLowerCase()} by ${brand} with ${pick(FEATURES)}.`,
      price: Math.round((20 + r() * 1980) * 100),
      stars: Math.round((2.5 + r() * 2.5) * 10) / 10,
      reviews: Math.floor(-Math.log(1 - r()) * 400), // mostly small, a long tail up to a few thousand
    };
  }
}

function main() {
  const [partner, nArg] = process.argv.slice(2);
  const n = Number(nArg ?? 1000);
  const out = process.stdout;
  if (partner === 'partner-a') {
    const heroAt = new Map(HEROES.map((h, k) => [Math.floor(((k + 1) * n) / (HEROES.length + 1)), h]));
    for (const p of products(n - HEROES.length, 42)) {
      const h = heroAt.get(p.i);
      if (h) out.write(JSON.stringify({ sku: h.sku, name: h.name, brand: h.brand, desc: `${h.name} with ${FEATURES[0]}.`, price_cents: 49900, stars: h.stars, review_count: h.reviews, dept: h.dept }) + '\n');
      out.write(JSON.stringify({ sku: `A-${String(p.i).padStart(6, '0')}`, name: p.name, brand: p.brand, desc: p.desc, price_cents: p.price, stars: p.stars, review_count: p.reviews, dept: p.dept }) + '\n');
    }
  } else if (partner === 'partner-b') {
    out.write('product_id,title,maker,price,rating,reviews,category_hint\n');
    for (const p of products(n, 7)) {
      const price = (p.price / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' }).replace(/,/g, '');
      out.write(`B${p.i},${p.name},${p.brand.toUpperCase()},${price},${p.stars},${p.reviews},${p.dept}\n`);
    }
  } else {
    console.error('usage: gen-feed.js partner-a|partner-b <count>');
    process.exit(2);
  }
}

if (process.argv[1]?.endsWith('gen-feed.js')) main();
