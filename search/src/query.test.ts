import { describe, expect, it } from 'vitest';
import { buildQuery, toResult } from './query.js';

describe('buildQuery', () => {
  it('boosts by popularity and filters the category after the facets', () => {
    const q = buildQuery({ q: 'tv', category: 'tv', size: 3 });
    expect(q.size).toBe(3);
    expect(q.query.function_score.functions[0].field_value_factor.field).toBe('popularity');
    expect(q.post_filter).toEqual({ term: { category: 'tv' } });
    expect(Object.keys(q.aggs)).toEqual(['category', 'brand']);
  });
});

describe('toResult', () => {
  it('shapes hits and facet buckets', () => {
    const r = toResult({
      took: 3, hits: { total: { value: 1 }, hits: [{ _id: 'a:1', _score: 1.23456, _source: { title: 'T', brand: 'B', category: 'tv', price: 1, popularity: 2 } }] },
      aggregations: { category: { buckets: [{ key: 'tv', doc_count: 1 }] }, brand: { buckets: [] } },
    });
    expect(r).toMatchObject({ total: 1, took_ms: 3, hits: [{ id: 'a:1', score: 1.235 }], facets: { category: [{ key: 'tv', count: 1 }] } });
  });
});
