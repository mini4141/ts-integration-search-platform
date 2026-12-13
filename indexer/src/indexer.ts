import type { Client } from '@elastic/elasticsearch';
import type { Db } from 'mongodb';
import { runs } from '../../common/src/mongo.js';
import type { EnrichedProduct } from './products-index.js';

// Writes one batch to Elasticsearch and adds the counts to each run; a run whose indexed count
// reaches its published count is complete.
export async function indexBatch(es: Client, db: Db, index: string, docs: EnrichedProduct[]): Promise<number> {
  if (!docs.length) return 0;
  const operations = docs.flatMap((d) => [{ index: { _index: index, _id: d.id } }, d]);
  const res = await es.bulk({ operations, refresh: false });
  if (res.errors) {
    const first = res.items.find((i) => i.index?.error)?.index?.error;
    throw new Error(`bulk errors: ${JSON.stringify(first)}`);
  }
  const perRun = new Map<string, number>();
  for (const d of docs) perRun.set(d.run_id, (perRun.get(d.run_id) ?? 0) + 1);
  for (const [runId, n] of perRun) {
    await runs(db).updateOne({ _id: runId }, { $inc: { indexed: n } });
    const run = await runs(db).findOne({ _id: runId });
    if (run && run.status === 'published' && run.indexed >= run.count) {
      await es.indices.refresh({ index });
      await runs(db).updateOne({ _id: runId, status: 'published' }, {
        $set: { status: 'complete', completed_at: new Date(), duration_ms: Date.now() - run.started_at.getTime() },
      });
    }
  }
  return docs.length;
}
