// Verify against the existing site's Identity service. A request Host or
// user-supplied issuer must never select where the bearer token is sent.
const identityUserUrl = 'https://aureatecrystals.com/.netlify/identity/user';

export function inventoryError(status, message) {
  return Object.assign(new Error(message), { name: 'InventoryRequestError', status });
}

export async function requireInventoryAdmin(request) {
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) throw inventoryError(401, 'Sign in to manage inventory.');
  const editorId = process.env.INVENTORY_NETLIFY_EDITOR_ID?.trim();
  if (!editorId) throw inventoryError(503, 'Inventory sign-in is not configured.');

  let result;
  try {
    result = await fetch(identityUserUrl, {
      headers: { Authorization: 'Bearer ' + token }, redirect: 'error',
      signal: AbortSignal.timeout(10000), cache: 'no-store',
    });
  } catch {
    throw inventoryError(503, 'Inventory sign-in is temporarily unavailable. Try again shortly.');
  }
  if ([400, 401, 403].includes(result.status)) throw inventoryError(401, 'Your session expired. Sign in again.');
  if (!result.ok) throw inventoryError(503, 'Inventory sign-in is temporarily unavailable. Try again shortly.');
  let user;
  try { user = await result.json(); } catch { throw inventoryError(503, 'Inventory sign-in is temporarily unavailable.'); }
  if (!user?.id || !(user.confirmed_at || user.email_confirmed_at) || user.id !== editorId) {
    throw inventoryError(403, 'This account cannot manage inventory.');
  }
  return { user: { id: user.id } };
}
