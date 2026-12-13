const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist');
fs.rmSync(out, {recursive:true, force:true});
require('./build-sitemap.cjs');
const publicEntries = [
  'robots.txt', 'sitemap.xml', 'llms.txt',
  'index.html', 'assets', 'about', 'dream', 'crystal-therapy', 'mystery-boxes', 'gift-cards', 'testing',
  'admin/inventory/products', 'admin/inventory/orders', 'admin/index.html', 'admin/config.yml', 'admin/main-gallery.js', 'admin/inventory/index.html', 'admin/inventory/inventory.css',
  'admin/inventory/inventory.bundle.js', 'admin/inventory/options.json', 'audit/index.html', 'box-dashboard/index.html',
  'box-dashboard/admin.css', 'box-dashboard/dashboard.bundle.js', 'data/products.json', 'data/variant-prices.clean.json'
];
for (const entry of publicEntries) {
  const dest = path.join(out, entry);
  fs.mkdirSync(path.dirname(dest), {recursive:true});
  fs.cpSync(path.join(root, entry), dest, {recursive:true});
}

// The original tourmaline camera files have lowercase URLs in the published store.
const productAssets = path.join(out, 'assets', 'products');
for (const filename of fs.readdirSync(productAssets)) {
  if (/^IMG_85(?:7[5-9]|8[0-3])\.jpeg$/.test(filename)) {
    fs.renameSync(path.join(productAssets, filename), path.join(productAssets, filename.toLowerCase()));
  }
}
