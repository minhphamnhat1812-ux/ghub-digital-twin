import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const base = process.env.TEST_URL || 'http://127.0.0.1:3000';
const browser = await chromium.launch({ args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const failures = [], errors = [];
const check = (ok, message) => { if (!ok) failures.push(message); };
await mkdir('test-results', { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    let cms;
    Object.defineProperty(window, 'GHUB_CMS', { configurable: true, get: () => cms, set: value => { cms = value; window.__cmsProject = window.SHOWROOM_KEY; } });
  });
  await page.goto(base + '/the_magnolia', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof map !== 'undefined' && !!map?.getLayer('magnolia-units-extrusion'));
  const initial = await page.evaluate(() => ({
    cmsProject: window.__cmsProject, bridge: window.SHOWROOM_APP?.getMap() === map,
    branding: MAGNOLIA_DATA.config.developer || '',
    expected: allUnits.reduce((a, u) => { a[u.properties.status] = (a[u.properties.status] || 0) + 1; return a; }, {}),
    counts: Object.fromEntries(['Avail', 'Locked', 'Dep', 'Sold'].map(id => [id, document.getElementById('st' + id)?.textContent])),
    total: document.getElementById('stTotal').textContent
  }));
  check(!/galaxy/i.test(initial.branding), 'Galaxy Group remains in Magnolia project data');
  check(initial.cmsProject === 'magnolia', 'CMS captures the wrong project during initialization');
  check(initial.bridge, 'Map controls cannot access the Magnolia map');
  for (const [id, status] of Object.entries({ Avail: 'available', Locked: 'locked', Dep: 'deposited', Sold: 'sold' })) check(Number(initial.counts[id]) === initial.expected[status], `${status}: displayed count disagrees with inventory`);
  check(Number(initial.total) === Object.values(initial.expected).reduce((a, b) => a + b, 0), 'Total count disagrees with inventory');
  await page.fill('#unitSearchInput', 'M.1508A');
  await page.waitForFunction(() => !map.isMoving());
  await page.waitForSelector('.price-hero .price-reference-note');
  const selected = await page.evaluate(() => {
    const unit = allUnits.find(f => f.properties.code === 'M.1508A').properties;
    const chip = document.querySelector('.gh-unit-code-chip.is-active');
    const rect = chip?.getBoundingClientRect();
    const point = Magnolia3DEngine.project3D(map, unit.lp || unit.center, unit.top - unit.base + 0.6);
    return { code: selectedUnitCode, rect: rect?.toJSON(), point, status: document.querySelector('.unit-badge-status')?.textContent };
  });
  check(selected.code === 'M.1508A', 'Full-code search selects a different unit');
  check(selected.rect && Math.abs(selected.rect.x + selected.rect.width / 2 - selected.point.x) < 2 && Math.abs(selected.rect.y + selected.rect.height / 2 - selected.point.y) < 2, 'Selected code jumps away from its projected map position');
  const labels = await page.locator('.gh-unit-code-chip:visible').evaluateAll(es => es.map(el => el.getBoundingClientRect().toJSON()));
  for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
    const a = labels[i], b = labels[j];
    check(!(a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top), 'Visible unit codes overlap');
  }
  check(!await page.evaluate(() => !!window.THREE), 'Magnolia loads an unused Three.js renderer');
  await page.evaluate(() => { window.__idleRenders = 0; map.on('render', () => window.__idleRenders++); });
  await page.waitForTimeout(600);
  check(await page.evaluate(() => window.__idleRenders) < 8, 'Map repaints continuously while idle');
  await page.screenshot({ path: 'test-results/magnolia-desktop.png' });
  // The actual map control must remain on this website and provide a top-down floor view.
  await page.click('#btnTower2D');
  await page.waitForFunction(() => !map.isMoving());
  check(await page.evaluate(() => map.getPitch()) === 0, 'Floor-plan button does not open the floor in 2D');
  check(await page.evaluate(() => map.getLayoutProperty('magnolia-units-2d', 'visibility')) === 'visible', '2D apartments are not visible');
  await page.evaluate(() => {
    const state = GHUB_CMS.getState();
    state.units.magnolia = { ...state.units.magnolia, 'M.1508A': { status: 'sold', price_tts: 12345000000 } };
    window.dispatchEvent(new Event('ghub:project-loaded'));
  });
  await page.waitForFunction(() => allUnits.find(u => u.properties.code === 'M.1508A').properties.status === 'sold');
  await page.fill('#unitSearchInput', 'M1508A');
  await page.waitForFunction(() => !map.isMoving());
  check((await page.locator('.unit-card .unit-badge-status').innerText()).includes('ĐÃ BÁN'), 'Live status changes never reach unit details');
  check((await page.locator('.price-hero').innerText()).includes('12.35'), 'Live price changes never reach unit details');
  check(await page.locator('#stSold').innerText() === String(initial.expected.sold + 1), 'Live inventory changes never update counts');
  await page.click('#btnMode3D');
  await page.waitForFunction(() => !map.isMoving());
  check(await page.evaluate(() => selectedFloor === null && map.getLayoutProperty('magnolia-floors-extrusion', 'visibility') === 'visible'), '3D mode does not restore the complete tower');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  await page.fill('#unitSearchInput', '');
  await page.fill('#unitSearchInput', 'M.1508A');
  await page.waitForFunction(() => !map.isMoving());
  const mobile = await page.evaluate(() => {
    const drawer = document.getElementById('drawerPanel').getBoundingClientRect();
    const header = document.querySelector('.top-bar').getBoundingClientRect();
    const chip = document.querySelector('.gh-unit-code-chip.is-active')?.getBoundingClientRect();
    return { width: innerWidth, scrollWidth: document.documentElement.scrollWidth, drawer: drawer.toJSON(), header: header.toJSON(), chip: chip?.toJSON() };
  });
  check(mobile.scrollWidth <= mobile.width + 1, 'Mobile content overflows horizontally');
  check(mobile.drawer.left >= 0 && mobile.drawer.right <= 390 && mobile.drawer.height <= 844 * .5, 'Mobile details cover the map or escape the viewport');
  check(mobile.chip && mobile.chip.top > mobile.header.bottom && mobile.chip.bottom < mobile.drawer.top, 'Selected unit code is obscured by mobile controls or details');
  await page.screenshot({ path: 'test-results/magnolia-mobile.png' });
  console.log(JSON.stringify({ initial, selected, mobile, failures, errors }));
  assert.deepEqual(errors, [], 'Magnolia must not throw runtime errors');
  assert.deepEqual(failures, [], 'Magnolia controls, labels, counts and layout must work');
} finally { await browser.close(); }
