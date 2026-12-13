// Upload a feed file to the feed bucket: node dist/connectors/src/upload-feed.js <file> <key>
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { readFileSync } from 'node:fs';
import { env } from '../../common/src/config.js';
import { s3Client } from './source.js';

const [file, key] = process.argv.slice(2);
const body = readFileSync(file);
await s3Client().send(new PutObjectCommand({ Bucket: env.feedBucket, Key: key, Body: body }));
console.log(`uploaded ${file} (${body.length} bytes) to s3://${env.feedBucket}/${key}`);
