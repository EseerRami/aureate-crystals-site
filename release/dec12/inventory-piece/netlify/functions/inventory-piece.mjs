import {allListings,originalListing} from '../lib/listing-visibility.mjs';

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
var __commonJS = (cb, mod) => function __require() {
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

// netlify/lib/piece-page.cjs
var require_piece_page = __commonJS({
  "netlify/lib/piece-page.cjs"(exports, module) {
    var site = "https://aureatecrystals.com";
    var escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
    function pieceNavigation(storefront) {
      const menu = storefront.match(/<nav class="nav" id="nav">[\s\S]*?<\/nav>/)[0];
      return menu.replace('href="#" class="nav-logo"', 'href="/" id="home" class="nav-logo"').replace('href="#home"', 'href="/"').replace('href="#shop"', 'href="/#shop" id="shop"').replaceAll('href="#shop/', 'href="/#shop/').replace(/ aria-controls="cartPanel" onclick="toggleCart\(event\)"/, " data-cart").replace(' onclick="toggleNav()"', "");
    }
    function photoUrl(source) {
      if (typeof source !== "string" || !source || /[\\\x00-\x1f]/.test(source)) return "";
      if (source.startsWith("/") && !source.startsWith("//")) return source;
      try {
        const url = new URL(source);
        return url.protocol === "https:" ? url.href : "";
      } catch {
        return "";
      }
    }
    function photoLabel(src, index) {
      if (src.startsWith("/assets/products/")) {
        if (src.includes("/uv-")) return "Under UV";
        if (src.includes("in-hand")) return "In hand";
        if (src.includes("/sumatran-blue-amber/")) return "Daylight";
      }
      return "View " + (index + 1);
    }
    function purchaseControls(product) {
      if (product.available === false || product.stock === 0) {
        return '<p>Sold out</p><a href="/#shop">See available pieces</a>';
      }
      if (!Number.isInteger(product.stock)) return '<button class="primary" id="buy">Add to cart</button>';
      const unique = product.oneOfAKind === true;
      return `<script src="/assets/stock.js"></script><form id="pieceOrder"${unique ? " data-unique" : ""}>${product.variations ? '<label for="pieceLetter">Choose your piece</label><select required id="pieceLetter"><option value="">Select a letter</option>' + product.variations.map((v) => '<option value="' + escapeHtml(v.label) + '" data-views="' + escapeHtml(JSON.stringify([v.image, ...v.extraImages || []])) + '" data-price="' + Number(v.price ?? product.price).toFixed(2) + '" data-image="' + escapeHtml(v.image) + '">Piece ' + escapeHtml(v.label) + "</option>").join("") + "</select>" : ""}
        <p id="pieceAvailability" aria-live="polite">Checking availability\u2026</p>
        <label for="pieceQuantity"${unique ? " hidden" : ""}>Quantity</label>
        <input id="pieceQuantity" type="number" inputmode="numeric" min="1" step="1" value="1" required disabled${unique ? " hidden" : ""}>
        <button class="primary" type="submit" id="buy" disabled>Add to cart</button>
        <a id="pieceViewCart" href="/#cart" hidden>View cart</a>
      </form>`;
    }
    function renderPiecePage(product, menu, thumbnailFor = (src) => src) {
      const title = escapeHtml(product.name);
      const photos = [...new Set([product.image, ...product.photos || []].map(photoUrl).filter(Boolean))];
      const hero = photos[0] || "";
      const thumbs = photos.map((src, i) => {
        const thumbnail = escapeHtml(photoUrl(thumbnailFor(src)) || src);
        return `<button type="button" data-photo="${escapeHtml(src)}" aria-pressed="${i === 0}"><img loading="lazy" alt="" src="${thumbnail}"><span>${photoLabel(src, i)}</span></button>`;
      }).join("");
      const description = (product.description || "").split(/\n\s*\n/).map((paragraph) => "<p>" + escapeHtml(paragraph).replace(/\n/g, "<br>") + "</p>").join("");
      const associations = `<section aria-label="Traditional crystal associations">
      <h3>Traditional crystal associations</h3>
      <div><strong>Chakras</strong> \xB7 ${escapeHtml(product.chakra.join(", "))}</div>
      <div><strong>Zodiac</strong> \xB7 ${escapeHtml(product.zodiac.join(", "))}</div>
      <div><strong>Keywords</strong> \xB7 ${escapeHtml(product.properties.join(", "))}</div>
    </section>`;
      const canonical = site + "/pieces/" + encodeURIComponent(product.id) + "/";
      const socialImage = hero ? `<meta property="og:image" content="${escapeHtml(new URL(hero, site).href)}">` : "";
      const contact = "mailto:aureatecrystals@gmail.com?subject=" + encodeURIComponent("Question about " + product.name);
      const price = (product.variations ? "From $" : "$") + Number(product.price).toFixed(2);
      return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} \xB7 Aureate Crystals</title><meta property="og:title" content="${title}">${socialImage}<link rel="canonical" href="${escapeHtml(canonical)}"><link rel="stylesheet" href="/assets/journal.css"><link rel="stylesheet" href="/assets/brand-type.css"><link rel="stylesheet" href="/assets/piece.css"><link rel="stylesheet" href="/assets/site-shell.css"></head><body data-id="${escapeHtml(product.id)}">${menu}<main class="piece-layout"><section><img id="mainPhoto" src="${escapeHtml(hero)}" alt="${title}"><div class="gallery" aria-label="Product photos">${thumbs}</div></section><section><h1>${title}</h1><h2>${price}</h2><p>$10 flat U.S. shipping per physical order.</p>${purchaseControls(product)}<p><a href="${contact}">Ask about this piece</a></p>${description}${associations}<details><summary>Shipping &amp; order help</summary><p>All sales are final. For damage or an incorrect item, email aureatecrystals@gmail.com within seven days of delivery with photos of the package and item.</p></details></section></main><script src="/assets/piece.js"></script><script src="/assets/site-menu.js"></script></body></html>`;
    }
    module.exports = { pieceNavigation, renderPiecePage };
  }
});

// netlify/functions/inventory-piece.mjs
var import_piece_page = __toESM(require_piece_page(), 1);
import { readFileSync } from "node:fs";
import { join } from "node:path";

// netlify/lib/inventory-store.mjs
import { createHash } from "node:crypto";
import { getStore } from "@netlify/blobs";

// admin/inventory/options.json
var options_default = {
  "categories": [
    {"value":"crystal-type","label":"Crystals"},
    {"value":"crystal-type/polished","label":"Crystals / Polished"},
    {"value":"crystal-type/polished/bumblebee-jasper","label":"Crystals / Polished / Bumblebee Jasper"},
    {"value":"crystal-type/polished/pyrite","label":"Crystals / Polished / Pyrite"},
    {"value":"crystal-type/polished/sumatran-blue-amber","label":"Crystals / Polished / Sumatran Blue Amber"},
    {"value":"crystal-type/specimen","label":"Crystals / Specimen"},
    {"value":"crystal-type/specimen/black-tourmaline","label":"Crystals / Specimen / Black Tourmaline"},
    {"value":"crystal-type/specimen/quartz","label":"Crystals / Specimen / Quartz"},
    {"value":"crystal-type/specimen/feldspar","label":"Crystals / Specimen / Feldspar"},
    {"value":"statement-pieces","label":"Statement Pieces"},
    {"value":"statement-pieces/polished","label":"Statement Pieces / Polished"},
    {"value":"statement-pieces/specimen","label":"Statement Pieces / Specimen"},
    {"value":"jewelry","label":"Jewelry"},
    {"value":"jewelry/wire-wrapped","label":"Jewelry / Wire Wrapped"},
    {"value":"jewelry/pendants","label":"Jewelry / Pendants"},
    {"value":"jewelry/rings","label":"Jewelry / Rings"},
    {"value":"jewelry/bracelets","label":"Jewelry / Bracelets"},
    {"value":"cleansing","label":"Cleansing"},
    {"value":"home-decor","label":"Home Decor"},
    {"value":"accessories","label":"Accessories"},
    {"value":"mystery-boxes","label":"Mystery Boxes"},
    {"value":"sale","label":"Sale"},
    {"value":"wholesale","label":"Wholesale"}
  ],
  "collections": ["statement-pieces","jewelry","home-decor","accessories","cleansing","mystery-boxes"],
  "chakras": ["root","sacral","solar-plexus","heart","throat","third-eye","crown","all"],
  "zodiac": ["Aries","Taurus","Gemini","Cancer","Leo","Virgo","Libra","Scorpio","Sagittarius","Capricorn","Aquarius","Pisces"]
};

// netlify/lib/inventory-taxonomy.mjs
var categoryLabels = Object.fromEntries(options_default.categories.map(({ value, label }) => [value, label]));
var categories = Object.keys(categoryLabels);
var { chakras, zodiac } = options_default;

// netlify/lib/inventory-store.mjs
var catalogKey = "catalog/v1";
var productionHosts = /* @__PURE__ */ new Set(["aureatecrystals.com", "www.aureatecrystals.com", "aureatecrystals.netlify.app"]);
var sha = (value) => createHash("sha256").update(value).digest("hex");
function inventoryStoreName(request, env = process.env) {
  const host = request ? new URL(request.url).hostname.toLowerCase() : "";
  const preview = env.CONTEXT && env.CONTEXT !== "production";
  if (!preview && (productionHosts.has(host) || !host && env.CONTEXT === "production")) return "inventory-studio-live";
  const scope = host || env.DEPLOY_PRIME_URL || env.DEPLOY_ID || "local";
  return "inventory-studio-preview-" + sha(scope).slice(0, 20);
}
function inventoryStore(request) {
  return getStore({ name: inventoryStoreName(request), consistency: "strong" });
}
async function publishedProduct(id, request, store = inventoryStore(request)) {
  const records = await store.get(catalogKey, { type: "json" }) ?? [];
  return records.find((record) => record.product.id === id)?.product ?? null;
}

// netlify/functions/inventory-piece.mjs
var config = { path: ["/pieces/:id", "/pieces/:id/"], preferStatic: true };
var headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff"
};
var navigation;
function navigationHtml() {
  navigation ??= import_piece_page.default.pieceNavigation(readFileSync(join(process.cwd(), "index.html"), "utf8"));
  return navigation;
}
function statusPage(message) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${message} \xB7 Aureate Crystals</title><link rel="stylesheet" href="/assets/journal.css"></head><body><main><h1>${message}</h1><p><a href="/#shop">Shop available pieces</a></p></main></body></html>`;
}
async function servePiece(request, lookup) {
  const head = request.method === "HEAD";
  const reply = (status, body, extraHeaders) => new Response(head ? null : body, {
    status,
    headers: { ...headers, ...extraHeaders }
  });
  if (!head && request.method !== "GET") return reply(405, "", { Allow: "GET, HEAD" });
  const match = new URL(request.url).pathname.match(/^\/pieces\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/);
  if (!match || match[1].length > 100) return reply(404, statusPage("Piece not found"));
  try {
    const product = await lookup(match[1], request) ?? originalListing(match[1]);
    if (!product || product.available === false) return reply(404, statusPage("Piece not found"));
    return reply(200, import_piece_page.default.renderPiecePage(product.oneOfAKind && product.stock == null ? {...product,stock:1} : product, navigationHtml()));
  } catch (error) {
    console.error("Published piece lookup unavailable", error.name);
    return reply(503, statusPage("Please try again shortly"));
  }
}
function handler(request) {
  return servePiece(request, publishedProduct);
}
export {
  config,
  handler as default,
  servePiece
};
