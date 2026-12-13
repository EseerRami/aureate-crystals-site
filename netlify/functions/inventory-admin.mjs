import { requireInventoryAdmin } from '../lib/inventory-auth.mjs';
import { inventoryStore, maxPhotoBytes, processListing, savePhoto, savePhotoPart, staticProductIds } from '../lib/inventory-store.mjs';

const json = (data, status = 200, headers = {}) => Response.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store', ...headers },
});

export function inventoryAdminHandler({ authorize = requireInventoryAdmin, storeFor = inventoryStore, staticIds = staticProductIds } = {}) {
  return async function handle(request) {
    if (!['GET', 'POST', 'PUT'].includes(request.method)) {
      return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET, POST, PUT' });
    }
    try { await authorize(request); }
    catch (error) {
      const status = [401, 403, 503].includes(error.status) ? error.status : 503;
      return json({ error: error.status === status ? error.message : 'Inventory sign-in is temporarily unavailable.' }, status);
    }
    if (request.method === 'GET') return json({ authorized: true });
    const contentType = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    try {
      const store = storeFor(request);
      if (request.method === 'PUT') {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) return json({ error: 'Choose a JPEG, PNG, or WebP photo.' }, 415);
        if (Number(request.headers.get('content-length')) > maxPhotoBytes) return json({ error: 'Choose a photo up to 4 MB.' }, 413);
        const { searchParams } = new URL(request.url);
        if (searchParams.has('part')) return json(await savePhotoPart(store,searchParams,await request.arrayBuffer(),contentType));
        return json(await savePhoto(store, searchParams.get('draftId'), searchParams.get('slot'), await request.arrayBuffer(), contentType));
      }
      if (contentType !== 'application/json') return json({ error: 'Send the listing as JSON.' }, 415);
      let body;
      try { body = await request.json(); }
      catch { return json({ error: 'Invalid listing data.' }, 400); }
      return json(await processListing(store, body, staticIds));
    } catch (error) {
      if (error.inventoryValidation) return json({ error: error.message }, error.status);
      console.error('Inventory storage unavailable', error.name);
      return json({ error: 'Inventory is temporarily unavailable. Try again.' }, 503);
    }
  };
}

export default inventoryAdminHandler();
