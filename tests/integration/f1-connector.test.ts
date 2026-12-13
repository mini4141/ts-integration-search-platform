// F1: a connector run reads a feed from S3 (s3mock), publishes to Kafka and stores the run in MongoDB.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { StartedTestContainer } from 'testcontainers';
import { startKafka, startMongo, startS3 } from './containers.js';

const started: StartedTestContainer[] = [];
let brokers = '', mongoUri = '';

beforeAll(async () => {
  const [k, m, s] = await Promise.all([startKafka(39092), startMongo(), startS3('feeds')]);
  started.push(k.c, m.c, s.c);
  brokers = k.brokers; mongoUri = m.uri;
  process.env.S3_ENDPOINT = s.url;
  process.env.FEED_BUCKET = 'feeds';
});
afterAll(async () => { await Promise.all(started.map((c) => c.stop())); });

describe('F1 connector run', () => {
  it('publishes every feed record and stores the run with a count and a duration', async () => {
    const { PutObjectCommand } = await import('@aws-sdk/client-s3');
    const { s3Client } = await import('../../connectors/src/source.js');
    const { products } = await import('../../connectors/src/gen-feed.js');
    const { startRun } = await import('../../connectors/src/run.js');
    const { connectMongo, connectors } = await import('../../common/src/mongo.js');
    const { kafka, ensureTopics } = await import('../../common/src/kafka.js');

    const s3 = s3Client();
    const lines = [...products(1000, 1)].map((p) => JSON.stringify({ sku: `T${p.i}`, name: p.name, brand: p.brand, price_cents: p.price })).join('\n');
    await s3.send(new PutObjectCommand({ Bucket: 'feeds', Key: 'test.jsonl', Body: lines }));

    const { client, db } = await connectMongo(mongoUri);
    await connectors(db).insertOne({ _id: 'partner-t', partner: 'partner-t', schedule: 'manual',
      source: { bucket: 'feeds', key: 'test.jsonl', format: 'jsonl' }, mapping: { sku: 'sku', title: 'name', brand: 'brand', price_cents: 'price_cents' } });
    const k = kafka('f1-test', [brokers]);
    const admin = k.admin(); await admin.connect(); await ensureTopics(admin);
    const producer = k.producer(); await producer.connect();

    const { done } = await startRun({ db, producer, s3 }, 'partner-t');
    const run = await done;
    expect(run.status).toBe('published');
    expect(run.count).toBe(1000);
    expect(run.publish_ms).toBeGreaterThan(0);
    const offsets = await admin.fetchTopicOffsets('feed.raw');
    expect(offsets.reduce((n, o) => n + Number(o.high), 0)).toBe(1000);

    await producer.disconnect(); await admin.disconnect(); await client.close();
  });
});
