const path = require('node:path');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { build } = require('esbuild');

build({
  entryPoints: [path.join(__dirname, 'inventory.mjs')],
  outfile: path.join(__dirname, 'inventory.bundle.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
}).then(() => {
  const bundle = fs.readFileSync(path.join(__dirname, 'inventory.bundle.js'));
  const version = createHash('sha256').update(bundle).digest('hex').slice(0, 12);
  const page = path.join(__dirname, 'index.html');
  const html = fs.readFileSync(page, 'utf8');
  fs.writeFileSync(page, html.replace(/inventory\.bundle\.js(?:\?v=[a-f0-9]+)?"/, 'inventory.bundle.js?v=' + version + '"'));
}).catch(error => { console.error(error); process.exitCode = 1; });
