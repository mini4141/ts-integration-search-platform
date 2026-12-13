// Indexer: feed.enriched -> Elasticsearch `products`, run progress in MongoDB.
import { Client } from '@elastic/elasticsearch';
import client from 'prom-client';
import { env, INDEX, TOPIC_ENRICHED } from '../../common/src/config.js';
import { httpServer, registry } from '../../common/src/http.js';
import { ensureTopics, kafka } from '../../common/src/kafka.js';
import { log } from '../../common/src/log.js';
import { waitFor } from '../../common/src/retry.js';
import { connectMongo } from '../../common/src/mongo.js';
import { indexBatch } from './indexer.js';
import { ensureIndex, type EnrichedProduct } from './products-index.js';

const indexed = new client.Counter({ name: 'indexer_indexed_records_total', help: 'Documents written to Elasticsearch', registers: [registry] });
const bulkSeconds = new client.Histogram({ name: 'indexer_bulk_duration_seconds', help: 'Bulk request duration', buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 5], registers: [registry] });

const es = new Client({ node: env.esUrl });
const { client: mongo, db } = await waitFor('mongodb', () => connectMongo());
await waitFor('elasticsearch', () => ensureIndex(es, INDEX));
const k = kafka('indexer');
const admin = k.admin();
await waitFor('kafka', async () => { await admin.connect(); await ensureTopics(admin); });
await admin.disconnect();

const consumer = k.consumer({ groupId: 'indexer', maxBytesPerPartition: 4 * 1024 * 1024 });
// A consumer crash that kafkajs will not retry ends the process, so the container restarts.
consumer.on(consumer.events.CRASH, ({ payload }) => {
  log.error({ err: payload.error }, 'consumer crashed');
  if (!payload.restart) process.exit(1);
});
await consumer.connect();
await consumer.subscribe({ topic: TOPIC_ENRICHED, fromBeginning: true });
await consumer.run({
  eachBatchAutoResolve: true,
  eachBatch: async ({ batch, heartbeat }) => {
    const docs = batch.messages.map((m) => JSON.parse(m.value!.toString()) as EnrichedProduct);
    for (let i = 0; i < docs.length; i += 1000) {
      const end = bulkSeconds.startTimer();
      indexed.inc(await indexBatch(es, db, INDEX, docs.slice(i, i + 1000)));
      end();
      await heartbeat();
    }
  },
});
log.info({ index: INDEX }, 'indexer consuming feed.enriched');

const app = httpServer();
await app.listen({ host: '0.0.0.0', port: Number(process.env.PORT ?? 8082) });
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, async () => {
  await consumer.disconnect(); await app.close(); await mongo.close(); process.exit(0);
});
