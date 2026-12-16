const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { randomBytes } = require('node:crypto');
const root = path.resolve(__dirname, '..');
function load(relative, mocks = {}) {
  const filename = path.join(root, relative), module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module, exports: module.exports, Buffer, URL, console: { log: () => {} }, process: { env: {}, cwd: () => root }, __dirname: path.dirname(filename),
    require: name => {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (name === 'mysql2/promise') return {};
      if (name === './connection.cjs') return {};
      return require(name);
    },
  }, { filename });
  return module.exports;
}
const exporter = load('database/legacy-mysql/export.cjs');
const importer = load('admin-console/scripts/backup.cjs');
const localEnv = { LEGACY_MYSQL_HOST: '127.0.0.1', LEGACY_MYSQL_USER: 'source_reader', LEGACY_MYSQL_PASSWORD: '', LEGACY_MYSQL_DATABASE: 'mixmed_clinic', LEGACY_MYSQL_SSL: 'false' };
test('legacy source exporter requires explicit settings and verified remote TLS', () => {
  assert.throws(() => exporter.sourceOptions({}));
  assert.throws(() => exporter.sourceOptions({ ...localEnv, LEGACY_MYSQL_SSL: undefined }));
  assert.throws(() => exporter.sourceOptions({ ...localEnv, LEGACY_MYSQL_HOST: 'remote.example.test' }));
  assert.throws(() => exporter.sourceOptions({ ...localEnv, LEGACY_MYSQL_PORT: '65536' }));
  const options = exporter.sourceOptions({ ...localEnv, LEGACY_MYSQL_HOST: 'remote.example.test', LEGACY_MYSQL_SSL: 'true', LEGACY_MYSQL_SSL_CA: 'CA\\nDATA' });
  assert.equal(options.ssl.rejectUnauthorized, true);
  assert.equal(options.ssl.ca, 'CA\nDATA');
  assert.equal(options.multipleStatements, false);
  assert.equal(options.dateStrings, true);
  assert.equal(options.bigNumberStrings, true);
});
test('legacy source encryption is compatible with PostgreSQL import and detects corruption', () => {
  const key = randomBytes(32);
  const payload = { format: 'mixmed-logical-v2', data: { users: [{ id: '7', full_name: 'Example Person' }], announcements: [], appointments: [], medical_records: [] } };
  const encrypted = exporter.encode(payload, key);
  assert.equal(JSON.stringify(importer.decode(encrypted, key)), JSON.stringify(payload));
  assert.throws(() => importer.decode(encrypted, randomBytes(32)));
});
test('legacy source export is read-only and excludes session/reset secrets', async () => {
  const calls = [], writes = [];
  const snapshotExporter = load('database/legacy-mysql/export.cjs', {
    'node:fs': { mkdirSync: () => {}, writeFileSync: (file, data, options) => writes.push({ file, data, options }) },
  });
  const connection = {
    query: async sql => {
      calls.push(sql);
      if (sql.includes('information_schema')) return [['users','announcements','appointments','medical_records','sessions','password_reset_tokens'].map(table_name => ({ table_name }))];
      if (sql.startsWith('SHOW CREATE')) return [[{ 'Create Table': 'archival schema only' }]];
      if (sql.startsWith('SELECT @@')) return [[{ session_timezone: 'SYSTEM', system_timezone: 'PST' }]];
      if (sql.startsWith('SELECT * FROM `users`')) return [[{ id: '7', full_name: 'Example Person' }]];
      return [[]];
    },
    commit: async () => calls.push('COMMIT'), rollback: async () => calls.push('ROLLBACK'),
  };
  const key = randomBytes(32);
  await snapshotExporter.exportSnapshot(connection, { BACKUP_ENCRYPTION_KEY: key.toString('base64'), BACKUP_OUTPUT: 'test-output.enc' });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].options.flag, 'wx');
  assert.equal(calls.some(sql => /^(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/.test(sql)), false);
  assert.ok(calls.includes('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY'));
  const payload = importer.decode(writes[0].data, key);
  assert.equal(Object.hasOwn(payload.data, 'sessions'), false);
  assert.equal(Object.hasOwn(payload.data, 'password_reset_tokens'), false);
  assert.equal(payload.data.users[0].id, '7');
});
