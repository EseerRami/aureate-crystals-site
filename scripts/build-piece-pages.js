const fs = require('node:fs');
const path = require('node:path');
const { pieceNavigation, renderPiecePage } = require('../netlify/lib/piece-page.cjs');

module.exports = function writePiecePages(root, products) {
  const menu = pieceNavigation(fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
  function thumbnailFor(src) {
    if (!src.startsWith('/assets/products/')) return src;
    const small = src.replace(/\/([^/]+)$/, '/thumbs/$1');
    return fs.existsSync(path.join(root, small)) ? small : src;
  }
  for (const product of products) {
    if (require('../admin/inventory/products/catalog.json').some(p=>p.id===product.id)) continue;
    const dir = path.join(root, 'pieces', product.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), renderPiecePage(product, menu, thumbnailFor));
  }
};
