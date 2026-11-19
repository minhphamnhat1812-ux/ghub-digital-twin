import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const base = process.env.TEST_URL || 'http://127.0.0.1:3000';
const hardware = process.argv.includes('--hardware');
const browser = await chromium.launch(hardware ? { channel: 'msedge', headless: true, args: ['--enable-webgl'] } : { args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], failures = [], timings = [];
await mkdir('test-results', { recursive: true });
try {
  await browser.newContext();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.addInitScript(() => sessionStorage.setItem('bando_zalo_seen','1'));
  page.setDefaultTimeout(20000);
  page.on('pageerror', e => errors.push(e.message));
  const started = Date.now();
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.PORTAL_APP?.getMap().getLayer('vhhl-lots-extrusion'));
  timings.push({ project: 'boot', ms: Date.now() - started });
  const allProjects = await page.locator('#projectSelect option').evaluateAll(es => es.map(e => e.value));
  assert.ok(allProjects.length >= 15);
  const projects = allProjects.filter(project => project !== 'oceanpark' && ['vinhomes','hsg','lep','mgc','parkland','cityon','alluvia','vgg','vgp','magnolia','kingpark','hvb','vhhl','maison'].includes(project));
  for (const project of projects) {
    console.log(`Project ${project}: starting`);
    const start = Date.now();
    await page.selectOption('#projectSelect', project);
    await page.waitForFunction(p => window.PORTAL_APP.getCurrentProject() === p, project, { timeout: 60000 });
    await page.evaluate(() => { window.PORTAL_APP.getMap().stop(); });
    timings.push({ project, ms: Date.now() - start });
    const state = await page.evaluate(p => {
      const m = window.PORTAL_APP.getMap();
      const meta = window[p.toUpperCase() + '_LOTS_META'];
      const data = window[p.toUpperCase() + '_DATA'];
      const unit = meta ? Object.values(meta).at(-1) : p === 'hsg' ? window.HSG_STOCK?.projects?.[0]?.towers.at(-1)?.units.at(-1) : p === 'lep' ? window.LEP_DATA?.stock?.projects?.[0]?.towers.at(-1)?.units.at(-1) : Object.values(data?.towerUnits || {}).at(-1)?.features.at(-1)?.properties;
      const visible = m.getStyle().layers.filter(l => m.getLayoutProperty(l.id, 'visibility') !== 'none').map(l => l.id);
      return { code: unit?.code, visible, firstLot: window[p.toUpperCase() + '_LOTS_3D']?.features[0]?.properties, floorHeight: p === 'magnolia' ? m.getPaintProperty('magnolia-portal-floors', 'fill-extrusion-height') : null,
        panels: ['panelVinhomes', 'panelHSG', 'panelLEP', 'panelMGC', 'panelParkland', 'panelMagnolia'].filter(id => document.getElementById(id)?.checkVisibility()) };
    }, project);
    if (project === 'magnolia') {
      try { assert.deepEqual(state.floorHeight, ['get', 'top'], 'Magnolia must use actual floor top elevations'); } catch(e) { failures.push(e.message); }
    }
    if (state.firstLot && (!(state.firstLot.h > 0) || !/^#[a-f0-9]{6}$/i.test(state.firstLot.color))) failures.push(`${project}: lots must have real 3D heights and roof colors`);
    for (const other of projects.filter(p => p !== project && !['vinhomes', 'hsg', 'lep'].includes(p))) {
      if (state.visible.some(id => id.startsWith(other + '-'))) failures.push(`${project}: layers from ${other} remain visible`);
    }
    const expected = { vinhomes: 'panelVinhomes', hsg: 'panelHSG', lep: 'panelLEP', mgc: 'panelMGC', parkland: 'panelParkland', magnolia: 'panelMagnolia' }[project];
    if (state.panels.some(id => id !== expected)) failures.push(`${project}: stale controls ${state.panels.join(',')}`);
    if (state.code) {
      await page.fill('#searchInput', state.code);
      await page.waitForTimeout(150);
      const result = page.locator('#searchResults .search-item').filter({ hasText: state.code }).first();
      if (!await result.isVisible()) failures.push(`${project}: last unit ${state.code} cannot be found`);
      else {
        await result.click();
        await page.waitForFunction(() => !window.PORTAL_APP.getMap().isMoving());
        if (!(await page.locator('#inspectorTitle').innerText()).includes(state.code)) failures.push(`${project}: search does not open details for ${state.code}`);
        if (!await page.locator('.selected-unit-code').isVisible()) failures.push(`${project}: selected code has no readable map label`);
      }
      await page.fill('#searchInput', '');
    }
    console.log(`Project ${project}: checked`);
    await writeFile('test-results/projects-progress.json', JSON.stringify({ timings, failures, errors }, null, 2));
  }
  await page.selectOption('#baseStyleSelect', 'satellite');
  const activeLayer = { vinhomes: 'gh-zone-fill', hsg: 't3-floors', lep: 'lep-floors-y2', mgc: 'mgc-portal-floors', parkland: 'parkland-portal-floors', cityon: 'cityon-portal-floors', magnolia: 'magnolia-portal-floors' }[projects.at(-1)] || projects.at(-1) + '-lots-extrusion';
  await page.waitForFunction(id => !!window.PORTAL_APP.getMap().getLayer(id), activeLayer);
  await page.click('#btnTilt3D');
  assert.equal(await page.evaluate(() => window.PORTAL_APP.getMap().getPaintProperty('hvb-lots-extrusion', 'fill-extrusion-height')), 0);
  await page.click('#btnTilt3D');
  assert.deepEqual(await page.evaluate(() => window.PORTAL_APP.getMap().getPaintProperty('hvb-lots-extrusion', 'fill-extrusion-height')), ['get', 'h']);
  await page.waitForFunction(() => { const map = window.PORTAL_APP.getMap(); return map.loaded() && !map.isMoving(); }, null, { timeout: 60000 });
  await page.screenshot({ path: 'test-results/projects-desktop.png' });
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.addInitScript(() => sessionStorage.setItem('bando_zalo_seen','1'));
  mobile.on('pageerror', e => errors.push(e.message));
  await mobile.goto(base, { waitUntil: 'domcontentloaded' });
  await mobile.waitForFunction(() => window.PORTAL_APP?.getMap().getLayer('vhhl-lots-extrusion'));
  await mobile.selectOption('#projectSelect', 'vgp');
  await mobile.waitForFunction(() => window.PORTAL_APP.getCurrentProject() === 'vgp', null, { timeout: 60000 });
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await mobile.fill('#searchInput', 'SX4-30');
  const mobileResult = mobile.locator('#searchResults .search-item').filter({ hasText: 'SX4-30' }).first();
  if (!await mobileResult.isVisible()) failures.push('mobile: SX4-30 cannot be found');
  else { await mobileResult.click(); await mobile.waitForTimeout(1800); }
  if (await mobile.locator('.selected-unit-code').isVisible()) {
    assert.ok(await mobile.evaluate(() => {
      const point = window.PORTAL_APP.getMap().project(window.VGP_LOTS_META['SX4-30'].center);
      return document.querySelector('.selected-unit-code').getBoundingClientRect().bottom < point.y - 2;
    }), 'the selected 3D label must be raised to its roof rather than the ground of a neighboring lot');
  }
  await mobile.screenshot({ path: 'test-results/projects-mobile.png' });
  assert.ok(await mobile.locator('a[href="tel:099999999"]').count() >= 1);
  assert.match(await mobile.locator('.site-price-notice').innerText(), /Giá chỉ mang tính chất tham khảo/);
  await writeFile('test-results/projects-report.json', JSON.stringify({ timings, failures, errors }, null, 2));
  assert.deepEqual(errors, [], 'No uncaught runtime errors');
  assert.deepEqual(failures, [], 'All projects must be isolated, searchable and show selected codes');
  console.log(JSON.stringify({ result: 'PASS', timings }));
} catch (error) {
  console.log(error.stack);
  console.log(JSON.stringify({ errors, failures }));
  process.exitCode = 1;
} finally { await browser.close(); }
