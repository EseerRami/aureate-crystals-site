const { test } = require('node:test');
const assert = require('node:assert/strict');
const { amountInCents, keyFor, purchase, inspect, redeem, settleOrder } = require('../netlify/lib/gift-cards');
const { deliverGiftCopies, retryGiftCopies, sendGiftEmail } = require('../netlify/lib/gift-card-mail');

function fixture() {
  const records = new Map();
  const sessions = new Map();
  const coupons = new Map();
  const store = {
    async delete(key) { records.delete(key); },
    async list({ prefix }) { return { blobs: [...records.keys()].filter(key => key.startsWith(prefix)).map(key => ({ key })) }; },
    async getWithMetadata(key) { return structuredClone(records.get(key) || null); },
    async setJSON(key, data, { onlyIfMatch, onlyIfNew }) {
      const prev = records.get(key);
      if (onlyIfNew ? !!prev : prev?.etag !== onlyIfMatch) return { modified: false };
      records.set(key, { data: structuredClone(data), etag: String(Number(prev?.etag || 0) + 1) });
      return { modified: true };
    }
  };
  const stripe = {
    coupons: { async create(c) { const id = 'coupon_' + coupons.size; coupons.set(id, c); return { id }; } },
    checkout: { sessions: {
      async create(p) {
        const id = 'cs_test_' + sessions.size;
        const value = p.line_items.reduce((n, i) => n + i.quantity * i.price_data.unit_amount, 0);
        const discount = p.discounts ? coupons.get(p.discounts[0].coupon).amount_off : 0;
        const session = { ...p, id, url: 'https://checkout.stripe.com/' + id, status: 'open', currency: 'usd',
          payment_status: 'unpaid', amount_total: value - discount, total_details: { amount_discount: discount } };
        sessions.set(id, session);
        return session;
      },
      async retrieve(id) { return structuredClone(sessions.get(id)); },
      async expire(id) { const s = sessions.get(id); if (s.status !== 'open') throw Error(); s.status = 'expired'; return s; }
    } }
  };
  async function buy(amount, paid = true) {
    await purchase(store, stripe, { origin: 'https://example.com', mode: 'test' }, { amount, email: 'test@example.com' });
    const session = [...sessions.values()].at(-1);
    if (paid) {
      session.status = 'complete'; session.payment_status = 'paid';
      session.payment_intent = { latest_charge: { amount_refunded: 0, disputed: false } };
    }
    return session.success_url.split('#')[1];
  }
  const order = (price, code) => redeem(store, stripe, code, { line_items: [{ quantity: 1, price_data: { unit_amount: price } }], success_url: 'https://example.com', metadata: {} });
  const get = code => inspect(store, stripe, keyFor(code));
  const finish = url => {
    const s = sessions.get(url.split('/').pop());
    s.status = 'complete'; s.payment_status = s.amount_total ? 'paid' : 'no_payment_required';
    return s;
  };
  return { buy, order, get, finish, sessions, store, stripe };
}

test('custom USD amounts preserve cents and require a $10 minimum', () => {
  for (const [v,n] of [['10',1000],['10.01',1001],['123.45',12345]]) assert.equal(amountInCents(v),n);
  for (const v of ['9.99','-10','10.0001','1e3','',null]) assert.throws(() => amountInCents(v));
});

test('unpaid, unknown, disputed and refunded purchases cannot fund a new order', async () => {
  const f = fixture();
  const unpaid = await f.buy('10', false);
  await assert.rejects(f.order(5000,unpaid));
  await assert.rejects(f.order(5000,'AC-1111-1111-1111-1111-1111-1111'));
  const paid = await f.buy('20.55');
  const charge = [...f.sessions.values()].at(-1).payment_intent.latest_charge;
  charge.amount_refunded = 555;
  assert.equal((await f.get(paid)).balance,1500);
  charge.disputed = true;
  await assert.rejects(f.order(5000,paid));
});

test('a paid card covers an order, retains its balance, then splits another tender', async () => {
  const f = fixture(), code = await f.buy('500'), key = keyFor(code);
  const first = await f.order(43300,code);
  assert.equal((await f.order(43300,code)).url,first.url);
  assert.equal((await f.get(code)).reserved,43300);
  const complete = f.finish(first.url);
  assert.equal(complete.amount_total,0);
  await Promise.all([settleOrder(f.store,complete), f.get(code)]);
  await settleOrder(f.store,complete);
  assert.equal((await f.get(code)).balance,6700);
  const second = f.finish((await f.order(43300,code)).url);
  assert.equal(second.amount_total,36600);
  assert.equal(second.metadata.gift_debit,key);
  assert.equal((await f.get(code)).balance,0);
  await assert.rejects(f.order(43300,code));
});

test('concurrent carts cannot spend twice and expiry releases credit', async () => {
  const f = fixture(), code = await f.buy('50');
  const requests = await Promise.allSettled([f.order(3000,code),f.order(3000,code)]);
  assert.equal(requests.filter(r=>r.status==='fulfilled').length,1);
  const session = [...f.sessions.values()].find(s=>s.metadata.gift_debit && s.status==='open');
  await f.stripe.checkout.sessions.expire(session.id);
  assert.equal((await f.get(code)).balance,5000);
  assert.equal((await f.get(code)).reserved,0);
  const old = await f.order(3000,code);
  await f.order(4000,code);
  assert.equal(f.sessions.get(old.url.split('/').pop()).status,'expired');
});

test('sub-minimum split tender retains the extra cents as gift credit', async () => {
  const f = fixture(), code = await f.buy('10');
  const checkout = f.finish((await f.order(1001,code)).url);
  assert.equal(checkout.amount_total,50);
  assert.equal((await f.get(code)).balance,49);
});

async function startGift(f, recipientEmail, mode = 'live') {
  await purchase(f.store, f.stripe, { mode, origin: 'https://aureatecrystals.com' }, {
    amount: '43.35', email: 'buyer@example.com', recipientEmail
  });
  const session = [...f.sessions.values()].at(-1);
  session.livemode = mode === 'live';
  return session;
}

test('delivery waits for payment, then makes private copies of one card without changing its value', async () => {
  const f = fixture(), session = await startGift(f, ' friend@example.com ');
  const sent = [];
  const send = async message => sent.push(message);
  await deliverGiftCopies(f.store, session, send);
  assert.deepEqual(sent, []);
  f.finish(session.url);
  await retryGiftCopies(f.store, f.stripe, send);
  // A repeated Stripe event and a later scheduled run must both be harmless.
  await deliverGiftCopies(f.store, session, send);
  await retryGiftCopies(f.store, f.stripe, send);
  assert.deepEqual(sent.map(x => x.to).sort(), ['buyer@example.com', 'friend@example.com']);
  for (const msg of sent) {
    assert.equal(msg.code, session.success_url.split('#')[1]);
    assert.equal(msg.amount, 4335);
  }
  assert.equal(session.payment_intent_data.receipt_email, 'buyer@example.com');
  assert.equal(session.customer_email, 'buyer@example.com');
});

test('blank or matching recipient sends a single gift email; an invalid recipient never reaches checkout', async () => {
  for (const value of [undefined, '', '  ', '  BUYER@example.COM  ']) {
    const f = fixture(), session = await startGift(f, value), sent = [];
    await deliverGiftCopies(f.store, f.finish(session.url), async msg => sent.push(msg.to));
    assert.deepEqual(sent, ['buyer@example.com']);
  }
  for (const value of ['bad', 'a@b.com,c@d.com', 'a@b.com\r\nBcc: c@d.com', ['buyer@example.com']]) {
    const f = fixture();
    await assert.rejects(startGift(f, value), /recipient email/);
    assert.equal(f.sessions.size, 0);
  }
});

test('a failed copy can be retried without mailing the other person twice', async () => {
  const f = fixture(), session = await startGift(f, 'friend@example.com');
  const attempts = [];
  const failBuyer = async msg => {
    attempts.push(msg);
    if (msg.role === 'buyer') throw Error('Temporary failure');
  };
  await assert.rejects(deliverGiftCopies(f.store, f.finish(session.url), failBuyer), /Temporary failure/);
  await retryGiftCopies(f.store, f.stripe, async msg => attempts.push(msg));
  const buyer = attempts.filter(msg => msg.role === 'buyer');
  assert.equal(buyer.length, 2);
  assert.equal(buyer[0].idempotencyKey, buyer[1].idempotencyKey);
  assert.equal(attempts.filter(msg => msg.role === 'recipient').length, 1);
});

test('test cards, expired checkouts, legacy purchases and mismatched codes never send gift emails', async () => {
  const f = fixture(), sent = [], send = async msg => sent.push(msg);
  const testSession = await startGift(f, 'friend@example.com', 'test');
  await deliverGiftCopies(f.store, f.finish(testSession.url), send);
  const expired = await startGift(f, 'friend@example.com');
  await f.stripe.checkout.sessions.expire(expired.id);
  await retryGiftCopies(f.store, f.stripe, send);
  assert.equal((await f.store.list({ prefix: 'delivery/' })).blobs.length, 0);
  await deliverGiftCopies(f.store, { ...testSession, livemode: true }, send);
  const wrong = await startGift(f, 'friend@example.com');
  f.finish(wrong.url);
  wrong.success_url = testSession.success_url;
  await assert.rejects(deliverGiftCopies(f.store, wrong, send), /does not match/);
  assert.deepEqual(sent, []);
});

test('the email service receives one address, the amount, code and redemption instructions', async t => {
  const code = 'AC-ABCD-0000-ABCD-0000-ABCD-0000';
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 'email-id' }));
  await sendGiftEmail({ to: 'friend@example.com', role: 'recipient', amount: 4335, code, idempotencyKey: 'session/recipient' });
  const [url, options] = mock.mock.calls[0].arguments;
  const payload = JSON.parse(options.body);
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(options.headers['Idempotency-Key'], 'session/recipient');
  assert.deepEqual(payload.to, ['friend@example.com']);
  assert.match(payload.subject, /received/);
  for (const content of [payload.text, payload.html]) {
    assert.ok(content.includes(code) && content.includes('$43.35') && content.includes('https://aureatecrystals.com/#shop'));
    assert.match(content, /enter the gift card code/);
    assert.doesNotMatch(content, /buyer@example.com/);
  }
  mock.mock.mockImplementation(async () => new Response(null, { status: 429 }));
  await assert.rejects(sendGiftEmail({ amount: 4335, code }), /HTTP 429/);
});
