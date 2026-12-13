// Search service: Fastify REST (GET /search, OpenAPI at /docs) and gRPC Search.Query on one Elasticsearch query.
import { Client } from '@elastic/elasticsearch';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import client from 'prom-client';
import { env, INDEX } from '../../common/src/config.js';
import { httpServer, registry } from '../../common/src/http.js';
import { log } from '../../common/src/log.js';
import { bindGrpc, grpcServer } from './grpc.js';
import { buildQuery, toResult, type SearchParams } from './query.js';

const searches = new client.Counter({ name: 'search_queries_total', help: 'Search queries by API', labelNames: ['api'], registers: [registry] });
const es = new Client({ node: env.esUrl });

async function search(p: SearchParams) {
  const res = await es.search({ index: INDEX, ...buildQuery(p) } as never);
  return toResult(res);
}

const app = httpServer(async () => ({ elasticsearch: (await es.cluster.health()).status }));
await app.register(swagger, {
  openapi: { info: { title: 'Product search API', version: '1.0.0', description: 'Full text product search with synonyms, popularity boosting and facets' } },
});
await app.register(swaggerUi, { routePrefix: '/docs' });

const hit = {
  type: 'object',
  properties: { id: { type: 'string' }, title: { type: 'string' }, brand: { type: 'string' }, category: { type: 'string' }, price: { type: 'number' }, popularity: { type: 'number' }, score: { type: 'number' } },
};
const buckets = { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, count: { type: 'integer' } } } };

app.get<{ Querystring: { q?: string; category?: string; size?: number } }>('/search', {
  schema: {
    summary: 'Search products',
    querystring: { type: 'object', properties: { q: { type: 'string' }, category: { type: 'string' }, size: { type: 'integer', default: 10, minimum: 1, maximum: 50 } } },
    response: {
      200: {
        type: 'object',
        properties: {
          total: { type: 'integer' }, took_ms: { type: 'integer' }, hits: { type: 'array', items: hit },
          facets: { type: 'object', properties: { category: buckets, brand: buckets } },
        },
      },
    },
  },
}, async (req) => {
  searches.labels('rest').inc();
  return search({ q: req.query.q ?? '', category: req.query.category, size: req.query.size });
});

const grpcPort = Number(process.env.GRPC_PORT ?? 50051);
const grpc = grpcServer(async (p) => { searches.labels('grpc').inc(); return search(p); });
await bindGrpc(grpc, grpcPort);
await app.listen({ host: '0.0.0.0', port: Number(process.env.PORT ?? 8080) });
log.info({ grpcPort }, 'gRPC Search.Query listening');
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, async () => {
  grpc.forceShutdown(); await app.close(); process.exit(0);
});
