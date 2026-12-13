const { build } = require('esbuild');

const key = process.env.BOX_SUPABASE_PUBLISHABLE_KEY || '';
if (key && !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) throw Error('Expected a Supabase publishable key only');
if (!key && process.env.CONTEXT === 'production') throw Error('Set BOX_SUPABASE_PUBLISHABLE_KEY before a production build');
if (!key) console.warn('Box dashboard sign-in disabled until BOX_SUPABASE_PUBLISHABLE_KEY is configured');
build({
  define: { 'process.env.BOX_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(key) },
  entryPoints: ['box-dashboard/src/box-dashboard.mjs'],
  outfile: 'box-dashboard/dashboard.bundle.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true
}).catch(() => { process.exitCode = 1; });
