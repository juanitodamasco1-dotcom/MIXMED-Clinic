const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHmac } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const fixedNow = Date.parse('2026-12-14T03:07:34.000Z');
const secret = 'test-only-rate-limit-secret-32-characters';

function load(portal, file, mocks, env) {
  const ts = require(path.join(root, portal, 'node_modules/typescript'));
  const source = fs.readFileSync(path.join(root, portal, file), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const module = { exports: {} };
  class FrozenDate extends Date { static now() { return fixedNow; } }
  vm.runInNewContext(compiled, {
    module, exports: module.exports, console, Buffer,
    Date: FrozenDate, process: { env },
    require: name => Object.hasOwn(mocks, name) ? mocks[name] : require(name),
  }, { filename: file });
  return module.exports;
}

function fixture(portal, options = {}) {
  const calls = [], buckets = options.buckets || new Map();
  let acquired = 0, released = 0, dbLookups = 0;
  const pool = {
    execute: async (sql, values) => { calls.push({ type: 'pool-execute', sql, values }); return [{}]; },
    getConnection: async () => {
      if (options.failAt === 'acquire') throw new Error('database unavailable');
      const id = ++acquired;
      return {
        query: async (sql, values) => {
          calls.push({ type: 'query', id, sql, values });
          if (options.failAt === 'query') throw new Error('database unavailable');
          const attempts = (buckets.get(values[0]) || 0) + 1;
          buckets.set(values[0], attempts);
          return [[{ attempts }]];
        },
        release: () => { released++; calls.push({ type: 'release', id }); },
      };
    },
  };
  const env = options.env || { NODE_ENV: 'production', RATE_LIMIT_SECRET: secret, VERCEL: '1' };
  const helpers = load(portal, 'lib/security.ts', {
    '@/lib/db': { getDb: async () => { dbLookups++; return { pool }; } },
    'next/server': { NextResponse: { json: (body, options) => ({ body, ...options }) } },
  }, env);
  return { helpers, calls, buckets, stats: () => ({ acquired, released, dbLookups }) };
}

function request(ip = '203.0.113.7', headers = {}) {
  return new Request('https://clinic.example/api/auth/login', { headers: { 'x-vercel-forwarded-for': ip, ...headers } });
}
function digest(action, identity, seconds = 900) {
  return createHmac('sha256', secret).update(`${action}:${identity}:${Math.floor(fixedNow / (seconds * 1000))}`).digest('hex');
}

for (const portal of ['patient-portal', 'admin-console']) {
  test(`${portal}: distributed IP and normalized account counters use separate private HMAC identities`, async () => {
    const f = fixture(portal);
    assert.equal(await f.helpers.enforceRateLimit(request(), 'patient-login', '  Alice Patient  '), null);
    const writes = f.calls.filter(c => c.type === 'query');
    assert.equal(writes.length, 2);
    assert.equal(writes[0].values[0], digest('patient-login', 'ip:203.0.113.7'));
    assert.equal(writes[1].values[0], digest('patient-login', 'account:alice patient'));
    assert.notEqual(writes[0].values[0], writes[1].values[0]);
    for (const write of writes) {
      assert.match(write.values[0], /^[a-f0-9]{64}$/);
      assert.equal(write.values[1], 1800);
      assert.ok(!JSON.stringify(write.values).includes('Alice'));
      assert.ok(!JSON.stringify(write.values).includes('203.0.113'));
      assert.ok(write.sql.includes('ON CONFLICT'));
      assert.ok(write.sql.includes('RETURNING attempts'), 'PostgreSQL must increment and return attempts in one atomic statement');
      assert.ok(!write.sql.includes('LAST_INSERT_ID'));
    }
    assert.equal(f.stats().acquired, f.stats().released);
  });

  test(`${portal}: account counter follows the account across IPs and actions remain independent`, async () => {
    const f = fixture(portal);
    await f.helpers.enforceRateLimit(request('203.0.113.7'), 'patient-login', 'ALICE');
    await f.helpers.enforceRateLimit(request('203.0.113.8'), 'patient-login', ' alice ');
    const writes = f.calls.filter(c => c.type === 'query');
    assert.notEqual(writes[0].values[0], writes[2].values[0]);
    assert.equal(writes[1].values[0], writes[3].values[0]);
    await f.helpers.enforceRateLimit(request(), 'admin-login', 'ALICE');
    const final = f.calls.filter(c => c.type === 'query');
    assert.notEqual(final[4].values[0], writes[0].values[0]);
    assert.notEqual(final[5].values[0], writes[1].values[0]);
  });

  test(`${portal}: IP limit returns 429 with bounded Retry-After and releases connection`, async () => {
    const buckets = new Map([[digest('patient-login', 'ip:203.0.113.7'), 10]]);
    const f = fixture(portal, { buckets });
    const response = await f.helpers.enforceRateLimit(request(), 'patient-login', 'alice');
    assert.equal(response.status, 429);
    assert.equal(response.headers['Cache-Control'], 'no-store');
    const retry = Number(response.headers['Retry-After']);
    assert.ok(Number.isInteger(retry) && retry > 0 && retry <= 900);
    assert.equal(f.stats().acquired, 1);
    assert.equal(f.stats().released, 1);
  });

  test(`${portal}: account limit blocks distributed requests despite a fresh IP bucket`, async () => {
    const buckets = new Map([[digest('patient-login', 'account:alice'), 10]]);
    const f = fixture(portal, { buckets });
    const response = await f.helpers.enforceRateLimit(request('203.0.113.44'), 'patient-login', 'ALICE');
    assert.equal(response.status, 429);
    assert.equal(f.stats().acquired, 2);
    assert.equal(f.stats().released, 2);
  });

  test(`${portal}: registration uses five attempts per hour, recovery five per fifteen minutes`, async () => {
    for (const [action, seconds] of [['patient-register', 3600], ['patient-recover', 900]]) {
      const buckets = new Map([[digest(action, 'ip:203.0.113.7', seconds), 4]]);
      const f = fixture(portal, { buckets });
      assert.equal(await f.helpers.enforceRateLimit(request(), action), null);
      const denied = await f.helpers.enforceRateLimit(request(), action);
      assert.equal(denied.status, 429);
      assert.ok(Number(denied.headers['Retry-After']) <= seconds);
      assert.equal(f.calls.find(c => c.type === 'query').values[1], seconds * 2);
    }
  });

  test(`${portal}: missing or short production secret fails closed before accessing database`, async () => {
    for (const badSecret of [undefined, '', 'short']) {
      const f = fixture(portal, { env: { NODE_ENV: 'production', RATE_LIMIT_SECRET: badSecret, VERCEL: '1' } });
      await assert.rejects(f.helpers.enforceRateLimit(request(), 'patient-login'), /RATE_LIMIT_SECRET/);
      assert.equal(f.stats().dbLookups, 0);
      assert.equal(f.stats().acquired, 0);
    }
  });

  test(`${portal}: non-Vercel deployment ignores client-controlled forwarding headers`, async () => {
    const f = fixture(portal, { env: { NODE_ENV: 'production', RATE_LIMIT_SECRET: secret } });
    await f.helpers.enforceRateLimit(request('1.2.3.4', { 'x-forwarded-for': '5.6.7.8', 'x-real-ip': '9.10.11.12' }), 'patient-login');
    assert.equal(f.calls.find(c => c.type === 'query').values[0], digest('patient-login', 'ip:local'));
  });

  test(`${portal}: missing Vercel header uses shared unknown identity instead of spoofable alternatives`, async () => {
    const f = fixture(portal);
    await f.helpers.enforceRateLimit(new Request('https://clinic.example', { headers: { 'x-forwarded-for': '1.2.3.4' } }), 'patient-login');
    assert.equal(f.calls.find(c => c.type === 'query').values[0], digest('patient-login', 'ip:unknown'));
  });

  for (const failAt of ['acquire', 'query']) {
    test(`${portal}: ${failAt} error fails closed and releases acquired connection`, async () => {
      const f = fixture(portal, { failAt });
      await assert.rejects(f.helpers.enforceRateLimit(request(), 'patient-login', 'alice'), /database unavailable/);
      assert.equal(f.stats().acquired, failAt === 'acquire' ? 0 : 1);
      assert.equal(f.stats().released, failAt === 'acquire' ? 0 : 1);
    });
  }

  test(`${portal}: audit storage whitelists actor/action/resource metadata without clinical or credential payload`, async () => {
    const f = fixture(portal);
    await f.helpers.auditEvent({ actorId: 42, action: 'record.create', resourceType: 'record', resourceId: 11,
      clinicalNotes: 'private clinical note', password: 'secret password', rawToken: 'secret-token', fullName: 'Patient Name' });
    const call = f.calls.find(c => c.type === 'pool-execute');
    assert.deepEqual(Array.from(call.values), [42, 'record.create', 'record', '11']);
    assert.ok(!JSON.stringify(call).includes('private clinical note'));
    assert.ok(!JSON.stringify(call).includes('secret password'));
    assert.ok(!JSON.stringify(call).includes('secret-token'));
    assert.ok(!JSON.stringify(call).includes('Patient Name'));
  });

  test(`${portal}: audit uses caller transaction connection and preserves null resource IDs`, async () => {
    const f = fixture(portal);
    const captured = [];
    await f.helpers.auditEvent({ actorId: 42, action: 'password.change', resourceType: 'user' }, {
      execute: async (sql, values) => captured.push({ sql, values }),
    });
    assert.deepEqual(Array.from(captured[0].values), [42, 'password.change', 'user', null]);
    assert.equal(f.stats().dbLookups, 0);
  });

  test(`${portal}: new-password policy rejects whitespace-only but preserves spaces in real passphrases`, () => {
    const passwords = load(portal, 'lib/password.ts', {}, {});
    assert.equal(passwords.isValidNewPassword(' '.repeat(12)), false);
    assert.equal(passwords.isValidNewPassword('\t\n'.repeat(6)), false);
    const passphrase = '  clinic passphrase  ';
    assert.equal(passwords.isValidNewPassword(passphrase), true);
    const hash = passwords.hashPassword(passphrase);
    assert.equal(passwords.verifyPassword(passphrase, hash), true);
    assert.equal(passwords.verifyPassword(passphrase.trim(), hash), false);
  });
}

for (const portal of ['patient-portal', 'admin-console']) {
  const validation = load(portal, 'lib/validation.ts', {}, {});
  const passwords = load(portal, 'lib/password.ts', {}, {});
  const routeCases = portal === 'patient-portal'
    ? [['app/api/auth/login/route.ts', 'POST'], ['app/api/auth/register/route.ts', 'POST'], ['app/api/profile/password/route.ts', 'POST']]
    : [['app/api/auth/login/route.ts', 'POST'], ['app/api/staff/route.ts', 'POST'], ['app/api/staff/route.ts', 'PATCH']];
  for (const [file, method] of routeCases) {
    test(`${portal} ${file} ${method}: bounded JSON errors return client status without account mutation`, async () => {
      let dbAccesses = 0;
      const route = load(portal, file, {
        '@/lib/validation': validation,
        '@/lib/password': passwords,
        '@/lib/security': { enforceRateLimit: async () => null },
        '@/lib/auth': {
          getAuthenticatedPatient: async () => ({ id: 1 }),
          getAuthenticatedStaff: async () => ({ id: 1, canManageStaff: true }),
        },
        '@/lib/db': { getDb: async () => { dbAccesses++; throw Error('must not access account storage'); } },
        'next/server': { NextResponse: { json: (body, options) => ({ body, status: options?.status || 200, ...options }) } },
      }, {});
      for (const [body, contentType, expectedStatus] of [
        ['not-json', 'application/json', 400],
        ['null', 'application/json', 400],
        ['[]', 'application/json', 400],
        ['{}', 'text/plain', 415],
        [JSON.stringify({ payload: 'x'.repeat(33 * 1024) }), 'application/json', 413],
      ]) {
        const result = await route[method](new Request('https://clinic.example/api', { method: 'POST', headers: { 'Content-Type': contentType }, body }));
        assert.equal(result.status, expectedStatus);
      }
      assert.equal(dbAccesses, 0);
    });
  }

  test(`${portal}: bounded JSON login continues accepting an existing short password`, async () => {
    const storedHash = passwords.hashPassword('legacy');
    let issued;
    const route = load(portal, 'app/api/auth/login/route.ts', {
      '@/lib/validation': validation,
      '@/lib/password': passwords,
      '@/lib/security': { enforceRateLimit: async () => null },
      '@/lib/auth': {
        createPatientSession: async (...args) => { issued = args; },
        createAdminSession: async (...args) => { issued = args; },
      },
      '@/lib/db': { getDb: async () => ({ pool: { query: async () => [[{ id: 42, full_name: 'Existing User', password_hash: storedHash }]] } }) },
      'next/server': { NextResponse: { json: (body, options) => ({ body, status: options?.status || 200, ...options }) } },
    }, {});
    const result = await route.POST(new Request('https://clinic.example/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'existing@example.test', password: 'legacy' }),
    }));
    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    assert.deepEqual(issued, [42, storedHash]);
  });
}
