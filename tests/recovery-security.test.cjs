const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');

function load(portal, file, mocks = {}) {
  const ts = require(path.join(root, portal, 'node_modules/typescript'));
  const source = fs.readFileSync(path.join(root, portal, file), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module, exports: module.exports, Buffer, Request, Response, console,
    require: name => Object.hasOwn(mocks, name) ? mocks[name] : require(name),
  }, { filename: file });
  return module.exports;
}

const next = { NextResponse: { json: (body, options) => Response.json(body, options) } };
const sha256 = value => createHash('sha256').update(value).digest('hex');
const request = body => new Request('https://clinic.example/api/recovery', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const validPassword = 'new recovery password';

function issuerFixture(options = {}) {
  const calls = [];
  const portal = 'admin-console';
  const staff = options.staff === undefined ? { id: 2, canManageStaff: true } : options.staff;
  const state = { tokens: [{ token_hash: 'previous-token-hash', user_id: 5, used_at: null }] };
  let draft;
  const connection = {
    beginTransaction: async () => { calls.push(['begin']); draft = structuredClone(state); },
    query: async (sql, values) => {
      calls.push([sql, values]);
      if (sql.includes("role = 'admin'")) return [options.managerRevoked ? [] : [{ password_hash: 'manager-password-hash' }]];
      if (sql.includes("role = 'patient'")) return [options.patientMissing ? [] : [{ id: 5 }]];
      throw Error(`Unexpected query: ${sql}`);
    },
    execute: async (sql, values) => {
      calls.push([sql, values]);
      if (sql.startsWith('UPDATE clinic.password_reset_tokens')) {
        for (const token of draft.tokens) if (token.user_id === values[0] && token.used_at === null) token.used_at = 'used';
      } else if (sql.startsWith('INSERT INTO clinic.password_reset_tokens')) {
        draft.tokens.push({ token_hash: values[0], user_id: values[1], used_at: null });
      } else throw Error(`Unexpected mutation: ${sql}`);
      return [{ affectedRows: 1 }];
    },
    commit: async () => { calls.push(['commit']); Object.assign(state, draft); },
    rollback: async () => { calls.push(['rollback']); draft = undefined; },
    release: () => calls.push(['release']),
  };
  const route = load(portal, 'app/api/recovery/route.ts', {
    'next/server': next,
    '@/lib/validation': load(portal, 'lib/validation.ts'),
    '@/lib/auth': { getAuthenticatedStaff: async () => staff },
    '@/lib/password': { verifyPassword: (password, hash) => password === 'correct-current-password' && hash === 'manager-password-hash' },
    '@/lib/db': { getDb: async () => { calls.push(['getDb']); return { pool: { getConnection: async () => connection } }; } },
    '@/lib/security': {
      enforceRateLimit: async () => options.limited ? Response.json({ error: 'limited' }, { status: 429 }) : null,
      auditEvent: async (event, executor) => {
        calls.push(['audit', event]);
        assert.equal(executor, connection);
        if (options.auditFails) throw Error('audit unavailable');
      },
    },
  });
  return { route, calls, state };
}

for (const [name, staff, expected] of [
  ['unauthenticated staff', null, 401],
  ['non-manager staff', { id: 2, canManageStaff: false }, 403],
]) {
  test(`recovery issue rejects ${name} before accessing the database`, async () => {
    const { route, calls } = issuerFixture({ staff });
    const response = await route.POST(request({ patientId: 5, currentPassword: 'correct-current-password' }));
    assert.equal(response.status, expected);
    assert.equal(calls.length, 0);
  });
}

test('recovery issue rechecks manager permission and requires the current password', async () => {
  for (const options of [{}, { managerRevoked: true }]) {
    const { route, calls, state } = issuerFixture(options);
    const response = await route.POST(request({ patientId: 5, currentPassword: options.managerRevoked ? 'correct-current-password' : 'wrong' }));
    assert.equal(response.status, 403);
    assert.ok(calls.some(([sql]) => sql.includes('can_manage_staff = 1 FOR UPDATE')));
    assert.ok(calls.some(([sql]) => sql === 'rollback'));
    assert.ok(!calls.some(([sql]) => sql.startsWith('INSERT') || sql.startsWith('UPDATE')));
    assert.equal(state.tokens[0].used_at, null);
  }
});

test('recovery issue validates the target patient before invalidating previous codes', async () => {
  const { route, calls, state } = issuerFixture({ patientMissing: true });
  const response = await route.POST(request({ patientId: 5, currentPassword: 'correct-current-password' }));
  assert.equal(response.status, 404);
  assert.ok(calls.some(([sql]) => sql === 'rollback'));
  assert.ok(!calls.some(([sql]) => sql.startsWith('UPDATE') || sql.startsWith('INSERT')));
  assert.equal(state.tokens[0].used_at, null);
});

test('recovery issue rejects IDs outside the unsigned schema bound before database access', async () => {
  for (const patientId of [4294967296, Number.MAX_SAFE_INTEGER, 0, -1, 1.5, '5', true]) {
    const { route, calls } = issuerFixture();
    const response = await route.POST(request({ patientId, currentPassword: 'correct-current-password' }));
    assert.equal(response.status, 400);
    assert.equal(calls.length, 0);
  }
});

test('recovery issue persists a digest with a 15-minute PostgreSQL expiry and returns the raw code only once', async () => {
  const { route, calls, state } = issuerFixture();
  const response = await route.POST(request({ patientId: 5, currentPassword: 'correct-current-password' }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  const body = await response.json();
  assert.match(body.token, /^[a-f0-9]{64}$/);
  assert.equal(body.expiresInMinutes, 15);
  const insert = calls.find(([sql]) => sql.startsWith('INSERT INTO clinic.password_reset_tokens'));
  assert.match(insert[0], /CURRENT_TIMESTAMP \+ INTERVAL '15 minutes'/);
  assert.equal(insert[1][0], sha256(body.token));
  assert.equal(insert[1][1], 5);
  assert.ok(!JSON.stringify(calls).includes(body.token));
  assert.equal(state.tokens[0].used_at, 'used');
  assert.equal(state.tokens[1].token_hash, sha256(body.token));
  const audit = calls.find(([sql]) => sql === 'audit')[1];
  assert.deepEqual(Object.keys(audit).sort(), ['action', 'actorId', 'resourceId', 'resourceType']);
  assert.equal(audit.action, 'recovery.issued');
  assert.ok(calls.findIndex(([sql]) => sql === 'audit') < calls.findIndex(([sql]) => sql === 'commit'));
});

test('recovery issue rolls back code insertion and previous-code invalidation if auditing fails', async () => {
  const { route, calls, state } = issuerFixture({ auditFails: true });
  const response = await route.POST(request({ patientId: 5, currentPassword: 'correct-current-password' }));
  assert.equal(response.status, 500);
  assert.deepEqual(state.tokens, [{ token_hash: 'previous-token-hash', user_id: 5, used_at: null }]);
  assert.ok(calls.some(([sql]) => sql === 'rollback'));
  assert.ok(!calls.some(([sql]) => sql === 'commit'));
  assert.ok(calls.some(([sql]) => sql === 'release'));
});

function consumeFixture(options = {}) {
  const portal = 'patient-portal';
  const token = 'a'.repeat(64);
  const secondToken = 'b'.repeat(64);
  const calls = [];
  const state = {
    password: 'old-hash', sessions: [1, 2],
    tokens: [
      { token_hash: sha256(token), user_id: 5, used_at: options.used ? 'used' : null, expired: !!options.expired },
      { token_hash: sha256(secondToken), user_id: 5, used_at: null, expired: false },
    ],
  };
  let draft;
  const connection = {
    beginTransaction: async () => { calls.push(['begin']); draft = structuredClone(state); },
    query: async (sql, values) => {
      calls.push([sql, values]);
      if (sql.includes('FROM clinic.users')) {
        if (options.invalidatedDuringLock) draft.tokens[0].used_at = 'used';
        if (options.expiredDuringLock) draft.tokens[0].expired = true;
        return [options.patientMissing ? [] : [{ id: 5 }]];
      }
      const row = draft.tokens.find(item => item.token_hash === values[0] && item.used_at === null && !item.expired);
      return [row ? [{ user_id: row.user_id }] : []];
    },
    execute: async (sql, values) => {
      calls.push([sql, values]);
      if (sql.startsWith('UPDATE clinic.users')) draft.password = values[0];
      else if (sql.startsWith('DELETE FROM clinic.sessions')) draft.sessions = [];
      else if (sql.startsWith('UPDATE clinic.password_reset_tokens')) {
        for (const item of draft.tokens) if (item.user_id === values[0] && item.used_at === null) item.used_at = 'used';
      } else throw Error(`Unexpected mutation: ${sql}`);
      return [{ affectedRows: 1 }];
    },
    commit: async () => { calls.push(['commit']); Object.assign(state, draft); },
    rollback: async () => { calls.push(['rollback']); draft = undefined; },
    release: () => calls.push(['release']),
  };
  const passwords = load(portal, 'lib/password.ts');
  const route = load(portal, 'app/api/auth/recover/route.ts', {
    'next/server': next,
    '@/lib/validation': load(portal, 'lib/validation.ts'),
    '@/lib/password': passwords,
    '@/lib/db': { getDb: async () => { calls.push(['getDb']); return { pool: { getConnection: async () => connection } }; } },
    '@/lib/security': {
      enforceRateLimit: async () => options.limited ? Response.json({ error: 'limited' }, { status: 429 }) : null,
      auditEvent: async (event, executor) => {
        calls.push(['audit', event]);
        assert.equal(executor, connection);
        if (options.auditFails) throw Error('audit unavailable');
      },
    },
  });
  return { route, token, secondToken, calls, state, passwords };
}

test('recovery consume rejects malformed tokens and invalid passwords without database access', async () => {
  for (const body of [
    { token: 'invalid', newPassword: validPassword },
    { token: 'a'.repeat(64), newPassword: 'short' },
    { token: 'a'.repeat(64), newPassword: 'x'.repeat(129) },
    { token: 123, newPassword: validPassword },
  ]) {
    const { route, calls } = consumeFixture();
    assert.equal((await route.POST(request(body))).status, 400);
    assert.equal(calls.length, 0);
  }
});

for (const [description, options, suppliedToken] of [
  ['unknown', {}, 'c'.repeat(64)], ['expired', { expired: true }], ['already-used', { used: true }],
]) {
  test(`recovery consume rejects ${description} tokens without account writes`, async () => {
    const { route, token, calls, state } = consumeFixture(options);
    const response = await route.POST(request({ token: suppliedToken || token, newPassword: validPassword }));
    assert.equal(response.status, 400);
    assert.equal(state.password, 'old-hash');
    assert.deepEqual(state.sessions, [1, 2]);
    assert.ok(calls.some(([sql]) => sql.includes('expires_at > clock_timestamp() AND used_at IS NULL')));
    assert.ok(!calls.some(([sql]) => sql.includes('FOR UPDATE')));
    assert.ok(!calls.some(([sql]) => sql.startsWith('UPDATE') || sql.startsWith('DELETE')));
    assert.ok(calls.some(([sql]) => sql === 'rollback'));
    assert.ok(calls.some(([sql]) => sql === 'release'));
  });
}

test('recovery consume hashes the new password and revokes all sessions and recovery codes atomically', async () => {
  const { route, token, calls, state, passwords } = consumeFixture();
  const response = await route.POST(request({ token, newPassword: validPassword }));
  assert.equal(response.status, 200);
  assert.equal(passwords.verifyPassword(validPassword, state.password), true);
  assert.notEqual(state.password, validPassword);
  assert.deepEqual(state.sessions, []);
  assert.ok(state.tokens.every(item => item.used_at === 'used'));
  const lookup = calls.find(([sql]) => sql.startsWith('SELECT user_id'));
  assert.equal(lookup[1][0], sha256(token));
  assert.ok(!JSON.stringify(calls).includes(token));
  assert.ok(!JSON.stringify(calls).includes(validPassword));
  assert.ok(calls.findIndex(([sql]) => sql === 'audit') < calls.findIndex(([sql]) => sql === 'commit'));
  assert.ok(!calls.some(([sql]) => sql === 'rollback'));
});

test('recovery consume locks the patient before token rows and revalidates after locking', async () => {
  const { route, token, calls } = consumeFixture();
  assert.equal((await route.POST(request({ token, newPassword: validPassword }))).status, 200);
  const initialTokenLookup = calls.findIndex(([sql]) => sql.includes('FROM clinic.password_reset_tokens'));
  const userLock = calls.findIndex(([sql]) => sql.includes('FROM clinic.users') && sql.includes('FOR UPDATE'));
  const tokenLock = calls.findIndex(([sql]) => sql.includes('FROM clinic.password_reset_tokens') && sql.includes('FOR UPDATE'));
  assert.ok(initialTokenLookup < userLock);
  assert.ok(userLock < tokenLock);
  assert.ok(!calls[initialTokenLookup][0].includes('FOR UPDATE'));
  assert.equal(calls[tokenLock][1][1], 5);
  assert.ok(calls[tokenLock][0].includes('AND user_id = ?'));
});

for (const option of ['invalidatedDuringLock', 'expiredDuringLock', 'patientMissing']) {
  test(`recovery consume makes no account writes when ${option}`, async () => {
    const { route, token, calls, state } = consumeFixture({ [option]: true });
    assert.equal((await route.POST(request({ token, newPassword: validPassword }))).status, 400);
    assert.equal(state.password, 'old-hash');
    assert.deepEqual(state.sessions, [1, 2]);
    assert.ok(!calls.some(([sql]) => sql.startsWith('UPDATE') || sql.startsWith('DELETE')));
    assert.ok(calls.some(([sql]) => sql === 'rollback'));
  });
}

test('recovery consume cannot reuse the submitted code or another code invalidated by the reset', async () => {
  const { route, token, secondToken, calls, state } = consumeFixture();
  assert.equal((await route.POST(request({ token, newPassword: validPassword }))).status, 200);
  const savedHash = state.password;
  calls.length = 0;
  for (const candidate of [token, secondToken]) {
    assert.equal((await route.POST(request({ token: candidate, newPassword: 'another new password' }))).status, 400);
  }
  assert.equal(state.password, savedHash);
  assert.ok(!calls.some(([sql]) => sql.startsWith('UPDATE') || sql.startsWith('DELETE')));
});

test('recovery consume rolls back password change, sessions and token consumption when audit fails', async () => {
  const { route, token, calls, state } = consumeFixture({ auditFails: true });
  const response = await route.POST(request({ token, newPassword: validPassword }));
  assert.equal(response.status, 500);
  assert.equal(state.password, 'old-hash');
  assert.deepEqual(state.sessions, [1, 2]);
  assert.ok(state.tokens.every(item => item.used_at === null));
  assert.ok(calls.some(([sql]) => sql === 'rollback'));
  assert.ok(!calls.some(([sql]) => sql === 'commit'));
  assert.ok(calls.some(([sql]) => sql === 'release'));
});

test('recovery rate-limit responses stop issuance and consumption before account access', async () => {
  for (const fixture of [issuerFixture, consumeFixture]) {
    const { route, calls } = fixture({ limited: true });
    const response = await route.POST(request({ token: 'a'.repeat(64), newPassword: validPassword, patientId: 5, currentPassword: 'correct-current-password' }));
    assert.equal(response.status, 429);
    assert.equal(calls.length, 0);
  }
});
