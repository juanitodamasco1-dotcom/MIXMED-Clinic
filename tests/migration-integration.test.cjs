const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { randomBytes, scryptSync } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const { PGlite } = require(path.join(root, 'patient-portal/node_modules/@electric-sql/pglite'));

function backupModule() {
  const filename = path.join(root, 'admin-console/scripts/backup.cjs'), module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module, exports: module.exports, Buffer, console, process: { env: {} }, __dirname: path.dirname(filename),
    require: name => name === './connection.cjs' ? {} : require(name),
  }, { filename });
  return module.exports;
}

test('real PostgreSQL engine imports encrypted legacy records, unsigned IDs, timezone and attachments safely', async () => {
  const database = await PGlite.create({ parsers: { 1082: value => value, 1114: value => value, 1184: value => value } });
  const backup = backupModule();
  const schema = fs.readFileSync(path.join(root, 'admin-console/scripts/schema.sql'), 'utf8');
  const client = { query: async (sql, values) => {
    if (sql === schema) {
      const results = await database.exec(sql);
      return { rows: results.at(-1)?.rows || [] };
    }
    return database.query(sql, values);
  } };
  try {
    await database.exec("SET TIME ZONE 'UTC'; CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;");
    const salt = randomBytes(16).toString('hex');
    const passwordHash = `scrypt$${salt}$${scryptSync('Patient test password', salt, 64).toString('hex')}`;
    const originalAttachment = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\nlegacy attachment').toString('base64');
    const payload = {
      format: 'mixmed-logical-v2',
      schema: { users: 'ARCHIVED MYSQL SQL IS NOT EXECUTED' },
      data: {
        users: [
          { id: '11', full_name: 'Legacy Manager', password_hash: passwordHash, role: 'admin', can_manage_staff: 1, created_at: '2026-12-01 09:30:00' },
          { id: '3000000000', full_name: 'Legacy Patient', password_hash: passwordHash, role: 'patient', birthdate: '2000-01-15', created_at: '2026-12-01 09:30:00' },
        ],
        announcements: [{ id: '9', author_id: '11', title: 'Original bulletin', body: 'Preserved notice', posted_date: '2026-12-01' }],
        appointments: [{ id: '3000000000', patient_id: '3000000000', handled_by: '11', appointment_date: '2026-12-15', appointment_time: '09:00', department: 'General Consultation', status: 'Accepted' }],
        medical_records: [{ id: '3000000000', patient_id: '3000000000', staff_id: '11', appointment_id: '3000000000', diagnosis: 'Preserved diagnosis', clinical_notes: 'Original clinical note', attachment_name: 'legacy.pdf', attachment_mime: 'application/pdf', attachment_data: originalAttachment, logged_at: '2026-12-01 09:30:00' }],
      },
    };
    const key = randomBytes(32), encrypted = backup.encode(payload, key);
    const authenticated = backup.decode(encrypted, key);
    await backup.restore(client, authenticated, { legacySourceTimezone: 'Asia/Manila' });
    const { rows: users } = await database.query("SELECT id::text, password_hash, birthdate::text, to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS') AS created_utc FROM clinic.users WHERE role='patient'");
    assert.equal(users[0].id, '3000000000');
    assert.equal(users[0].password_hash, passwordHash);
    assert.equal(users[0].birthdate, '2000-01-15');
    assert.equal(users[0].created_utc, '2026-12-01 01:30:00');
    const { rows: records } = await database.query('SELECT patient_id::text, appointment_id::text, clinical_notes, attachment_data FROM clinic.medical_records');
    assert.equal(records[0].patient_id, '3000000000');
    assert.equal(records[0].appointment_id, '3000000000');
    assert.equal(records[0].clinical_notes, 'Original clinical note');
    assert.equal(records[0].attachment_data, originalAttachment);
    const { rows: newUsers } = await database.query("INSERT INTO clinic.users(full_name,password_hash,role) VALUES ('New Patient','new-hash','patient') RETURNING id::text");
    assert.equal(newUsers[0].id, '3000000001');
    const { rows: newAppointments } = await database.query("INSERT INTO clinic.appointments(patient_id,appointment_date,appointment_time) VALUES (3000000000,'2026-12-16','10:00') RETURNING id::text");
    assert.equal(newAppointments[0].id, '3000000001');
    const { rows: tokens } = await database.query('SELECT COUNT(*)::int AS total FROM clinic.sessions');
    assert.equal(tokens[0].total, 0);
    await assert.rejects(backup.restore(client, authenticated, { legacySourceTimezone: 'Asia/Manila' }));
    const { rows: preserved } = await database.query('SELECT COUNT(*)::int AS total FROM clinic.medical_records');
    assert.equal(preserved[0].total, 1);
  } finally { await database.close(); }
});
