// Receives credentials on stdin from the masked PowerShell prompts; never logs them.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, scryptSync } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const { Client } = require(path.join(root, 'admin-console/node_modules/pg'));
const { pgOptions } = require(path.join(root, 'admin-console/lib/postgres-config.ts'));
const project = 'ijzajozmxncqukwglzlw';
const host = 'aws-0-eu-west-1.pooler.supabase.com';
function connectionUrl(username, password, port) {
  const url = new URL(`postgresql://${host}:${port}/postgres`);
  url.username = `${username}.${project}`;
  url.password = password;
  return url.toString();
}
function envText(file, values) {
  let contents = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  contents = contents.split(/\r?\n/).filter(line => !/^\s*(?:MYSQL_\w+|DATABASE_MIGRATION_URL|BOOTSTRAP_ADMIN_\w+)\s*=/.test(line));
  for (const [key, value] of Object.entries(values)) {
    contents = contents.filter(line => !new RegExp(`^\\s*${key}\\s*=`).test(line));
    contents.push(`${key}=${JSON.stringify(value)}`);
  }
  return contents.filter(Boolean).join('\n') + '\n';
}
async function main() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const { databasePassword, adminName, adminEmail, adminPassword } = JSON.parse(input);
  if (typeof adminEmail !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail) || !databasePassword || typeof adminName !== 'string' || !adminName.trim() || adminName.trim().length > 120 ||
      typeof adminPassword !== 'string' || adminPassword.length < 12 || adminPassword.length > 128 || !adminPassword.trim()) {
    throw Error('Enter a database password, admin email, admin name, and an admin password of 12-128 characters.');
  }
  const owner = new Client(pgOptions({ ...process.env, DATABASE_URL: connectionUrl('postgres', databasePassword, 5432) }));
  let runtime;
  let transaction = false;
  try {
    await owner.connect();
    await owner.query('BEGIN'); transaction = true;
    await owner.query("SELECT pg_advisory_xact_lock(hashtext('mixmed_manager_bootstrap'))");
    const existing = await owner.query("SELECT id FROM clinic.users WHERE role='admin'");
    if (existing.rows.length) throw Error('An admin account already exists. Setup stopped without changing its password.');
    const roles = await owner.query("SELECT 1 FROM pg_roles WHERE rolname='mixmed_portals'");
    if (roles.rows.length) throw Error('The mixmed_portals login already exists. Setup stopped without rotating credentials.');
    const runtimePassword = randomBytes(36).toString('hex');
    // Password is generated hexadecimal, never untrusted SQL text.
    await owner.query(`CREATE ROLE mixmed_portals LOGIN PASSWORD '${runtimePassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT`);
    await owner.query('GRANT mixmed_runtime TO mixmed_portals');
    await owner.query("ALTER ROLE mixmed_portals SET statement_timeout='20s'");
    await owner.query("ALTER ROLE mixmed_portals SET idle_in_transaction_session_timeout='20s'");
    const salt = randomBytes(16).toString('hex');
    const hash = `scrypt$${salt}$${scryptSync(adminPassword, salt, 64).toString('hex')}`;
    const inserted = await owner.query("INSERT INTO clinic.users(full_name,email,password_hash,role,staff_title,can_manage_staff) VALUES ($1,$2,$3,'admin','Clinic Manager',1) RETURNING id", [adminName.trim(), adminEmail.trim().toLowerCase(), hash]);
    await owner.query("INSERT INTO clinic.audit_logs(actor_id,action,resource_type,resource_id) VALUES ($1,'manager.bootstrap','user',$2)", [inserted.rows[0].id, String(inserted.rows[0].id)]);
    const runtimeUrl = connectionUrl('mixmed_portals', runtimePassword, 6543);
    await owner.query('SET LOCAL ROLE mixmed_portals');
    const result = await owner.query("SELECT full_name,can_manage_staff FROM clinic.users WHERE id=$1 AND role='admin'", [inserted.rows[0].id]);
    if (result.rows.length !== 1 || Number(result.rows[0].can_manage_staff) !== 1) throw Error('Admin verification failed.');
    await owner.query('SELECT suggested_date,suggested_time FROM clinic.appointments LIMIT 0');
    await owner.query('RESET ROLE');
    const rateSecret = randomBytes(32).toString('hex');
    const configs = [
      ['admin-console', { APP_ORIGIN: 'http://localhost:3001', NEXT_PUBLIC_PATIENT_PORTAL_URL: 'http://localhost:3000' }],
      ['patient-portal', { APP_ORIGIN: 'http://localhost:3000', NEXT_PUBLIC_ADMIN_PORTAL_URL: 'http://localhost:3001' }],
    ];
    for (const [portal, settings] of configs) {
      const file = path.join(root, portal, '.env.local');
      fs.writeFileSync(file, envText(file, { ...settings, DATABASE_URL: runtimeUrl, DATABASE_CONNECTION_LIMIT: '3', RATE_LIMIT_SECRET: rateSecret }), { mode: 0o600 });
    }
    await owner.query('COMMIT'); transaction = false;
    runtime = new Client(pgOptions({ ...process.env, DATABASE_URL: runtimeUrl }));
    await runtime.connect();
    await runtime.query('SELECT suggested_date,suggested_time FROM clinic.appointments LIMIT 0');
    console.log('Both local portals are connected to project ijzajozmxncqukwglzlw. Admin account created and verified. Restart both development servers.');
  } catch (error) {
    if (transaction) await owner.query('ROLLBACK').catch(() => {});
    if (error.message.startsWith('An admin') || error.message.startsWith('The mixmed') || error.message.startsWith('Admin verification')) throw error;
    // A server error can contain SQL/passwords. Emit only a bounded diagnostic code.
    throw Error(`Database setup failed (${error.code || 'connection/configuration'}). Check the password, network and verified TLS configuration.`);
  } finally {
    if (runtime) await runtime.end().catch(() => {});
    await owner.end().catch(() => {});
  }
}
if (require.main === module) {
  const resultPath = path.join(root, '.runtime', 'clinic-setup-result.json');
  const saveResult = result => {
    fs.mkdirSync(path.dirname(resultPath), { recursive: true });
    fs.writeFileSync(resultPath, JSON.stringify({ ...result, checkedAt: new Date().toISOString() }));
  };
  main().then(() => saveResult({ ok: true })).catch(error => {
    console.error(error.message);
    saveResult({ ok: false, message: error.message });
    process.exitCode = 1;
  });
}
