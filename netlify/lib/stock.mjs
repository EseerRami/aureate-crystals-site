import { getStore } from '@netlify/blobs';

export class StockError extends Error {}

export function stockStore(mode) {
  return getStore({ name: 'checkout-stock-' + mode, consistency: 'strong' });
}

export function stockLimits(products) {
  const limits = {};
  for (const product of products) {
    if (product.stock == null) {
      if (product.oneOfAKind) limits[product.id] = 1;
      continue;
    }
    if (!Number.isSafeInteger(product.stock) || product.stock < 0) throw Error('Invalid catalog stock');
    limits[product.id] = product.stock;
    for (const variation of product.variations || []) limits[product.id + ':' + variation.label] = variation.stock;
  }
  return limits;
}

// One conditional write covers the entire cart. A sale moves units from a hold
// to sold in the same write, so a webhook and a later stock check can both retry.
// The catalog supplies the lifetime unit count; increasing it restocks the SKU.
async function withInventory(store, operation) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const current = await store.getWithMetadata('inventory', { type: 'json' });
    const inventory = current?.data ?? { sold: {}, holds: {} };
    const result = await operation(inventory);
    if (!result.changed) return result.value;
    const condition = current ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
    const saved = await store.setJSON('inventory', inventory, condition);
    if (saved.modified) return result.value;
  }
  throw Error('Inventory is busy');
}

function finish(inventory, session, eventType) {
  const hold = inventory.holds[session.id];
  if (!hold) return false;
  const paid = session.status === 'complete' && ['paid', 'no_payment_required'].includes(session.payment_status);
  const failed = session.status === 'complete' && session.payment_status === 'unpaid' &&
    (eventType === 'checkout.session.async_payment_failed' ||
      ['canceled', 'requires_payment_method'].includes(session.payment_intent?.status));
  if (!paid && session.status !== 'expired' && !failed) return false;
  if (paid) {
    if (hold.notify) {
      inventory.pendingReceipts ??= {};
      inventory.pendingReceipts[session.id] = true;
    }
    for (const [id, quantity] of Object.entries(hold.units)) {
      inventory.sold[id] = (inventory.sold[id] ?? 0) + quantity;
    }
  }
  delete inventory.holds[session.id];
  return true;
}

export async function settleStock(store, session, eventType) {
  await withInventory(store, inventory => ({ changed: finish(inventory, session, eventType) }));
}

export function availableUnits(inventory, limits) {
  const available = { ...limits };
  for (const id of Object.keys(available)) available[id] -= inventory.sold[id] ?? 0;
  for (const hold of Object.values(inventory.holds)) {
    for (const [id, quantity] of Object.entries(hold.units)) {
      if (Object.hasOwn(available, id)) available[id] -= quantity;
    }
  }
  for (const id of Object.keys(available)) available[id] = Math.max(0, available[id]);
  return available;
}

const insufficient = (units, available) => Object.entries(units).some(([id, qty]) => qty > available[id]);

// Stripe remains authoritative about expired, failed, delayed, and paid sessions.
// A timeout by itself never releases an item that might already have been paid for.
async function reconcile(inventory, stripe, now, checkEarly) {
  let changed = false;
  for (const [id, hold] of Object.entries(inventory.holds)) {
    if (hold.checkAfter > now && !checkEarly) continue;
    const session = await stripe.checkout.sessions.retrieve(id, { expand: ['payment_intent'] });
    if (!finish(inventory, session)) hold.checkAfter = now + 120;
    changed = true;
  }
  return changed;
}

export async function readStock(store, stripe, limits, now = Math.floor(Date.now() / 1000)) {
  return withInventory(store, async inventory => {
    const changed = await reconcile(inventory, stripe, now, false);
    return { changed, value: availableUnits(inventory, limits) };
  });
}

export async function reserveStock(store, stripe, limits, units, sessionId, verifyOpen = false) {
  const reserved = await withInventory(store, async inventory => {
    if (inventory.holds[sessionId]) return { changed: false, value: true };
    // A gift card may return an existing session to concurrent requests. Once
    // its previous hold settles, that paid session must never acquire a new hold.
    if (verifyOpen && (await stripe.checkout.sessions.retrieve(sessionId)).status !== 'open') {
      throw new StockError('This checkout has ended. Please refresh your cart.');
    }
    const now = Math.floor(Date.now() / 1000);
    const checkEarly = insufficient(units, availableUnits(inventory, limits));
    const changed = await reconcile(inventory, stripe, now, checkEarly);
    if (insufficient(units, availableUnits(inventory, limits))) {
      // Persist verified Stripe transitions even if this request cannot reserve.
      return { changed, value: false };
    }
    inventory.holds[sessionId] = { units, checkAfter: now + 120, notify: true };
    return { changed: true, value: true };
  });
  if (!reserved) throw new StockError('The requested quantity is no longer available. Please update your cart.');
}

export async function acknowledgeReceipt(store, id) {
  await withInventory(store, inventory => {
    if (!inventory.pendingReceipts?.[id]) return {changed:false};
    delete inventory.pendingReceipts[id];
    return {changed:true};
  });
}
