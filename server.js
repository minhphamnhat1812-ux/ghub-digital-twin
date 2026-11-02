/** Local development uses the same Cloudflare runtime and persistence as production. */
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const temporary = path.join(__dirname, '.wrangler', 'runtime-temp');
fs.mkdirSync(temporary, { recursive: true });
const child = spawn(process.execPath, [path.join(__dirname, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--ip', '127.0.0.1', '--port', process.env.PORT || '3000'], { stdio: 'inherit', env: { ...process.env, ...(process.platform === 'win32' ? { TMP: temporary, TEMP: temporary } : {}) } });
child.on('exit', code => process.exit(code ?? 1));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
