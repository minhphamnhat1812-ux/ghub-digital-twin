import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { pages } from '../scripts/assets.mjs';
import { addDiscovery, discoveryPages, robots, sitemap } from '../scripts/site-discovery.mjs';

test('Public maps use one canonical URL in the page, directory and sitemap', async () => {
  const context = { window: {} };
  runInNewContext(await readFile('project_data_adapter.js', 'utf8'), context);
  const { projects } = context.window.GHUB_DATA;
  const byPage = new Map(Object.entries(projects).map(([key, value]) => [value.url, key]));
  const entries = discoveryPages(pages, byPage, projects);
  const home = entries.find(entry => entry.home);
  const root = addDiscovery(await readFile(home.file, 'utf8'), home, entries);
  assert.equal(entries.length, 7);
  assert.equal(home.project, 'hvb');
  assert.ok(!entries.some(entry => ['mgc', 'parkland', 'cityon', 'maison', 'magnolia'].includes(entry.project)));
  for (const entry of entries) {
    const html = addDiscovery(await readFile(entry.file, 'utf8'), entry, entries);
    assert.equal(html.match(/rel="canonical"/g)?.length, 1);
    assert.match(html, /<h1(?:\s|>)/);
    assert.ok(html.includes('rel="canonical" href="https://hieuhobds.com' + entry.path + '"'));
    assert.ok(sitemap(entries).includes('<loc>https://hieuhobds.com' + entry.path + '</loc>'));
    if (!entry.home) assert.ok(root.includes('<a href="' + entry.path + '">'));
  }
  assert.ok(!sitemap(entries).includes('/admin'));
  assert.ok(robots.includes('Sitemap: https://hieuhobds.com/sitemap.xml'));
});
