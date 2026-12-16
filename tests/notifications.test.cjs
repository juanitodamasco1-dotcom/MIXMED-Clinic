const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const ts = require(path.join(root, 'admin-console/node_modules/typescript'));
const { PGlite } = require(path.join(root, 'patient-portal/node_modules/@electric-sql/pglite'));
function load(file, mocks) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(root, 'admin-console', file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, Request, Response, Buffer, console, require: name => mocks[name] }, { filename: file });
  return module.exports;
}
test('staff notification feed shows registration and schedule responses with per-staff persistent unread state', async () => {
  const db = new PGlite();
  try {
    await db.exec(fs.readFileSync(path.join(root, 'database/postgres/schema.sql'), 'utf8'));
    await db.exec("INSERT INTO clinic.users(id,full_name,password_hash,role) VALUES (1,'Staff One','hash','admin'),(2,'Staff Two','hash','admin'),(3,'Test Patient','hash','patient');");
    await db.exec("INSERT INTO clinic.audit_logs(actor_id,action,resource_type,resource_id) VALUES (3,'appointment.approve','appointment','7'),(3,'appointment.decline','appointment','8'),(3,'appointment.cancel','appointment','9'),(3,'profile.update','user','3'),(1,'appointment.suggest','appointment','7');");
    let staffId = 1;
    const validation = load('lib/validation.ts', {});
    const route = load('app/api/notifications/route.ts', {
      'next/server': { NextResponse: { json: (body, init) => Response.json(body, init) } },
      '@/lib/auth': { getAuthenticatedStaff: async () => staffId ? { id: staffId } : null },
      '@/lib/db': { getDb: async () => ({ pool: { query: async (sql, values) => {
        let n = 0; const result = await db.query(sql.replace(/\?/g, () => '$' + (++n)), values);
        return [result.rows];
      } } }) },
      '@/lib/security': { auditEvent: async event => db.query('INSERT INTO clinic.audit_logs(actor_id,action,resource_type,resource_id) VALUES ($1,$2,$3,$4)', [event.actorId,event.action,event.resourceType,event.resourceId]) },
      '@/lib/validation': validation,
    });
    let response = await route.GET(); assert.equal(response.status, 200);
    let feed = await response.json();
    assert.equal(feed.unreadCount, 4);
    assert.deepEqual(feed.notifications.map(n => n.action).sort(), ['appointment.approve','appointment.cancel','appointment.decline','patient.register']);
    const mark = body => route.PATCH(new Request('https://clinic.test/api/notifications', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
    const marked = await mark({ readThrough: feed.readThrough }); assert.equal(marked.status, 200, JSON.stringify({feed, result:await marked.json()}));
    assert.equal((await (await route.GET()).json()).unreadCount, 0);
    await db.exec("INSERT INTO clinic.audit_logs(actor_id,action,resource_type,resource_id) VALUES (3,'appointment.create','appointment','10')");
    feed = await (await route.GET()).json(); assert.equal(feed.unreadCount, 1);
    assert.equal(feed.notifications[0].resourceId, '10');
    staffId = 2;
    assert.equal((await (await route.GET()).json()).unreadCount, 6);
    assert.equal((await mark({ readThrough: '2099-01-01' })).status, 400);
    assert.equal((await mark({ readThrough: 'invalid' })).status, 400);
    staffId = null;
    assert.equal((await route.GET()).status, 401);
    assert.equal((await mark({ readThrough: feed.readThrough })).status, 401);
  } finally { await db.close(); }
});
