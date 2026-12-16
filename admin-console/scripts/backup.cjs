const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, createCipheriv, createDecipheriv } = require('node:crypto');
const { connectOperation } = require('./connection.cjs');

// This whitelist is also the only source of identifiers used by restore SQL.
// Sessions, recovery codes and rate-limit buckets are intentionally excluded.
const TABLES = {
  users: ['id','email','full_name','password_hash','role','staff_title','can_manage_staff','birthdate','age','gender','phone','address','blood_type','allergies','last_seen_announcements_at','last_seen_appointments_at','last_seen_records_at','created_at','updated_at'],
  announcements: ['id','author_id','title','category','is_pinned','body','posted_date','created_at','updated_at'],
  appointments: ['id','patient_id','handled_by','appointment_date','appointment_time','department','reason','status','suggested_date','suggested_time','decline_reason','created_at','updated_at'],
  medical_records: ['id','patient_id','staff_id','appointment_id','diagnosis','clinical_notes','prescription','vitals_bp','vitals_temp','vitals_weight','attachment_name','attachment_mime','attachment_data','logged_at','updated_at'],
  audit_logs: ['id','actor_id','action','resource_type','resource_id','created_at'],
  schema_migrations: ['version','applied_at'],
};
const CORE_TABLES = ['users','announcements','appointments','medical_records'];
const MAX_BACKUP_BYTES = 128 * 1024 * 1024;
const quote = value => '"' + value.replaceAll('"', '""') + '"';

function encryptionKey(encoded) {
  const key = Buffer.from(encoded || '', 'base64');
  if (key.length !== 32 || key.toString('base64') !== encoded) throw Error('Configure a canonical 32-byte base64 BACKUP_ENCRYPTION_KEY.');
  return key;
}
function encode(payload, key) {
  const plaintext = Buffer.from(JSON.stringify(payload));
  if (plaintext.length > MAX_BACKUP_BYTES) throw Error('Use a provider snapshot for large databases.');
  const format = payload.format === 'mixmed-logical-v2' ? 'mixmed-encrypted-backup-v2' : 'mixmed-postgres-backup-v3';
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(format));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return JSON.stringify({ format, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') });
}
function decode(serialized, key) {
  const envelope = JSON.parse(serialized);
  if (!['mixmed-encrypted-backup-v2','mixmed-postgres-backup-v3'].includes(envelope.format)) throw Error('Unsupported backup format.');
  function bytes(value, length) {
    if (typeof value !== 'string') throw Error('Invalid encrypted backup.');
    const decoded = Buffer.from(value, 'base64');
    if (decoded.toString('base64') !== value || (length && decoded.length !== length)) throw Error('Invalid encrypted backup.');
    return decoded;
  }
  const iv = bytes(envelope.iv, 12), tag = bytes(envelope.tag, 16), ciphertext = bytes(envelope.ciphertext);
  if (!ciphertext.length || ciphertext.length > MAX_BACKUP_BYTES) throw Error('Unsupported backup size.');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(envelope.format));
  decipher.setAuthTag(tag);
  // Authenticate fully before parsing or connecting to the target.
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const payload = validatePayload(JSON.parse(plaintext.toString('utf8')));
  if ((payload.format === 'mixmed-logical-v2') !== (envelope.format === 'mixmed-encrypted-backup-v2')) throw Error('Backup format mismatch.');
  return payload;
}
function validatePayload(payload) {
  if (!payload || !['mixmed-logical-v2','mixmed-postgres-v3'].includes(payload.format) || !payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data)) throw Error('Invalid backup payload.');
  if (!CORE_TABLES.every(table => Array.isArray(payload.data[table]))) throw Error('Backup is missing required clinic tables.');
  for (const [table, rows] of Object.entries(payload.data)) {
    if (!Object.hasOwn(TABLES, table) || !Array.isArray(rows)) throw Error('Unknown backup table.');
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row) || !Object.keys(row).length) throw Error('Invalid backup row.');
      for (const [column, value] of Object.entries(row)) {
        if (!TABLES[table].includes(column) || (value !== null && !['string','number','boolean'].includes(typeof value)) || (typeof value === 'number' && !Number.isFinite(value))) throw Error('Invalid backup column or value.');
      }
    }
  }
  return payload;
}
async function restore(client, payload, options = {}) {
  validatePayload(payload);
  const legacy = payload.format === 'mixmed-logical-v2';
  if (legacy && !options.legacySourceTimezone) throw Error('Legacy MySQL import requires LEGACY_SOURCE_TIMEZONE.');
  await client.query('BEGIN');
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('mixmed_schema_migration'))");
    const { rows: existing } = await client.query("SELECT c.relname AS object_name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'clinic' UNION ALL SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'clinic' UNION ALL SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'clinic'");
    if (existing.length) throw Error('Restore requires an empty isolated clinic schema. Existing objects are never overwritten.');
    // Trusted current PostgreSQL DDL only; archived MySQL/SQL metadata is not executed.
    await client.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
    if (legacy) await client.query("SELECT set_config('TimeZone', $1, true)", [options.legacySourceTimezone]);
    for (const [table, allowed] of Object.entries(TABLES)) {
      for (const row of payload.data[table] || []) {
        const columns = allowed.filter(column => Object.hasOwn(row, column));
        const sql = `INSERT INTO clinic.${quote(table)} (${columns.map(quote).join(', ')}) VALUES (${columns.map((_, index) => '$' + (index + 1)).join(', ')})`;
        await client.query(sql, columns.map(column => row[column]));
      }
      if (allowed.includes('id')) {
        // IDs from MySQL are preserved; advance each identity before new app writes.
        await client.query(`SELECT setval(pg_get_serial_sequence($1, 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM clinic.${quote(table)}), 1), 1), EXISTS (SELECT 1 FROM clinic.${quote(table)}))`, ['clinic.' + table]);
      }
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}
async function main() {
  const command = process.argv[2] || 'backup';
  if (!['backup','restore'].includes(command)) throw Error('Use backup or restore.');
  const key = encryptionKey(process.env.BACKUP_ENCRYPTION_KEY);
  let payload;
  if (command === 'restore') {
    if (process.env.BACKUP_RESTORE_CONFIRM !== 'restore-empty-clinic-schema' || !process.env.BACKUP_INPUT || !process.env.DATABASE_MIGRATION_URL) throw Error('Explicit isolated target, BACKUP_INPUT and BACKUP_RESTORE_CONFIRM are required.');
    if (fs.statSync(process.env.BACKUP_INPUT).size > MAX_BACKUP_BYTES * 1.5) throw Error('Unsupported backup size.');
    payload = decode(fs.readFileSync(process.env.BACKUP_INPUT, 'utf8'), key);
    if (payload.format === 'mixmed-logical-v2' && !process.env.LEGACY_SOURCE_TIMEZONE) throw Error('Set LEGACY_SOURCE_TIMEZONE to the original MySQL session/server timezone before importing.');
  }
  const client = await connectOperation();
  try {
    if (command === 'restore') {
      await restore(client, payload, { legacySourceTimezone: process.env.LEGACY_SOURCE_TIMEZONE });
      console.log('Backup imported into the empty clinic schema. IDs preserved. Run migrations and validate records before changing application connections. Sessions and recovery codes were not restored.');
      return;
    }
    const { rows: tables } = await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'clinic' AND table_type = 'BASE TABLE'");
    const present = new Set(tables.map(row => row.table_name));
    if (!CORE_TABLES.every(table => present.has(table))) throw Error('Clinic schema is incomplete.');
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const data = {}, schema = {};
    for (const table of Object.keys(TABLES)) {
      if (!present.has(table)) continue;
      const rows = await client.query(`SELECT * FROM clinic.${quote(table)}`);
      data[table] = JSON.parse(JSON.stringify(rows.rows));
      const columns = await client.query("SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'clinic' AND table_name = $1 ORDER BY ordinal_position", [table]);
      schema[table] = columns.rows;
    }
    await client.query('COMMIT');
    const serialized = encode(validatePayload({ format: 'mixmed-postgres-v3', createdAt: new Date().toISOString(), schema, data }), key);
    const output = process.env.BACKUP_OUTPUT || path.join(process.cwd(), 'backups', `mixmed-${Date.now()}.enc`);
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, serialized, { flag: 'wx', mode: 0o600 });
    console.log('Encrypted PostgreSQL backup written. Keep its key separately and verify restoration into an isolated empty clinic schema.');
  } finally { await client.end(); }
}
module.exports = { encryptionKey, encode, decode, validatePayload, restore };
if (require.main === module) main().catch(() => { console.error('Backup/import failed. Check the key, direct/session PostgreSQL URL, empty target schema, source timezone and schema compatibility. No credentials or patient data are printed.'); process.exitCode = 1; });
