const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('masked Supabase setup rejects other projects/TLS overrides and preserves dotenv fixtures', { skip: process.platform !== 'win32' }, () => {
  const result = spawnSync('pwsh', ['-NoProfile', '-File', path.join(__dirname, 'connect-supabase.test.ps1')], {
    cwd: path.resolve(__dirname, '..'), encoding: 'utf8', timeout: 30000,
    windowsHide: true,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /fixture checks passed/);
});
