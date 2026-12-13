import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import type { Producer } from 'kafkajs';
import type { S3Client } from '@aws-sdk/client-s3';
import client from 'prom-client';
import { TOPIC_RAW } from '../../common/src/config.js';
import { connectors, runs, type Run } from '../../common/src/mongo.js';
import { registry } from '../../common/src/http.js';
import { log } from '../../common/src/log.js';
import { applyMapping } from './mapping.js';
import { readFeed } from './source.js';

const published = new client.Counter({ name: 'connector_records_published_total', help: 'Records published to feed.raw', labelNames: ['partner'], registers: [registry] });
const runsTotal = new client.Counter({ name: 'connector_runs_total', help: 'Connector runs by result', labelNames: ['partner', 'status'], registers: [registry] });

const BATCH = 500;

// Series start at 0 when a connector is known, so increase() over a window counts its first run too.
export function initPartnerMetrics(partner: string): void {
  published.labels(partner).inc(0);
  for (const status of ['published', 'failed']) runsTotal.labels(partner, status).inc(0);
}

export interface Deps { db: Db; producer: Producer; s3: S3Client }

// Starts a run and returns it at once; publishing continues in the background.
export async function startRun(deps: Deps, partner: string): Promise<{ run: Run; done: Promise<Run> }> {
  const cfg = await connectors(deps.db).findOne({ _id: partner });
  if (!cfg) throw Object.assign(new Error(`no connector for ${partner}`), { statusCode: 404 });
  const run: Run = { _id: randomUUID(), partner, status: 'running', count: 0, indexed: 0, started_at: new Date() };
  await runs(deps.db).insertOne(run);
  log.info({ run: run._id, partner, source: cfg.source }, 'connector run started');

  const done = (async () => {
    let count = 0;
    let batch: { key: string; value: string }[] = [];
    const flush = async () => {
      if (!batch.length) return;
      await deps.producer.send({ topic: TOPIC_RAW, messages: batch });
      published.labels(partner).inc(batch.length);
      count += batch.length;
      batch = [];
    };
    try {
      for await (const record of readFeed(deps.s3, cfg.source.bucket, cfg.source.key, cfg.source.format)) {
        const p = applyMapping(record, cfg.mapping, partner, run._id);
        batch.push({ key: p.id, value: JSON.stringify(p) });
        if (batch.length >= BATCH) await flush();
      }
      await flush();
      const now = new Date();
      const publish_ms = now.getTime() - run.started_at.getTime();
      // The indexer may already have caught up while the last batch was in flight.
      await runs(deps.db).updateOne({ _id: run._id }, { $set: { count, publish_ms, published_at: now } });
      await runs(deps.db).updateOne({ _id: run._id, status: 'running' }, { $set: { status: 'published' } });
      const doneRun = await runs(deps.db).findOne({ _id: run._id });
      if (doneRun && doneRun.indexed >= count && doneRun.status !== 'complete') {
        await runs(deps.db).updateOne({ _id: run._id }, { $set: { status: 'complete', completed_at: new Date(), duration_ms: Date.now() - run.started_at.getTime() } });
      }
      runsTotal.labels(partner, 'published').inc();
      log.info({ run: run._id, partner, count, publish_ms }, 'connector run published');
    } catch (err) {
      runsTotal.labels(partner, 'failed').inc();
      log.error({ err, run: run._id }, 'connector run failed');
      await runs(deps.db).updateOne({ _id: run._id }, { $set: { status: 'failed', error: String(err), count } });
    }
    return (await runs(deps.db).findOne({ _id: run._id }))!;
  })();
  return { run, done };
}
