import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const base = process.env.TEST_URL || 'http://127.0.0.1:3000';
const browser = await chromium.launch({ args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const failures = [];
try {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    let api;
    Object.defineProperty(window, 'GHUB_CMS', { configurable: true, get: () => api, set: value => { api = value; window.__projectAtCmsInit = window.SHOWROOM_KEY; } });
  });
  for (const [project, path] of [['kingpark', 'vinhomes_king_park'], ['hvb', 'vinhomes_hai_van_bay'], ['vhhl', 'vinhomes_global_gate_ha_long']]) {
    await page.goto(base + '/' + path, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(p => typeof map !== 'undefined' && !!map?.getLayer(p + '-lots3d-layer'), project);
    const state = await page.evaluate(p => {
      const expected = { available: 0, locked: 0, deposited: 0, sold: 0 };
      for (const lot of Object.values(window[p.toUpperCase() + '_LOTS_META'])) if (lot.status in expected) expected[lot.status]++;
      return { cmsProject: window.__projectAtCmsInit, mapBridge: window.SHOWROOM_APP?.getMap() === map, roof: !!map.getLayer(p + '-lot-roof-labels'), zones: document.querySelectorAll('#zoneBar .z-pill').length,
        expectedZones: 1 + Object.keys(window[p.toUpperCase() + '_ZONES']).length, expected,
        total: Number(document.getElementById('stTotal').textContent), expectedTotal: Object.keys(window[p.toUpperCase() + '_LOTS_META']).length,
        counts: { available: document.getElementById('stAvail').textContent, locked: document.getElementById('stLocked').textContent, deposited: document.getElementById('stDep').textContent, sold: document.getElementById('stSold').textContent } };
    }, project);
    if (!state.roof) failures.push(`${project}: lot code layer never initializes`);
    if (state.cmsProject !== project) failures.push(`${project}: CMS initializes against the wrong project (${state.cmsProject})`);
    if (!state.mapBridge) failures.push(`${project}: the pin/camera controls cannot access the active map`);
    if (state.total !== state.expectedTotal) failures.push(`${project}: total count is incorrect`);
    if (state.zones !== state.expectedZones) failures.push(`${project}: missing zone buttons (${state.zones}/${state.expectedZones})`);
    for (const [key, value] of Object.entries(state.expected)) if (Number(state.counts[key]) !== value) failures.push(`${project}: ${key} count is ${state.counts[key]}, expected ${value}`);
    const zone = await page.evaluate(p => {
      const original = window.createLotRoofLabelsLayer;
      window.__labelZones = null;
      window.createLotRoofLabelsLayer = (...args) => {
        window.__labelZones = args[2].map(f => f.properties.zone);
        return original(...args);
      };
      return Object.keys(window[p.toUpperCase() + '_ZONES'])[0];
    }, project);
    await page.click('#zone-pill-' + zone);
    const filtered = await page.evaluate(({ p, zone }) => {
      const lots = Object.values(window[p.toUpperCase() + '_LOTS_META']).filter(lot => lot.zone === zone);
      return { outline: map.getFilter(p + '-lots2d-line'), labelZones: window.__labelZones,
        available: document.getElementById('stAvail').textContent, expectedAvailable: lots.filter(lot => lot.status === 'available').length };
    }, { p: project, zone });
    if (JSON.stringify(filtered.outline) !== JSON.stringify(['==', ['get', 'zone'], zone])) failures.push(`${project}: parcel outlines ignore the zone filter`);
    if (!filtered.labelZones?.length || filtered.labelZones.some(z => z !== zone)) failures.push(`${project}: roof codes ignore the zone filter`);
    if (Number(filtered.available) !== filtered.expectedAvailable) failures.push(`${project}: status counts ignore the zone filter`);
    const otherLot = await page.evaluate(({ p, zone }) => Object.values(window[p.toUpperCase() + '_LOTS_META']).find(lot => lot.zone !== zone)?.code, { p: project, zone });
    if (otherLot) {
      await page.fill('#searchInput', otherLot.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/Đ/g, 'D'));
      const switched = await page.evaluate(({ p, code }) => JSON.stringify(map.getFilter(p + '-lots3d-layer')) === JSON.stringify(['==', ['get', 'zone'], window[p.toUpperCase() + '_LOTS_META'][code].zone]), { p: project, code: otherLot });
      if (!switched) failures.push(`${project}: a searched lot remains hidden by the previous zone filter`);
    }
    await page.click('#btnToggleLabels');
    await page.click('#zone-pill-' + zone);
    if (await page.evaluate(p => map.getLayoutProperty(p + '-lot-roof-labels', 'visibility'), project) !== 'none') failures.push(`${project}: changing zones ignores the user's hidden-label choice`);
    await page.click('#btnToggleLabels');
    console.log(JSON.stringify({ project, ...state }));
  }
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.addInitScript(() => {
    let factory;
    Object.defineProperty(window, 'createLotRoofLabelsLayer', { configurable: true, get: () => factory, set: value => {
      factory = (...args) => {
        const layer = value(...args), render = layer.render;
        layer.render = function (gl, projection) {
          window.__roofMatrix = Array.from(projection?.defaultProjectionData?.mainMatrix || projection);
          return render.call(this, gl, projection);
        };
        return layer;
      };
    } });
  });
  await mobile.goto(base + '/vinhomes_global_gate_ha_long', { waitUntil: 'domcontentloaded' });
  await mobile.waitForFunction(() => typeof map !== 'undefined' && !!map?.getLayer('vhhl-lot-roof-labels'));
  const mobileStats = await mobile.locator('.stats-bar').boundingBox();
  if (mobileStats.x < 0 || mobileStats.x + mobileStats.width > 390) failures.push('mobile: status counts overflow the screen');
  await mobile.fill('#searchInput', 'BM88-17');
  await mobile.waitForSelector('.price-hero .price-reference-note');
  await mobile.waitForFunction(() => !map.isMoving());
  const mobileDrawer = await mobile.locator('#drawerPanel').boundingBox();
  if (mobileDrawer.x < 0 || mobileDrawer.x + mobileDrawer.width > 390) failures.push('mobile: lot details overflow the screen');
  const focus = await mobile.evaluate(() => ({ point: map.project(VHHL_LOTS_META['BM88-17'].center).y, searchBottom: document.querySelector('.search-box').getBoundingClientRect().bottom }));
  const roofY = await mobile.evaluate(() => {
    const lot = VHHL_LOTS_META['BM88-17'];
    const p = maplibregl.MercatorCoordinate.fromLngLat(lot.center, lot.height);
    const m = window.__roofMatrix;
    const w = m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15];
    const y = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13];
    return (1 - y / w) * map.getCanvas().clientHeight / 2;
  });
  if (roofY <= focus.searchBottom + 4 || roofY >= mobileDrawer.y - 4) failures.push(`mobile: searched roof code is hidden (roof=${roofY}, searchBottom=${focus.searchBottom}, drawerTop=${mobileDrawer.y}, ground=${focus.point})`);
  console.log(JSON.stringify({ mobileFocus: focus, roofY, drawerTop: mobileDrawer.y }));
  await mobile.screenshot({ path: 'test-results/halong-mobile.png' });
  await mobile.click('#btnMode2D');
  await mobile.waitForFunction(() => !map.isMoving());
  const flatPoint = await mobile.evaluate(() => map.project(VHHL_LOTS_META['BM88-17'].center).y);
  if (flatPoint <= focus.searchBottom || flatPoint >= mobileDrawer.y) failures.push('mobile: the selected 2D parcel is hidden by the toolbar or detail card');
  assert.deepEqual(failures, [], 'every low-rise page must finish initialization, including lot codes, zone filters and counts');
} catch (error) { console.log(error.stack); console.log(JSON.stringify({ failures })); process.exitCode = 1; }
finally { await browser.close(); }
