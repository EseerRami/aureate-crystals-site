import test from 'node:test';
import assert from 'node:assert/strict';
import { readStock, reserveStock, settleStock, StockError, stockLimits } from '../netlify/lib/stock.mjs';

const turtle = 'pyrite-mini-turtles';
const limits = { [turtle]: 12 };
const later = () => Math.floor(Date.now() / 1000) + 3600;

function fixture() {
  let record = null;
  let version = 0;
  const store = {
    async getWithMetadata() { return structuredClone(record); },
    async setJSON(key, data, condition) {
      if (condition.onlyIfNew ? !!record : condition.onlyIfMatch !== record?.etag) return { modified: false };
      record = { data: structuredClone(data), etag: String(++version) };
      return { modified: true };
    },
  };
  const sessions = new Map();
  const stripe = { checkout: { sessions: { async retrieve(id) {
    assert.ok(sessions.has(id), 'unknown Stripe session');
    return structuredClone(sessions.get(id));
  } } } };
  function order(id, count, verifyOpen = false) {
    if (!sessions.has(id)) sessions.set(id, { id, status: 'open', payment_status: 'unpaid' });
    return reserveStock(store, stripe, limits, { [turtle]: count }, id, verifyOpen);
  }
  return { store, sessions, stripe, order };
}

test('only integer stock is counted and a gift card can reuse its open stock hold', async () => {
  assert.deepEqual(stockLimits([{ id: turtle, stock: 12 }, { id: 'unlimited', stock: null }, { id: 'original' }]), limits);
  assert.throws(() => stockLimits([{ id: turtle, stock: -1 }]));
  assert.throws(() => stockLimits([{ id: turtle, stock: 1.5 }]));
  const f = fixture();
  await f.order('a', 12, true);
  await f.order('a', 12, true);
  assert.equal((await readStock(f.store, f.stripe, limits))[turtle], 0);
  await assert.rejects(f.order('b', 1), StockError);
});

test('competing shoppers cannot buy the same last units, even across concurrent functions', async () => {
  const f = fixture();
  const result = await Promise.allSettled([f.order('a', 7), f.order('b', 7)]);
  assert.equal(result.filter(r => r.status === 'fulfilled').length, 1);
  assert.ok(result.find(r => r.status === 'rejected').reason instanceof StockError);
  assert.equal((await readStock(f.store, f.stripe, limits))[turtle], 5);
});

test('paid orders settle once, across simultaneous webhook delivery and reconciliation; restocking adds units', async () => {
  const f = fixture();
  await f.order('a', 4);
  const paid = { id: 'a', status: 'complete', payment_status: 'paid' };
  f.sessions.set('a', paid);
  await Promise.all([settleStock(f.store, paid, 'checkout.session.completed'),
    settleStock(f.store, paid, 'checkout.session.async_payment_succeeded'),
    readStock(f.store, f.stripe, limits, later())]);
  assert.deepEqual((await f.store.getWithMetadata()).data, { holds: {}, sold: { [turtle]: 4 }, pendingReceipts: { a: true } });
  await assert.rejects(f.order('a', 4, true), StockError);
  assert.equal((await readStock(f.store, f.stripe, { [turtle]: 17 }))[turtle], 13);
});

test('when no webhook is installed, a later request reconciles Stripe payment, expiration and delayed outcomes', async () => {
  const f = fixture();
  await f.order('a', 5);
  await f.order('b', 4);
  await f.order('c', 3);
  f.sessions.set('a', { id: 'a', status: 'complete', payment_status: 'no_payment_required' });
  f.sessions.set('b', { id: 'b', status: 'expired', payment_status: 'unpaid' });
  f.sessions.set('c', { id: 'c', status: 'complete', payment_status: 'unpaid', payment_intent: { status: 'processing' } });
  assert.equal((await readStock(f.store, f.stripe, limits, later()))[turtle], 4);
  assert.deepEqual(Object.keys((await f.store.getWithMetadata()).data.holds), ['c']);
  f.sessions.get('c').payment_intent.status = 'requires_payment_method';
  await f.order('d', 7);
  assert.equal((await readStock(f.store, f.stripe, limits))[turtle], 0);
  assert.deepEqual((await f.store.getWithMetadata()).data.sold, { [turtle]: 5 });
});

test('an expired session releases a whole multi-product cart atomically', async () => {
  const f = fixture();
  const otherLimits = { ...limits, amethyst: 2 };
  await reserveStock(f.store, f.stripe, otherLimits, { [turtle]: 7, amethyst: 1 }, 'mixed');
  await settleStock(f.store, { id: 'mixed', status: 'expired', payment_status: 'unpaid' }, 'checkout.session.expired');
  assert.deepEqual(await readStock(f.store, f.stripe, otherLimits), otherLimits);
});
