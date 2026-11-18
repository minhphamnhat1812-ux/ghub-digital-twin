import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.TEST_URL || 'http://127.0.0.1:3038';
const browser = await chromium.launch({
  channel: process.env.TEST_BROWSER || undefined,
  headless: true,
  args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});

async function checkPointer(page, code) {
  const active = page.locator('.kp-inventory-map button.is-active');
  await active.waitFor();
  assert.equal(await active.textContent(), code);
  const line = page.locator('.kp-inventory-map line');
  await line.waitFor({ state: 'attached' });
  assert.equal(await line.getAttribute('data-code'), code);
  assert.match(await line.getAttribute('marker-end'), /lot-inventory-arrow/);
  return line.evaluate(element => [Number(element.getAttribute('x2')), Number(element.getAttribute('y2'))]);
}

try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await desktop.addInitScript(() => sessionStorage.setItem('nguyentuyen_zalo_seen', '1'));
  const errors = [];
  desktop.on('pageerror', error => errors.push(error.message));
  for (const [slug, path] of [
    ['alluvia', 'alluvia_city'], ['vgg', 'vinhomes_global_gate'], ['vgp', 'vinhomes_green_paradise'],
    ['kingpark', 'vinhomes_king_park'], ['hvb', 'vinhomes_hai_van_bay'], ['vhhl', 'vinhomes_global_gate_ha_long']
  ]) {
    await desktop.goto(`${base}/${path}`, { waitUntil: 'load' });
    await desktop.waitForFunction(() => window.SHOWROOM_APP?.getMap()?.isStyleLoaded());
    if (slug === 'vhhl') await desktop.evaluate(() => { window.SHOWROOM_APP.getMap().isStyleLoaded = () => false; });
    const code = await desktop.evaluate(project => window[project.toUpperCase() + '_LOTS_3D'].features[3].properties.code, slug);
    const units = slug === 'alluvia' ? { [code]: { code, status: 'listed', price: 0 } } : {};
    await desktop.route(`**/api/inventory/${slug}`, route => route.fulfill({ json: { configured: Boolean(Object.keys(units).length), located: true, units } }));
    await desktop.locator('#kingparkInventoryToggle, .project-inventory-toggle').click();
    await desktop.getByRole('searchbox', { name: 'Tìm trong quỹ căn' }).fill(code);
    await desktop.locator('.kp-inventory-list button[data-code]').filter({ hasText: code }).first().click();
    await desktop.waitForFunction(() => !window.SHOWROOM_APP.getMap().isMoving());
    await checkPointer(desktop, code);
    await desktop.getByRole('button', { name: 'Chỉ căn', exact: true }).click();
    await desktop.locator('.kp-inventory-map').waitFor({ state: 'hidden' });
    await desktop.getByRole('button', { name: 'Chỉ căn', exact: true }).click();
    await checkPointer(desktop, code);
    await desktop.getByRole('button', { name: 'Thu gọn quỹ căn' }).click();
    await checkPointer(desktop, code);
    await desktop.locator('#lotDrawer .drawer-close, #drawerPanel .drawer-close').click();
    await desktop.locator('.kp-inventory-map').waitFor({ state: 'hidden' });
    console.log(`${slug}: ${code} points from the detail card to the parcel`);
  }

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.addInitScript(() => sessionStorage.setItem('nguyentuyen_zalo_seen', '1'));
  await mobile.goto(base + '/vinhomes_global_gate_ha_long', { waitUntil: 'load' });
  await mobile.waitForFunction(() => window.SHOWROOM_APP?.getMap()?.isStyleLoaded());
  await mobile.fill('#searchInput', 'BM88-17');
  await mobile.waitForFunction(() => !window.SHOWROOM_APP.getMap().isMoving());
  await checkPointer(mobile, 'BM88-17');
  await mobile.click('#btnMode2D');
  await mobile.waitForFunction(() => !window.SHOWROOM_APP.getMap().isMoving());
  const [x, y] = await checkPointer(mobile, 'BM88-17');
  const ground = await mobile.evaluate(() => {
    const lot = VHHL_LOTS_3D.features.find(feature => feature.properties.code === 'BM88-17');
    const map = SHOWROOM_APP.getMap();
    const { x, y } = map.project(QuyCanGeometry.anchor(lot));
    const bounds = map.getContainer().getBoundingClientRect();
    return [bounds.left + x, bounds.top + y];
  });
  assert.ok(Math.hypot(x - ground[0], y - ground[1]) < 2, `2D tip ${x},${y} should meet parcel ${ground}`);
  const drawer = await mobile.locator('#drawerPanel').boundingBox();
  assert.ok(y < drawer.y && y > 0 && x > 0 && x < 390, 'Mobile drawer must leave the parcel visible');
  await mobile.click('#btnMode3D');
  await mobile.waitForFunction(() => !window.SHOWROOM_APP.getMap().isMoving());
  assert.ok(await mobile.evaluate(() => SHOWROOM_APP.getMap().getPitch() > 0));
  await checkPointer(mobile, 'BM88-17');
  await mobile.locator('.project-inventory-toggle').click();
  await mobile.getByRole('searchbox', { name: 'Tìm trong quỹ căn' }).fill('BM88-17');
  await mobile.locator('.kp-inventory-list button[data-code="BM88-17"]').click();
  await mobile.waitForFunction(() => !window.SHOWROOM_APP.getMap().isMoving());
  const [, roofY] = await checkPointer(mobile, 'BM88-17');
  const searchBottom = await mobile.locator('.search-box').evaluate(box => box.getBoundingClientRect().bottom);
  const detailTop = await mobile.locator('#drawerPanel').evaluate(box => box.getBoundingClientRect().top);
  assert.ok(roofY > searchBottom + 24 && roofY < detailTop, `Roof ${roofY} should be clear of search ${searchBottom} and details ${detailTop}`);

  await desktop.goto(base + '/sa-ban?project=vhhl', { waitUntil: 'load' });
  await desktop.waitForFunction(() => window.PORTAL_APP?.getCurrentProject() === 'vhhl' && window.VHHL_LOTS_META);
  await desktop.fill('#searchInput', 'BM88-17');
  await desktop.locator('#searchResults .search-item').filter({ hasText: 'BM88-17' }).first().click();
  await desktop.waitForFunction(() => !window.PORTAL_APP.getMap().isMoving());
  await checkPointer(desktop, 'BM88-17');
  assert.deepEqual(errors, []);
  console.log('Six low-rise showrooms, mobile 2D placement and the combined portal: PASS');
} finally {
  await browser.close();
}
