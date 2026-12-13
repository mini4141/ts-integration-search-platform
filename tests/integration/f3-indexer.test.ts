// F3: the indexer consumes feed.enriched, writes Elasticsearch and completes the run: index count = run count.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { StartedTestContainer } from 'testcontainers';
import { startElasticsearch, startKafka, startMongo } from './containers.js';

const started: StartedTestContainer[] = [];
let brokers = '', mongoUri = '', esUrl = '';

beforeAll(async () => {
  const [k, m, e] = await Promise.all([startKafka(39093), startMongo(), startElasticsearch()]);
  started.push(k.c, m.c, e.c);
  brokers = k.brokers; mongoUri = m.uri; esUrl = e.url;
});
afterAll(async () => { await Promise.all(started.map((c) => c.stop())); });

describe('F3 indexing', () => {
  it('indexes every enriched record of a run and marks the run complete', async () => {
    const { Client } = await import('@elastic/elasticsearch');
    const { connectMongo, runs } = await import('../../common/src/mongo.js');
    const { kafka, ensureTopics } = await import('../../common/src/kafka.js');
    const { ensureIndex } = await import('../../indexer/src/products-index.js');
    const { indexBatch } = await import('../../indexer/src/indexer.js');

    const es = new Client({ node: esUrl });
    const { client, db } = await connectMongo(mongoUri);
    await ensureIndex(es, 'products-f3');
    await runs(db).insertOne({ _id: 'run-f3', partner: 'p', status: 'published', count: 500, indexed: 0, started_at: new Date() });

    const k = kafka('f3-test', [brokers]);
    const admin = k.admin(); await admin.connect(); await ensureTopics(admin); await admin.disconnect();
    const producer = k.producer(); await producer.connect();
    const docs = Array.from({ length: 500 }, (_, i) => ({ id: `p:${i}`, partner: 'p', run_id: 'run-f3', title: `Item ${i}`, brand: 'Orbit',
      description: '', category: 'cameras', price: 10, rating: 4, reviews: 10, popularity: 40 }));
    await producer.send({ topic: 'feed.enriched', messages: docs.map((d) => ({ key: d.id, value: JSON.stringify(d) })) });
    await producer.disconnect();

    const consumer = k.consumer({ groupId: 'indexer-f3' });
    await consumer.connect();
    await consumer.subscribe({ topic: 'feed.enriched', fromBeginning: true });
    await consumer.run({ eachBatch: async ({ batch }) => {
      await indexBatch(es, db, 'products-f3', batch.messages.map((m) => JSON.parse(m.value!.toString())));
    } });
    for (let i = 0; i < 60 && (await runs(db).findOne({ _id: 'run-f3' }))?.status !== 'complete'; i++) await new Promise((r) => setTimeout(r, 1000));
    await consumer.disconnect();

    const run = await runs(db).findOne({ _id: 'run-f3' });
    expect(run?.status).toBe('complete');
    const { count } = await es.count({ index: 'products-f3', query: { term: { run_id: 'run-f3' } } });
    expect(count).toBe(run?.count);
    await client.close();
  });
});
