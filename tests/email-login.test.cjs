const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const ts = require(path.join(root, 'admin-console/node_modules/typescript'));
const { PGlite } = require(path.join(root, 'patient-portal/node_modules/@electric-sql/pglite'));
function load(portal, file, mocks = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(root, portal, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, Request, Response, Buffer, console, require: name => name in mocks ? mocks[name] : require(name) });
  return module.exports;
}
const request = body => new Request('https://clinic.test/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
test('email login normalizes addresses, keeps portal roles separate, and never falls back to names', async () => {
  const db = new PGlite();
  try {
    await db.exec(fs.readFileSync(path.join(root, 'database/postgres/schema.sql'), 'utf8'));
    const passwords = load('patient-portal', 'lib/password.ts');
    const password = 'Test-only-password-123';
    const hash = passwords.hashPassword(password);
    await db.query("INSERT INTO clinic.users(full_name,email,password_hash,role) VALUES ('Same Name','staff@gmail.com',$1,'admin'),('Same Name','patient@example.test',$1,'patient'),('Legacy Name',NULL,$1,'patient')", [hash]);
    await assert.rejects(db.query("INSERT INTO clinic.users(full_name,email,password_hash,role) VALUES ('Different Name','PATIENT@example.test',$1,'patient')", [hash]), error => error.code === '23505');
    // A display name can be shared by patients; only email is the login identifier.
    await db.query("INSERT INTO clinic.users(full_name,email,password_hash,role) VALUES ('Same Name','other@example.test',$1,'patient')", [hash]);
    for (const [portal, email, wrongEmail, sessionName] of [
      ['admin-console', 'staff@gmail.com', 'patient@example.test', 'createAdminSession'],
      ['patient-portal', 'patient@example.test', 'staff@gmail.com', 'createPatientSession'],
    ]) {
      let sessions = 0;
      const route = load(portal, 'app/api/auth/login/route.ts', {
        'next/server': { NextResponse: { json: (body, options) => Response.json(body, options) } },
        '@/lib/validation': load(portal, 'lib/validation.ts'),
        '@/lib/password': passwords,
        '@/lib/security': { enforceRateLimit: async () => null },
        '@/lib/auth': { [sessionName]: async () => { sessions++; } },
        '@/lib/db': { getDb: async () => ({ pool: { query: async (sql, values) => {
          let index = 0;
          return [(await db.query(sql.replace(/\?/g, () => '$' + (++index)), values)).rows];
        } } }) },
      });
      assert.equal((await route.POST(request({ email: '  ' + email.toUpperCase() + '  ', password }))).status, 200);
      assert.equal(sessions, 1);
      for (const body of [{ email: wrongEmail, password }, { email, password: 'incorrect' }, { email: 'missing@example.test', password }]) {
        assert.equal((await route.POST(request(body))).status, 401);
      }
      for (const body of [{ fullName: 'Same Name', password }, { email: 'Same Name', password }, { email: 'invalid@', password }]) {
        assert.equal((await route.POST(request(body))).status, 400);
      }
      assert.equal(sessions, 1);
    }
  } finally { await db.close(); }
});
for (const portal of ['patient-portal','admin-console']) test(`${portal}: validates email without requiring Gmail or Google authentication`, () => {
  const { emailAddress } = load(portal, 'lib/validation.ts');
  assert.equal(emailAddress(' Person+tag@gmail.com '), 'person+tag@gmail.com');
  assert.equal(emailAddress('USER@EXAMPLE.TEST'), 'user@example.test');
  for (const email of ['', null, 'name', 'a@', 'a b@example.com', '.a@example.com', 'a..b@example.com', 'a.@example.com', 'a@example..com']) assert.throws(() => emailAddress(email));
});
