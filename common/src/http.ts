import Fastify, { LogController, type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import client from 'prom-client';
import { log } from './log.js';

export const registry = new client.Registry();
client.collectDefaultMetrics({ register: registry });

const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration by route and status',
  labelNames: ['route', 'method', 'code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [registry],
});

// Fastify with JSON logs, /healthz, /metrics and a request duration histogram.
export function httpServer(health: () => Promise<Record<string, unknown>> = async () => ({})): FastifyInstance {
  const app = Fastify({ loggerInstance: log as FastifyBaseLogger, logController: new LogController({ disableRequestLogging: true }) }) as unknown as FastifyInstance;
  app.addHook('onResponse', async (req, reply) => {
    const route = req.routeOptions.url ?? 'unknown';
    if (route === '/metrics' || route === '/healthz' || route === '/livez') return;
    httpDuration.labels(route, req.method, String(reply.statusCode)).observe(reply.elapsedTime / 1000);
  });
  // /livez: the process answers (liveness). /healthz: dependencies reachable too (readiness).
  app.get('/livez', { schema: { hide: true } }, async () => ({ status: 'ok' }));
  app.get('/healthz', { schema: { hide: true } }, async () => ({ status: 'ok', ...(await health()) }));
  app.get('/metrics', { schema: { hide: true } }, async (_req, reply) => {
    reply.header('content-type', registry.contentType);
    return registry.metrics();
  });
  return app;
}
