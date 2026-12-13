import Stripe from 'stripe';
import {readStock, reserveStock, stockStore, StockError} from '../lib/stock.mjs';
import {californiaTaxReady} from '../lib/shop-tax.mjs';

const sku = 'mystery-box-grounding-01';
const limits = {[sku]: 10};
const hosts = new Set(['aureatecrystals.com','www.aureatecrystals.com','aureatecrystals.netlify.app']);
const headers = {'Cache-Control':'private, no-store'};

export default function handler(request) { return boxCheckout(request); }

export async function boxCheckout(request, {
  env = process.env, ledger = stockStore,
  client = key => new Stripe(key, {apiVersion:'2024-11-20.acacia', timeout:8000})
} = {}) {
  const url = new URL(request.url);
  const fail = (message,status) => new Response(message, {status, headers});
  if (!['GET','POST'].includes(request.method)) return fail('Method not allowed',405);
  // CONTEXT may be absent in deployed Functions. Only canonical store hosts
  // can use live payments, and explicit non-production contexts stay in test.
  const live = hosts.has(url.hostname) && (!env.CONTEXT || env.CONTEXT === 'production');
  const mode = live ? 'live' : 'test';
  const key = live ? env.STRIPE_SECRET_KEY : env.STRIPE_TEST_KEY;
  if (!key || !key.startsWith('sk_'+mode+'_') && !key.startsWith('rk_'+mode+'_')) return fail('Checkout is unavailable.',503);
  let session, stripe;
  try {
    stripe = client(key);
    const store = ledger(mode);
    const remaining = (await readStock(store,stripe,limits))[sku];
    if (request.method === 'GET') return Response.json({remaining,mode},{headers});
    if (!remaining) throw new StockError();
    // Use the same seller as the crystal cart. Never redirect to a legacy payment link.
    if (live && (await stripe.accounts.retrieve()).id !== 'acct_1TP2cd2X1245o9GQ') throw Error('Seller mismatch');
    const taxable = await californiaTaxReady(stripe);
    if (live && !taxable) throw Error('Tax settings unavailable');
    session = await stripe.checkout.sessions.create({
      mode:'payment', payment_method_types:['card'],
      line_items:[{quantity:1, price_data:{currency:'usd',unit_amount:7999,tax_behavior:'exclusive',
        product_data:{name:'Aureate Crystals Mystery Box · Grounding & New Beginnings',tax_code:'txcd_99999999'}}}],
      shipping_address_collection:{allowed_countries:['US']},
      shipping_options:[{shipping_rate_data:{display_name:'US shipping',type:'fixed_amount',
        fixed_amount:{amount:1000,currency:'usd'},tax_behavior:'exclusive',tax_code:'txcd_92010001'}}],
      automatic_tax:{enabled:taxable},
      expires_at:Math.floor(Date.now()/1000)+32*60,
      metadata:{stock_hold:'1',box_edition:sku,cart:JSON.stringify([{id:sku,q:1,s:1,v:''}])},
      success_url:url.origin+'/mystery-boxes/?checkout=complete',cancel_url:url.origin+'/mystery-boxes/'
    });
    await reserveStock(store,stripe,limits,{[sku]:1},session.id);
    return Response.redirect(session.url,303);
  } catch (err) {
    if (session?.id) await stripe.checkout.sessions.expire(session.id).catch(()=>{});
    if (err instanceof StockError) return Response.redirect(url.origin+'/mystery-boxes/?checkout=unavailable',303);
    console.error('Box checkout unavailable',err.type || err.name,err.code || '');
    return fail('Box checkout is temporarily unavailable. Please contact aureatecrystals@gmail.com.',503);
  }
}
