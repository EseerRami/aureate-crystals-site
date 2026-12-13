import { createHash } from 'node:crypto';
import { getStore } from '@netlify/blobs';

const shop = 'aureatecrystals@gmail.com';
export const fulfillmentStore = () => getStore({name:'aureate-order-fulfillment', consistency:'strong'});
export const mailStore = () => getStore({name:'aureate-order-mail', consistency:'strong'});

export function shippable(session) {
  let host;
  try { host = new URL(session.success_url).hostname; } catch { return false; }
  return ['aureatecrystals.com','www.aureatecrystals.com','aureatecrystals.netlify.app'].includes(host)
    && session.livemode && session.status === 'complete'
    && ['paid','no_payment_required'].includes(session.payment_status)
    && Boolean(session.shipping_details || session.collected_information?.shipping_details || session.shipping_address_collection);
}

export function receipt(session, lines, tracking) {
  const number = session.id.slice(-8);
  const shipping = session.collected_information?.shipping_details || session.shipping_details;
  if (!shipping?.address || !lines.length) throw Error('Incomplete shipping order');
  const address = shipping.address;
  const amounts = session.total_details;
  const money = cents => new Intl.NumberFormat('en-US',{style:'currency',currency:session.currency}).format(cents/100);
  const items = lines.map(line => line.quantity + ' × ' + line.description + '  ' + money(line.amount_subtotal));
  const destination = [shipping.name, address.line1, address.line2,
    [address.city,address.state,address.postal_code].filter(Boolean).join(' '), address.country].filter(Boolean);
  const title = tracking ? 'Shipment confirmation' : 'Order confirmation';
  const text = [
    'Aureate Crystals · Order #' + number,
    tracking ? 'Your order has shipped.\nTracking number: ' + tracking : 'Thank you for your order. We’ve received your payment.',
    items.join('\n'),
    ['Subtotal  ' + money(session.amount_subtotal),
      amounts.amount_discount ? (session.metadata?.gift_debit ? 'Gift card' : 'Discount') + '  −' + money(amounts.amount_discount) : '',
      'Shipping  ' + money(session.shipping_cost?.amount_subtotal ?? amounts.amount_shipping ?? 0),
      'Sales tax  ' + money(amounts.amount_tax),
      'Total paid  ' + money(session.amount_total)].filter(Boolean).join('\n'),
    'Ship to\n' + destination.join('\n'),
    'Questions about your order? Reply to this email or contact ' + shop + '.'
  ].join('\n\n');
  return {subject:'Aureate Crystals · ' + title + ' #' + number, text};
}

export async function sendOrderMail(session, loadLines, tracking = '', store = mailStore(), send = fetch) {
  if (!shippable(session)) return false;
  const customer = session.customer_details?.email || session.customer_email;
  if (!customer || !process.env.RESEND_API_KEY) throw Error('Email setup pending');
  const kind = tracking ? 'shipment-' + createHash('sha256').update(tracking.toUpperCase().replace(/[ -]/g,'')).digest('hex') : 'paid';
  const key = kind + '/' + session.id;
  const recipients = [...new Set([customer.trim().toLowerCase(),shop])];
  let content;
  for (const [index,to] of recipients.entries()) {
    const marker = key + '/' + index;
    if (await store.get(marker)) continue;
    content ??= receipt(session, await loadLines(), tracking);
    const response = await send('https://api.resend.com/emails', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(6000),
      headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json',
        'Idempotency-Key':createHash('sha256').update(marker).digest('hex')},
      body:JSON.stringify({...content, to:[to], reply_to:shop,
        from:process.env.ORDER_FROM_EMAIL || process.env.GIFT_CARD_FROM_EMAIL || 'Aureate Crystals <orders@gifts.aureatecrystals.com>'})
    });
    if (!response.ok) throw Error('Email delivery pending');
    await store.set(marker,'accepted');
  }
  return true;
}

export async function notifyShipment(store, session, fulfillment, loadLines) {
  if (!fulfillment.emailPending) return fulfillment;
  try {
    const current = await store.getWithMetadata(session.id,{type:'json'});
    if (current?.data.version !== fulfillment.version) return current?.data ?? fulfillment;
    if (!await sendOrderMail(session,loadLines,fulfillment.tracking)) return fulfillment;
    const sent = {...fulfillment,emailPending:false};
    const result = await store.setJSON(session.id,sent,{onlyIfMatch:current.etag});
    return result.modified ? sent : await store.get(session.id,{type:'json'});
  } catch { return fulfillment; }
}
