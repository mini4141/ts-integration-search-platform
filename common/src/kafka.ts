import { Kafka, logLevel, type Admin } from 'kafkajs';
import { env, TOPIC_ENRICHED, TOPIC_RAW } from './config.js';

export function kafka(clientId: string, brokers = env.kafkaBrokers): Kafka {
  return new Kafka({ clientId, brokers, logLevel: logLevel.WARN, retry: { retries: 10 } });
}

export async function ensureTopics(admin: Admin): Promise<void> {
  const existing = new Set(await admin.listTopics());
  const missing = [TOPIC_RAW, TOPIC_ENRICHED].filter((t) => !existing.has(t));
  if (missing.length) {
    await admin.createTopics({ topics: missing.map((topic) => ({ topic, numPartitions: 3, replicationFactor: 1 })), waitForLeaders: true });
  }
}

export interface Lag { group: string; topic: string; lag: number }

// Consumer group lag = latest offset - committed offset, summed over partitions.
// A partition with no commit yet counts from the low watermark.
export function computeLag(
  ends: { partition: number; high: string; low: string }[],
  committed: { partition: number; offset: string }[],
): number {
  const byPartition = new Map(committed.map((c) => [c.partition, Number(c.offset)]));
  return ends.reduce((sum, e) => {
    const c = byPartition.get(e.partition) ?? -1;
    const from = c < 0 ? Number(e.low) : c;
    return sum + Math.max(0, Number(e.high) - from);
  }, 0);
}

export async function groupLag(admin: Admin, group: string, topic: string): Promise<Lag> {
  const [ends, offsets] = await Promise.all([admin.fetchTopicOffsets(topic), admin.fetchOffsets({ groupId: group, topics: [topic] })]);
  const committed = offsets.find((o) => o.topic === topic)?.partitions ?? [];
  return { group, topic, lag: computeLag(ends, committed) };
}

export const PIPELINE_GROUPS: [string, string][] = [['enricher', TOPIC_RAW], ['indexer', TOPIC_ENRICHED]];
