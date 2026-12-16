const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, createCipheriv } = require('node:crypto');
const mysql = require('mysql2/promise');

const TABLES = ['users','announcements','appointments','medical_records','audit_logs','schema_migrations'];
const CORE = ['users','announcements','appointments','medical_records'];
const MAX_BYTES = 128 * 1024 * 1024;
function sourceOptions(env = process.env) {
  const host = (env.LEGACY_MYSQL_HOST || '').trim().toLowerCase();
  const user = env.LEGACY_MYSQL_USER || '';
  const database = env.LEGACY_MYSQL_DATABASE || '';
  const port = Number(env.LEGACY_MYSQL_PORT || 3306);
  const local = ['localhost','127.0.0.1','::1'].includes(host);
  if (!host || (!local && /[:/\s]/.test(host)) || !user || !database || env.LEGACY_MYSQL_PASSWORD === undefined || !Number.isInteger(port) || port < 1 || port > 65535) throw Error('Set explicit LEGACY_MYSQL source connection settings.');
  if (!local && env.LEGACY_MYSQL_SSL !== 'true') throw Error('Remote source MySQL requires verified TLS.');
  if (local && !['true','false'].includes(env.LEGACY_MYSQL_SSL)) throw Error('Explicitly choose LEGACY_MYSQL_SSL for the local source.');
  return {
    host, port, user, password: env.LEGACY_MYSQL_PASSWORD, database,
    ...(env.LEGACY_MYSQL_SSL === 'true' ? { ssl: { rejectUnauthorized: true, minVersion: 'TLSv1.2', ...(env.LEGACY_MYSQL_SSL_CA ? { ca: env.LEGACY_MYSQL_SSL_CA.replace(/\\n/g, '\n') } : {}) } } : {}),
    dateStrings: true, supportBigNumbers: true, bigNumberStrings: true,
    multipleStatements: false, connectTimeout: 10000,
  };
}
function keyFrom(encoded) {
  const key = Buffer.from(encoded || '', 'base64');
  if (key.length !== 32 || key.toString('base64') !== encoded) throw Error('Set a canonical 32-byte base64 BACKUP_ENCRYPTION_KEY.');
  return key;
}
function encode(payload, key) {
  const plaintext = Buffer.from(JSON.stringify(payload));
  if (plaintext.length > MAX_BYTES) throw Error('Use a planned streaming migration for large data sets.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from('mixmed-encrypted-backup-v2'));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return JSON.stringify({ format: 'mixmed-encrypted-backup-v2', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') });
}
async function exportSnapshot(connection, env = process.env) {
  const key = keyFrom(env.BACKUP_ENCRYPTION_KEY);
  const [metadata] = await connection.query("SELECT TABLE_NAME AS table_name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'");
  const present = new Set(metadata.map(row => row.table_name));
  if (!CORE.every(table => present.has(table))) throw Error('Source clinic tables are incomplete.');
  await connection.query('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
  await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
  const data = {}, schema = {};
  try {
    for (const table of TABLES) {
      if (!present.has(table)) continue;
      [data[table]] = await connection.query(`SELECT * FROM \`${table}\``);
      const [ddl] = await connection.query(`SHOW CREATE TABLE \`${table}\``);
      schema[table] = ddl[0]['Create Table'];
    }
    const [timezone] = await connection.query('SELECT @@session.time_zone AS session_timezone, @@system_time_zone AS system_timezone');
    await connection.commit();
    const serialized = encode({ format: 'mixmed-logical-v2', createdAt: new Date().toISOString(), sourceTimezone: env.LEGACY_SOURCE_TIMEZONE || null, mysqlTimezone: timezone[0], schema, data }, key);
    const output = env.BACKUP_OUTPUT || path.join(process.cwd(), 'backups', `mixmed-legacy-${Date.now()}.enc`);
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, serialized, { flag: 'wx', mode: 0o600 });
    console.log('Encrypted legacy snapshot written. Source records were not modified. Keep the key separate and record the source timezone before PostgreSQL import.');
  } catch (error) { await connection.rollback(); throw error; }
}
async function main() {
  // Validate key before even connecting to the source.
  keyFrom(process.env.BACKUP_ENCRYPTION_KEY);
  const connection = await mysql.createConnection(sourceOptions());
  try { await exportSnapshot(connection); }
  finally { await connection.end(); }
}
module.exports = { sourceOptions, keyFrom, encode, exportSnapshot };
if (require.main === module) main().catch(() => { console.error('Legacy export failed. Check the source settings, read-only privileges, backup path and encryption key. No credentials or patient data are printed.'); process.exitCode = 1; });
