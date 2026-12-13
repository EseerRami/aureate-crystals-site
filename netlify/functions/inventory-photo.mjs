import { inventoryStore, publishedPhoto } from '../lib/inventory-store.mjs';

function unavailable(status) {
  return new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function inventoryPhotoHandler({ storeFor = inventoryStore } = {}) {
  return async function handle(request) {
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    try {
      const { searchParams } = new URL(request.url);
      const store = storeFor(request);
      const photo = await publishedPhoto(store, searchParams.get('id'), searchParams.get('slot'), searchParams.get('v'));
      if (!photo) return unavailable(404);
      const etag = '"' + photo.digest + '"';
      const headers = { 'Content-Type': photo.type, 'X-Content-Type-Options': 'nosniff', ETag: etag,
        'Netlify-Vary': 'query=id|slot|v',
        'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'; sandbox" };
      if (request.headers.get('if-none-match')?.split(',').map(tag => tag.trim()).includes(etag)) {
        return new Response(null, { status: 304, headers });
      }
      headers['Content-Length'] = String(photo.size);
      if (request.method === 'HEAD') return new Response(null, { headers });
      const bytes = await store.get(photo.key, { type: 'arrayBuffer' });
      if (!bytes) return unavailable(404);
      return new Response(bytes, { headers });
    } catch (error) {
      if (error.inventoryValidation) return unavailable(404);
      console.error('Inventory photo unavailable', error.name);
      return unavailable(503);
    }
  };
}

export default inventoryPhotoHandler();
