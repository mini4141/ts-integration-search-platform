import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { parse } from 'csv-parse';
import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';
import { env } from '../../common/src/config.js';

// S3 locally means the s3mock container (path-style, any credentials); on EKS the SDK uses IRSA.
export function s3Client(): S3Client {
  return env.s3Endpoint
    ? new S3Client({ region: env.awsRegion, endpoint: env.s3Endpoint, forcePathStyle: true, credentials: { accessKeyId: 'local', secretAccessKey: 'local' } })
    : new S3Client({ region: env.awsRegion });
}

export async function* parseFeed(body: Readable, format: 'jsonl' | 'csv'): AsyncGenerator<Record<string, unknown>> {
  if (format === 'csv') {
    yield* body.pipe(parse({ columns: true, skip_empty_lines: true, trim: true }));
    return;
  }
  for await (const line of createInterface({ input: body, crlfDelay: Infinity })) {
    if (line.trim()) yield JSON.parse(line);
  }
}

export async function* readFeed(s3: S3Client, bucket: string, key: string, format: 'jsonl' | 'csv') {
  const obj = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  yield* parseFeed(obj.Body as Readable, format);
}
