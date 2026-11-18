import { readFile, access } from 'node:fs/promises';
import vm from 'node:vm';
import { pages, scripts, generatedBundles } from './assets.mjs';

let checked = 0;
for (const file of scripts) {
  new vm.Script(await readFile(file, 'utf8'), { filename: file });
  checked++;
}
for (const file of [...pages, 'bang-hang.html', 'trang-chu.html']) {
  const html = await readFile(file, 'utf8');
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\bsrc\s*=|application\/ld\+json/i.test(match[1]) && match[2].trim()) new vm.Script(match[2], { filename: file });
  }
  for (const match of html.matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)=["']([^"']+)["']/gi)) {
    const ref = match[1].split(/[?#]/)[0];
    if (ref && !ref.includes('${') && !/^(?:https?:|data:|\/\/)/.test(ref)) { if (generatedBundles[ref]) await access(generatedBundles[ref]); else await access(ref.replace(/^\//, '')); }
  }
  checked++;
}
console.log(`Syntax and local asset references OK (${checked} files).`);
