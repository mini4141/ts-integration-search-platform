import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { resolve } from 'node:path';
import type { SearchParams, SearchResult } from './query.js';

export const PROTO = process.env.PROTO_FILE ?? resolve(process.cwd(), 'proto/search.proto');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function loadSearchService(): any {
  const def = protoLoader.loadSync(PROTO, { keepCase: true, longs: Number, defaults: true });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (grpc.loadPackageDefinition(def) as any).search.Search;
}

export function grpcServer(search: (p: SearchParams) => Promise<SearchResult>): grpc.Server {
  const server = new grpc.Server();
  server.addService(loadSearchService().service, {
    Query: (call: grpc.ServerUnaryCall<{ q: string; category: string; size: number }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      const { q, category, size } = call.request;
      search({ q, category: category || undefined, size: size || 10 })
        .then((r) => cb(null, { total: r.total, took_ms: r.took_ms, hits: r.hits, category_facets: r.facets.category, brand_facets: r.facets.brand }))
        .catch((err) => cb({ code: grpc.status.INTERNAL, message: String(err) }));
    },
  });
  return server;
}

export function bindGrpc(server: grpc.Server, port: number): Promise<number> {
  return new Promise((ok, fail) => server.bindAsync(`0.0.0.0:${port}`, grpc.ServerCredentials.createInsecure(), (err, p) => (err ? fail(err) : ok(p))));
}
