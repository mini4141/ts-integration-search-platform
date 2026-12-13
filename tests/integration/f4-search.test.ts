// F4: a synonym query returns the expected top hit with facet counts, over REST-shaped results and gRPC.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { StartedTestContainer } from 'testcontainers';
import { startElasticsearch } from './containers.js';

let es: StartedTestContainer, esUrl = '';
beforeAll(async () => { const e = await startElasticsearch(); es = e.c; esUrl = e.url; });
afterAll(async () => { await es.stop(); });

describe('F4 search', () => {
  it('matches television for "tv", boosts the popular one and returns category facets', async () => {
    const { Client } = await import('@elastic/elasticsearch');
    const { ensureIndex } = await import('../../indexer/src/products-index.js');
    const { buildQuery, toResult } = await import('../../search/src/query.js');
    const client = new Client({ node: esUrl });
    await ensureIndex(client, 'products-f4');
    const doc = (id: string, title: string, category: string, popularity: number) =>
      ({ id, partner: 'p', run_id: 'r', title, brand: title.split(' ')[0], description: '', category, price: 100, rating: 4.5, reviews: 100, popularity });
    const docs = [doc('p:1', 'Aurora OLED Television 65 inch', 'tv', 95), doc('p:2', 'Lumen Slim Television', 'tv', 30),
      doc('p:3', 'Kestrel TV Stand', 'furniture', 50), doc('p:4', 'Vela Wireless Earbuds', 'audio', 90)];
    await client.bulk({ refresh: true, operations: docs.flatMap((d) => [{ index: { _index: 'products-f4', _id: d.id } }, d]) });

    const res = toResult(await client.search({ index: 'products-f4', ...buildQuery({ q: 'tv' }) } as never));
    expect(res.hits[0].id).toBe('p:1');
    expect(res.hits.map((h) => h.id)).not.toContain('p:4');
    expect(res.facets.category).toEqual(expect.arrayContaining([{ key: 'tv', count: 2 }, { key: 'furniture', count: 1 }]));

    const filtered = toResult(await client.search({ index: 'products-f4', ...buildQuery({ q: 'tv', category: 'furniture' }) } as never));
    expect(filtered.hits.map((h) => h.id)).toEqual(['p:3']);

    const { grpcServer, bindGrpc, loadSearchService } = await import('../../search/src/grpc.js');
    const grpc = await import('@grpc/grpc-js');
    const server = grpcServer(async (p) => toResult(await client.search({ index: 'products-f4', ...buildQuery(p) } as never)));
    const port = await bindGrpc(server, 0);
    const Search = loadSearchService();
    const stub = new Search(`localhost:${port}`, grpc.credentials.createInsecure());
    const reply = await new Promise<{ hits: { id: string }[]; category_facets: unknown[] }>((ok, fail) =>
      stub.Query({ q: 'television', size: 2 }, (err: Error | null, r: never) => (err ? fail(err) : ok(r))));
    expect(reply.hits[0].id).toBe('p:1');
    expect(reply.category_facets.length).toBeGreaterThan(0);
    server.forceShutdown();
  });
});
