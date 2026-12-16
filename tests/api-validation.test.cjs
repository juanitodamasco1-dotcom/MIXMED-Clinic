const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');

function load(portal, file, mocks = {}) {
  const ts = require(path.join(root, portal, 'node_modules/typescript'));
  const compiled = ts.transpileModule(fs.readFileSync(path.join(root, portal, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module, exports: module.exports, Buffer, Response, Request, console: { error: () => {} },
    require: name => Object.hasOwn(mocks, name) ? mocks[name] : require(name),
  }, { filename: file });
  return module.exports;
}

const jsonRequest = body => new Request('https://clinic.example/api', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const next = { NextResponse: { json: (body, options) => Response.json(body, options) } };

for (const portal of ['patient-portal', 'admin-console']) {
  const validation = load(portal, 'lib/validation.ts');
  const attachments = load(portal, 'lib/attachment.ts', { './validation': validation });
  test(`${portal}: rejects ambiguous identifiers and impossible dates`, () => {
    for (const id of [0, -1, 1.5, true, null, '', '1abc', '1e2', '01', ' 1 ', 4294967296]) {
      assert.throws(() => validation.positiveId(id), /Invalid/);
    }
    assert.equal(validation.positiveId('42'), 42);
    assert.equal(validation.dateOnly('2028-02-29'), '2028-02-29');
    assert.throws(() => validation.dateOnly('2027-02-29'), /Invalid/);
    assert.throws(() => validation.dateOnly('2026-13-01'), /Invalid/);
  });
  test(`${portal}: validates appointments against Manila time on the server`, () => {
    const now = new Date('2026-12-14T01:00:00Z');
    assert.throws(() => validation.appointmentSchedule('2026-12-14', '08:59', now), /future/);
    assert.throws(() => validation.appointmentSchedule('2026-12-14', '09:00', now), /future/);
    assert.throws(() => validation.appointmentSchedule('2026-12-14', '25:00', now), /Invalid/);
    assert.doesNotThrow(() => validation.appointmentSchedule('2026-12-14', '09:01', now));
    assert.equal(validation.manilaDate(new Date('2026-12-13T17:00:00Z')), '2026-12-14');
  });
  test(`${portal}: bounded JSON rejects malformed, non-object and oversized bodies`, async () => {
    for (const body of [null, [], 'text']) await assert.rejects(validation.readJson(jsonRequest(body)), /object/);
    await assert.rejects(validation.readJson(jsonRequest({ text: 'x'.repeat(50) }), 20), /large/);
    await assert.rejects(validation.readJson(new Request('https://clinic.example/api', { method: 'POST', body: '{}' })), /application\/json/);
    await assert.rejects(validation.readJson(new Request('https://clinic.example/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' })), /valid JSON/);
    const result = await validation.readJson(jsonRequest({ name: 'patient' }));
    assert.equal(result.name, 'patient');
  });
  test(`${portal}: attachments validate Base64, actual size and file signatures`, () => {
    const pdf = Buffer.from('%PDF-1.7\nexample');
    assert.equal(attachments.decodeAttachment(pdf.toString('base64'), 'application/pdf').toString(), pdf.toString());
    assert.throws(() => attachments.decodeAttachment('!!!!', 'application/pdf'), /Invalid/);
    assert.throws(() => attachments.decodeAttachment(Buffer.from('html').toString('base64'), 'application/pdf'), /contents/);
    assert.throws(() => attachments.decodeAttachment('data:text/html;base64,SGk=', 'text/plain'), /format/);
    assert.throws(() => attachments.decodeAttachment('SGk=', 'text/html'), /Supported/);
    assert.throws(() => attachments.decodeAttachment(Buffer.alloc(500 * 1024 + 1, 65).toString('base64'), 'text/plain'), /oversized/);
    assert.throws(() => attachments.decodeAttachment('Zh==', 'text/plain'), /Invalid/);
    assert.throws(() => attachments.attachmentFilename('../test.pdf'), /Invalid/);
    const response = attachments.attachmentResponse(pdf.toString('base64'), 'application/pdf', 'réport.pdf');
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.match(response.headers.get('Content-Disposition'), /^attachment;/);
    assert.match(response.headers.get('Content-Disposition'), /filename\*=UTF-8''r%C3%A9port.pdf/);
    const legacy = attachments.attachmentResponse('data:application/octet-stream;base64,SGk=', 'application/octet-stream', 'old-file.bin');
    assert.equal(legacy.headers.get('Content-Type'), 'application/octet-stream');
    assert.match(legacy.headers.get('Content-Disposition'), /^attachment;/);
    assert.equal(legacy.headers.get('X-Content-Type-Options'), 'nosniff');
    const legacyHtml = attachments.attachmentResponse(Buffer.from('<html>old file</html>').toString('base64'), 'text/html', 'old-file.html');
    assert.equal(legacyHtml.headers.get('Content-Type'), 'application/octet-stream');
    assert.match(legacyHtml.headers.get('Content-Security-Policy'), /sandbox/);
    assert.throws(() => attachments.attachmentResponse('!!!!', 'application/octet-stream', 'bad.bin'), /Invalid/);
  });
}

function recordFixture(options = {}) {
  const portal = 'admin-console';
  const validation = load(portal, 'lib/validation.ts');
  const calls = [];
  const connection = {
    beginTransaction: async () => calls.push('begin'), commit: async () => calls.push('commit'),
    rollback: async () => calls.push('rollback'), release: () => calls.push('release'),
    query: async (sql) => {
      calls.push(sql);
      return sql.includes('FROM clinic.users') ? [[{ id: 5 }]] : [[{ patient_id: options.patientId ?? 5, status: options.status ?? 'Accepted' }]];
    },
    execute: async (sql) => { calls.push(sql); return [{ insertId: 81 }]; },
  };
  const route = load(portal, 'app/api/records/route.ts', {
    'next/server': next,
    '@/lib/auth': { getAuthenticatedStaff: async () => ({ id: 2 }) },
    '@/lib/db': { getDb: async () => ({ pool: { getConnection: async () => connection } }) },
    '@/lib/validation': validation,
    '@/lib/attachment': load(portal, 'lib/attachment.ts', { './validation': validation }),
    '@/lib/security': { auditEvent: async (event, passedConnection) => {
      assert.equal(passedConnection, connection);
      assert.deepEqual(Object.keys(event).sort(), ['action', 'actorId', 'resourceId', 'resourceType']);
      calls.push('audit');
      if (options.auditFails) throw Error('audit failed');
    } },
  });
  return { route, calls };
}

test('record creation rejects another patient appointment and rolls back without a chart write', async () => {
  const { route, calls } = recordFixture({ patientId: 99 });
  const response = await route.POST(jsonRequest({ patientId: 5, appointmentId: 7, diagnosis: 'Example', markAppointmentDone: true }));
  assert.equal(response.status, 400);
  assert.ok(calls.includes('rollback'));
  assert.ok(calls.includes('release'));
  assert.ok(!calls.some(sql => sql.includes('INSERT INTO clinic.medical_records')));
  assert.ok(!calls.includes('commit'));
});
test('record creation rejects charting a cancelled appointment', async () => {
  const { route, calls } = recordFixture({ status: 'Cancelled' });
  const response = await route.POST(jsonRequest({ patientId: 5, appointmentId: 7, diagnosis: 'Example' }));
  assert.equal(response.status, 400);
  assert.ok(calls.includes('rollback'));
});
test('record and appointment completion commit together after metadata-only audit', async () => {
  const { route, calls } = recordFixture();
  const response = await route.POST(jsonRequest({ patientId: 5, appointmentId: 7, diagnosis: 'Example', markAppointmentDone: true }));
  assert.equal(response.status, 200);
  assert.ok(calls.some(sql => sql.includes('INSERT INTO clinic.medical_records')));
  assert.ok(calls.some(sql => sql.includes("status = 'Done'")));
  assert.ok(calls.indexOf('audit') < calls.indexOf('commit'));
  assert.ok(!calls.includes('rollback'));
});
test('record creation rolls back chart and appointment when audit persistence fails', async () => {
  const { route, calls } = recordFixture({ auditFails: true });
  const response = await route.POST(jsonRequest({ patientId: 5, appointmentId: 7, diagnosis: 'Example', markAppointmentDone: true }));
  assert.equal(response.status, 500);
  assert.ok(calls.includes('rollback'));
  assert.ok(!calls.includes('commit'));
});

function appointmentFixture(portal, options = {}) {
  const calls = [];
  const connection = {
    beginTransaction: async () => calls.push('begin'), commit: async () => calls.push('commit'),
    rollback: async () => calls.push('rollback'), release: () => calls.push('release'),
    query: async (sql, values) => {
      calls.push({ sql, values });
      if (sql.includes('FROM clinic.users')) return [[{ id: 5 }]];
      if (sql.includes('id <>')) return [options.conflict ? [{ id: 9 }] : []];
      return [options.missing ? [] : [{ suggested_date: options.date || '2099-12-20', suggested_time: '10:00' }]];
    },
    execute: async (sql, values) => { calls.push({ sql, values }); return [{ affectedRows: 1 }]; },
  };
  const route = load(portal, portal === 'admin-console' ? 'app/api/appointments/[id]/route.ts' : 'app/api/appointments/route.ts', {
    'next/server': next,
    '@/lib/auth': { getAuthenticatedStaff: async () => ({ id: 2 }), getAuthenticatedPatient: async () => ({ id: 5 }) },
    '@/lib/db': { getDb: async () => ({ pool: { getConnection: async () => connection } }) },
    '@/lib/validation': load(portal, 'lib/validation.ts'),
    '@/lib/security': { auditEvent: async () => { calls.push('audit'); if (options.auditFails) throw Error('audit'); } },
  });
  return { route, calls };
}
const suggestionResponse = action => ({ id: 7, action, suggestedDate: '2099-12-20', suggestedTime: '10:00' });
test('staff cannot decline appointment requests through the API', async () => {
  const { route } = appointmentFixture('admin-console');
  const res = await route.PATCH(jsonRequest({ status: 'Declined' }), { params: Promise.resolve({ id: '7' }) });
  assert.equal(res.status, 400);
});
test('staff suggestion validates the date before writing', async () => {
  const { route, calls } = appointmentFixture('admin-console');
  const res = await route.PATCH(jsonRequest({ status: 'Pending', action: 'suggest', suggestedDate: '2000-01-01', suggestedTime: '10:00' }), { params: Promise.resolve({ id: '7' }) });
  assert.equal(res.status, 400); assert.equal(calls.length, 0);
});
test('approving a suggestion applies its schedule and confirms only the owned pending appointment', async () => {
  const { route, calls } = appointmentFixture('patient-portal');
  assert.equal((await route.PATCH(jsonRequest(suggestionResponse('approve')))).status, 200);
  const update = calls.find(c => c.sql?.startsWith('UPDATE clinic.appointments'));
  assert.match(update.sql, /appointment_date = suggested_date/);
  assert.match(update.sql, /status = 'Accepted'/);
  assert.match(update.sql, /patient_id = \? AND status = 'Pending'/);
  assert.deepEqual(Array.from(update.values), [7, 5]);
  assert.ok(calls.includes('commit'));
});
test('declining a suggestion clears it and keeps the request pending', async () => {
  const { route, calls } = appointmentFixture('patient-portal');
  assert.equal((await route.PATCH(jsonRequest(suggestionResponse('decline')))).status, 200);
  const update = calls.find(c => c.sql?.startsWith('UPDATE clinic.appointments'));
  assert.match(update.sql, /suggested_date = NULL/);
  assert.deepEqual(Array.from(update.values), ['Pending', 7, 5]);
});
for (const [name, options, body, status] of [
  ['another patient or completed appointment', { missing: true }, suggestionResponse('approve'), 409],
  ['replaced suggestion', {}, { ...suggestionResponse('approve'), suggestedTime: '11:00' }, 409],
  ['expired suggestion', { date: '2000-01-01' }, { ...suggestionResponse('approve'), suggestedDate: '2000-01-01' }, 400],
  ['conflicting appointment', { conflict: true }, suggestionResponse('approve'), 409],
  ['audit failure', { auditFails: true }, suggestionResponse('approve'), 500],
]) test(`suggestion response rolls back for ${name}`, async () => {
  const { route, calls } = appointmentFixture('patient-portal', options);
  assert.equal((await route.PATCH(jsonRequest(body))).status, status);
  assert.ok(calls.includes('rollback')); assert.ok(!calls.includes('commit'));
});

const registrationDetails = { fullName: 'Registration Test', email: 'registration@example.test', birthdate: '2000-01-01', gender: 'Female', address: 'Test address', password: 'Test-only-password-123' };
function registrationFixture(options = {}) {
  const calls = [];
  const route = load('patient-portal', 'app/api/auth/register/route.ts', {
    'next/server': next,
    '@/lib/validation': load('patient-portal', 'lib/validation.ts'),
    '@/lib/password': { isValidNewPassword: value => value.length >= 12 && value.length <= 128, calculateAgeFromBirthdate: () => 26, hashPassword: () => 'salted-password-hash' },
    '@/lib/security': { enforceRateLimit: async () => null },
    '@/lib/auth': { createPatientSession: async id => calls.push(['session', id]) },
    '@/lib/db': { getDb: async () => {
      if (options.unconfigured) throw new (load('patient-portal', 'lib/validation.ts').InputError)('unused');
      return { pool: {
        query: async () => [options.existing ? [{ id: 5 }] : []],
        execute: async (sql, values) => {
          if (options.race) throw { code: '23505', constraint: 'uq_users_email_role' };
          calls.push([sql, values]); return [{ insertId: 42 }];
        },
      } };
    } },
  });
  return { route, calls };
}
test('patient registration stores a password hash and signs the new patient in', async () => {
  const { route, calls } = registrationFixture();
  assert.equal((await route.POST(jsonRequest(registrationDetails))).status, 200);
  assert.match(calls[0][0], /INSERT INTO clinic.users/);
  assert.equal(calls[0][1][2], 'salted-password-hash');
  assert.deepEqual(calls[1], ['session', 42]);
});
for (const options of [{ existing: true }, { race: true }]) test(`patient registration returns conflict for duplicate emails (${JSON.stringify(options)})`, async () => {
  const { route, calls } = registrationFixture(options);
  const response = await route.POST(jsonRequest(registrationDetails));
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /email address already exists/);
  assert.equal(calls.length, 0);
});
test('patient registration rejects missing fields, short passwords and impossible birthdates', async () => {
  for (const changes of [{ address: '' }, { password: 'short' }, { birthdate: '2000-02-30' }]) {
    const { route, calls } = registrationFixture();
    assert.equal((await route.POST(jsonRequest({ ...registrationDetails, ...changes }))).status, 400);
    assert.equal(calls.length, 0);
  }
});

test('appointment completion requires session findings and cannot bypass chart creation', async () => {
  const staff = appointmentFixture('admin-console');
  assert.equal((await staff.route.PATCH(jsonRequest({status:'Done'}), {params:Promise.resolve({id:'7'})})).status, 400);
  const chart = recordFixture();
  const response = await chart.route.POST(jsonRequest({patientId:5,appointmentId:7,markAppointmentDone:true,prescription:'test prescription only'}));
  assert.equal(response.status,400);
  assert.match((await response.json()).error,/findings/);
});
