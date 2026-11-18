import { readdir, readFile, writeFile, mkdir, rm, copyFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { pages, scripts, mediaPattern, generatedBundles } from './assets.mjs';
import { publicDataSource } from './public-data.mjs';
import { addDiscovery, discoveryPages, robots, sitemap } from './site-discovery.mjs';
import { homepage, renderHomepage } from './homepage.mjs';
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
publicPages.push({ file: 'bang-hang.html', path: '/bang-hang', title: 'Bảng hàng các dự án | Nguyễn Tuyến BĐS', heading: 'Bảng hàng các dự án', description: 'Tra cứu giá tham khảo, diện tích và trạng thái quỹ căn của các dự án.' });
const publicByFile = new Map(publicPages.map(page => [page.file, page]));
const homeTemplate = await readFile(path.join(root, 'trang-chu.html'), 'utf8');
const catalog = JSON.parse(await readFile(path.join(root, 'project_catalog.json'), 'utf8'));
const home = addDiscovery(renderHomepage(homeTemplate, catalog), homepage, publicPages);
await writeFile(path.join(output, 'index.html'), home);
await writeFile(path.join(output, 'sitemap.xml'), sitemap([homepage, ...publicPages]));
const preview = process.argv.includes('--preview');
await writeFile(path.join(output, 'robots.txt'), preview ? 'User-agent: *\nDisallow: /\n' : robots);
const files = [...pages, ...scripts, 'bang-hang.html', 'trang-chu.css', 'contact_zalo.css', 'inventory_hub.css', 'oceanpark.css', 'style.css', 'lowrise_responsive.css', 'magnolia_responsive.css', 'maison.css', 'project_inventory.css', 'manifest.json', '_headers', 'phoi-canh-the-thao.webp', 'san-golf.webp', ...entries.filter(name => mediaPattern.test(name))];
const preparedData = path.join(root, '.wrangler', 'public-build');
await mkdir(preparedData, { recursive: true });
let before = 0;
let after = 0;
for (const file of files) {
  const source = path.join(root, file);
  const destination = path.join(output, file === 'index.html' ? 'sa-ban.html' : file);
  before += (await stat(source)).size;
  if (/\.(?:js|css)$/.test(file)) {
    let input = source;
    if (file === 'data.js' || file === 'overlays.js' || file.endsWith('_data.js')) {
      input = path.join(preparedData, file);
      await writeFile(input, publicDataSource(await readFile(source, 'utf8'), file));
    }
    const result = await build({ entryPoints: [input], bundle: false, write: false, minify: true, target: 'es2020', legalComments: 'none', logLevel: 'silent' });
    await writeFile(destination, result.outputFiles[0].contents);
  } else if (file === 'bang-hang.html') {
    await copyFile(source, destination);
  } else if (file.endsWith('.html') && file !== 'admin.html') {
    const html = await readFile(source, 'utf8');
    const project = projectByPage.get(file);
    const annotated = project ? html.replace('<html', `<html data-inventory-project="${project}"`) : html;
    const page = addDiscovery(annotated, publicByFile.get(file), publicPages);
    await writeFile(destination, page.replace('</head>', '<link rel="stylesheet" href="contact_zalo.css">\n<script src="contact_zalo.js" defer></script>\n<link rel="stylesheet" href="project_inventory.css">\n<script src="inventory_geometry.js" defer></script>\n<script src="project_inventory.js" defer></script>\n<script src="inventory_catalog.js" defer></script>\n<script src="site_runtime.js" defer></script>\n</head>'));
  } else if (file === 'admin.html') {
    const html = await readFile(source, 'utf8');
    await writeFile(destination, html.replace('</head>', '<meta name="robots" content="noindex">\n</head>'));
  } else if (file === '_headers' && preview) {
    const headers = await readFile(source, 'utf8');
    await writeFile(destination, headers.replace('/*\n', '/*\n  X-Robots-Tag: noindex\n'));
  } else {
    await copyFile(source, destination);
  }
  const size = (await stat(destination)).size;
  if (size > 25 * 1024 * 1024) throw new Error(`${file} exceeds Cloudflare's 25 MiB asset limit`);
  after += size;
}
for (const project of Object.keys(projects)) {
  if (unlocatedProjects.has(project)) continue;
  let codes;
  if (project === 'maison') {
    const metadata = JSON.parse(await readFile(path.join(root, 'maison_metadata.json'), 'utf8'));
    codes = metadata.units.map(unit => unit.code);
  } else {
    const context = { window: {} };
    const dataset = await readFile(path.join(preparedData, `${project}_data.js`), 'utf8');
    runInNewContext(dataset, context);
    runInNewContext(adapter, context);
    codes = context.window.GHUB_DATA.getInventory(project).map(entry => entry.code);
  }
  if (!codes.length || codes.some(code => typeof code !== 'string' || !code)) throw new Error(`Danh mục mã căn không hợp lệ: ${project}`);
  await writeFile(path.join(output, `inventory_codes_${project}.json`), JSON.stringify([...new Set(codes)]));
}
for (const [name, entry] of Object.entries(generatedBundles)) {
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
