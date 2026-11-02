import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { pages } from '../scripts/assets.mjs';

const base = process.env.TEST_URL || 'http://127.0.0.1:3000';
const browser = await chromium.launch({ headless: true, args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
await mkdir('test-results', { recursive: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
let mobileBrowser;
context.setDefaultTimeout(60000);
try {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.log('runtime:', error.message); });
  page.on('console', message => { if (message.type() === 'error') { console.log('console:', message.text().slice(0, 220)); if (/sources\.|layers\.|non-existing layer|Cannot style/.test(message.text())) errors.push(message.text().slice(0, 300)); } });
  page.on('response', response => { if (response.status() >= 400) console.log('http:', response.status(), response.url().slice(0, 200)); });
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => !!window.PORTAL_APP && !!window.GHUB_CMS, { timeout: 60000 });
  await page.waitForFunction(() => !!window.PORTAL_APP.getMap().getLayer('gh-zone-fill'), null, { timeout: 60000 });
  assert.equal(await page.evaluate(() => !!window.VGP_CONFIG || !!window.PARKLAND_DATA || !!window.MGC_DATA), false, 'inactive project data must not be fetched on first load');
  console.log('Portal boot and lazy data: OK');
  for (const project of ['hsg', 'lep', 'mgc', 'parkland', 'cityon', 'alluvia', 'vgg', 'vgp', 'vinhomes']) {
    await page.selectOption('#projectSelect', project);
    await page.waitForFunction(p => window.PORTAL_APP.getCurrentProject() === p, project, { timeout: 60000 });
    console.log('Project switch:', project, 'OK');
  }
  await page.selectOption('#baseStyleSelect', 'satellite');
  await page.waitForFunction(() => !!window.PORTAL_APP.getMap().getLayer('gh-zone-fill'), { timeout: 60000 });
  await page.selectOption('#projectSelect', 'mgc');
  await page.waitForFunction(() => window.PORTAL_APP.getCurrentProject() === 'mgc' && window.PORTAL_APP.getMap().getStyle().layers.some(l => l.id.startsWith('mgc-')), { timeout: 60000 });
  console.log('Base style restoration: OK');
  await page.screenshot({ path: 'test-results/portal-desktop.png' });
  for (const file of pages.filter(name => !['index.html', 'admin.html'].includes(name))) {
    await page.goto(`${base}/${file}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(1800);
    console.log('Showroom:', file, 'OK');
  }
  await page.goto(`${base}/admin`, { waitUntil: 'domcontentloaded' });
  await page.fill('#loginUser', 'admin');
  await page.fill('#loginPass', 'admin');
  await page.click('button[type=submit]');
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('không chính xác'));
  assert.equal(await page.locator('#dashboardScreen').isVisible(), false);
  console.log('Admin rejects legacy bypass password: OK');
  if (base.includes('127.0.0.1')) {
    const vars = Object.fromEntries((await readFile('.dev.vars', 'utf8')).trim().split(/\r?\n/).map(line => { const i = line.indexOf('='); return [line.slice(0, i), line.slice(i + 1)]; }));
    await page.fill('#loginUser', vars.ADMIN_USER);
    await page.fill('#loginPass', vars.ADMIN_PASS);
    await page.click('button[type=submit]');
    await page.waitForSelector('#dashboardScreen', { state: 'visible' });
    console.log('Admin login and authenticated state: OK');
    await page.route('**/api/admin/save', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Storage unavailable for regression test' }) }));
    const result = await page.evaluate(async () => {
      const before = JSON.stringify(currentState);
      try { await commitState('update_unit', { project: 'mgc', code: 'TEST-1', changes: { status: 'sold' } }); return false; }
      catch { return before === JSON.stringify(currentState); }
    });
    assert.equal(result, true, 'failed server writes must not mutate UI state');
    console.log('Admin rollback on failed save: OK');
    await page.unroute('**/api/admin/save');
  }
  await page.close();
  await context.close();
  await browser.close();
  mobileBrowser = await chromium.launch({ headless: true, args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const mobile = await mobileBrowser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  mobile.setDefaultTimeout(60000);
  const mobilePage = await mobile.newPage();
  mobilePage.on('pageerror', error => { errors.push(error.message); console.log('mobile runtime:', error.message); });
  await mobilePage.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await mobilePage.waitForFunction(() => !!window.PORTAL_APP && !!window.GHUB_CMS, { timeout: 60000 });
  assert.ok(await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'mobile layout should not overflow horizontally');
  await mobilePage.screenshot({ path: 'test-results/portal-mobile.png' });
  await mobile.close();
  assert.deepEqual(errors, [], 'browser must not throw uncaught runtime errors');
  console.log('Desktop, mobile, all showrooms, admin and runtime errors: PASS');
} finally { await Promise.allSettled([browser.close(), mobileBrowser?.close()]); }
