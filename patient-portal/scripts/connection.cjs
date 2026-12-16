const { Client, types } = require('pg');
const { pgOptions } = require('../lib/postgres-config.ts');

// Preserve dates and timezone-qualified timestamps exactly in logical backups.
for (const oid of [1082, 1114, 1184]) types.setTypeParser(oid, value => value);

async function connectOperation(env = process.env) {
  const connectionString = env.DATABASE_MIGRATION_URL;
  if (!connectionString) throw Error('Set DATABASE_MIGRATION_URL to a direct or session-pooler PostgreSQL connection.');
  const url = new URL(connectionString);
  if (url.port === '6543') throw Error('Operational commands require a direct or session connection, not the transaction pooler.');
  const client = new Client(pgOptions({ ...env, DATABASE_URL: connectionString }));
  await client.connect();
  try {
    await client.query("SET TIME ZONE 'UTC'");
    await client.query('SET search_path TO clinic, public');
  } catch (error) { await client.end(); throw error; }
  return client;
}
module.exports = { connectOperation };
