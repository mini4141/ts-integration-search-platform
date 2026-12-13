// Testcontainers helpers. Inside a container (scripts/test-all.sh) the Docker host is reached as
// TESTCONTAINERS_HOST_OVERRIDE; on a CI runner it is localhost.
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';

export const HOST = process.env.TESTCONTAINERS_HOST_OVERRIDE ?? 'localhost';
const LABELS = { project: 'ts-integration-search-platform' };

// Kafka advertises a fixed host port, so the broker address is known before it starts.
export async function startKafka(port = 39092): Promise<{ c: StartedTestContainer; brokers: string }> {
  const c = await new GenericContainer('apache/kafka:3.9.0')
    .withLabels(LABELS)
    .withExposedPorts({ container: 9092, host: port })
    .withEnvironment({
      KAFKA_NODE_ID: '1', KAFKA_PROCESS_ROLES: 'broker,controller',
      KAFKA_LISTENERS: 'PLAINTEXT://:9092,CONTROLLER://:9093',
      KAFKA_ADVERTISED_LISTENERS: `PLAINTEXT://${HOST}:${port}`,
      KAFKA_CONTROLLER_LISTENER_NAMES: 'CONTROLLER', KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: 'PLAINTEXT:PLAINTEXT,CONTROLLER:PLAINTEXT',
      KAFKA_CONTROLLER_QUORUM_VOTERS: '1@localhost:9093', KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: '1',
      KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR: '1', KAFKA_TRANSACTION_STATE_LOG_MIN_ISR: '1',
      KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS: '0', KAFKA_HEAP_OPTS: '-Xmx384m -Xms384m',
    })
    .withWaitStrategy(Wait.forLogMessage(/Kafka Server started/))
    .start();
  return { c, brokers: `${HOST}:${port}` };
}

export async function startElasticsearch(): Promise<{ c: StartedTestContainer; url: string }> {
  const c = await new GenericContainer('docker.elastic.co/elasticsearch/elasticsearch:8.19.8')
    .withLabels(LABELS)
    .withExposedPorts(9200)
    .withEnvironment({ 'discovery.type': 'single-node', 'xpack.security.enabled': 'false', ES_JAVA_OPTS: '-Xms512m -Xmx512m' })
    .withWaitStrategy(Wait.forHttp('/_cluster/health', 9200).forStatusCode(200))
    .withStartupTimeout(240_000)
    .start();
  return { c, url: `http://${c.getHost()}:${c.getMappedPort(9200)}` };
}

export async function startMongo(): Promise<{ c: StartedTestContainer; uri: string }> {
  const c = await new GenericContainer('mongo:7.0').withLabels(LABELS).withExposedPorts(27017)
    .withWaitStrategy(Wait.forLogMessage(/Waiting for connections/)).start();
  return { c, uri: `mongodb://${c.getHost()}:${c.getMappedPort(27017)}/tsis_test` };
}

export async function startS3(bucket: string): Promise<{ c: StartedTestContainer; url: string }> {
  const c = await new GenericContainer('adobe/s3mock:5.2.3').withLabels(LABELS).withExposedPorts(9090)
    .withEnvironment({ COM_ADOBE_TESTING_S3MOCK_STORE_INITIAL_BUCKETS: bucket })
    .withWaitStrategy(Wait.forHttp('/', 9090).forStatusCode(200)).start();
  return { c, url: `http://${c.getHost()}:${c.getMappedPort(9090)}` };
}
