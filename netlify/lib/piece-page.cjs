const site = 'https://aureatecrystals.com';
const escapeHtml = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

// Detail pages and the other secondary pages use the same shop navigation.
function pieceNavigation(storefront) {
  const menu = storefront.match(/<nav class="nav" id="nav">[\s\S]*?<\/nav>/)[0];
  return menu.replace('href="#" class="nav-logo"', 'href="/" id="home" class="nav-logo"')
    .replace('href="#home"', 'href="/"').replace('href="#shop"', 'href="/#shop" id="shop"')
    .replaceAll('href="#shop?', 'href="/#shop?')
    .replaceAll('href="#shop/', 'href="/#shop/')
    .replace(/ aria-controls="cartPanel" onclick="toggleCart\(event\)"/, ' data-cart')
    .replace(' onclick="toggleNav()"', '');
}

function photoUrl(source) {
  if (typeof source !== 'string' || !source || /[\\\x00-\x1f]/.test(source)) return '';
  if (source.startsWith('/') && !source.startsWith('//')) return source;
  try {
    const url = new URL(source);
    return url.protocol === 'https:' ? url.href : '';
  } catch { return ''; }
}

function photoLabel(src, index) {
  if (src.startsWith('/assets/products/')) {
    if (src.includes('/uv-')) return 'Under UV';
    if (src.includes('in-hand')) return 'In hand';
    if (src.includes('/sumatran-blue-amber/')) return 'Daylight';
  }
  return 'View ' + (index + 1);
}

function purchaseControls(product) {
  if (product.available === false || product.stock === 0) {
    return '<p>Sold out</p><a href="/#shop">See available pieces</a>';
  }
  if (!Number.isInteger(product.stock)) return '<button class="primary" id="buy">Add to cart</button>';
  const unique = product.oneOfAKind === true;
  return `<script src="/assets/stock.js"></script><form id="pieceOrder"${unique ? ' data-unique' : ''}>${product.variations ? '<label for="pieceLetter">Choose your piece</label><select required id="pieceLetter"><option value="">Select a letter</option>'+product.variations.map(v=>'<option value="'+escapeHtml(v.label)+'" data-views="'+escapeHtml(JSON.stringify([v.image,...(v.extraImages||[])]))+'" data-price="'+Number(v.price ?? product.price).toFixed(2)+'" data-image="'+escapeHtml(v.image)+'">Piece '+escapeHtml(v.label)+'</option>').join('')+'</select>' : ''}
        <p id="pieceAvailability" aria-live="polite">Checking availability…</p>
        <label for="pieceQuantity"${unique ? ' hidden' : ''}>Quantity</label>
        <input id="pieceQuantity" type="number" inputmode="numeric" min="1" step="1" value="1" required disabled${unique ? ' hidden' : ''}>
        <button class="primary" type="submit" id="buy" disabled>Add to cart</button>
        <a id="pieceViewCart" href="/#cart" hidden>View cart</a>
      </form>`;
}

function renderPiecePage(product, menu, thumbnailFor = src => src) {
  const title = escapeHtml(product.name);
  const photos = [...new Set([product.image, ...(product.photos || [])].map(photoUrl).filter(Boolean))];
  const hero = photos[0] || '';
  const thumbs = photos.map((src, i) => {
    const thumbnail = escapeHtml(photoUrl(thumbnailFor(src)) || src);
    return `<button type="button" data-photo="${escapeHtml(src)}" aria-pressed="${i === 0}"><img loading="lazy" alt="" src="${thumbnail}"><span>${photoLabel(src, i)}</span></button>`;
  }).join('');
  const description = (product.description || '').split(/\n\s*\n/).map(paragraph =>
    '<p>' + escapeHtml(paragraph).replace(/\n/g, '<br>') + '</p>').join('');
  const associations = `<section aria-label="Traditional crystal associations">
      <h3>Traditional crystal associations</h3>
      <div><strong>Chakras</strong> · ${escapeHtml(product.chakra.join(', '))}</div>
      <div><strong>Zodiac</strong> · ${escapeHtml(product.zodiac.join(', '))}</div>
      <div><strong>Keywords</strong> · ${escapeHtml(product.properties.join(', '))}</div>
    </section>`;
  const canonical = site + '/pieces/' + encodeURIComponent(product.id) + '/';
  const socialImage = hero ? `<meta property="og:image" content="${escapeHtml(new URL(hero, site).href)}">` : '';
  const contact = 'mailto:aureatecrystals@gmail.com?subject=' + encodeURIComponent('Question about ' + product.name);
  const price = (product.variations ? 'From $' : '$') + Number(product.price).toFixed(2);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Aureate Crystals</title><meta property="og:title" content="${title}">${socialImage}<link rel="canonical" href="${escapeHtml(canonical)}"><link rel="stylesheet" href="/assets/journal.css"><link rel="stylesheet" href="/assets/brand-type.css"><link rel="stylesheet" href="/assets/piece.css"><link rel="stylesheet" href="/assets/site-shell.css"><link rel="stylesheet" href="/assets/photo-viewer.css"><script defer src="/assets/photo-viewer.js"></script></head><body data-id="${escapeHtml(product.id)}">${menu}<main class="piece-layout"><section><img id="mainPhoto" src="${escapeHtml(hero)}" alt="${title}"><div class="gallery" aria-label="Product photos">${thumbs}</div></section><section><h1>${title}</h1><h2>${price}</h2><p>$10 flat U.S. shipping per physical order.</p>${purchaseControls(product)}<p><a href="${contact}">Ask about this piece</a></p>${description}${associations}<details><summary>Shipping &amp; order help</summary><p>All sales are final. For damage or an incorrect item, email aureatecrystals@gmail.com within seven days of delivery with photos of the package and item.</p></details></section></main><script src="/assets/piece.js"></script><script src="/assets/site-menu.js"></script></body></html>`;
}

module.exports = { pieceNavigation, renderPiecePage };
