import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

export const TOPIC_RAW = 'feed.raw';
export const TOPIC_ENRICHED = 'feed.enriched';
export const INDEX = process.env.ES_INDEX ?? 'products';

export const env = {
  kafkaBrokers: (process.env.KAFKA_BROKERS ?? 'localhost:9092').split(','),
  esUrl: process.env.ELASTICSEARCH_URL ?? 'http://localhost:9200',
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://localhost:27017/tsis',
  mongoSecretId: process.env.MONGODB_SECRET_ID ?? '',
  s3Endpoint: process.env.S3_ENDPOINT ?? '',
  feedBucket: process.env.FEED_BUCKET ?? 'feeds',
  awsRegion: process.env.AWS_REGION ?? 'ap-southeast-2',
};

// The MongoDB URI comes from AWS Secrets Manager when MONGODB_SECRET_ID is set (EKS, IRSA credentials),
// otherwise from MONGODB_URI (Compose, kind, tests).
export async function mongoUri(): Promise<string> {
  if (!env.mongoSecretId) return env.mongoUri;
  const sm = new SecretsManagerClient({ region: env.awsRegion });
  const out = await sm.send(new GetSecretValueCommand({ SecretId: env.mongoSecretId }));
  if (!out.SecretString) throw new Error(`secret ${env.mongoSecretId} has no string value`);
  return out.SecretString;
}
