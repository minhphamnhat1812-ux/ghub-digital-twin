import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
export async function hashAssets(output, release) {
  const files = await readdir(output), assets = {};
  for (const file of files.filter(f => /\.(js|css)$/.test(f))) {
    const data = await readFile(path.join(output, file));
    const digest = createHash('sha256').update(data).digest('hex');
    const name = file.replace(/\.(js|css)$/, '.' + digest.slice(0,16) + '.$1');
    assets[file] = { path: name, sha256: digest, bytes: data.length };
    await writeFile(path.join(output, name), data);
  }
  const mapping = Object.fromEntries(Object.entries(assets).map(([key,value]) => [key,value.path]));
  const bootstrap = '<script>window.GHUB_RELEASE=' + JSON.stringify(release) + ';window.GHUB_ASSETS=' + JSON.stringify(mapping) + ';window.GHUB_ASSET=function(p){var k=p.split("?")[0];return window.GHUB_ASSETS[k]||p};</script>';
  for (const file of files.filter(f => f.endsWith('.html'))) {
    let html = await readFile(path.join(output, file), 'utf8');
    html = html.replace(/(src|href)=(['"])([^'"]+)\2/g, (all,attr,quote,url) => {
      const key = url.split('?')[0].replace(/^\.\//,'');
      return mapping[key] ? attr + '=' + quote + mapping[key] + quote : all;
    });
    html = html.replace('</head>', bootstrap + '\n</head>');
    await writeFile(path.join(output, file), html);
  }
  let headers = await readFile(path.join(output, '_headers'), 'utf8');
  for (const asset of Object.values(assets)) headers += '\n/' + asset.path + '\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n';
  await writeFile(path.join(output, '_headers'), headers);
  await writeFile(path.join(output,'asset-manifest.json'), JSON.stringify({ schema:1, release, assets }, null, 2));
  await writeFile(path.join(output,'release.json'), JSON.stringify({ schema:1, site:'bando', release }));
  return { count:Object.keys(assets).length, bytes:Object.values(assets).reduce((n,v)=>n+v.bytes,0) };
}
