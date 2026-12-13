import {allListings,originalListing} from '../lib/listing-visibility.mjs';
import { publishedProducts } from '../lib/inventory-store.mjs';

import { availableUnits, stockLimits, stockStore } from '../lib/stock.mjs';

export default function handler(request) {
  const live = ['aureatecrystals.com','www.aureatecrystals.com','aureatecrystals.netlify.app'].includes(new URL(request.url).hostname);
  return serveCatalog(request, publishedProducts, stockStore(live ? 'live' : 'test'));
}

export async function serveCatalog(request, readProducts, ledger) {
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (request.method !== 'GET') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { ...headers, Allow: 'GET' } });
  }
  try {
    let products = allListings(await readProducts(request)).filter(product => product.available !== false);
    if (ledger) {
      const inventory = await ledger.get('inventory',{type:'json'}) ?? {sold:{},holds:{}};
      const remaining = availableUnits(inventory, stockLimits(products));
      products = products.filter(p=>remaining[p.id] !== 0).map(p=>{
        if (!Object.hasOwn(remaining,p.id)) return p;
        const item = {...p,stock:remaining[p.id]};
        if (p.variations) item.variations = p.variations.map(v=>({...v,stock:remaining[p.id+':'+v.label]}));
        return item;
      });
    }
    if (new URL(request.url).searchParams.get('format') === 'sitemap') {
      const links = products.filter(p => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.id))
        .map(p => '<url><loc>https://aureatecrystals.com/pieces/' + p.id + '/</loc></url>');
      const xml = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + links.join('') + '</urlset>';
      return new Response(xml, {headers: {...headers, 'Content-Type':'application/xml; charset=utf-8'}});
    }
    return Response.json({ products }, { headers });
  } catch {
    return Response.json({ error: 'Published inventory is temporarily unavailable.' }, { status: 503, headers });
  }
}
