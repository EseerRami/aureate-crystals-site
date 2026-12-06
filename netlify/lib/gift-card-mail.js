const { keyFor } = require('./gift-cards');

const shop = 'https://aureatecrystals.com';
const support = 'aureatecrystals@gmail.com';

async function sendGiftEmail({ to, amount, code, role, idempotencyKey }) {
  const value = (amount / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  const title = role === 'recipient' ? 'You received an Aureate Crystals gift card' : 'Your Aureate Crystals gift card';
  const instructions = 'Choose a piece, open your cart, and enter the gift card code before checkout. Any unused balance stays on the card for a future order.';
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(5000),
    headers: {
      Authorization: 'Bearer ' + process.env.RESEND_API_KEY,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey
    },
    body: JSON.stringify({
      from: process.env.GIFT_CARD_FROM_EMAIL || 'Aureate Crystals <giftcards@gifts.aureatecrystals.com>',
      reply_to: support,
      to: [to],
      subject: title,
      text: [title, 'Gift amount: ' + value + ' USD', 'Gift card code: ' + code, instructions, shop + '/#shop',
        'Check your balance at ' + shop + '/gift-cards/', 'Questions? ' + support].join('\n\n'),
      html: '<h1>' + title + '</h1><p>Gift amount: <strong>' + value + ' USD</strong></p>' +
        '<p>Gift card code: <strong>' + code + '</strong></p><p>' + instructions + '</p>' +
        '<p><a href="' + shop + '/#shop">Shop Aureate Crystals</a> · <a href="' + shop + '/gift-cards/">Check your balance</a></p>' +
        '<p>Questions? Reply to this email and we’ll be happy to help.</p>'
    })
  });
  if (!response.ok) throw new Error('Gift card email service returned HTTP ' + response.status);
  if (!(await response.json()).id) throw new Error('Email service did not acknowledge delivery');
}

// Each copy has its own queue entry. Clear it only after the mail service accepts it.
// Both the webhook and scheduled retries use the same provider idempotency key.
async function deliverGiftCopies(store, session, send = sendGiftEmail) {
  if (!session.livemode || !session.metadata?.gift_purchase) return;
  const prefix = 'delivery/' + session.id + '/';
  if (session.status === 'expired') {
    await Promise.all(['buyer', 'recipient'].map(role => store.delete(prefix + role)));
    return;
  }
  if (session.payment_status !== 'paid' || session.status !== 'complete') return;
  const { amount_total: amount } = session;
  if (session.currency !== 'usd' || !Number.isSafeInteger(amount) || amount < 1000) throw new Error('Invalid funded gift card');
  const results = await Promise.allSettled(['buyer', 'recipient'].map(async role => {
    const record = await store.getWithMetadata(prefix + role, { type: 'json' });
    if (!record) return;
    const code = new URL(session.success_url).hash.slice(1);
    if (!/^AC(?:-[0-9A-F]{4}){6}$/.test(code) || keyFor(code) !== record.data.key || record.data.key !== session.metadata.gift_purchase) {
      throw new Error('Gift card delivery does not match the purchase');
    }
    await send({ to: record.data.to, code, amount, role, idempotencyKey: session.id + '/' + role });
    await store.delete(prefix + role);
  }));
  const failed = results.find(result => result.status === 'rejected');
  if (failed) throw failed.reason;
}

async function retryGiftCopies(store, stripe, send = sendGiftEmail) {
  const { blobs } = await store.list({ prefix: 'delivery/' });
  const sessions = [...new Set(blobs.map(blob => blob.key.split('/')[1]))];
  // Rotate the starting point so abandoned or failing checkouts cannot block later buyers.
  const start = Math.floor(Math.random() * sessions.length);
  const until = Date.now() + 17000;
  for (let i = 0; i < sessions.length && Date.now() < until; i++) {
    try {
      const session = await stripe.checkout.sessions.retrieve(sessions[(start + i) % sessions.length]);
      await deliverGiftCopies(store, session, send);
    } catch (error) {
      console.error('Gift card email retry pending', error.name, error.statusCode || '');
    }
  }
}

module.exports = { deliverGiftCopies, retryGiftCopies, sendGiftEmail };
