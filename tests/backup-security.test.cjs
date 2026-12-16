const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { randomBytes } = require('node:crypto');
const root = path.resolve(__dirname, '..');
function load(portal, file = 'backup.cjs', mocks = {}) {
  const filename = path.join(root, portal, 'scripts', file);
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module, exports: module.exports, console, Buffer, URL, process: { env: {} }, __dirname: path.dirname(filename),
    require: name => {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (name === './connection.cjs') return { connectOperation: async () => { throw Error('Unexpected database access'); } };
      return require(name);
    },
  }, { filename });
  return module.exports;
}
function sample(format = 'mixmed-postgres-v3') {
  return {
    format, schema: { users: 'NOT EXECUTABLE SQL FROM ARCHIVE' },
    data: {
      users: [{ id: '7', full_name: 'Example Person', password_hash: 'existing-scrypt-hash', role: 'patient' }],
      announcements: [{ id: '3', author_id: '7', title: 'Notice', body: 'Clinic update', posted_date: '2026-12-14' }],
      appointments: [{ id: '9', patient_id: '7', appointment_date: '2026-12-15', appointment_time: '09:00', department: 'General Consultation' }],
      medical_records: [{ id: '11', patient_id: '7', appointment_id: '9', diagnosis: 'Test finding', attachment_data: 'data:text/plain;base64,SGVsbG8=' }],
    },
  };
}
for (const portal of ['patient-portal','admin-console']) {
  const backup = load(portal);
  test(`${portal}: encrypted PostgreSQL backup preserves records and legacy MySQL snapshots remain readable`, () => {
    const key = randomBytes(32);
    for (const payload of [sample(), sample('mixmed-logical-v2')]) {
      const first = backup.encode(payload, key), second = backup.encode(payload, key);
      assert.notEqual(first, second);
      assert.equal(first.includes('Example Person'), false);
      assert.equal(first.includes('Test finding'), false);
      assert.equal(JSON.stringify(backup.decode(first, key)), JSON.stringify(payload));
    }
  });
  test(`${portal}: backup authentication rejects ciphertext tampering and wrong key`, () => {
    const key = randomBytes(32), serialized = backup.encode(sample(), key);
    assert.throws(() => backup.decode(serialized, randomBytes(32)));
    const envelope = JSON.parse(serialized);
    const bytes = Buffer.from(envelope.ciphertext, 'base64'); bytes[0] ^= 1;
    envelope.ciphertext = bytes.toString('base64');
    assert.throws(() => backup.decode(JSON.stringify(envelope), key));
    envelope.format = 'unsupported';
    assert.throws(() => backup.decode(JSON.stringify(envelope), key));
    assert.throws(() => backup.encryptionKey('not-a-key'));
    assert.equal(backup.encryptionKey(key.toString('base64')).length, 32);
  });
  test(`${portal}: backup validation rejects unknown tables, columns and nested SQL values`, () => {
    for (const mutate of [
      payload => { payload.data.sessions = []; },
      payload => { payload.data.users[0]['id) VALUES (1); DROP TABLE users; --'] = 'x'; },
      payload => { payload.data.users[0].full_name = { sql: 'injection' }; },
      payload => { delete payload.data.medical_records; },
    ]) {
      const payload = sample(); mutate(payload);
      assert.throws(() => backup.validatePayload(payload));
    }
    assert.equal(backup.validatePayload(sample()).format, 'mixmed-postgres-v3');
  });
  test(`${portal}: restore rejects occupied clinic schema without running DDL or inserts`, async () => {
    const calls = [];
    await assert.rejects(backup.restore({ query: async sql => { calls.push(sql); return { rows: sql.includes('pg_class') ? [{ relname: 'existing_table' }] : [] }; } }, sample()));
    assert.equal(calls.some(sql => /CREATE TABLE|INSERT INTO|DROP|TRUNCATE/.test(sql)), false);
    assert.equal(calls.at(-1), 'ROLLBACK');
  });
  test(`${portal}: restore uses checked-in PostgreSQL schema, parameterized rows and preserved identity values`, async () => {
    const calls = [];
    const client = { query: async (sql, values) => { calls.push([sql, values]); return { rows: [] }; } };
    await backup.restore(client, sample());
    assert.equal(calls.some(call => String(call[0]).includes('NOT EXECUTABLE')), false);
    const inserts = calls.filter(call => call[0].startsWith('INSERT INTO clinic.'));
    assert.match(inserts[0][0], /INSERT INTO clinic\."users"/);
    assert.match(inserts[1][0], /INSERT INTO clinic\."announcements"/);
    assert.match(inserts[2][0], /INSERT INTO clinic\."appointments"/);
    assert.match(inserts[3][0], /INSERT INTO clinic\."medical_records"/);
    assert.equal(inserts[0][0].includes('Example Person'), false);
    assert.equal(inserts[0][1].includes('Example Person'), true);
    assert.equal(inserts[0][1][0], '7');
    assert.ok(calls.some(([sql]) => sql.includes('setval(pg_get_serial_sequence')));
    assert.equal(calls.at(-1)[0], 'COMMIT');
  });
  test(`${portal}: legacy MySQL import requires explicit source timezone`, async () => {
    const calls = [];
    const client = { query: async (sql, values) => { calls.push([sql, values]); return { rows: [] }; } };
    await assert.rejects(backup.restore(client, sample('mixmed-logical-v2')));
    assert.equal(calls.length, 0);
    await backup.restore(client, sample('mixmed-logical-v2'), { legacySourceTimezone: 'Asia/Manila' });
    const timezone = calls.find(([sql]) => sql.includes("set_config('TimeZone'"));
    assert.equal(timezone[1][0], 'Asia/Manila');
  });
  test(`${portal}: restore failure rolls back schema/data without dropping existing objects`, async () => {
    const calls = [];
    const client = { query: async sql => {
      calls.push(sql);
      if (sql.startsWith('INSERT INTO clinic.')) throw Error('write failed');
      return { rows: [] };
    } };
    await assert.rejects(backup.restore(client, sample()));
    assert.equal(calls.at(-1), 'ROLLBACK');
    assert.equal(calls.includes('COMMIT'), false);
    assert.equal(calls.some(sql => /DROP TABLE|TRUNCATE/.test(sql)), false);
  });

  test(`${portal}: operational connection requires direct/session URL and sets private schema`, async () => {
    const calls = [];
    class Client {
      constructor(options) { calls.push(['client', options]); }
      async connect() { calls.push(['connect']); }
      async query(sql) { calls.push(['query', sql]); }
      async end() { calls.push(['end']); }
    }
    const operations = load(portal, 'connection.cjs', {
      pg: { Client, types: { setTypeParser: () => {} } },
      '../lib/postgres-config.ts': { pgOptions: env => ({ connectionString: env.DATABASE_URL, ssl: { rejectUnauthorized: true } }) },
    });
    await assert.rejects(operations.connectOperation({}));
    await assert.rejects(operations.connectOperation({ DATABASE_MIGRATION_URL: 'postgresql://user:password@pooler.example.test:6543/postgres' }));
    assert.equal(calls.length, 0);
    await operations.connectOperation({ DATABASE_MIGRATION_URL: 'postgresql://user:password@pooler.example.test:5432/postgres' });
    assert.equal(calls[0][1].ssl.rejectUnauthorized, true);
    assert.ok(calls.some(([kind, sql]) => kind === 'query' && sql === 'SET search_path TO clinic, public'));
  });
}
