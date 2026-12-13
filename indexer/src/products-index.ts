import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Client } from '@elastic/elasticsearch';

export interface EnrichedProduct {
  id: string;
  partner: string;
  run_id: string;
  title: string;
  brand: string;
  description: string;
  category: string;
  price: number;
  rating: number;
  reviews: number;
  popularity: number;
}

const SYNONYMS_FILE = process.env.SYNONYMS_FILE ?? resolve(process.cwd(), 'indexer/synonyms.txt');

export function readSynonyms(file = SYNONYMS_FILE): string[] {
  return readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
}

// Index-time analyzer: standard, lowercase, ascii folding. Search-time adds the synonym graph.
export function indexBody(synonyms: string[]) {
  return {
    settings: {
      number_of_shards: 1,
      number_of_replicas: 0,
      refresh_interval: '1s',
      analysis: {
        filter: { product_synonyms: { type: 'synonym_graph', synonyms, lenient: true } },
        analyzer: {
          product_index: { type: 'custom', tokenizer: 'standard', filter: ['lowercase', 'asciifolding'] },
          product_search: { type: 'custom', tokenizer: 'standard', filter: ['lowercase', 'asciifolding', 'product_synonyms'] },
        },
      },
    },
    mappings: {
      properties: {
        id: { type: 'keyword' },
        partner: { type: 'keyword' },
        run_id: { type: 'keyword' },
        title: { type: 'text', analyzer: 'product_index', search_analyzer: 'product_search' },
        brand: { type: 'keyword', fields: { text: { type: 'text', analyzer: 'product_index', search_analyzer: 'product_search' } } },
        description: { type: 'text', analyzer: 'product_index', search_analyzer: 'product_search' },
        category: { type: 'keyword' },
        price: { type: 'float' },
        rating: { type: 'float' },
        reviews: { type: 'integer' },
        popularity: { type: 'float' },
      },
    },
  } as const;
}

export async function ensureIndex(es: Client, index: string, synonyms = readSynonyms()): Promise<void> {
  if (await es.indices.exists({ index })) return;
  await es.indices.create({ index, ...indexBody(synonyms) } as never).catch((err) => {
    if (!String(err).includes('resource_already_exists_exception')) throw err;
  });
}
