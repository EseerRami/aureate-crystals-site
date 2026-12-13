
import {createRequire as ___nfyCreateRequire} from "module";
import {fileURLToPath as ___nfyFileURLToPath} from "url";
import {dirname as ___nfyPathDirname} from "path";
let __filename=___nfyFileURLToPath(import.meta.url);
let __dirname=___nfyPathDirname(___nfyFileURLToPath(import.meta.url));
let require=___nfyCreateRequire(import.meta.url);


// netlify/functions/box-operations.mjs
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";

// box-dashboard/shared/access.mjs
function canManageBoxes(user, ownerEmail) {
  const manager = user?.email_confirmed_at && user?.app_metadata?.box_operations === true;
  const owner = !!ownerEmail && user?.email?.toLowerCase() === ownerEmail.toLowerCase() && user?.app_metadata?.circle_role === "admin";
  return Boolean(manager || owner);
}

// box-dashboard/shared/box-operations.mjs
var ORDER_STATES = ["planned", "ordered", "shipped", "received", "cancelled"];
var FULFILLMENT_STATES = ["unfulfilled", "packed", "shipped", "cancelled"];
var BOX_LINK = "plink_1UUJWD2zHXwByD98nZVJDjNS";
var BOX_LINKS = [BOX_LINK, "plink_1Ugz482zHXwByD98o4uwXZlL", "plink_1UTBwZ2zHXwByD98CN4iKyFi", "plink_1UTBnp2zHXwByD9835nC5OUP", "plink_1UJyER2zHXwByD98KxykOFwP"];
var SELLER_ACCOUNT = "acct_1TwSV52zHXwByD98";
function cents(value) {
  if (!/^\d+(\.\d{1,2})?$/.test(String(value))) throw Error("Enter a positive amount with up to two decimal places.");
  const n = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(n) || n > 1e8) throw Error("Amount is too large.");
  return n;
}
function text(v, max, required = false) {
  if (typeof v !== "string" || v.length > max || required && !v.trim()) throw Error("Check the required text fields.");
  return v.trim();
}
function purchaseInput(b) {
  const date = text(b.ordered_on, 10, true);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toISOString().slice(0, 10) !== date) throw Error("Choose a valid order date.");
  if (!ORDER_STATES.includes(b.status) || typeof b.paid !== "boolean") throw Error("Choose order and payment status.");
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 50) throw Error("Add between 1 and 50 items.");
  const items = b.items.map((i) => {
    const quantity = Number(i.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1e6) throw Error("Quantity must be a whole number greater than zero.");
    if (i.id && !/^[0-9a-f-]{36}$/i.test(i.id)) throw Error("Invalid material reference.");
    return { id: i.id || crypto.randomUUID(), name: text(i.name, 160, true), quantity, cost_cents: cents(i.cost) };
  });
  if (new Set(items.map((i) => i.id)).size !== items.length) throw Error("Materials need unique references.");
  const shipping_cents = cents(b.shipping), tax_cents = cents(b.tax), total_cents = items.reduce((n, i) => n + i.cost_cents, shipping_cents + tax_cents);
  if (total_cents > 1e8) throw Error("Order total is too large.");
  const url = text(b.url || "", 1e3);
  if (url && !/^https?:\/\//i.test(url)) throw Error("Supplier link must start with https:// or http://.");
  return { supplier: text(b.supplier, 160, true), reference: text(b.reference || "", 100), ordered_on: date, status: b.status, paid: b.paid, items, shipping_cents, tax_cents, total_cents, url, notes: text(b.notes || "", 3e3) };
}
function saleFromSession(s) {
  const pi = typeof s.payment_intent === "object" ? s.payment_intent : null;
  const charge = typeof pi?.latest_charge === "object" ? pi.latest_charge : null;
  const bt = typeof charge?.balance_transaction === "object" ? charge.balance_transaction : null;
  return { id: s.id, stripe_account: SELLER_ACCOUNT, paid_at: new Date(s.created * 1e3).toISOString(), customer: s.customer_details?.name || "", email: s.customer_details?.email || "", currency: s.currency, total_cents: s.amount_total || 0, tax_cents: s.total_details?.amount_tax || 0, shipping_cents: s.total_details?.amount_shipping || 0, refunded_cents: charge?.amount_refunded || 0, fee_cents: bt?.currency === "usd" ? bt.fee : null, payment_intent: pi?.id || s.payment_intent || "", payment_status: s.payment_status, imported_at: (/* @__PURE__ */ new Date()).toISOString() };
}

// box-dashboard/shared/box-costing.mjs
var isId = (s) => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
function boxInput(b) {
  if (typeof b.name !== "string" || !b.name.trim() || b.name.length > 160 || typeof b.notes !== "string" || b.notes.length > 3e3) throw Error("Enter a box name and shorter notes.");
  const planned_units = Number(b.planned_units);
  if (!Number.isInteger(planned_units) || planned_units < 1 || planned_units > 1e5) throw Error("Planned quantity must be a whole number from 1 to 100,000.");
  let income_tax_bps = null;
  if (b.income_tax_rate !== "" && b.income_tax_rate != null) {
    income_tax_bps = cents(b.income_tax_rate);
    if (income_tax_bps > 1e4) throw Error("Tax reserve percentage must be between 0 and 100.");
  }
  if (!Array.isArray(b.recipe) || b.recipe.length > 50 || typeof b.costing_complete !== "boolean") throw Error("Check the material list.");
  const recipe = b.recipe.map((r) => {
    const quantity = Number(r.quantity);
    if (!isId(r.purchase_id) || !isId(r.item_id) || !Number.isFinite(quantity) || quantity <= 0 || quantity > 1e6 || Math.abs(quantity * 1e3 - Math.round(quantity * 1e3)) > 1e-6) throw Error("Choose a material and a quantity greater than zero (up to three decimal places).");
    return { purchase_id: r.purchase_id, item_id: r.item_id, quantity };
  });
  if (new Set(recipe.map((r) => r.purchase_id + ":" + r.item_id)).size !== recipe.length) throw Error("Combine duplicate material lines.");
  if (b.costing_complete && !recipe.length) throw Error("Add materials before marking the list complete.");
  return { name: b.name.trim(), notes: b.notes.trim(), planned_units, price_cents: cents(b.price), shipping_charge_cents: cents(b.shipping_charge), estimated_postage_cents: cents(b.estimated_postage), estimated_fee_cents: cents(b.estimated_fee), overhead_cents: cents(b.overhead), income_tax_bps, recipe, costing_complete: b.costing_complete };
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

// netlify/functions/box-operations.mjs
var reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
async function rows(db, table, sort) {
  let all = [];
  for (let start = 0; ; start += 1e3) {
    const r = await db.from(table).select("*").order(sort, { ascending: false }).order("id").range(start, start + 999);
    if (r.error) throw r.error;
    all.push(...r.data);
    if (r.data.length < 1e3) return all;
    if (all.length >= 5e4) throw Error("Record limit reached.");
  }
}
async function box_operations_default(request) {
  try {
    if (!["GET", "POST"].includes(request.method)) return reply({ error: "Method not allowed." }, 405);
    if (["deploy-preview", "branch-deploy"].includes(process.env.CONTEXT)) return reply({ error: "Use the production dashboard to manage orders." }, 403);
    const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return reply({ error: "Sign in to open your dashboard." }, 401);
    const db = createClient(process.env.BOX_SUPABASE_URL, process.env.BOX_SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user) return reply({ error: "Your session expired. Sign in again." }, 401);
    if (!canManageBoxes(data.user, process.env.BOX_OWNER_EMAIL)) return reply({ error: "This dashboard is private to authorized box managers." }, 403);
    if (request.method === "GET") {
      const [purchases, sales, boxes, sync] = await Promise.all([rows(db, "box_material_orders", "ordered_on"), rows(db, "box_sales", "paid_at"), rows(db, "box_editions", "created_at"), db.from("box_sync_state").select("last_success_at,last_complete_at,last_error,cursor").eq("id", true).maybeSingle()]);
      if (sync.error) throw sync.error;
      return reply({ purchases, sales, boxes, sync: sync.data, stripeConfigured: !!process.env.BOX_STRIPE_SECRET_KEY, receiptConfigured: !!process.env.BOX_RECEIPT_API_KEY });
    }
    const raw = await request.text();
    if (raw.length > 5e4) return reply({ error: "Request is too large." }, 413);
    let b;
    try {
      b = JSON.parse(raw);
    } catch {
      return reply({ error: "Invalid request." }, 400);
    }
    if (!b || typeof b !== "object") return reply({ error: "Invalid request." }, 400);
    if (b.action === "sync-stripe") {
      if (!process.env.BOX_STRIPE_SECRET_KEY) return reply({ error: "Box Stripe is not configured." }, 503);
      return reply(await syncBoxSales(db, new Stripe(process.env.BOX_STRIPE_SECRET_KEY, { timeout: 9e3, maxNetworkRetries: 0 })));
    }
    if (b.action === "save-purchase") {
      let input;
      try {
        input = purchaseInput(b);
      } catch (e) {
        return reply({ error: e.message }, 400);
      }
      input.updated_at = (/* @__PURE__ */ new Date()).toISOString();
      if (b.id && !/^[0-9a-f-]{36}$/i.test(b.id)) return reply({ error: "Invalid order." }, 400);
      const r = b.id ? await db.from("box_material_orders").update(input).eq("id", b.id).eq("updated_at", b.version || "").select("id") : await db.from("box_material_orders").insert(input).select("id");
      if (r.error) throw r.error;
      if (!r.data.length) return reply({ error: "This order changed in another tab. Refresh and reopen it." }, 409);
      return reply({ ok: true });
    }
    if (b.action === "save-box") {
      let input;
      try {
        input = boxInput(b);
      } catch (e) {
        return reply({ error: e.message }, 400);
      }
      input.updated_at = (/* @__PURE__ */ new Date()).toISOString();
      if (b.id && !isId(b.id)) return reply({ error: "Invalid box." }, 400);
      const r = b.id ? await db.from("box_editions").update(input).eq("id", b.id).eq("updated_at", b.version || "").select("id") : await db.from("box_editions").insert(input).select("id");
      if (r.error) throw r.error;
      if (!r.data.length) return reply({ error: "This box changed in another tab. Refresh and reopen it." }, 409);
      return reply({ ok: true });
    }
    if (b.action === "delete-purchase") {
      if (!/^[0-9a-f-]{36}$/i.test(b.id || "")) return reply({ error: "Invalid order." }, 400);
      const r = await db.from("box_material_orders").delete().eq("id", b.id).eq("updated_at", b.version || "").select("id");
      if (r.error) throw r.error;
      if (!r.data.length) return reply({ error: "This order changed. Refresh before deleting." }, 409);
      return reply({ ok: true });
    }
    if (b.action === "save-sale") {
      if (typeof b.id !== "string" || !b.id.startsWith("cs_") || !FULFILLMENT_STATES.includes(b.fulfillment) || typeof b.notes !== "string" || b.notes.length > 3e3 || typeof b.tracking !== "string" || b.tracking.length > 200) return reply({ error: "Check the order details." }, 400);
      let postage;
      try {
        postage = cents(b.postage);
      } catch (e) {
        return reply({ error: e.message }, 400);
      }
      const extra = {};
      if ("box_id" in b) {
        if (b.box_id && !isId(b.box_id)) return reply({ error: "Choose a box edition." }, 400);
        extra.box_id = b.box_id || null;
      }
      if ("units" in b) {
        const units = Number(b.units), cost_units = Number(b.cost_units);
        if (!Number.isInteger(units) || units < 1 || units > 1e5 || !Number.isInteger(cost_units) || cost_units < 0 || cost_units > units) return reply({ error: "Material-use quantity must be between zero and the quantity sold." }, 400);
        extra.units = units;
        extra.cost_units = cost_units;
      }
      if ("postage_recorded" in b) {
        if (typeof b.postage_recorded !== "boolean") return reply({ error: "Choose whether postage is actual." }, 400);
        extra.postage_recorded = b.postage_recorded;
      }
      const r = await db.from("box_sales").update({ ...extra, fulfillment: b.fulfillment, postage_cents: postage, tracking: b.tracking.trim(), notes: b.notes.trim(), updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", b.id).eq("updated_at", b.version || "").select("id");
      if (r.error) throw r.error;
      if (!r.data.length) return reply({ error: "This sale changed in another tab. Refresh and reopen it." }, 409);
      return reply({ ok: true });
    }
    if (b.action === "import-stripe") {
      if (!process.env.BOX_STRIPE_SECRET_KEY) return reply({ error: "The box seller Stripe connection is not configured." }, 503);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.from || "") || !/^\d{4}-\d{2}-\d{2}$/.test(b.to || "")) return reply({ error: "Choose an import date range." }, 400);
      const from = Date.parse(b.from + "T00:00:00Z") / 1e3, to = Date.parse(b.to + "T00:00:00Z") / 1e3 + 86400;
      if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to || to - from > 366 * 86400) return reply({ error: "Import up to one year at a time." }, 400);
      if (b.cursor && (typeof b.cursor !== "string" || !/^cs_[A-Za-z0-9_]{1,250}$/.test(b.cursor))) return reply({ error: "Invalid import cursor." }, 400);
      const stripe = new Stripe(process.env.BOX_STRIPE_SECRET_KEY, { timeout: 18e3, maxNetworkRetries: 1 });
      const account = await stripe.accounts.retrieve();
      if (account.id !== SELLER_ACCOUNT) return reply({ error: "Seller account mismatch. Import stopped." }, 503);
      const page = await stripe.checkout.sessions.list({ limit: 25, created: { gte: from, lt: to }, ...b.cursor ? { starting_after: b.cursor } : {}, expand: ["data.payment_intent.latest_charge.balance_transaction"] });
      const matched = page.data.filter((s) => s.livemode && s.payment_link && (BOX_LINKS.includes(s.payment_link) || s.payment_link === process.env.BOX_PAYMENT_LINK_ID) && s.status === "complete" && ["paid", "no_payment_required"].includes(s.payment_status));
      const usd = matched.filter((s) => s.currency === "usd").map(saleFromSession);
      if (usd.length) {
        const r = await db.from("box_sales").upsert(usd, { onConflict: "id", ignoreDuplicates: false });
        if (r.error) throw r.error;
      }
      return reply({ ok: true, saved: usd.length, scanned: page.data.length, skippedCurrency: matched.length - usd.length, cursor: page.has_more ? page.data.at(-1)?.id : null });
    }
    return reply({ error: "Unknown action." }, 400);
  } catch (e) {
    if (e.code === "23514" && e.message?.includes("material")) return reply({ error: e.message }, 409);
    if (e.code === "23503") return reply({ error: "The linked box or material no longer exists. Refresh and try again." }, 409);
    console.error("box-operations failed", e.code || e.type || e.name);
    return reply({ error: "Could not complete the request. Your saved records are unchanged unless an import page already completed; retrying an import is safe." }, 503);
  }
}
export {
  box_operations_default as default
};
