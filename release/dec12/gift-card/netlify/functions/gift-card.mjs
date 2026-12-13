
import {createRequire as ___nfyCreateRequire} from "module";
import {fileURLToPath as ___nfyFileURLToPath} from "url";
import {dirname as ___nfyPathDirname} from "path";
let __filename=___nfyFileURLToPath(import.meta.url);
let __dirname=___nfyPathDirname(___nfyFileURLToPath(import.meta.url));
let require=___nfyCreateRequire(import.meta.url);

var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// netlify/lib/gift-cards.js
var require_gift_cards = __commonJS({
  "netlify/lib/gift-cards.js"(exports, module) {
    var { createHash, randomBytes } = __require("node:crypto");
    var GiftError2 = class extends Error {
      constructor(message, status = 400) {
        super(message);
        this.status = status;
      }
    };
    function checkoutContext2(request, requestedMode) {
      const origin = new URL(request.url).origin;
      const preview = process.env.CONTEXT === "deploy-preview" || /^deploy-preview-\d+--/.test(new URL(origin).hostname);
      const mode = preview || requestedMode === "test" ? "test" : "live";
      return { origin, mode, key: mode === "test" ? process.env.STRIPE_TEST_KEY : process.env.STRIPE_SECRET_KEY };
    }
    function amountInCents(value) {
      if (!/^\d{1,6}(\.\d{1,2})?$/.test(String(value))) throw new GiftError2("Enter a USD amount with up to two decimal places.");
      const [whole, fraction = ""] = String(value).split(".");
      const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
      if (cents < 1e3) throw new GiftError2("The minimum gift card amount is $10.");
      return cents;
    }
    var hash = (value) => createHash("sha256").update(value).digest("hex");
    function keyFor2(code) {
      const compact = String(code || "").toUpperCase().replace(/[\s-]/g, "");
      if (!/^AC[0-9A-F]{24}$/.test(compact)) throw new GiftError2("Check the gift card code and try again.");
      return hash(compact);
    }
    async function purchase2(store, stripe, context, body) {
      const cents = amountInCents(body.amount);
      const email = String(body.email || "").trim();
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new GiftError2("Enter an email address for your receipt.");
      const code = "AC-" + randomBytes(12).toString("hex").toUpperCase().match(/.{4}/g).join("-");
      const key = keyFor2(code);
      const page = context.origin + "/gift-cards/" + (context.mode === "test" ? "?mode=test" : "");
      const name = "Aureate Crystals digital gift card";
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        payment_method_types: ["card"],
        customer_email: email,
        line_items: [{ quantity: 1, price_data: {
          currency: "usd",
          unit_amount: cents,
          product_data: { name, description: "Redeem at Aureate Crystals with code " + code }
        } }],
        payment_intent_data: { receipt_email: email, description: name + " \xB7 Redeem with " + code },
        metadata: { gift_purchase: key },
        success_url: page + "#" + code,
        cancel_url: page
      });
      const saved = await store.setJSON(key, { purchase: session.id, spent: 0, hold: null }, { onlyIfNew: true });
      if (!saved.modified) throw new Error("Could not register gift card purchase");
      return { url: session.url };
    }
    function completedDebit(session, key, amount) {
      if (!["paid", "no_payment_required"].includes(session.payment_status)) throw new GiftError2("Your previous order is processing. Please try again shortly.", 409);
      if (session.metadata?.gift_debit !== key || session.total_details?.amount_discount !== amount) throw new Error("Gift debit mismatch");
      return amount;
    }
    async function settleOrder(store, session) {
      const key = session.metadata.gift_debit;
      for (let attempt = 0; attempt < 5; attempt++) {
        const record = await store.getWithMetadata(key, { type: "json" });
        if (!record) throw new Error("Gift card record is missing");
        const card = record.data;
        if (card.hold?.sessionId !== session.id) return;
        const spent = card.spent + completedDebit(session, key, card.hold.amount);
        const result = await store.setJSON(key, { ...card, spent, hold: null }, { onlyIfMatch: record.etag });
        if (result.modified) return;
      }
      throw new Error("Gift card settlement is busy");
    }
    async function inspect2(store, stripe, key, fingerprint) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const record = await store.getWithMetadata(key, { type: "json" });
        if (!record) throw new GiftError2("Check the gift card code and try again.", 404);
        const card = record.data;
        const purchase3 = await stripe.checkout.sessions.retrieve(card.purchase, { expand: ["payment_intent.latest_charge"] });
        if (purchase3.metadata?.gift_purchase !== key || purchase3.currency !== "usd" || purchase3.payment_status !== "paid") {
          throw new GiftError2("This card is not active. It becomes available after payment.", 409);
        }
        const charge = purchase3.payment_intent?.latest_charge;
        if (!charge || charge.disputed) throw new GiftError2("This gift card is unavailable. Contact Aureate Crystals for help.", 409);
        const balance = Math.max(0, purchase3.amount_total - charge.amount_refunded - card.spent);
        if (!card.hold) return { record, balance, reserved: 0 };
        const { sessionId, amount, cart } = card.hold;
        let order = await stripe.checkout.sessions.retrieve(sessionId);
        if (order.status === "open" && fingerprint && (cart !== fingerprint || amount > balance)) {
          try {
            order = await stripe.checkout.sessions.expire(sessionId);
          } catch (error) {
            order = await stripe.checkout.sessions.retrieve(sessionId);
            if (order.status === "open") throw error;
          }
        }
        if (order.status === "open") return { record, balance, reserved: amount, url: order.url, sessionId: order.id };
        let spent = card.spent;
        if (order.status === "complete") {
          spent += completedDebit(order, key, amount);
        } else if (order.status !== "expired") throw new Error("Unknown checkout state");
        await store.setJSON(key, { ...card, spent, hold: null }, { onlyIfMatch: record.etag });
      }
      throw new GiftError2("Your gift card is being updated. Please try again.", 409);
    }
    async function redeem(store, stripe, code, params) {
      const key = keyFor2(code);
      const fingerprint = hash(JSON.stringify([params.line_items, params.success_url, ...params.metadata?.therapy_cards ? [params.metadata.therapy_cards] : []]));
      const { balance, record, url, sessionId } = await inspect2(store, stripe, key, fingerprint);
      if (url) return { url, id: sessionId, reused: true };
      const total = params.line_items.reduce((sum, line) => sum + line.quantity * line.price_data.unit_amount, 0);
      let amount = Math.min(total, balance);
      if (amount < total) amount = Math.min(amount, total - 50);
      if (amount <= 0) throw new GiftError2(balance ? "This order is below the minimum for a split payment." : "This gift card has no balance left.");
      const expires = Math.floor(Date.now() / 1e3) + 32 * 60;
      const coupon = await stripe.coupons.create({
        name: "Aureate Crystals gift card",
        duration: "once",
        currency: "usd",
        amount_off: amount,
        max_redemptions: 1,
        redeem_by: expires + 60
      });
      const session = await stripe.checkout.sessions.create({
        ...params,
        payment_method_types: ["card"],
        expires_at: expires,
        discounts: [{ coupon: coupon.id }],
        metadata: { ...params.metadata, gift_debit: key }
      });
      const saved = await store.setJSON(key, { ...record.data, hold: { sessionId: session.id, amount, cart: fingerprint } }, { onlyIfMatch: record.etag });
      if (!saved.modified) {
        await stripe.checkout.sessions.expire(session.id);
        throw new GiftError2("Another checkout just updated this card. Please try again.", 409);
      }
      return { url: session.url, id: session.id };
    }
    module.exports = { GiftError: GiftError2, checkoutContext: checkoutContext2, amountInCents, keyFor: keyFor2, purchase: purchase2, inspect: inspect2, redeem, settleOrder };
  }
});

// netlify/functions/gift-card.js
import Stripe from "stripe";

// netlify/lib/card-store.mjs
import { getStore } from "@netlify/blobs";
function cardStore(mode) {
  return getStore({ name: "gift-cards-" + mode, consistency: "strong" });
}

// netlify/functions/gift-card.js
var import_gift_cards = __toESM(require_gift_cards(), 1);
var { GiftError, checkoutContext, keyFor, purchase, inspect } = import_gift_cards.default;
var reply = (statusCode, data) => Response.json(data, { status: statusCode, headers: { "Cache-Control": "no-store" } });
async function handler(request) {
  if (request.method !== "POST") return reply(405, { error: "Use POST for gift cards." });
  let body;
  try {
    body = await request.json();
  } catch {
    return reply(400, { error: "Invalid request." });
  }
  if (!["buy", "balance"].includes(body?.action)) return reply(400, { error: "Select a gift card action." });
  try {
    const context = checkoutContext(request, body.mode);
    if (!context.key) throw new GiftError("Gift card payments are unavailable in this environment.", 503);
    const stripe = new Stripe(context.key, { apiVersion: "2024-11-20.acacia" });
    const store = cardStore(context.mode);
    if (body.action === "buy") return reply(200, await purchase(store, stripe, context, body));
    const { balance, reserved } = await inspect(store, stripe, keyFor(body.code));
    return reply(200, { balance, reserved });
  } catch (err) {
    if (err instanceof GiftError) return reply(err.status, { error: err.message });
    console.error("Gift card request failed", err.name, err.code || err.statusCode || "", err.code === "MODULE_NOT_FOUND" ? err.message.split("\n")[0] : "");
    return reply(503, { error: "Gift cards are temporarily unavailable. Please try again." });
  }
}
export {
  handler as default
};
