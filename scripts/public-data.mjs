import vm from 'node:vm';

// Public rendering keeps geometry and prices; private stock metadata never enters the asset bundle.
const privateKey = /^(?:team|cloudConfig|cmsNote|internal(?:Note|Notes|Config|Data)?|private(?:Note|Notes|Data)?|password|secret|jwt_secret|admin_pass|api_?key|token|access_?token|refresh_?token|phone|email|customer.*|buyer.*)$/i;
export function publicDataSource(source, filename) {
  const window = Object.create(null);
  new vm.Script(source, { filename }).runInNewContext({ window }, { timeout: 10000 });
  return Object.entries(window).map(([key, value]) => {
    if (!/^[A-Za-z_$][\w$]*$/.test(key)) throw new Error(`Invalid data export in ${filename}`);
    return `window.${key}=${JSON.stringify(value, (name, child) => privateKey.test(name) ? undefined : child)};`;
  }).join('\n');
}
