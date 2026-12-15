import crystalBundlePricing from '../../assets/bundle-pricing.js';
import {selectedCards,saveCards,bindCards,readOrderCard} from '../lib/therapy-orders.mjs';
/**
 * Netlify Function — POST /.netlify/functions/create-checkout
 *
 * Receives a cart from the client, validates every line item against
 * server-side authoritative data (data/products.json and
 * data/variant-prices.clean.json), creates a Stripe Checkout Session,
 * and returns { url } which the client redirects to.
 *
 * Why server-authoritative pricing? A malicious client can edit the JS
 * and send a crystal at $0.01. We never trust client-sent prices —
 * only (productId, variantName, qty) — and look up the real price.
 *
 * Required env vars (set in Netlify dashboard):
 *   STRIPE_SECRET_KEY   — live mode key (sk_live_…)
 *   STRIPE_TEST_KEY     — test mode key (sk_test_…); used when client posts mode='test'
 */

import { californiaTaxReady } from '../lib/shop-tax.mjs';
import fs from 'node:fs';
import path from 'node:path';
import Stripe from 'stripe';
import { cardStore } from '../lib/card-store.mjs';
import { readStock, reserveStock, StockError, stockLimits, stockStore } from '../lib/stock.mjs';
import { publishedProducts } from '../lib/inventory-store.mjs';
import giftCards from '../lib/gift-cards.js';
const { GiftError, checkoutContext, redeem } = giftCards;

const PRODUCTS_FILE = path.join(process.cwd(), 'data', 'products.json');
const VARIANTS_FILE = path.join(process.cwd(), 'data', 'variant-prices.clean.json');

let PRODUCTS, VARIANTS;
function loadCatalog() {
  if (!PRODUCTS) PRODUCTS = JSON.parse(fs.readFileSync(PRODUCTS_FILE, 'utf-8'));
  if (!VARIANTS) VARIANTS = JSON.parse(fs.readFileSync(VARIANTS_FILE, 'utf-8'));
}

function withPublishedProducts(published) {
  // Only server-validated edits may supersede a bundled product with the same ID.
  const edits = new Map(published.filter(p=>p.editedOriginal===true).map(p=>[p.id,p]));
  const staticIds = new Set(PRODUCTS.map(p => p.id));
  const drafts = new Set(published.filter(p=>p.available===false).map(p=>p.id));
  return [...PRODUCTS.filter(p=>!drafts.has(p.id)).map(p=>edits.get(p.id) ?? p), ...published.filter(p => p.available !== false && !staticIds.has(p.id))];
}

export default function handler(request) { return createCheckout(request); }

export async function createCheckout(request, {
  listPublished = publishedProducts, inventoryStore = stockStore,
  stripeClient = (key, options) => new Stripe(key, options),
} = {}) {
  const url=new URL(request.url);
  if (request.method === 'GET' && url.searchParams.get('stock') === '1') {
    const headers = { 'Cache-Control': 'private, no-store' };
    try {
      loadCatalog();
      let products = PRODUCTS;
      try { products = withPublishedProducts(await listPublished(request)); }
      catch { /* The bundled catalog remains available during a Studio outage. */ }
      const limits = stockLimits(products);
      const { mode, key } = checkoutContext(request, url.searchParams.get('mode'));
      const stock = Object.keys(limits).length
        ? await readStock(inventoryStore(mode), stripeClient(key), limits)
        : {};
      return Response.json({ stock }, { headers });
    } catch (error) {
      console.error('Stock lookup unavailable', error.name);
      return Response.json({ error: 'Current stock is temporarily unavailable.' }, { status: 503, headers });
    }
  }
  if(request.method==='GET' && url.searchParams.has('card')){
    const {mode,key}=checkoutContext(request,url.searchParams.get('mode'));
    const headers={'Content-Type':'text/plain; charset=UTF-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff'};
    try {
      const details=await readOrderCard(mode,url.searchParams.get('card'),stripeClient(key));
      return new Response(details || 'Card unavailable.',{status:details ? 200 : 404,headers});
    } catch {return new Response('Please try again later.',{status:503,headers});}
  }
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  let body;
  try { body = await request.json(); }
  catch { return Response.json({ error: 'Invalid JSON' }, { status: 400 }); }

  // Test vs live mode is decided by the client (which page sent the request).
  // /testing/ sends mode='test' → uses STRIPE_TEST_KEY; otherwise live.
  if (!body || typeof body !== 'object') return Response.json({ error: 'Invalid cart' }, { status: 400 });
  const { mode, key: stripeKey, origin } = checkoutContext(request, body.mode);
  if (!stripeKey) {
    return Response.json({ error: `Stripe ${mode} mode is not configured on the server.` }, { status: 500 });
  }
  const stripe = stripeClient(stripeKey, { apiVersion: '2024-11-20.acacia' });

  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) {
    return Response.json({ error: 'Cart is empty' }, { status: 400 });
  }
  if (items.some(item => !item || typeof item.id !== 'string')) {
    return Response.json({ error: 'Invalid product' }, { status: 400 });
  }

  try {
    loadCatalog();
  } catch (e) {
    return Response.json({ error: 'Catalog data missing on server' }, { status: 500 });
  }
  let products = PRODUCTS;
  {
    try { products = withPublishedProducts(await listPublished(request)); }
    catch { return Response.json({ error: 'Current inventory is temporarily unavailable.' }, { status: 503 }); }
  }

  // Validate + build line_items from server-side catalog.
  // We also collect a compact cart manifest to attach to the Stripe session
  // metadata — the post-purchase webhook reads it back to mark items sold.
  const line_items = [];
  const cartManifest = [];
  const seenOriginals = new Set();
  const countedUnits = {};
  let limits;
  try { limits = stockLimits(products); }
  catch { return Response.json({ error: 'Catalog stock is unavailable.' }, { status: 503 }); }
  for (const item of items) {
    const productId = String(item.id);
    const variantName = (item.variantName || '').toString();
    const qty = Number(item.qty ?? 1);
    if (!Number.isSafeInteger(qty) || qty < 1 || qty > 99) {
      return Response.json({ error: 'Invalid item quantity.' }, { status: 400 });
    }

    const product = products.find(p => p.id === productId);
    if (!product) {
      return Response.json({ error: `Unknown product id ${productId}` }, { status: 400 });
    }

    if (product.oneOfAKind === true) {
      if (qty !== 1 || seenOriginals.has(productId)) return Response.json({error:'Only one of this exact piece is available.'},{status:400});
      seenOriginals.add(productId);
    }
    let unitAmount;           // cents
    let displayName = product.name;

    const line = { id: productId, v: variantName, q: qty };
    if (Object.hasOwn(limits, productId)) {
      countedUnits[productId] = (countedUnits[productId] ?? 0) + qty;
      if (countedUnits[productId] > limits[productId]) {
        return Response.json({ error: 'The requested quantity exceeds stock.' }, { status: 409 });
      }
      line.s = 1;
    }
    cartManifest.push(line);

    const pieceVariation = product.variations?.find(v => v.label === variantName);
    if (product.variations) {
      if (!pieceVariation) return Response.json({error:'Select a valid piece.'},{status:400});
      const key = productId + ':' + variantName;
      countedUnits[key] = (countedUnits[key] || 0) + qty;
      if (countedUnits[key] > limits[key]) return Response.json({error:'That piece is unavailable in the requested quantity.'},{status:409});
      unitAmount = Math.round((pieceVariation.price ?? product.price) * 100);
      displayName += ' — Piece ' + variantName;
    } else if (variantName) {
      const variants = Object.hasOwn(VARIANTS, productId) ? VARIANTS[productId] : [];
      const variant = variants.find(v => v.n === variantName);
      if (!variant) {
        return Response.json({ error: `Unknown variant "${variantName}" for product ${productId}` }, { status: 400 });
      }
      if (!variant.a) {
        return Response.json({ error: `Variant "${variantName}" is sold out` }, { status: 400 });
      }
      if (typeof variant.p !== 'number' || variant.p <= 0) {
        return Response.json({ error: `No price available for variant "${variantName}"` }, { status: 400 });
      }
      unitAmount = Math.round(variant.p * 100);
      displayName += ` — Style ${variantName}`;
    } else {
      if (typeof product.price !== 'number' || product.price <= 0) {
        return Response.json({ error: `Invalid price for product ${productId}` }, { status: 400 });
      }
      unitAmount = Math.round(product.price * 100);
    }

    line_items.push({
      quantity: qty,
      price_data: {
        currency: 'usd',
        tax_behavior: 'exclusive',
        product_data: {
          tax_code: 'txcd_99999999',
          name: displayName,
          images: product.image ? [new URL(pieceVariation?.image || product.image, origin).href] : [],
        },
        unit_amount: unitAmount,
      },
    });
  }

  // Stripe metadata caps each value at 500 chars. Compact manifest fits
  // ~20 line items in 500B; chunk if your catalog ever exceeds that.
  const bundle=crystalBundlePricing(items.map((item,i)=>({...item,qty:line_items[i].quantity,cents:line_items[i].price_data.unit_amount})));
  const pricedLines=line_items.flatMap((line,i)=>{
    const discounted=bundle.quantities[i];
    if(!discounted)return [line];
    const price=line.price_data;
    const pairedLine={quantity:discounted,price_data:{...price,unit_amount:price.unit_amount-bundle.perUnit[i],
      product_data:{...price.product_data,name:price.product_data.name+' (5% off bundled kit)'}}};
    return discounted===line.quantity?[pairedLine]:[pairedLine,{...line,quantity:line.quantity-discounted}];
  });
  const cartJson = JSON.stringify(cartManifest);
  // Return to wherever the buyer came from — keep test mode buyers on /testing/.
  const returnPath = mode === 'test' ? '/testing/' : '/';

  const sessionParams = {
    mode: 'payment',
    line_items: pricedLines,
    success_url: `${origin}${returnPath}?checkout=success`,
    cancel_url: `${origin}${returnPath}?checkout=cancel`,
    shipping_options: [{ shipping_rate_data: {
      tax_behavior: 'exclusive', tax_code: 'txcd_92010001',
      display_name: 'Flat-rate shipping', type: 'fixed_amount',
      fixed_amount: { amount: 1000, currency: 'usd' },
    } }],
    shipping_address_collection: { allowed_countries: ['US', 'CA'] },
    phone_number_collection: { enabled: false },
    automatic_tax: { enabled: await californiaTaxReady(stripe) },
  };
  if (cartJson.length <= 500) {
    sessionParams.metadata = { cart: cartJson };
  } else {
    // Fallback for huge carts — split into 1..N chunks (cart_0, cart_1, ...).
    const chunks = cartJson.match(/.{1,490}/g) || [];
    sessionParams.metadata = Object.fromEntries(
      chunks.map((c, i) => ['cart_' + i, c]).concat([['cart_chunks', String(chunks.length)]])
    );
  }
  let cards;
  try { cards=selectedCards(items); } catch {return Response.json({error:"Please select your Crystal Therapy recommendation again."},{status:400});}
  let session;
  // Even a kit-only order needs a receipt. Empty unit maps never decrement stock.
  sessionParams.expires_at = Math.floor(Date.now() / 1000) + 32 * 60;
  sessionParams.metadata.stock_hold = '1';
  try {
    if(cards.length){
      const id=await saveCards(mode,cards);
      sessionParams.metadata.therapy_cards=id;
      const link=new URL('/.netlify/functions/create-checkout','https://aureatecrystals.com');
      link.searchParams.set('card',id);
      if(mode==='test')link.searchParams.set('mode','test');
      sessionParams.metadata.affirmation_card=link.href;
      sessionParams.payment_intent_data={metadata:{affirmation_card:link.href}};
    }
    session = body.giftCode
      ? await redeem(cardStore(mode), stripe, body.giftCode, sessionParams)
      : await stripe.checkout.sessions.create(sessionParams);
    await reserveStock(inventoryStore(mode), stripe, limits, countedUnits, session.id, Boolean(body.giftCode));
    if(cards.length && session.id)await bindCards(mode,sessionParams.metadata.therapy_cards,session.id);
  } catch (err) {
    if (session?.id && !session.reused) {
      // Never return a payable session that wasn't successfully reserved.
      try { await stripe.checkout.sessions.expire(session.id); }
      catch { /* A completed or already-expired session cannot be expired. */ }
    }
    if (err instanceof StockError) return Response.json({ error: err.message }, { status: 409 });
    if (!(err instanceof GiftError)) console.error('Checkout unavailable', err.name, err.code || '');
    return Response.json({ error: err instanceof GiftError ? err.message : 'Checkout is temporarily unavailable. Please try again.' },
      { status: err instanceof GiftError ? err.status : 503 });
  }

  return Response.json({ url: session.url });
}
