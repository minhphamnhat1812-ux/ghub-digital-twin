import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { publicDataSource } from '../scripts/public-data.mjs';

const { default: worker, CmsStore } = await import('../_worker.js');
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

function namespace({ fail = false, state = { version: 'test', units: {}, projects: {}, customPins: [], auditLog: [] } } = {}) {
  const data = new Map([['cms_state', state]]);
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
  for (const project of ['mgc', 'parkland', 'cityon', 'magnolia']) {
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
    VGP_LOTS_META: { 'VT-01': { status: 'available', price: 10 } },
    KINGPARK_LOTS_META: { 'KP-01': { status: 'available', price: 8 } }
  };
  vm.runInNewContext(adapter, { window });
  window.GHUB_DATA.applyOverrides({ units: {
    mgc: { 'L1-01': { status: 'sold', price: '12.5 Tỷ' } },
    vgp: { 'VT-01': { status: 'deposit', price: '23,5 Tỷ' } },
    kingpark: { 'KP-01': { status: 'sold', price: '9.2 Tỷ' } }
  } });
  assert.equal(unit.status, 'sold');
  assert.equal(unit.priceFullVAT, 12500000000);
  assert.equal(JSON.parse(unit.prices).price_tts, 12500000000);
  assert.equal(window.VGP_LOTS_META['VT-01'].status, 'deposit');
  assert.equal(window.VGP_LOTS_META['VT-01'].price, 23.5);
  assert.equal(window.KINGPARK_LOTS_META['KP-01'].status, 'sold');
  assert.equal(window.KINGPARK_LOTS_META['KP-01'].price, 9.2);
});

test('public CMS reads retain inventory and prices while excluding private data, even with an admin token', async () => {
  const extra = { CMS_STORE: namespace({ state: {
    version: 'test', updatedAt: '2026-11-02T00:00:00.000Z',
    units: { mgc: { 'L1-01': { status: 'sold', price: '12.5 Tỷ', cmsNote: 'private-unit-note', customerName: 'private-customer', views: { secret: 'nested-private' }, prices: { price_tts: 12500000000, bankAccount: 'private-account' } } } },
    projects: { mgc: { title: 'Public project', subtitle: 'Public description', apiKey: 'private-project-key' } },
    customPins: [{ id: 'pin_1', title: 'Public pin', lng: 105, lat: 21, internalNote: 'private-pin-note' }],
    auditLog: [{ user: 'private-admin' }], cloudConfig: { apiKey: 'private-cloud-key' }, privateBackup: 'private-backup', towers: { secret: 'private-tower' }
  } }) };
  const token = await session(extra);
  for (const path of ['/api/cms', '/api/cms/state']) for (const auth of [undefined, token]) {
    const response = await call(path, undefined, extra, auth);
    assert.equal(response.status, 200);
    const text = await response.text();
    assert.doesNotMatch(text, /private-|nested-private/);
    const { state } = JSON.parse(text);
    assert.equal(state.units.mgc['L1-01'].price, '12.5 Tỷ');
    assert.equal(state.units.mgc['L1-01'].prices.price_tts, 12500000000);
    assert.equal(state.projects.mgc.title, 'Public project');
    assert.equal(state.customPins[0].title, 'Public pin');
  }
  const adminState = (await (await call('/api/admin/session', undefined, extra, token)).json()).state;
  assert.equal(adminState.units.mgc['L1-01'].cmsNote, 'private-unit-note');
  assert.equal(adminState.privateBackup, 'private-backup');
  assert.equal((await call('/api/admin/session', undefined, extra)).status, 401);
});

test('raw CMS seed files cannot be fetched through the Worker asset fallback', async () => {
  let fetched = 0;
  const extra = { ASSETS: { fetch: async () => { fetched++; return new Response('private-raw-data'); } } };
  for (const path of ['/cms_db.json', '/cms_state.js', '/cms_db.json?download=true']) {
    assert.equal((await call(path, undefined, extra)).status, 404);
  }
  assert.equal(fetched, 0);
});

test('public map bundles preserve geometry and price but remove stock contacts and private metadata', () => {
  const source = 'window.TEST_DATA = ' + JSON.stringify({
    geometry: { type: 'Point', coordinates: [105, 21] }, price: 12500000000,
    team: [{ name: 'private-agent', phone: 'private-phone' }],
    stock: { units: [{ code: 'L1-01', status: 'sold', price: 12500000000, cmsNote: 'private-note', buyerName: 'private-buyer', apiKey: 'private-key' }] }
  }) + ';';
  const compiled = publicDataSource(source, 'fixture_data.js');
  assert.doesNotMatch(compiled, /private-/);
  const window = {};
  vm.runInNewContext(compiled, { window });
  assert.equal(window.TEST_DATA.price, 12500000000);
  assert.deepEqual(Array.from(window.TEST_DATA.geometry.coordinates), [105, 21]);
  assert.equal(window.TEST_DATA.stock.units[0].code, 'L1-01');
  assert.equal(window.TEST_DATA.stock.units[0].status, 'sold');
});
