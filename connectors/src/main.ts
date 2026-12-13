// Connectors service: connector configs and run history (MongoDB), runs that read a partner feed from S3
// and publish to Kafka, consumer lag for the pipeline, and a mock pager that Alertmanager calls.
import client from 'prom-client';
import { env } from '../../common/src/config.js';
import { httpServer, registry } from '../../common/src/http.js';
import { ensureTopics, groupLag, kafka, PIPELINE_GROUPS, type Lag } from '../../common/src/kafka.js';
import { log } from '../../common/src/log.js';
import { waitFor } from '../../common/src/retry.js';
import { connectMongo, connectors, runs, type Connector } from '../../common/src/mongo.js';
import { s3Client } from './source.js';
import { initPartnerMetrics, startRun } from './run.js';

const { client: mongo, db } = await waitFor('mongodb', () => connectMongo());
await connectors(db).createIndex({ partner: 1 });
await runs(db).createIndex({ started_at: -1 });
const k = kafka('connectors');
const admin = k.admin();
await waitFor('kafka', async () => { await admin.connect(); await ensureTopics(admin); });
const producer = k.producer({ allowAutoTopicCreation: false });
await producer.connect();
const s3 = s3Client();
for (const c of await connectors(db).find().toArray()) initPartnerMetrics(c.partner);

let lastLag: Lag[] = [];
new client.Gauge({
  name: 'kafka_consumergroup_lag',
  help: 'Messages not yet consumed by a pipeline consumer group',
  labelNames: ['group', 'topic'],
  registers: [registry],
  async collect() {
    lastLag = await Promise.all(PIPELINE_GROUPS.map(([g, t]) => groupLag(admin, g, t)));
    for (const l of lastLag) this.labels(l.group, l.topic).set(l.lag);
  },
});
const pages: unknown[] = [];
const pagesTotal = new client.Counter({ name: 'oncall_pages_total', help: 'Alert notifications received by the mock pager', labelNames: ['status'], registers: [registry] });

const app = httpServer(async () => ({ mongo: (await db.command({ ping: 1 })).ok === 1 }));

app.get('/connectors', async () => connectors(db).find().toArray());

app.put<{ Params: { partner: string }; Body: Omit<Connector, '_id' | 'partner'> }>('/connectors/:partner', async (req) => {
  const { partner } = req.params;
  const doc = { partner, schedule: req.body.schedule ?? 'manual', source: { ...req.body.source, bucket: req.body.source.bucket || env.feedBucket }, mapping: req.body.mapping };
  await connectors(db).updateOne({ _id: partner }, { $set: doc }, { upsert: true });
  initPartnerMetrics(partner);
  return { _id: partner, ...doc };
});

app.post<{ Params: { partner: string } }>('/connectors/:partner/runs', async (req, reply) => {
  const { run } = await startRun({ db, producer, s3 }, req.params.partner);
  reply.code(202);
  return run;
});

app.get<{ Querystring: { limit?: string } }>('/runs', async (req) =>
  runs(db).find().sort({ started_at: -1 }).limit(Number(req.query.limit ?? 20)).toArray());

app.get<{ Params: { id: string } }>('/runs/:id', async (req, reply) => {
  const run = await runs(db).findOne({ _id: req.params.id });
  if (!run) return reply.code(404).send({ error: 'not found' });
  return run;
});

app.get('/lag', async () => Promise.all(PIPELINE_GROUPS.map(([g, t]) => groupLag(admin, g, t))));

// Alertmanager webhook receiver standing in for a paging service.
app.post<{ Body: { status: string; alerts: { labels: Record<string, string>; annotations: Record<string, string> }[] } }>('/oncall/page', async (req) => {
  const page = { received_at: new Date().toISOString(), status: req.body.status, alerts: req.body.alerts.map((a) => ({ alertname: a.labels.alertname, severity: a.labels.severity, summary: a.annotations.summary, runbook: a.annotations.runbook })) };
  pages.push(page);
  pagesTotal.labels(req.body.status).inc();
  log.warn({ page }, 'PAGE');
  return { ok: true };
});
app.get('/oncall/pages', async () => pages);

const port = Number(process.env.PORT ?? 8081);
await app.listen({ host: '0.0.0.0', port });
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, async () => {
  await app.close(); await producer.disconnect(); await admin.disconnect(); await mongo.close(); process.exit(0);
});
