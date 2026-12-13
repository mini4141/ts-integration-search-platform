import { describe, expect, it } from 'vitest';
import { indexBody, readSynonyms } from './products-index.js';

describe('products index', () => {
  it('loads the synonym file into a search-time synonym graph', () => {
    const syn = readSynonyms();
    expect(syn).toContain('tv, television');
    const body = indexBody(syn);
    expect(body.settings.analysis.analyzer.product_search.filter).toContain('product_synonyms');
    expect(body.mappings.properties.title.search_analyzer).toBe('product_search');
  });
});
