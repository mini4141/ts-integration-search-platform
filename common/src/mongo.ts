import { MongoClient, type Db } from 'mongodb';
import { mongoUri } from './config.js';

export interface Run {
  _id: string;
  partner: string;
  status: 'running' | 'published' | 'complete' | 'failed';
  count: number;
  indexed: number;
  started_at: Date;
  published_at?: Date;
  completed_at?: Date;
  publish_ms?: number;
  duration_ms?: number;
  error?: string;
}

export interface Connector {
  _id: string; // partner id, e.g. partner-a
  partner: string;
  schedule: string;
  source: { bucket: string; key: string; format: 'jsonl' | 'csv' };
  mapping: Record<string, string>; // canonical field -> partner field
}

export async function connectMongo(uri?: string): Promise<{ client: MongoClient; db: Db }> {
  const client = new MongoClient(uri ?? (await mongoUri()), { serverSelectionTimeoutMS: 20000 });
  await client.connect();
  return { client, db: client.db() };
}

export const runs = (db: Db) => db.collection<Run>('runs');
export const connectors = (db: Db) => db.collection<Connector>('connectors');
