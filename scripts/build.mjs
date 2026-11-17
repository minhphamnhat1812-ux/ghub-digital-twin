import { readdir, readFile, writeFile, mkdir, rm, copyFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { pages, scripts, mediaPattern, generatedBundles } from './assets.mjs';
import { publicDataSource } from './public-data.mjs';
import { addDiscovery, discoveryPages, robots, sitemap } from './site-discovery.mjs';
import { unlocatedProjects } from '../inventory.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'dist');
if (path.dirname(output) !== path.resolve(root)) throw new Error('Unsafe build output');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const entries = await readdir(root);
const adapter = await readFile(path.join(root, 'project_data_adapter.js'), 'utf8');
const registry = { window: {} };
runInNewContext(adapter, registry);
const projects = registry.window.GHUB_DATA.projects;
const projectByPage = new Map(Object.entries(projects).map(([key, project]) => [project.url, key]));
const publicPages = discoveryPages(pages, projectByPage, projects);
const publicByFile = new Map(publicPages.map(page => [page.file, page]));
await writeFile(path.join(output, 'sitemap.xml'), sitemap(publicPages));
await writeFile(path.join(output, 'robots.txt'), robots);
await writeFile(path.join(output, '_redirects'), '/vinhomes_hai_van_bay / 301\n/vinhomes_hai_van_bay.html / 301\n');
const omit = /^(?:maison_|magnolia_|mgc_|parkland_|cityon_|hsg_|lep_)/;
const sharedScripts = scripts.filter(file => !omit.test(file) && !['app.js', 'data.js', 'blocks_data.js', 'house_generator.js', 'overlays.js'].includes(file));
const files = [...publicPages.map(page => page.file), 'admin.html', ...sharedScripts, 'oceanpark.css', 'style.css', 'lowrise_responsive.css', 'project_inventory.css', 'manifest.json', '_headers', ...entries.filter(name => mediaPattern.test(name) && !omit.test(name))];
const preparedData = path.join(root, '.wrangler', 'public-build');
await mkdir(preparedData, { recursive: true });
let before = 0;
let after = 0;
for (const file of files) {
  const source = path.join(root, file);
  const destination = publicByFile.get(file)?.home ? 'index.html' : file;
  before += (await stat(source)).size;
  if (/\.(?:js|css)$/.test(file)) {
    let input = source;
    if (file === 'data.js' || file === 'overlays.js' || file.endsWith('_data.js')) {
      input = path.join(preparedData, file);
      await writeFile(input, publicDataSource(await readFile(source, 'utf8'), file));
    }
    const result = await build({ entryPoints: [input], bundle: false, write: false, minify: true, target: 'es2020', legalComments: 'none', logLevel: 'silent' });
    await writeFile(path.join(output, destination), result.outputFiles[0].contents);
  } else if (file.endsWith('.html') && file !== 'admin.html') {
    const html = await readFile(source, 'utf8');
    const project = projectByPage.get(file);
    const annotated = project ? html.replace('<html', `<html data-inventory-project="${project}"`) : html;
    const page = addDiscovery(annotated, publicByFile.get(file), publicPages);
    await writeFile(path.join(output, destination), page.replace('</head>', '<link rel="stylesheet" href="project_inventory.css">\n<script src="inventory_geometry.js" defer></script>\n<script src="project_inventory.js" defer></script>\n<script src="site_runtime.js" defer></script>\n</head>'));
  } else if (file === 'admin.html') {
    const html = await readFile(source, 'utf8');
    await writeFile(path.join(output, destination), html.replace('</head>', '<meta name="robots" content="noindex">\n</head>'));
  } else {
    await copyFile(source, path.join(output, destination));
  }
  const size = (await stat(path.join(output, destination))).size;
  if (size > 25 * 1024 * 1024) throw new Error(`${file} exceeds Cloudflare's 25 MiB asset limit`);
  after += size;
}
for (const { project } of publicPages) {
  if (unlocatedProjects.has(project)) continue;
  const context = { window: {} };
  const dataset = await readFile(path.join(preparedData, `${project}_data.js`), 'utf8');
  runInNewContext(dataset, context);
  runInNewContext(adapter, context);
  const codes = context.window.GHUB_DATA.getInventory(project).map(entry => entry.code);
  if (!codes.length || codes.some(code => typeof code !== 'string' || !code)) throw new Error(`Danh mục mã căn không hợp lệ: ${project}`);
  await writeFile(path.join(output, `inventory_codes_${project}.json`), JSON.stringify([...new Set(codes)]));
}
for (const [name, entry] of Object.entries(generatedBundles).filter(([name]) => !omit.test(name))) {
  const result = await build({
    entryPoints: [path.join(root, entry)], bundle: true, write: false, minify: true,
    target: 'es2020', format: 'iife', legalComments: 'eof',
    banner: { js: '/*! Three.js — MIT License\n' + await readFile(path.join(root, 'node_modules/three/LICENSE'), 'utf8') + '\n*/' },
    logLevel: 'silent'
  });
  const contents = result.outputFiles[0].contents;
  if (contents.length > 25 * 1024 * 1024) throw new Error(`${name} exceeds the asset limit`);
  await writeFile(path.join(output, name), contents);
  after += contents.length;
}
console.log(`Built ${files.length + Object.keys(generatedBundles).length} assets: ${(before / 1048576).toFixed(1)} -> ${(after / 1048576).toFixed(1)} MiB. Output: dist/`);
