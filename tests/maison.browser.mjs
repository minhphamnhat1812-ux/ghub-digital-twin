import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const base = process.env.TEST_URL || 'http://127.0.0.1:3000';
const browser = await chromium.launch({ args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], requests = [];
await mkdir('test-results', { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.url().startsWith(base) && response.status() >= 400) requests.push({ url: response.url(), status: response.status() }); });
  const start = Date.now();
  await page.goto(base + '/maison_privee', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.MAISON_APP?.getLayer()?.getStats().ready, null, { timeout: 45000 });
  await page.waitForFunction(() => !MAISON_APP.getMap().isMoving());
  const initial = await page.evaluate(() => ({ ...MAISON_APP.getLayer().getStats(), loadedMs: performance.now(), width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  assert.deepEqual(initial.center, [105.801618, 21.079668]);
  assert.ok(initial.batches <= 48 && initial.visibleBatches <= 24, 'static model remains batched efficiently');
  assert.equal(initial.assetBytes, 2828612);
  assert.ok(initial.scrollWidth <= initial.width);
  await page.screenshot({ path: 'test-results/maison-desktop.png' });
  await page.click('[data-tab="inventory"]');
  await page.fill('#unitSearch', 'P3502');
  await page.waitForSelector('#detailCode');
  assert.equal(await page.locator('#detailCode').textContent(), 'P.35-02');
  assert.ok((await page.locator('#selectedUnit').textContent()).includes('Liên hệ'));
  await page.waitForSelector('#selectedUnit .price-reference-note');
  assert.deepEqual(await page.evaluate(() => MAISON_APP.getLayer().getStats().selected), { tower: 'P', floor: 35 });
  await page.click('#homeView');
  assert.equal(await page.evaluate(() => MAISON_APP.getLayer().getStats().selected), null);
  await page.selectOption('#towerFilter', 'M');
  await page.selectOption('#floorFilter', '4');
  assert.equal(await page.locator('#unitList .unit-row').count(), 10);
  await page.click('#view2d');
  await page.waitForFunction(() => !MAISON_APP.getMap().isMoving());
  assert.equal(await page.evaluate(() => MAISON_APP.getMap().getPitch()), 0);
  await page.click('#baseToggle');
  assert.equal(await page.evaluate(() => MAISON_APP.getMap().getLayoutProperty('maison-streets', 'visibility')), 'visible');
  assert.equal(await page.evaluate(() => MAISON_APP.getLayer().getStats().ready), true);
  await page.click('[data-tab="gallery"]');
  await page.click('[data-photo="0"]');
  await page.waitForFunction(() => document.getElementById('largePhoto').complete && document.getElementById('largePhoto').naturalWidth > 0);
  assert.ok(await page.locator('#photoDialog').isVisible());
  await page.click('#closePhoto');
  await page.click('#view3d');
  await page.click('#homeView');
  await page.waitForFunction(() => !MAISON_APP.getMap().isMoving());
  // A real model hit must identify a tower/floor, rather than a fabricated unit polygon.
  const hit = await page.evaluate(() => {
    const layer = MAISON_APP.getLayer();
    for (const tower of ['M', 'P']) for (const y of [30, 55, 85, 115]) {
      const point = layer.project([-8, y, tower === 'M' ? 23.5 : -23.5]);
      if (!point || point.x < 380 || point.x > innerWidth - 70 || point.y < 110 || point.y > innerHeight - 100) continue;
      const found = point && layer.pick(point);
      if (found) return { point, found };
    }
    return null;
  });
  assert.ok(hit, '3D model must support selecting a floor');
  await page.mouse.click(hit.point.x, hit.point.y);
  assert.equal(await page.evaluate(() => MAISON_APP.getState().filters.tower), hit.found.tower);
  assert.equal(await page.evaluate(() => MAISON_APP.getState().filters.floor), String(hit.found.floor));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(350);
  await page.fill('#unitSearch', 'M0401');
  await page.waitForSelector('#detailCode');
  await page.waitForFunction(() => !MAISON_APP.getMap().isMoving());
  assert.equal(await page.locator('#detailCode').textContent(), 'M.04-01');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const panel = await page.locator('#projectPanel').boundingBox();
  assert.ok(panel.x >= 0 && panel.x + panel.width <= 390 && panel.height < 844 * .62);
  const mobileModel = await page.evaluate(() => {
    const p = MAISON_APP.getLayer().project([-2, 15, 23.5]);
    return { p, top: document.querySelector('.maison-header').getBoundingClientRect().bottom, bottom: document.getElementById('projectPanel').getBoundingClientRect().top };
  });
  assert.ok(mobileModel.p && mobileModel.p.y > mobileModel.top && mobileModel.p.y < mobileModel.bottom, 'the selected floor must remain visible above the mobile sheet');
  await page.screenshot({ path: 'test-results/maison-mobile.png' });
  await page.click('#sheetToggle');
  await page.waitForFunction(() => !MAISON_APP.getMap().isMoving());
  await page.screenshot({ path: 'test-results/maison-mobile-map.png' });
  assert.equal(await page.locator('a[href^="tel:"]').count(), 0);
  assert.match(await page.locator('.site-price-notice').innerText(), /Giá chỉ mang tính chất tham khảo/);
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  const result = { result: 'PASS', durationMs: Date.now() - start, initial, hit, errors, requests };
  await writeFile('test-results/maison-report.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally { await browser.close(); }
