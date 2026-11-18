import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { pages } from '../scripts/assets.mjs';
import { addDiscovery, discoveryPages, robots, sitemap } from '../scripts/site-discovery.mjs';
import { homepage, renderHomepage } from '../scripts/homepage.mjs';
import worker from '../_worker.js';

test('Public maps use one canonical URL in the page, directory and sitemap', async () => {
  const context = { window: {} };
  runInNewContext(await readFile('project_data_adapter.js', 'utf8'), context);
  const { projects } = context.window.GHUB_DATA;
  const byPage = new Map(Object.entries(projects).map(([key, value]) => [value.url, key]));
  const entries = discoveryPages(pages, byPage, projects);
  const portal = entries.find(entry => entry.portal);
  const directory = addDiscovery(await readFile(portal.file, 'utf8'), portal, entries);
  assert.equal(portal.path, '/sa-ban');
  assert.equal(entries.length, pages.length - 1);
  for (const entry of entries) {
    const html = addDiscovery(await readFile(entry.file, 'utf8'), entry, entries);
    assert.equal(html.match(/rel="canonical"/g)?.length, 1);
    assert.match(html, /<h1(?:\s|>)/);
    assert.ok(html.includes('rel="canonical" href="https://nguyentuyenbds.com' + entry.path + '"'));
    assert.ok(sitemap(entries).includes('<loc>https://nguyentuyenbds.com' + entry.path + '</loc>'));
    if (!entry.portal) assert.ok(directory.includes('<a href="' + entry.path + '">'));
  }
  assert.ok(!sitemap(entries).includes('/admin'));
  assert.ok(robots.includes('Sitemap: https://nguyentuyenbds.com/sitemap.xml'));
});

test('Homepage includes every map link and has a root canonical distinct from the map portal', async () => {
  const catalog = JSON.parse(await readFile('project_catalog.json', 'utf8'));
  const page = addDiscovery(renderHomepage(await readFile('trang-chu.html', 'utf8'), catalog), homepage, []);
  assert.match(page, /rel="canonical" href="https:\/\/nguyentuyenbds\.com\/"/);
  assert.match(page, /property="og:image" content="https:\/\/nguyentuyenbds\.com\/vhhl_home\.webp"/);
  assert.equal([...page.matchAll(/data-slug="[^"]+" data-view="map"/g)].length, catalog.length);
  for (const project of catalog) assert.ok(page.includes(`href="${project.url}"`), project.slug);
  assert.ok(sitemap([homepage]).includes('<loc>https://nguyentuyenbds.com/</loc>'));
});

test('Legacy map routes keep the query while a plain homepage request reaches the assets', async () => {
  const origin = 'https://preview.example';
  const env = { ASSETS: { fetch: request => new Response(request.url) } };
  for (const path of ['/?project=lep', '/index?project=lep', '/index.html?project=lep']) {
    const response = await worker.fetch(new Request(origin + path), env);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), origin + '/sa-ban?project=lep');
  }
  const home = await worker.fetch(new Request(origin + '/?utm_source=zalo'), env);
  assert.equal(await home.text(), origin + '/?utm_source=zalo');
});
