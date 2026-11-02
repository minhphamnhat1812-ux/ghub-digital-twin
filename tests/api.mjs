import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const base = 'http://127.0.0.1:3000';
const vars = Object.fromEntries((await readFile('.dev.vars', 'utf8')).trim().split(/\r?\n/).filter(line=>line.includes('=')).map(line => { const i = line.indexOf('='); return [line.slice(0, i), line.slice(i + 1)]; }));
const login = await fetch(base + '/api/admin/auth', { method: 'POST', body: JSON.stringify({ username: vars.ADMIN_USER, password: vars.ADMIN_PASS }) });
assert.equal(login.status, 200);
const { token } = await login.json();
const id = 'regression_persistent_pin';
const save = async (action, payload) => fetch(base + '/api/admin/save', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify({ action, payload }) });
if (!process.argv.includes('--verify')) {
  const response = await save('save_pin', { pin: { id, project: 'mgc', title: 'Persistence regression fixture', lng: 105.98, lat: 20.95, color: '#10b981' } });
  assert.equal(response.status, 200, await response.text());
  console.log('Real workerd: authenticated write committed. Restart the dev server, then run node tests/api.mjs --verify.');
} else {
  const state = (await (await fetch(base + '/api/cms/state')).json()).state;
  assert.ok(state.customPins.some(pin => pin.id === id), 'saved state must survive runtime restart');
  assert.equal((await save('delete_pin', { id })).status, 200);
  console.log('Real workerd: persisted state survived restart; regression fixture removed.');
}
const unauthorized = await fetch(base + '/api/admin/save', { method: 'POST', body: '{}' });
assert.equal(unauthorized.status, 401);
console.log('Real workerd: unauthorized writes blocked.');
