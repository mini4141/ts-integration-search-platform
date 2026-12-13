// Query building and response shaping, shared by REST and gRPC.
export interface SearchParams { q: string; category?: string; size?: number }
export interface Bucket { key: string; count: number }
export interface SearchResult {
  total: number;
  took_ms: number;
  hits: { id: string; title: string; brand: string; category: string; price: number; popularity: number; score: number }[];
  facets: { category: Bucket[]; brand: Bucket[] };
}

// Text relevance (title^3, brand^2, description) multiplied by the square of popularity/100.
// The category filter is a post_filter, so facet counts still show every category for the query.
export function buildQuery({ q, category, size = 10 }: SearchParams) {
  return {
    size: Math.min(Math.max(size, 1), 50),
    track_total_hits: true,
    query: {
      function_score: {
        query: q.trim()
          ? { multi_match: { query: q, fields: ['title^3', 'brand.text^2', 'description'], operator: 'and' as const } }
          : { match_all: {} },
        functions: [{ field_value_factor: { field: 'popularity', factor: 0.01, modifier: 'square' as const, missing: 1 } }],
        boost_mode: 'multiply' as const,
      },
    },
    ...(category ? { post_filter: { term: { category } } } : {}),
    aggs: {
      category: { terms: { field: 'category', size: 20 } },
      brand: { terms: { field: 'brand', size: 10 } },
    },
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function toResult(res: any): SearchResult {
  const buckets = (name: string): Bucket[] => (res.aggregations?.[name]?.buckets ?? []).map((b: { key: string; doc_count: number }) => ({ key: b.key, count: b.doc_count }));
  return {
    total: typeof res.hits.total === 'number' ? res.hits.total : res.hits.total.value,
    took_ms: res.took,
    hits: res.hits.hits.map((h: { _id: string; _score: number; _source: Record<string, unknown> }) => ({
      id: h._id,
      title: h._source.title as string,
      brand: h._source.brand as string,
      category: h._source.category as string,
      price: h._source.price as number,
      popularity: h._source.popularity as number,
      score: Math.round(h._score * 1000) / 1000,
    })),
    facets: { category: buckets('category'), brand: buckets('brand') },
  };
}
