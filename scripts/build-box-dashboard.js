const { build } = require('esbuild');

build({
  entryPoints: ['box-dashboard/src/box-dashboard.mjs'],
  outfile: 'box-dashboard/dashboard.bundle.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true
}).catch(() => { process.exitCode = 1; });
