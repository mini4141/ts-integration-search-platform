// gRPC client for proof and smoke tests: node dist/search/src/grpc-client.js <host:port> <q> [category]
import * as grpc from '@grpc/grpc-js';
import { loadSearchService } from './grpc.js';

const [target = 'localhost:50051', q = 'tv', category = ''] = process.argv.slice(2);
const Search = loadSearchService();
const stub = new Search(target, grpc.credentials.createInsecure());
stub.Query({ q, category, size: 3 }, (err: Error | null, res: unknown) => {
  if (err) { console.error(err); process.exit(1); }
  console.log(JSON.stringify(res, null, 2));
  process.exit(0);
});
