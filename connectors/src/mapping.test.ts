import { describe, expect, it } from 'vitest';
import { applyMapping } from './mapping.js';
import { HEROES, products } from './gen-feed.js';

describe('applyMapping', () => {
  it('turns a partner record into the canonical raw record', () => {
    const raw = applyMapping({ product_id: 'B7', title: 'Orbit Tripod', maker: 'ORBIT', price: '$59.90' },
      { sku: 'product_id', title: 'title', brand: 'maker', price: 'price' }, 'partner-b', 'run-1');
    expect(raw).toEqual({ id: 'partner-b:B7', sku: 'B7', partner: 'partner-b', run_id: 'run-1', title: 'Orbit Tripod', brand: 'ORBIT', price: '$59.90' });
  });
});

describe('feed generator', () => {
  it('is deterministic and has ten judged hero products', () => {
    const a = [...products(5, 42)].map((p) => p.name);
    expect(a).toEqual([...products(5, 42)].map((p) => p.name));
    expect(HEROES).toHaveLength(10);
  });
});
