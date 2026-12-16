const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const { PGlite } = require(path.join(root, 'patient-portal/node_modules/@electric-sql/pglite'));
const ts = require(path.join(root, 'patient-portal/node_modules/typescript'));

function load(portal, file, mocks = {}, env = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(root, portal, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInNewContext(code, {
    module, exports: module.exports, console, Buffer,
    process: { env: { NODE_ENV: 'production', ...env } },
    require: name => Object.hasOwn(mocks, name) ? mocks[name] : require(name),
  }, { filename: `${portal}/${file}` });
  return module.exports;
}

// This translates the PGlite driver result shape only. SQL goes unchanged to
// actual PostgreSQL WASM; no statement responses, roles or privileges are mocked.
function driver(database) {
  let releases = 0;
  const query = async (sql, values = []) => {
    assert.equal(typeof sql, 'string', 'queries must not use named prepared statements');
    const result = await database.query(sql, values);
    return { rows: result.rows || [], rowCount: result.affectedRows || 0 };
  };
  return { query, connect: async () => ({ query, release: () => { releases++; } }), releases: () => releases };
}

const adapters = ['patient-portal', 'admin-console'].map(portal => [portal, load(portal, 'lib/postgres-adapter.ts')]);

test('PostgreSQL WASM executes exact clinic schema, adapter SQL, privileges and workflow transactions', { timeout: 60000 }, async t => {
  const database = await PGlite.create({ parsers: { 1082: value => value, 1114: value => value, 1184: value => value } });
  t.after(() => database.close());
  const schema = fs.readFileSync(path.join(root, 'database/postgres/schema.sql'), 'utf8');
  // These are Supabase's browser API roles; schema must revoke their direct grants.
  await database.exec('CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;');
  await database.exec(schema);
  await database.exec(schema); // Exercise the migration's idempotent role/trigger/policy setup.
  const actualDriver = driver(database);
  const pool = new adapters[0][1].DatabasePool(actualDriver);
  let patientId, staffId, appointmentId, recordId;

  await t.test('complete schema applies with PL/pgSQL triggers, row policies and runtime grants', async () => {
    const result = await database.query("SELECT count(*)::integer AS total FROM pg_tables WHERE schemaname='clinic' AND rowsecurity");
    assert.equal(result.rows[0].total, 9);
    const policies = await database.query("SELECT count(*)::integer AS total FROM pg_policies WHERE schemaname='clinic' AND policyname='server_access'");
    assert.equal(policies.rows[0].total, 9);
    const [patient] = await pool.execute("INSERT INTO clinic.users (full_name, email, password_hash, role, birthdate) VALUES (?, 'integration@example.test', ?, 'patient', ?)", ['Integration Patient', 'preserved-existing-hash', '2000-01-15']);
    const [staff] = await pool.execute("INSERT INTO clinic.users (full_name, password_hash, role, can_manage_staff) VALUES (?, ?, 'admin', 1)", ['Integration Manager', 'staff-hash']);
    assert.ok(patient.insertId > 0);
    assert.ok(staff.insertId > patient.insertId);
    patientId = patient.insertId; staffId = staff.insertId;
    await assert.rejects(pool.execute("INSERT INTO clinic.users (full_name,email,password_hash,role) VALUES (?,'INTEGRATION@example.test',?,'patient')", ['Different Patient', 'hash']), error => error.code === '23505');
  });

  for (const [portal, adapter] of adapters) {
    await t.test(`${portal}: parameter lexer binds only placeholders outside quotes and comments`, async () => {
      const executor = new adapter.DatabaseExecutor(actualDriver);
      const payload = "'); DROP TABLE clinic.users; -- ? $1 RETURNING";
      const sql = `SELECT ?::text AS payload, '?'::text AS "?identifier", 'it''s ?'::text AS quoted,
        $$dollar ? text$$::text AS dollar_text, $named$tagged ? text$named$::text AS tagged
        /* outer ? /* nested ? */ still ? */ -- trailing ?
      `;
      const [rows] = await executor.query(sql, [payload]);
      assert.equal(rows[0].payload, payload);
      assert.equal(rows[0]['?identifier'], '?');
      assert.equal(rows[0].quoted, "it's ?");
      assert.equal(rows[0].dollar_text, 'dollar ? text');
      assert.equal(rows[0].tagged, 'tagged ? text');
      const [escaped] = await executor.query(String.raw`SELECT E'it\'s ?'::text AS escaped_value, ?::text AS bound_value`, ['safe?']);
      assert.equal(escaped[0].escaped_value, "it's ?");
      assert.equal(escaped[0].bound_value, 'safe?');
      assert.throws(() => adapter.parameterize('SELECT ?, ?', 1), /parameter count mismatch/);
      assert.throws(() => adapter.parameterize('SELECT $$unterminated ?', 0), /Unterminated/);
      assert.throws(() => adapter.parameterize("SELECT 'unterminated ?", 0), /Unterminated/);
      assert.throws(() => adapter.parameterize('SELECT 1 /* unterminated ?', 0), /Unterminated/);
      const [count] = await executor.query('SELECT count(*)::integer AS total FROM clinic.users');
      assert.equal(count[0].total, 2);
    });

    await t.test(`${portal}: insert IDs survive leading comments and RETURNING text inside literals/comments`, async () => {
      const executor = new adapter.DatabaseExecutor(actualDriver);
      const statements = [
        "INSERT INTO clinic.announcements (author_id,title,body,posted_date) VALUES (?, 'Literal RETURNING text', ?, CURRENT_DATE)",
        "/* RETURNING ? */ INSERT INTO clinic.announcements (author_id,title,body,posted_date) VALUES (?, 'Commented insert', ?, CURRENT_DATE)",
        "-- leading INSERT? RETURNING?\nINSERT INTO clinic.announcements (author_id,title,body,posted_date) VALUES (?, 'Leading line', ?, CURRENT_DATE) /* RETURNING? */",
        "INSERT INTO clinic.announcements (author_id,title,body,posted_date) VALUES (?, 'Trailing line', ?, CURRENT_DATE); -- RETURNING?",
        "INSERT INTO clinic.announcements (author_id,title,body,posted_date) VALUES (?, $$Dollar RETURNING ?$$, ?, CURRENT_DATE)",
      ];
      for (const sql of statements) {
        const [insert] = await executor.execute(sql, [staffId, 'Bulletin question?']);
        assert.equal(insert.affectedRows, 1);
        assert.ok(insert.insertId > 0, 'portal needs the inserted ID even when comments/literals mention SQL keywords');
      }
      const [returned] = await executor.query("INSERT INTO clinic.announcements (author_id,title,body,posted_date) VALUES (?, ?, ?, CURRENT_DATE) RETURNING id, title", [staffId, 'Explicit result', 'A body']);
      assert.equal(returned[0].title, 'Explicit result');
      assert.ok(Number(returned[0].id) > 0);
      const [explicitInsert] = await executor.execute("INSERT INTO clinic.announcements (author_id,title,body,posted_date) VALUES (?, ?, ?, CURRENT_DATE) RETURNING id", [staffId, 'Explicit ID', 'A body']);
      assert.ok(explicitInsert.insertId > 0);
    });
  }

  await t.test('runtime role books, charts, completes and audits a linked appointment atomically', async () => {
    await database.exec('SET ROLE mixmed_runtime');
    try {
      const connection = await pool.getConnection();
      await connection.beginTransaction();
      try {
        const [settings] = await connection.query("SELECT current_setting('statement_timeout') AS statement_limit,current_setting('lock_timeout') AS lock_limit");
        assert.equal(settings[0].statement_limit, '15s');
        assert.equal(settings[0].lock_limit, '5s');
        const [appointment] = await connection.execute("INSERT INTO clinic.appointments (patient_id,appointment_date,appointment_time,department,reason) VALUES (?, CURRENT_DATE + INTERVAL '1 day', ?, ?, ?)", [patientId, '09:00', 'General Consultation', 'Consultation']);
        appointmentId = appointment.insertId;
        const [record] = await connection.execute("INSERT INTO clinic.medical_records (patient_id,staff_id,appointment_id,diagnosis,clinical_notes,prescription,attachment_name,attachment_mime,attachment_data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", [patientId, staffId, appointmentId, 'Check-up', 'Clinical note?', 'Existing Rx', 'lab.pdf', 'application/pdf', 'JVBERi0xLjQK']);
        recordId = record.insertId;
        await connection.execute("UPDATE clinic.appointments SET status='Done',handled_by=? WHERE id=? AND patient_id=?", [staffId, appointmentId, patientId]);
        const [audit] = await connection.execute("INSERT INTO clinic.audit_logs (actor_id,action,resource_type,resource_id) VALUES (?, ?, ?, ?)", [staffId, 'record.create', 'medical_record', String(recordId)]);
        assert.equal(audit.affectedRows, 1);
        await connection.commit();
      } catch (error) { await connection.rollback(); throw error; }
      finally { connection.release(); }
      const [rows] = await pool.query('SELECT mr.patient_id,mr.diagnosis,mr.prescription,mr.attachment_data,ap.status FROM clinic.medical_records mr JOIN clinic.appointments ap ON ap.id=mr.appointment_id WHERE mr.id=?', [recordId]);
      assert.equal(Number(rows[0].patient_id), patientId);
      assert.equal(rows[0].status, 'Done');
      assert.equal(rows[0].prescription, 'Existing Rx');
      assert.equal(rows[0].attachment_data, 'JVBERi0xLjQK');
      await assert.rejects(pool.query('SELECT * FROM clinic.audit_logs'), error => error.code === '42501');
      await assert.rejects(pool.execute('DELETE FROM clinic.users WHERE id=?', [patientId]), error => error.code === '42501');
    } finally { await database.exec('RESET ROLE'); }
  });

  await t.test('rollback removes chart writes and preserves prior appointment state', async () => {
    await database.exec('SET ROLE mixmed_runtime');
    const connection = await pool.getConnection();
    let rolledBackId;
    try {
      await connection.beginTransaction();
      const [record] = await connection.execute('INSERT INTO clinic.medical_records (patient_id,staff_id,appointment_id,diagnosis) VALUES (?, ?, ?, ?)', [patientId, staffId, appointmentId, 'Should roll back']);
      rolledBackId = record.insertId;
      await connection.execute("UPDATE clinic.appointments SET status='Declined' WHERE id=?", [appointmentId]);
      await connection.rollback();
      const [records] = await connection.query('SELECT id FROM clinic.medical_records WHERE id=?', [rolledBackId]);
      const [appointments] = await connection.query('SELECT status FROM clinic.appointments WHERE id=?', [appointmentId]);
      assert.equal(records.length, 0);
      assert.equal(appointments[0].status, 'Done');
    } finally { connection.release(); await database.exec('RESET ROLE'); }
  });

  await t.test('actual auth modules issue hashed sessions with PostgreSQL interval expiry', async () => {
    await database.exec('SET ROLE mixmed_runtime');
    try {
      for (const [portal, kind, userId, expectedHash, hours] of [
        ['patient-portal', 'Patient', patientId, 'preserved-existing-hash', 168],
        ['admin-console', 'Admin', staffId, 'staff-hash', 8],
      ]) {
        let cookie;
        const auth = load(portal, 'lib/auth.ts', {
          'next/headers': { cookies: async () => ({ get: () => undefined, set: value => { cookie = value; } }) },
          '@/lib/db': { getDb: async () => ({ pool }) },
          '@/lib/security': { auditEvent: async () => {} },
        });
        await auth[`create${kind}Session`](userId, expectedHash);
        assert.equal(cookie.secure, true);
        const tokenHash = createHash('sha256').update(cookie.value).digest('hex');
        const [sessions] = await pool.query('SELECT id,portal,EXTRACT(EPOCH FROM (expires_at-created_at))::integer AS ttl FROM clinic.sessions WHERE user_id=?', [userId]);
        assert.equal(sessions[0].id, tokenHash);
        assert.equal(sessions[0].ttl, hours * 3600);
      }
    } finally { await database.exec('RESET ROLE'); }
  });

  await t.test('atomic PostgreSQL rate upsert retains attempts and interval expiry', async () => {
    await database.exec('SET ROLE mixmed_runtime');
    try {
      const key = 'c'.repeat(64);
      const sql = `INSERT INTO clinic.rate_limits (bucket_key,attempts,expires_at)
        VALUES (?,1,NOW() + (? * INTERVAL '1 second'))
        ON CONFLICT (bucket_key) DO UPDATE SET attempts=rate_limits.attempts+1 RETURNING attempts`;
      for (let attempt=1;attempt<=4;attempt++) {
        const [rows] = await pool.query(sql, [key, 1800]);
        assert.equal(rows[0].attempts, attempt);
      }
      const [expiry] = await pool.query('SELECT expires_at > NOW() AS future FROM clinic.rate_limits WHERE bucket_key=?', [key]);
      assert.equal(expiry[0].future, true);
    } finally { await database.exec('RESET ROLE'); }
  });

  await t.test('actual rate-limit helper executes PostgreSQL upserts and blocks the eleventh login', async () => {
    await database.exec('SET ROLE mixmed_runtime');
    try {
      const security = load('patient-portal', 'lib/security.ts', {
        '@/lib/db': { getDb: async () => ({ pool }) },
        'next/server': { NextResponse: { json: (body, options) => ({ body, ...options }) } },
      }, { RATE_LIMIT_SECRET: 'integration-only-rate-limit-secret-with-32-characters', VERCEL: '1' });
      const request = new Request('https://clinic.example/api/auth/login', { headers: { 'x-vercel-forwarded-for': '203.0.113.77' } });
      for (let attempt = 1; attempt <= 10; attempt++) {
        assert.equal(await security.enforceRateLimit(request, 'integration-login', 'Integration Patient'), null);
      }
      const denied = await security.enforceRateLimit(request, 'integration-login', 'Integration Patient');
      assert.equal(denied.status, 429);
      assert.ok(Number(denied.headers['Retry-After']) > 0);
    } finally { await database.exec('RESET ROLE'); }
  });

  await t.test('actual password change revokes sessions and recovery tokens with audit in the same PostgreSQL transaction', async () => {
    await database.exec('SET ROLE mixmed_runtime');
    try {
      await pool.execute("INSERT INTO clinic.password_reset_tokens (token_hash,user_id,expires_at) VALUES (?, ?, NOW()+INTERVAL '30 minutes')", ['d'.repeat(64), patientId]);
      const security = load('patient-portal', 'lib/security.ts', {
        '@/lib/db': { getDb: async () => ({ pool }) },
        'next/server': { NextResponse: {} },
      });
      const auth = load('patient-portal', 'lib/auth.ts', {
        '@/lib/db': { getDb: async () => ({ pool }) },
        '@/lib/security': security,
        'next/headers': { cookies: async () => ({ get: () => undefined }) },
      });
      assert.equal(await auth.replacePasswordAndRevokeSessions(patientId, 'preserved-existing-hash', 'new-preserved-hash'), true);
      const [sessions] = await pool.query('SELECT id FROM clinic.sessions WHERE user_id=?', [patientId]);
      const [tokens] = await pool.query('SELECT used_at IS NOT NULL AS consumed FROM clinic.password_reset_tokens WHERE user_id=?', [patientId]);
      const [users] = await pool.query('SELECT password_hash FROM clinic.users WHERE id=?', [patientId]);
      assert.equal(sessions.length, 0);
      assert.equal(tokens[0].consumed, true);
      assert.equal(users[0].password_hash, 'new-preserved-hash');
      assert.equal(await auth.replacePasswordAndRevokeSessions(patientId, 'preserved-existing-hash', 'stale-change'), false);
    } finally { await database.exec('RESET ROLE'); }
    const [audit] = await pool.query("SELECT action FROM clinic.audit_logs WHERE actor_id=? AND action='password.change'", [patientId]);
    assert.equal(audit.length, 1);
  });

  await t.test('updated_at trigger drives unread appointment badges after a staff status change', async () => {
    await database.exec('SET ROLE mixmed_runtime');
    try {
      await pool.execute('UPDATE clinic.users SET last_seen_appointments_at=clock_timestamp() WHERE id=?', [patientId]);
      await pool.execute("UPDATE clinic.appointments SET status='Accepted' WHERE id=?", [appointmentId]);
      const [rows] = await pool.query('SELECT ap.updated_at > u.last_seen_appointments_at AS is_unread FROM clinic.appointments ap JOIN clinic.users u ON u.id=ap.patient_id WHERE ap.id=?', [appointmentId]);
      assert.equal(rows[0].is_unread, true);
    } finally { await database.exec('RESET ROLE'); }
  });

  await t.test('anon and ordinary authenticated cannot access clinic through permissions or RLS', async () => {
    for (const role of ['anon', 'authenticated']) {
      await database.exec(`SET ROLE ${role}`);
      try { await assert.rejects(database.query('SELECT * FROM clinic.users'), error => error.code === '42501'); }
      finally { await database.exec('RESET ROLE'); }
      // Defense in depth: even accidental SELECT grants must not bypass RLS.
      await database.exec(`GRANT USAGE ON SCHEMA clinic TO ${role}; GRANT SELECT ON clinic.users TO ${role}; SET ROLE ${role}`);
      try {
        const result = await database.query('SELECT * FROM clinic.users');
        assert.equal(result.rows.length, 0);
      } finally { await database.exec('RESET ROLE'); }
      await database.exec(schema); // Restore exact grants after the deliberate access test.
    }
    assert.ok(actualDriver.releases() > 0);
  });
});
