import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../_worker.js', import.meta.url), 'utf8');
const { default: worker, CmsStore } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const env = { ADMIN_USER: 'tester', ADMIN_PASS: 'a-unique-test-password', JWT_SECRET: 'test-signing-secret-that-is-at-least-32-chars' };
const call = (path, body, extra = {}, token) => worker.fetch(new Request(`https://example.test${path}`, {
  method: body === undefined ? 'GET' : 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) })
}), { ...env, ...extra });

test('configured admin password cannot be bypassed using admin or admin123', async () => {
  for (const password of ['admin', 'admin123']) {
    assert.equal((await call('/api/admin/auth', { username: env.ADMIN_USER, password })).status, 401);
  }
});

test('admin access fails closed when secrets are not configured', async () => {
  const response = await worker.fetch(new Request('https://example.test/api/admin/auth', {
    method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin' })
  }), {});
  assert.equal(response.status, 503);
});

test('writes without durable storage never report success', async () => {
  const login = await (await call('/api/admin/auth', { username: env.ADMIN_USER, password: env.ADMIN_PASS })).json();
  const response = await call('/api/admin/save', { action: 'update_unit', payload: { project: 'mgc', code: 'L1-01', changes: { status: 'sold' } } }, {}, login.token);
  assert.equal(response.status, 503);
});

test('CMS runtime initializes on portal without a showroom global', async () => {
  const code = await readFile(new URL('../cms_sync_engine.js', import.meta.url), 'utf8');
  const listeners = [];
  const window = { addEventListener: (...args) => listeners.push(args) };
  const document = { readyState: 'loading', getElementById: () => null, addEventListener: (...args) => listeners.push(args) };
  assert.doesNotThrow(() => vm.runInNewContext(code, { window, document, localStorage: { getItem: () => null }, console, setTimeout, setInterval }));
});

function namespace({ fail = false } = {}) {
  const data = new Map();
  let queue = Promise.resolve();
  const storage = {
    get: async key => structuredClone(data.get(key)),
    put: async (key, value) => { if (fail) throw new Error('Disk unavailable'); data.set(key, structuredClone(value)); },
    transaction: operation => { const next = queue.then(() => operation(storage)); queue = next.catch(() => {}); return next; }
  };
  const object = new CmsStore({ storage }, {});
  return { idFromName: () => 'cms', get: () => object };
}
async function session(extra) {
  return (await (await call('/api/admin/auth', { username: env.ADMIN_USER, password: env.ADMIN_PASS }, extra)).json()).token;
}
test('concurrent changes persist without overwriting one another', async () => {
  const extra = { CMS_STORE: namespace() };
  const token = await session(extra);
  const responses = await Promise.all(Array.from({ length: 20 }, (_, i) => call('/api/admin/save', {
    action: 'update_unit', payload: { project: 'mgc', code: `L1-${i}`, changes: { status: 'sold' } }
  }, extra, token)));
  assert.ok(responses.every(response => response.status === 200));
  const state = (await (await call('/api/cms/state', undefined, extra)).json()).state;
  assert.equal(Object.keys(state.units.mgc).length, 20);
  assert.equal(state.auditLog, undefined, 'audit details are private');
});
test('storage errors return failure and leave saved state untouched', async () => {
  const extra = { CMS_STORE: namespace({ fail: true }) };
  const token = await session(extra);
  const response = await call('/api/admin/save', { action: 'update_unit', payload: { project: 'mgc', code: 'L1-1', changes: { status: 'sold' } } }, extra, token);
  assert.equal(response.status, 503);
  const state = (await (await call('/api/cms/state', undefined, extra)).json()).state;
  assert.deepEqual(state.units, {});
});
test('unknown actions and prototype keys cannot mutate persisted state', async () => {
  const extra = { CMS_STORE: namespace() };
  const token = await session(extra);
  for (const payload of [
    { action: 'unknown', payload: {} },
    { action: 'update_unit', payload: { project: 'mgc', code: '__proto__', changes: { status: 'sold' } } },
    JSON.parse('{"action":"update_unit","payload":{"project":"mgc","code":"L1-1","changes":{"__proto__":{"polluted":true}}}}'),
    { action: 'save_pin', payload: { pin: { id: 'x', project: 'mgc', title: '<img onerror=alert(1)>', lng: 105, lat: 21 } } }
  ]) assert.equal((await call('/api/admin/save', payload, extra, token)).status, 400);
  assert.deepEqual((await (await call('/api/cms/state', undefined, extra)).json()).state.units, {});
});
test('tampered tokens cannot access the admin session or write data', async () => {
  const token = await session({});
  const tampered = token.slice(0, -8) + 'AAAAAAAA';
  assert.equal((await call('/api/admin/session', undefined, {}, tampered)).status, 401);
  assert.equal((await call('/api/admin/save', { action: 'update_unit', payload: {} }, {}, tampered)).status, 401);
});
test('login throttling bounds password guessing attempts', async () => {
  const extra = { CMS_STORE: namespace() };
  for (let i = 0; i < 15; i++) assert.equal((await call('/api/admin/auth', { username: 'wrong', password: 'wrong' }, extra)).status, 401);
  assert.equal((await call('/api/admin/auth', { username: env.ADMIN_USER, password: env.ADMIN_PASS }, extra)).status, 429);
});

test('tower exports provide the geometry, ground and inventory consumed by the portal', async () => {
  const adapter = await readFile(new URL('../project_data_adapter.js', import.meta.url), 'utf8');
  for (const project of ['mgc', 'parkland', 'cityon']) {
    const window = {};
    const context = vm.createContext({ window });
    vm.runInContext(await readFile(new URL(`../${project}_data.js`, import.meta.url), 'utf8'), context);
    vm.runInContext(adapter, context);
    const data = window[`${project.toUpperCase()}_DATA`];
    assert.ok(data.allFloorsGeo.features.length > 0);
    assert.ok(Object.keys(data.towerUnits).length > 0);
    assert.ok(Object.keys(data.towerStats).length > 0);
    if (project === 'mgc') { assert.equal(data.groundDataUrl, 'mgc_ground.webp'); assert.equal(data.groundCoords.length, 4); }
  }
});

test('admin prices and statuses reach high-rise and low-rise runtime inventory', async () => {
  const adapter = await readFile(new URL('../project_data_adapter.js', import.meta.url), 'utf8');
  const unit = { code: 'L1-01', status: 'available', prices: '{}' };
  const window = {
    MGC_DATA: { config: {}, geojsons: { unitsByTower: { L1: { features: [{ properties: unit }] } } } },
    VGP_LOTS_META: { 'VT-01': { status: 'available', price: 10 } }
  };
  vm.runInNewContext(adapter, { window });
  window.GHUB_DATA.applyOverrides({ units: {
    mgc: { 'L1-01': { status: 'sold', price: '12.5 Tỷ' } },
    vgp: { 'VT-01': { status: 'deposit', price: '23,5 Tỷ' } }
  } });
  assert.equal(unit.status, 'sold');
  assert.equal(unit.priceFullVAT, 12500000000);
  assert.equal(JSON.parse(unit.prices).price_tts, 12500000000);
  assert.equal(window.VGP_LOTS_META['VT-01'].status, 'deposit');
  assert.equal(window.VGP_LOTS_META['VT-01'].price, 23.5);
});
