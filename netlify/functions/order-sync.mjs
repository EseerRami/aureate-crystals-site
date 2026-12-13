import Stripe from 'stripe';
import { stockStore, readStock, acknowledgeReceipt } from '../lib/stock.mjs';
import { sendOrderMail, notifyShipment, fulfillmentStore, mailStore, shippable } from '../lib/order-mail.mjs';
import { taxStatus } from '../lib/shop-tax.mjs';

export const config = { schedule:'*/5 * * * *' };

export default async function sync() {
  if (!process.env.STRIPE_SECRET_KEY?.match(/^(sk|rk)_live_/) || (process.env.CONTEXT && process.env.CONTEXT !== 'production')) return new Response(null,{status:204});
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY,{apiVersion:'2024-11-20.acacia',timeout:6000,maxNetworkRetries:0});
  const stock = stockStore('live');
  const mail = mailStore();
  const fulfillment = fulfillmentStore();
  const sessions = stripe.checkout.sessions;
  const status = {checked:new Date().toISOString(),senderConfigured:Boolean(process.env.RESEND_API_KEY),
    webhookConfigured:Boolean(process.env.STRIPE_WEBHOOK_SECRET)};
  const last = await mail.get('status',{type:'json'});
  if (!last?.tax?.settings || Date.now()-Date.parse(last.tax.checked)>3600000) {
    try { status.tax = {...await taxStatus(stripe),checked:status.checked}; }
    catch { status.tax = {error:'Tax settings unavailable'}; }
  } else status.tax = last.tax;
  // Keep a minimal reconciliation record without addresses, names or payment details.
  const recent = await sessions.list({status:'complete',limit:10});
  const latest = recent.data.find(shippable);
  if (latest) status.latest = {number:latest.id.slice(-8),created:latest.created,
    cart:latest.metadata?.cart,total:latest.amount_total,tax:latest.total_details?.amount_tax,
    california:latest.shipping_details?.address?.state==='CA'};
  await readStock(stock,stripe,{});
  const inventory = await stock.get('inventory',{type:'json'});
  const pending = Object.keys(inventory?.pendingReceipts ?? {});
  status.pendingReceipts = pending.length;
  await mail.setJSON('status',status);
  if (!status.senderConfigured) return new Response(null,{status:204});
  async function lines(id) {
    return sessions.listLineItems(id,{limit:100}).autoPagingToArray({limit:1000});
  }
  for (const id of pending.slice(0,10)) {
    try {
      const session = await sessions.retrieve(id);
      if (await sendOrderMail(session,()=>lines(id))) await acknowledgeReceipt(stock,id);
    } catch { console.error('Order email pending',id.slice(-8)); }
  }
  const page = await fulfillment.list();
  for (const {key} of page.blobs) {
    const record = await fulfillment.get(key,{type:'json'});
    if (!record?.emailPending) continue;
    const session = await sessions.retrieve(key);
    await notifyShipment(fulfillment,session,record,()=>lines(key));
  }
  return new Response(null,{status:204});
}
