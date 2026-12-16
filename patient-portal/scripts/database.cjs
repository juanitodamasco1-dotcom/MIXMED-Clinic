const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, scryptSync, timingSafeEqual } = require('node:crypto');
const { connectOperation } = require('./connection.cjs');

function hash(password) {
  const salt = randomBytes(16).toString('hex');
  return `scrypt$${salt}$${scryptSync(password, salt, 64).toString('hex')}`;
}
function matches(password, stored) {
  try {
    const [algorithm, salt, digest] = stored.split('$');
    if (algorithm !== 'scrypt') return false;
    const expected = Buffer.from(digest, 'hex');
    const actual = scryptSync(password, salt, 64);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch { return false; }
}
async function migrate(client) {
  await client.query('BEGIN');
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('mixmed_schema_migration'))");
    // Checked-in trusted PostgreSQL DDL may contain DO blocks; execute as one query.
    await client.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
    const { rows: applied } = await client.query("SELECT version FROM clinic.schema_migrations WHERE version = 'postgres_001_security'");
    if (!applied.length) {
      const { rows: users } = await client.query("SELECT id, password_hash FROM clinic.users WHERE LOWER(full_name) IN ('admin', 'demo patient', 'maria clara santos') FOR UPDATE");
      let disabled = 0;
      for (const user of users) {
        if (['admin123','demo123','patient123'].some(password => matches(password, user.password_hash))) {
          await client.query('UPDATE clinic.users SET password_hash = $1 WHERE id = $2', [hash(randomBytes(32).toString('hex')), user.id]);
          disabled++;
        }
      }
      await client.query('DELETE FROM clinic.sessions');
      await client.query("INSERT INTO clinic.schema_migrations (version) VALUES ('postgres_001_security')");
      console.log(`PostgreSQL security migration applied. ${disabled} known-default credential(s) disabled; clinical records preserved. Existing users must sign in again.`);
    } else console.log('PostgreSQL schema and security migration already applied.');
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}
async function main() {
  const command = process.argv[2];
  if (!['migrate', 'admin', 'cleanup'].includes(command)) throw Error('Use migrate, admin or cleanup.');
  const client = await connectOperation();
  try {
    if (command === 'migrate') await migrate(client);
    else if (command === 'admin') {
      const name = (process.env.BOOTSTRAP_ADMIN_NAME || '').trim();
      const email = (process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase();
      const password = process.env.BOOTSTRAP_ADMIN_PASSWORD || '';
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name || name.length > 120 || password.length < 12 || password.length > 128 || !password.trim()) throw Error('Set BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME and BOOTSTRAP_ADMIN_PASSWORD (12–128 characters) securely.');
      await client.query('BEGIN');
      try {
        await client.query("SELECT pg_advisory_xact_lock(hashtext('mixmed_manager_bootstrap'))");
        const { rows } = await client.query("SELECT id FROM clinic.users WHERE LOWER(email) = $1 AND role = 'admin' FOR UPDATE", [email]);
        let id;
        if (rows.length) {
          id = rows[0].id;
          await client.query('UPDATE clinic.users SET password_hash = $1, can_manage_staff = 1 WHERE id = $2', [hash(password), id]);
        } else {
          const inserted = await client.query("INSERT INTO clinic.users (full_name, email, password_hash, role, staff_title, can_manage_staff) VALUES ($1, $2, $3, 'admin', 'Clinic Manager', 1) RETURNING id", [name, email, hash(password)]);
          id = inserted.rows[0].id;
        }
        await client.query('DELETE FROM clinic.sessions WHERE user_id = $1', [id]);
        await client.query("INSERT INTO clinic.audit_logs (actor_id, action, resource_type, resource_id) VALUES ($1, 'manager.bootstrap', 'user', $2)", [id, String(id)]);
        await client.query('COMMIT');
        console.log('Manager account configured. Its previous sessions have been revoked. Remove bootstrap credentials from the environment.');
      } catch (error) { await client.query('ROLLBACK'); throw error; }
    } else {
      await client.query('BEGIN');
      try {
        await client.query('DELETE FROM clinic.sessions WHERE expires_at < CURRENT_TIMESTAMP');
        await client.query('DELETE FROM clinic.rate_limits WHERE expires_at < CURRENT_TIMESTAMP');
        await client.query('DELETE FROM clinic.password_reset_tokens WHERE expires_at < CURRENT_TIMESTAMP');
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      console.log('Expired sessions, rate-limit buckets and recovery codes removed. Audit logs and clinical records retained.');
    }
  } finally { await client.end(); }
}
module.exports = { migrate };
if (require.main === module) main().catch(() => { console.error('PostgreSQL operation failed. Check the direct/session connection, privileges and migration state; no credentials are printed.'); process.exitCode = 1; });
