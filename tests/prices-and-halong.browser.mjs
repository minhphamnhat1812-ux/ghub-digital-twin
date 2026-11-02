import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const base = process.env.TEST_URL || 'http://127.0.0.1:3000';
const note = 'Giá chỉ mang tính chất tham khảo';
const browser = await chromium.launch({ args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
await mkdir('test-results', { recursive: true });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + '/vinhomes_global_gate_ha_long', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof map !== 'undefined' && !!map?.getLayer('vhhl-lots3d-layer'));
  const corners = await page.evaluate(() => map.getStyle().sources['vhhl-ground-src'].coordinates);
  assert.ok(corners[0][0] < 106.88, 'the full image must use its calibrated extent rather than the cropped tile bounds');
  await page.click('#btnMode2D');
  await page.fill('#searchInput', 'BM88-17');
  await page.getByText('BM88-17', { exact: true }).first().click();
  await page.waitForSelector('.price-hero .price-reference-note');
  assert.equal(await page.locator('.price-hero .price-reference-note').innerText(), note);
  assert.match(await page.locator('.price-hero .price-val').innerText(), /14[.,]58/);
  await page.waitForFunction(() => !map.isMoving() && map.isSourceLoaded('vhhl-ground-src'));
  await page.screenshot({ path: 'test-results/halong-aligned-2d.png' });
  await page.click('#btnMode3D');
  await page.waitForFunction(() => !map.isMoving());
  await page.screenshot({ path: 'test-results/halong-aligned-3d.png' });
  console.log('Ha Long: calibrated ground, lot selection, 2D/3D and price notice PASS');

  await page.goto(base + '/masteri_grand_coast', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.MGC_APP?.getMap()?.getLayer('gh-t3-facade'));
  const code = await page.evaluate(() => window.MGC_APP.getData().towerUnits.L1.features.find(f => f.properties.priceFullVAT > 0 && f.properties.av === 1).properties.code);
  await page.fill('#fSearch', code);
  await page.waitForSelector('.u-card .u-price .price-reference-note');
  assert.equal(await page.locator('.u-card .u-price .price-reference-note').first().innerText(), note);
  assert.match(await page.locator('.u-card .u-price').first().innerText(), /\d/);
  await page.locator('.u-card').first().click();
  await page.screenshot({ path: 'test-results/apartment-price-reference.png' });
  console.log('Apartment inventory: numeric prices retained with the exact notice PASS');

  await page.goto(base + '/vinhomes_green_paradise', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof map !== 'undefined' && !!map?.getLayer('vgp-lots-extrusion'));
  await page.evaluate(() => { selectLot('SX4-30'); });
  await page.waitForSelector('#lotPriceVal .price-reference-note');
  assert.equal(await page.locator('#lotPriceVal .price-reference-note').innerText(), note);
  assert.match(await page.locator('#lotPriceVal').innerText(), /\d/);
  await page.evaluate(() => { openInventoryTable(); });
  const headers = page.locator('#tableModal th').filter({ hasText: /giá/i });
  assert.ok(await headers.count() > 0);
  for (const header of await headers.all()) assert.equal(await header.locator('.price-reference-note').innerText(), note);
  await page.screenshot({ path: 'test-results/inventory-price-reference.png' });
  console.log('Lot details and all inventory price columns: exact notice PASS');
  assert.deepEqual(errors, [], 'no uncaught errors in the map or price annotations');
} catch (error) {
  console.log(error.stack);
  console.log(JSON.stringify({ errors }));
  process.exitCode = 1;
} finally { await browser.close(); }
