// Prints the server, the connector configs and the latest runs: node dist/connectors/src/show-runs.js [limit]
import { connectMongo, connectors, runs } from '../../common/src/mongo.js';

const limit = Number(process.argv[2] ?? 5);
const { client, db } = await connectMongo();
const hello = await db.admin().command({ hello: 1 });
const build: { version?: string } = await db.admin().command({ buildInfo: 1 }).catch(() => ({}));
const host = (hello.me ?? hello.primary ?? '').replace(/^[^.]+\./, '<cluster>.');
console.log(`# ${new Date().toISOString()} database "${db.databaseName}", server version ${build.version ?? '?'}, ` +
  `${hello.setName ? `replica set ${hello.setName}` : 'standalone'}${host ? `, host ${host}` : ''}`);
console.log(`\n# connectors (${await connectors(db).countDocuments()})`);
for (const c of await connectors(db).find().toArray()) {
  console.log(`${c._id.padEnd(10)} schedule=${c.schedule.padEnd(7)} source=s3://<feed-bucket>/${c.source.key} (${c.source.format}) mapping=${JSON.stringify(c.mapping)}`);
}
console.log(`\n# latest ${limit} runs of ${await runs(db).countDocuments()}`);
console.log('started_at                partner    status      count  indexed  publish_s  searchable_s');
for (const r of await runs(db).find().sort({ started_at: -1 }).limit(limit).toArray()) {
  console.log(`${r.started_at.toISOString().padEnd(25)} ${r.partner.padEnd(10)} ${r.status.padEnd(10)} ${String(r.count).padStart(6)} ${String(r.indexed).padStart(8)} ` +
    `${((r.publish_ms ?? 0) / 1000).toFixed(1).padStart(10)} ${r.duration_ms ? (r.duration_ms / 1000).toFixed(1).padStart(13) : '            -'}`);
}
await client.close();
