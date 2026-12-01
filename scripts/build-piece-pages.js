const fs = require('node:fs');
const path = require('node:path');
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
module.exports = function writePiecePages(root, products) {
  for (const p of products) {
    const dir = path.join(root,'pieces',p.id);
    fs.mkdirSync(dir,{recursive:true});
    const photos = [...new Set([p.image,...(p.photos || [])].filter(Boolean))];
    const photoLabel = (src,i) => src.includes('/uv-')?'Under UV':src.includes('in-hand')?'In hand':src.includes('sumatran-blue-amber')?'Daylight':'View '+(i+1);
    const thumbs = photos.map((src,i)=>{
      const small = src.replace(/\/([^/]+)$/,'/thumbs/$1');
      const thumb = fs.existsSync(path.join(root,small)) ? small : src;
      return '<button type="button" data-photo="'+esc(src)+'" aria-pressed="'+(i===0)+'"><img loading="lazy" alt="" src="'+esc(thumb)+'"><span>'+photoLabel(src,i)+'</span></button>';
    }).join('');
    const associations = `<section aria-label="Traditional crystal associations">
      <h3>Traditional crystal associations</h3>
      <div><strong>Chakras</strong> · ${esc(p.chakra.join(', '))}</div>
      <div><strong>Zodiac</strong> · ${esc(p.zodiac.join(', '))}</div>
      <div><strong>Keywords</strong> · ${esc(p.properties.join(', '))}</div>
    </section>`;
    const price='$'+Number(p.price).toFixed(2);
    const title=esc(p.name);
    const buy=p.available===false?'<p>Sold</p><a href="/#shop">See available pieces</a>':'<button class="primary" id="buy">Add to cart</button>';
    fs.writeFileSync(path.join(dir,'index.html'),`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Aureate Crystals</title><meta property="og:title" content="${title}"><meta property="og:image" content="https://aureatecrystals.com${esc(p.image)}"><link rel="canonical" href="https://aureatecrystals.com/pieces/${esc(p.id)}/"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Radley&family=DM+Sans:wght@400;600&display=swap"><link rel="stylesheet" href="/assets/journal.css"><link rel="stylesheet" href="/assets/brand-type.css"><link rel="stylesheet" href="/assets/piece.css"></head><body data-id="${esc(p.id)}"><header><a class="brand" href="/">Aureate Crystals</a><nav><a href="/#shop">Shop</a><a href="/#cart">Cart</a></nav></header><main class="piece-layout"><section><img id="mainPhoto" src="${esc(p.image)}" alt="${title}"><div class="gallery" aria-label="Product photos">${thumbs}</div></section><section><h1>${title}</h1><h2>${price}</h2><p>$10 flat U.S. shipping per physical order.</p>${buy}<p><a href="mailto:aureatecrystals@gmail.com?subject=${encodeURIComponent('Question about '+p.name)}">Ask about this piece</a></p>${(p.description||'').split(/\n\s*\n/).map(v=>'<p>'+esc(v).replace(/\n/g,'<br>')+'</p>').join('')}${associations}<details><summary>Shipping &amp; order help</summary><p>All sales are final. For damage or an incorrect item, email aureatecrystals@gmail.com within seven days of delivery with photos of the package and item.</p></details></section></main><script src="/assets/piece.js"></script></body></html>`);
  }
};
