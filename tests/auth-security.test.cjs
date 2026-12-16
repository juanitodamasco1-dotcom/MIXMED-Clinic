const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');

function load(portal, file, mocks = {}, environment = 'production', environmentOverrides = {}) {
  const ts = require(path.join(root, portal, 'node_modules/typescript'));
  const source = fs.readFileSync(path.join(root, portal, file), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module, exports: module.exports, console, Buffer, URL,
    process: { env: { NODE_ENV: environment, ...environmentOverrides } },
    require: (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name),
  }, { filename: file });
  return module.exports;
}

for (const [portal, kind, role, cookieName, hours] of [
  ['patient-portal', 'Patient', 'patient', 'mixmed_patient_sid', 168],
  ['admin-console', 'Admin', 'admin', 'mixmed_admin_sid', 8],
]) {
  const passwords = load(portal, 'lib/password.ts');
  test(`${portal}: passwords use independent salts, enforce new policy and preserve old logins`, () => {
    const first = passwords.hashPassword('legacy');
    assert.equal(passwords.verifyPassword('legacy', first), true);
    assert.equal(passwords.verifyPassword('wrong', first), false);
    assert.notEqual(passwords.hashPassword('legacy'), first);
    assert.equal(passwords.isValidNewPassword('x'.repeat(11)), false);
    assert.equal(passwords.isValidNewPassword('x'.repeat(12)), true);
    assert.equal(passwords.isValidNewPassword('x'.repeat(128)), true);
    assert.equal(passwords.isValidNewPassword('x'.repeat(129)), false);
    assert.equal(passwords.verifyPassword('legacy', 'scrypt$bad$not-a-hash'), false);
    assert.equal(passwords.verifyPassword('x'.repeat(129), first), false);
  });

  function fixture(options = {}) {
    const calls = [], cookieWrites = [];
    const oldToken = options.token ?? 'a'.repeat(64);
    const connection = {
      beginTransaction: async () => calls.push(['begin']),
      query: async (sql, values) => { calls.push([sql, values]); return [[{ password_hash: options.passwordHash ?? "expected-hash" }]]; },
      execute: async (sql, values) => { calls.push([sql, values]); return [{ affectedRows: options.affectedRows ?? 1 }]; },
      commit: async () => calls.push(['commit']),
      rollback: async () => calls.push(['rollback']),
      release: () => calls.push(['release']),
    };
    const pool = {
      execute: async (sql, values) => { calls.push([sql, values]); return [{ affectedRows: options.sessionAffectedRows ?? 1 }]; },
      query: async (sql, values) => { calls.push([sql, values]); return [[]]; },
      getConnection: async () => connection,
    };
    const auth = load(portal, 'lib/auth.ts', {
      'next/headers': { cookies: async () => ({
        get: (name) => name === cookieName ? { value: oldToken } : undefined,
        set: (value) => cookieWrites.push(value), delete: () => {},
      }) },
      '@/lib/db': { getDb: async () => ({ pool }) },
      '@/lib/security': { auditEvent: async () => { calls.push(['audit']); if (options.auditFails) throw Error('audit unavailable'); } },
    }, options.environment);
    return { auth, calls, cookieWrites, oldToken };
  }

  test(`${portal}: login rotates prior cookie and persists only token digest with secure expiry`, async () => {
    const { auth, calls, cookieWrites, oldToken } = fixture();
    await auth[`create${kind}Session`](42);
    const replacement = cookieWrites[0];
    assert.equal(replacement.secure, true);
    assert.equal(replacement.httpOnly, true);
    assert.equal(replacement.sameSite, 'lax');
    assert.equal(replacement.maxAge, hours * 3600);
    assert.notEqual(replacement.value, oldToken);
    assert.match(replacement.value, /^[a-f0-9]{64}$/);
    const previousDigest = createHash('sha256').update(oldToken).digest('hex');
    assert.ok(calls.some(([sql, values]) => sql.includes('DELETE FROM clinic.sessions WHERE id') && values[0] === previousDigest));
    const inserted = calls.find(([sql]) => sql.includes('INSERT INTO clinic.sessions'));
    assert.equal(inserted[1][0], createHash('sha256').update(replacement.value).digest('hex'));
    assert.notEqual(inserted[1][0], replacement.value);
    assert.ok(inserted[0].includes(`'${role}'`));
    assert.ok(inserted[0].includes(`NOW() + INTERVAL '${hours} hours'`));
    assert.ok(!inserted[0].includes('DATE_ADD'));
  });

  test(`${portal}: stale login verification cannot issue a session after password reset`, async () => {
    const { auth, calls, cookieWrites } = fixture({ passwordHash: "replacement-hash" });
    await assert.rejects(auth[`create${kind}Session`](42, "old-hash"));
    assert.equal(cookieWrites.length, 0);
    assert.ok(calls.some(([sql]) => sql.includes("FOR UPDATE")));
    assert.ok(calls.some(([sql]) => sql === "rollback"));
    assert.ok(!calls.some(([sql]) => sql.includes("INSERT INTO clinic.sessions")));
  });

  test(`${portal}: malformed cookie does not query database`, async () => {
    const { auth, calls } = fixture({ token: 'malformed' });
    assert.equal(await auth[kind === 'Patient' ? 'getAuthenticatedPatient' : 'getAuthenticatedStaff'](), null);
    assert.equal(calls.length, 0);
  });

  test(`${portal}: password changes atomically revoke every session and unused recovery code`, async () => {
    const { auth, calls } = fixture();
    assert.equal(await auth.replacePasswordAndRevokeSessions(42, 'old', 'new'), true);
    assert.ok(calls.find(([sql, values]) => sql.includes('password_hash = ? WHERE id = ? AND password_hash = ?') && values[2] === 'old'));
    assert.ok(calls.find(([sql, values]) => sql === 'DELETE FROM clinic.sessions WHERE user_id = ?' && values[0] === 42));
    const resetIndex = calls.findIndex(([sql, values]) => sql === 'UPDATE clinic.password_reset_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL' && values[0] === 42);
    assert.ok(resetIndex > calls.findIndex(([sql]) => sql === 'DELETE FROM clinic.sessions WHERE user_id = ?'));
    assert.ok(resetIndex < calls.findIndex(([sql]) => sql === 'audit'));
    assert.ok(calls.findIndex(([sql]) => sql === 'audit') < calls.findIndex(([sql]) => sql === 'commit'));
    assert.equal(calls.at(-1)[0], 'release');
  });

  test(`${portal}: stale password cannot overwrite a concurrent change`, async () => {
    const { auth, calls } = fixture({ affectedRows: 0 });
    assert.equal(await auth.replacePasswordAndRevokeSessions(42, 'old', 'new'), false);
    assert.ok(calls.some(([sql]) => sql === 'rollback'));
    assert.ok(!calls.some(([sql]) => sql === 'commit' || sql.includes('DELETE FROM clinic.sessions') || sql.includes('UPDATE clinic.password_reset_tokens')));
  });

  test(`${portal}: failed audit rolls password change and revocation back`, async () => {
    const { auth, calls } = fixture({ auditFails: true });
    await assert.rejects(auth.replacePasswordAndRevokeSessions(42, 'old', 'new'));
    assert.ok(calls.some(([sql]) => sql.includes('UPDATE clinic.password_reset_tokens')));
    assert.ok(calls.some(([sql]) => sql === 'rollback'));
    assert.ok(!calls.some(([sql]) => sql === 'commit'));
    assert.equal(calls.at(-1)[0], 'release');
  });
}

test('staff provisioning rejects ordinary staff before parsing body or touching database', async () => {
  let touched = false;
  const route = load('admin-console', 'app/api/staff/route.ts', {
    'next/server': { NextResponse: { json: (body, options) => ({ body, ...options }) } },
    '@/lib/auth': { getAuthenticatedStaff: async () => ({ id: 1, canManageStaff: false }) },
    '@/lib/db': { getDb: async () => { touched = true; throw Error('must not execute'); } },
    '@/lib/password': {},
    '@/lib/security': {},
    '@/lib/validation': {},
  });
  const result = await route.POST({ json: async () => { touched = true; } });
  assert.equal(result.status, 403);
  assert.equal(touched, false);
});


for (const portal of ['patient-portal', 'admin-console']) {
  const { pgOptions } = load(portal, 'lib/postgres-config.ts');
  const productionEnv = {
    NODE_ENV: 'production', DATABASE_URL: 'postgresql://clinic_app:test-only-password@pooler.example.test:6543/postgres',
  };
  test(`${portal}: PostgreSQL configuration requires hosted credentials and verified TLS`, () => {
    const options = pgOptions(productionEnv);
    assert.equal(options.ssl.rejectUnauthorized, true);
    assert.equal(options.ssl.minVersion, 'TLSv1.2');
    assert.equal(options.max, 3);
    for (const url of [
      '', 'postgresql://clinic_app@pooler.example.test/postgres',
      'postgresql://:password@pooler.example.test/postgres',
      'postgresql://clinic_app:password@pooler.example.test/',
      'postgresql://clinic_app:password@localhost/postgres',
      'postgresql://clinic_app:password@127.0.0.1/postgres',
      'mysql://clinic_app:password@db.example.test/clinic',
      'postgresql://clinic_app:password@db.example.test:65536/clinic',
    ]) assert.throws(() => pgOptions({ ...productionEnv, DATABASE_URL: url }));
    for (const limit of ['0', '11', '1.5']) assert.throws(() => pgOptions({ ...productionEnv, DATABASE_CONNECTION_LIMIT: limit }));
    assert.throws(() => pgOptions({ ...productionEnv, NODE_ENV: 'development', VERCEL: '1', DATABASE_URL: 'postgresql://clinic_app:password@localhost/postgres' }));
  });
  test(`${portal}: PostgreSQL rejects API URLs and connection-string TLS overrides`, () => {
    for (const url of ['https://ijzajozmxncqukwglzlw.supabase.co', 'ijzajozmxncqukwglzlw.supabase.co']) {
      assert.throws(() => pgOptions({ ...productionEnv, DATABASE_URL: url }));
    }
    for (const option of ['sslmode=disable', 'sslmode=no-verify', 'sslmode=require', 'sslcert=file', 'sslkey=file', 'sslrootcert=file', 'ssl=false', 'options=unsafe']) {
      assert.throws(() => pgOptions({ ...productionEnv, DATABASE_URL: productionEnv.DATABASE_URL + '?' + option }));
    }
  });
  test(`${portal}: supplied CA retains certificate verification and decodes escaped newlines`, () => {
    const options = pgOptions({ ...productionEnv, DATABASE_SSL_CA: 'BEGIN\\nCA\\nEND' });
    assert.equal(options.ssl.ca, 'BEGIN\nCA\nEND');
    assert.equal(options.ssl.rejectUnauthorized, true);
  });

  test(`${portal}: production headers protect HTML and mark API responses private`, async () => {
    const config = load(portal, 'next.config.ts').default;
    const rules = await config.headers();
    const headers = new Map(rules.find(rule => rule.source === '/:path*').headers.map(({ key, value }) => [key, value]));
    assert.equal(config.poweredByHeader, false);
    assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(headers.get('X-Frame-Options'), 'DENY');
    assert.equal(headers.get('Referrer-Policy'), 'no-referrer');
    assert.match(headers.get('Strict-Transport-Security'), /max-age=/);
    const csp = headers.get('Content-Security-Policy');
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /form-action 'self'/);
    assert.match(csp, /base-uri 'none'/);
    assert.doesNotMatch(csp, /unsafe-eval/);
    const apiHeaders = new Map(rules.find(rule => rule.source === '/api/:path*').headers.map(({ key, value }) => [key, value]));
    assert.match(apiHeaders.get('Cache-Control'), /private.*no-store/);
  });

  function proxyFixture(environmentOverrides = { APP_ORIGIN: 'https://clinic.example.test' }) {
    return load(portal, 'proxy.ts', {
      'next/server': { NextResponse: {
        next: () => ({ status: 200, headers: new Map() }),
        json: (body, options) => ({ body, status: options.status, headers: new Map(Object.entries(options.headers || {})) }),
      } },
    }, 'production', environmentOverrides).proxy;
  }
  function proxyRequest(method = 'POST', override = {}, pathname = '/api/auth/login') {
    const fields = {
      origin: 'https://clinic.example.test', 'content-type': 'application/json',
      'sec-fetch-site': 'same-origin', ...override,
    };
    return { method, nextUrl: { origin: 'https://clinic.example.test', pathname }, headers: { get: key => fields[key] ?? null } };
  }
  test(`${portal}: API proxy rejects cross-origin and missing-origin writes with private 403`, () => {
    const proxy = proxyFixture();
    for (const overrides of [
      { origin: 'https://attacker.example.test' }, { origin: null },
      { 'sec-fetch-site': 'cross-site' },
    ]) {
      const response = proxy(proxyRequest('POST', overrides));
      assert.equal(response.status, 403);
      assert.match(response.headers.get('Cache-Control'), /private.*no-store/);
    }
    const allowed = proxy(proxyRequest());
    assert.equal(allowed.status, 200);
    assert.match(allowed.headers.get('Cache-Control'), /private.*no-store/);
  });
  test(`${portal}: API proxy fails closed without production origin and preserves JSON/body guards`, () => {
    assert.equal(proxyFixture({})(proxyRequest()).status, 503);
    const proxy = proxyFixture();
    assert.equal(proxy(proxyRequest('POST', { 'content-type': 'text/plain' })).status, 415);
    assert.equal(proxy(proxyRequest('POST', { 'content-length': String(751 * 1024) })).status, 413);
    assert.equal(proxy(proxyRequest('POST', { 'content-type': null }, '/api/auth/logout')).status, 200);
    assert.equal(proxy(proxyRequest('DELETE', { 'content-type': null }, '/api/records/123')).status, 200);
  });
  test(`${portal}: read requests also remain private and uncached`, () => {
    const response = proxyFixture()(proxyRequest('GET', { origin: null, 'content-type': null }));
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Cache-Control'), /private.*no-store/);
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  });
}
