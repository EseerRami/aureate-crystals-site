
import {createRequire as ___nfyCreateRequire} from "module";
import {fileURLToPath as ___nfyFileURLToPath} from "url";
import {dirname as ___nfyPathDirname} from "path";
let __filename=___nfyFileURLToPath(import.meta.url);
let __dirname=___nfyPathDirname(___nfyFileURLToPath(import.meta.url));
let require=___nfyCreateRequire(import.meta.url);


// netlify/functions/box-sales-sync.mjs
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";

// box-dashboard/shared/box-operations.mjs
var BOX_LINK = "plink_1UUJWD2zHXwByD98nZVJDjNS";
var BOX_LINKS = [BOX_LINK, "plink_1Ugz482zHXwByD98o4uwXZlL", "plink_1UTBwZ2zHXwByD98CN4iKyFi", "plink_1UTBnp2zHXwByD9835nC5OUP", "plink_1UJyER2zHXwByD98KxykOFwP"];
var SELLER_ACCOUNT = "acct_1TwSV52zHXwByD98";
function saleFromSession(s) {
  const pi = typeof s.payment_intent === "object" ? s.payment_intent : null;
  const charge = typeof pi?.latest_charge === "object" ? pi.latest_charge : null;
  const bt = typeof charge?.balance_transaction === "object" ? charge.balance_transaction : null;
  return { id: s.id, stripe_account: SELLER_ACCOUNT, paid_at: new Date(s.created * 1e3).toISOString(), customer: s.customer_details?.name || "", email: s.customer_details?.email || "", currency: s.currency, total_cents: s.amount_total || 0, tax_cents: s.total_details?.amount_tax || 0, shipping_cents: s.total_details?.amount_shipping || 0, refunded_cents: charge?.amount_refunded || 0, fee_cents: bt?.currency === "usd" ? bt.fee : null, payment_intent: pi?.id || s.payment_intent || "", payment_status: s.payment_status, imported_at: (/* @__PURE__ */ new Date()).toISOString() };
}

// netlify/lib/box-sync.mjs
var isBoxSale = (s) => s.livemode && (s.payment_link === process.env.BOX_PAYMENT_LINK_ID || BOX_LINKS.includes(s.payment_link)) && !!s.payment_link && s.status === "complete" && ["paid", "no_payment_required"].includes(s.payment_status) && s.currency === "usd";
async function syncBoxSales(db, stripe) {
  const claim = await db.rpc("claim_box_sync");
  if (claim.error) throw claim.error;
  const state = claim.data?.[0];
  if (!state) return { busy: true, saved: 0 };
  try {
    if ((await stripe.accounts.retrieve()).id !== SELLER_ACCOUNT) throw Error("Seller account mismatch.");
    const until = state.scan_before || Math.floor(Date.now() / 1e3);
    const page = await stripe.checkout.sessions.list({ limit: 100, created: { gte: Date.parse("2026-09-01") / 1e3, lt: until }, ...state.cursor ? { starting_after: state.cursor } : {}, expand: ["data.payment_intent.latest_charge.balance_transaction"] });
    const sales = page.data.filter(isBoxSale).map(saleFromSession);
    if (sales.length) {
      const saved = await db.from("box_sales").upsert(sales, { onConflict: "id", ignoreDuplicates: false });
      if (saved.error) throw saved.error;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString(), more = page.has_more;
    if (more && !page.data.length) throw Error("Stripe returned an empty page.");
    const result = await db.from("box_sync_state").update({ cursor: more ? page.data.at(-1).id : null, scan_before: more ? until : null, last_success_at: now, ...!more ? { last_complete_at: now } : {}, last_error: null, locked_until: null, lease: null }).eq("id", true).eq("lease", state.lease);
    if (result.error) throw result.error;
    return { saved: sales.length, scanned: page.data.length, more };
  } catch (e) {
    await db.from("box_sync_state").update({ last_error: "Stripe sync could not finish. It will retry automatically; you can also use Sync now.", locked_until: null, lease: null }).eq("id", true).eq("lease", state.lease);
    throw e;
  }
}

// netlify/functions/box-sales-sync.mjs
var config = { schedule: "*/15 * * * *" };
var box_sales_sync_default = async () => {
  if (!process.env.BOX_STRIPE_SECRET_KEY) return new Response("Box Stripe unavailable", { status: 503 });
  const db = createClient(process.env.BOX_SUPABASE_URL, process.env.BOX_SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  try {
    return Response.json(await syncBoxSales(db, new Stripe(process.env.BOX_STRIPE_SECRET_KEY, { timeout: 9e3, maxNetworkRetries: 0 })));
  } catch (e) {
    console.error("Box scheduled sync failed", e.code || e.type || e.name);
    return new Response("Box sync failed", { status: 503 });
  }
};
export {
  config,
  box_sales_sync_default as default
};
