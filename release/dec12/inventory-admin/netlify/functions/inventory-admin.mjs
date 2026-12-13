
import {createRequire as ___nfyCreateRequire} from "module";
import {fileURLToPath as ___nfyFileURLToPath} from "url";
import {dirname as ___nfyPathDirname} from "path";
let __filename=___nfyFileURLToPath(import.meta.url);
let __dirname=___nfyPathDirname(___nfyFileURLToPath(import.meta.url));
let require=___nfyCreateRequire(import.meta.url);


// netlify/lib/inventory-auth.mjs
var identityUserUrl = "https://aureatecrystals.com/.netlify/identity/user";
function inventoryError(status, message) {
  return Object.assign(new Error(message), { name: "InventoryRequestError", status });
}
async function requireInventoryAdmin(request) {
  const token = request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) throw inventoryError(401, "Sign in to manage inventory.");
  const editorId = process.env.INVENTORY_NETLIFY_EDITOR_ID?.trim();
  if (!editorId) throw inventoryError(503, "Inventory sign-in is not configured.");
  let result;
  try {
    result = await fetch(identityUserUrl, {
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(1e4),
      cache: "no-store"
    });
  } catch {
    throw inventoryError(503, "Inventory sign-in is temporarily unavailable. Try again shortly.");
  }
  if ([400, 401, 403].includes(result.status)) throw inventoryError(401, "Your session expired. Sign in again.");
  if (!result.ok) throw inventoryError(503, "Inventory sign-in is temporarily unavailable. Try again shortly.");
  let user;
  try {
    user = await result.json();
  } catch {
    throw inventoryError(503, "Inventory sign-in is temporarily unavailable.");
  }
  if (!user?.id || !(user.confirmed_at || user.email_confirmed_at) || user.id !== editorId) {
    throw inventoryError(403, "This account cannot manage inventory.");
  }
  return { user: { id: user.id } };
}

// netlify/lib/inventory-store.mjs
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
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
var maxPhotoBytes = 4e6;
var maxPhotos = 100;
var catalogKey = "catalog/v1";
var productionHosts = /* @__PURE__ */ new Set(["aureatecrystals.com", "www.aureatecrystals.com", "aureatecrystals.netlify.app"]);
var slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var sha = (value) => createHash("sha256").update(value).digest("hex");
var fail = (status, message) => Object.assign(new Error(message), { status, inventoryValidation: true });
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
async function staticProductIds() {
  const ids = JSON.parse(await readFile(path.join(process.cwd(), "data", "catalog-ids.json"), "utf8"));
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) throw Error("Invalid static catalog");
  return ids;
}
function draftKey(value) {
  if (typeof value !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)) {
    throw fail(400, "A valid draft ID is required.");
  }
  return value.toLowerCase();
}
function photoSlot(value) {
  if (typeof value !== "string" && typeof value !== "number" || !/^(0|[1-9]\d?)$/.test(String(value)) || Number(value) >= maxPhotos) {
    throw fail(400, "Invalid photo slot.");
  }
  return Number(value);
}
function photoKey(draft, slot) {
  return `originals/${draft}/${slot}`;
}
function publicPhotoUrl(id, photo) {
  const params = new URLSearchParams({ id, slot: String(photo.slot), v: photo.digest });
  return "/.netlify/functions/inventory-photo?" + params;
}
function plainText(value, label, maxLength, multiline = false) {
  if (typeof value !== "string") throw fail(400, "Enter " + label + ".");
  const text = value.trim().normalize("NFC");
  const invalid = multiline ? /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u : /[<>\u0000-\u001f\u007f]/u;
  if (!text || text.length > maxLength || invalid.test(text)) throw fail(400, "Check " + label + ".");
  return text;
}
function choices(values, allowed, label) {
  if (!Array.isArray(values) || !values.length || values.length > allowed.length) throw fail(400, "Select " + label + ".");
  const result = [...new Set(values)];
  if (!result.every((value) => allowed.includes(value))) throw fail(400, "Invalid " + label + ".");
  return result;
}
function productFields(input) {
  if (!input || typeof input !== "object") throw fail(400, "Enter the listing details.");
  const name = plainText(input.name, "a product name", 200);
  const id = name.normalize("NFKD").replace(new RegExp("\\p{M}", "gu"), "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 100).replace(/^-+|-+$/g, "");
  if (!slugPattern.test(id) || Object.hasOwn(Object.prototype, id) || id === "prototype") {
    throw fail(400, "Choose another product name for the listing URL.");
  }
  const price = input.price, stock = input.stock;
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0 || price > 999999.99 || Number(price.toFixed(2)) !== price) {
    throw fail(400, "Enter a positive price in dollars with up to two decimal places.");
  }
  if (!Number.isSafeInteger(stock) || stock < 1) throw fail(400, "Enter the number of pieces available.");
  if (input.oneOfAKind != null && typeof input.oneOfAKind !== "boolean") throw fail(400, "Check the one-of-a-kind setting.");
  if (input.oneOfAKind && stock !== 1) throw fail(400, "A one-of-a-kind listing has one piece.");
  if (!Array.isArray(input.properties) || input.properties.length !== 3) throw fail(400, "Enter exactly three keywords.");
  const properties = input.properties.map((word) => plainText(word, "a short keyword", 48));
  if (new Set(properties.map((word) => word.toLowerCase())).size !== 3) throw fail(400, "Choose three different keywords.");
  const chakra = choices(input.chakra, chakras, "at least one chakra").map((value) => value.split("-").map((word) => word[0].toUpperCase() + word.slice(1)).join(" "));
  return {
    id,
    name,
    price,
    stock,
    oneOfAKind: input.oneOfAKind === true,
    available: true,
    description: plainText(input.description, "a description", 6e3, true),
    categories: choices(input.categories, categories, "at least one shop category"),
    chakra,
    zodiac: choices(input.zodiac, zodiac, "at least one zodiac sign"),
    properties
  };
}
function rasterType(bytes) {
  const at = (start, length) => bytes.toString("ascii", start, start + length);
  if (bytes.length >= 45 && bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) && at(12, 4) === "IHDR" && bytes.readUInt32BE(8) === 13 && bytes.readUInt32BE(16) && bytes.readUInt32BE(20)) {
    let hasPixels = false;
    for (let offset = 8; offset + 12 <= bytes.length; ) {
      const length = bytes.readUInt32BE(offset), type = at(offset + 4, 4);
      offset += length + 12;
      if (offset > bytes.length) break;
      if (type === "IDAT" && length) hasPixels = true;
      if (type === "IEND" && !length && hasPixels && offset === bytes.length) return "image/png";
    }
  }
  if (bytes.length >= 26 && at(0, 4) === "RIFF" && at(8, 4) === "WEBP" && bytes.readUInt32LE(4) === bytes.length - 8) {
    for (let offset = 12; offset + 8 <= bytes.length; ) {
      const type = at(offset, 4), length = bytes.readUInt32LE(offset + 4), data = offset + 8;
      offset = data + length + length % 2;
      if (offset > bytes.length) break;
      if (type === "VP8 " && length >= 10 && bytes.subarray(data + 3, data + 6).equals(Buffer.from([157, 1, 42])) || type === "VP8L" && length >= 5 && bytes[data] === 47 || type === "ANMF" && length > 24) return "image/webp";
    }
  }
  if (bytes.length >= 20 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 && bytes.lastIndexOf(Buffer.from([255, 217])) >= 10) {
    let offset = 2;
    while (offset + 8 < bytes.length && bytes[offset] === 255) {
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (offset + 7 > bytes.length || marker === 218 || marker === 217) break;
      const length = bytes.readUInt16BE(offset);
      if (length < 2 || offset + length > bytes.length) break;
      const frame = marker >= 192 && marker <= 207 && ![196, 200, 204].includes(marker);
      if (frame && length >= 8 && bytes.readUInt16BE(offset + 3) && bytes.readUInt16BE(offset + 5) && bytes.indexOf(Buffer.from([255, 218]), offset + length) >= 0) return "image/jpeg";
      offset += length;
    }
  }
  throw fail(415, "Choose a JPEG, PNG, or WebP photo.");
}
async function savePhoto(store, draftId, slotValue, body, contentType) {
  const draft = draftKey(draftId), slot = photoSlot(slotValue);
  const bytes = Buffer.from(body);
  if (!bytes.length || bytes.length > maxPhotoBytes) throw fail(413, "Choose a photo up to 4 MB.");
  const type = rasterType(bytes);
  if (type !== contentType) throw fail(415, "The file contents do not match the photo type.");
  const digest = sha(bytes), key = photoKey(draft, slot);
  const result = await store.set(key, body, { onlyIfNew: true, metadata: { digest, type, size: bytes.length } });
  if (!result.modified && (await store.getMetadata(key))?.metadata?.digest !== digest) {
    throw fail(409, "This photo slot already contains a different photo.");
  }
  return { slot, digest };
}
async function savePhotoPart(store, params, bytes, type) {
  const draft = draftKey(params.get("draftId")), slot = photoSlot(params.get("slot"));
  const digest = params.get("digest"), index = Number(params.get("part")), size = Number(params.get("size"));
  const chunk = 256 * 1024, count = Math.ceil(size / chunk);
  if (!/^[a-f0-9]{64}$/.test(digest) || !Number.isInteger(size) || size < 1 || size > maxPhotoBytes || !Number.isInteger(index) || index < 0 || index >= count || bytes.byteLength !== Math.min(chunk, size - index * chunk)) {
    throw fail(400, "Invalid photo part.");
  }
  const original = await store.getMetadata(photoKey(draft, slot));
  if (original?.metadata.digest === digest) return { slot, digest };
  if (original) throw fail(409, "This photo slot already contains a different photo.");
  const prefix = "parts/" + draft + "/" + slot + "/" + digest + "/";
  await store.set(prefix + index, bytes);
  if (index !== count - 1) return { part: index };
  const parts = await Promise.all(Array.from({ length: count }, (_, i) => store.get(prefix + i, { type: "arrayBuffer" })));
  if (parts.some((p) => !p)) throw fail(409, "A photo part is missing. Tap Review listing again.");
  const full = Buffer.concat(parts.map((p) => Buffer.from(p)));
  if (sha(full) !== digest) throw fail(409, "Photo verification failed. Tap Review listing again.");
  const result = await savePhoto(store, draft, slot, full, type);
  await Promise.allSettled(parts.map((_, i) => store.delete(prefix + i)));
  return result;
}
async function approvedPhotos(store, draft, input) {
  if (!Array.isArray(input) || !input.length || input.length > maxPhotos) throw fail(400, "Select between 1 and 100 photos.");
  const slots = /* @__PURE__ */ new Set();
  return Promise.all(input.map(async (item) => {
    const slot = photoSlot(item?.slot), digest = item?.digest;
    if (slots.has(slot) || typeof digest !== "string" || !/^[a-f0-9]{64}$/.test(digest)) throw fail(400, "Check the selected photos.");
    slots.add(slot);
    const stored = await store.getMetadata(photoKey(draft, slot));
    if (!stored || stored.metadata.digest !== digest) throw fail(409, "An approved photo is missing. Upload it before publishing.");
    return { slot, digest, type: stored.metadata.type, size: stored.metadata.size };
  }));
}
function listingResult(product) {
  return { product, url: `/pieces/${product.id}/` };
}
function existingPublication(records, id, draft, fingerprint) {
  const sameDraft = records.find((record) => record.draft === draft);
  if (sameDraft && sameDraft.fingerprint === fingerprint) return sameDraft.product;
  if (sameDraft) throw fail(409, "This draft has already published a different listing.");
  if (records.some((record) => record.product.id === id)) throw fail(409, "A listing with this URL already exists.");
  return null;
}
async function processListing(store, body, staticIds = staticProductIds) {
  const { action, draftId, product, photos } = body ?? {};
  if (action !== "review" && action !== "publish") throw fail(400, "Choose review or publish.");
  const draft = draftKey(draftId), fields = productFields(product);
  const images = await approvedPhotos(store, draft, photos);
  if (product.variations !== void 0) {
    if (!Array.isArray(product.variations) || !product.variations.length || product.variations.length > 24) throw fail(400, "Check the variations.");
    const labels = /* @__PURE__ */ new Set();
    fields.variations = product.variations.map(({ label, stock, slot, price, extraSlots = [] }) => {
      const photo = images.find((image) => image.slot === slot);
      if (!photo || !/^[A-Z]$/.test(label) || labels.has(label) || !Number.isSafeInteger(stock) || stock < 0) throw fail(400, "Each variation needs a unique letter, photo and whole-number quantity.");
      labels.add(label);
      if (price !== void 0 && (!Number.isFinite(price) || price <= 0 || price > 999999.99 || Number(price.toFixed(2)) !== price)) throw fail(400, "Check the price for piece " + label + ".");
      if (!Array.isArray(extraSlots) || extraSlots.length > 3 || (/* @__PURE__ */ new Set([slot, ...extraSlots])).size !== 1 + extraSlots.length) throw fail(400, "Choose up to four distinct photos per variation.");
      const extraImages = extraSlots.map((s) => {
        const img = images.find((p) => p.slot === s);
        if (!img) throw fail(400, "Variation photo is missing.");
        return publicPhotoUrl(fields.id, img);
      });
      return { label, stock, ...extraImages.length ? { extraImages } : {}, ...price !== void 0 ? { price } : {}, image: publicPhotoUrl(fields.id, photo) };
    });
    fields.price = Math.min(...fields.variations.map((v) => v.price ?? fields.price));
    if (fields.variations.reduce((sum, v) => sum + v.stock, 0) !== fields.stock) throw fail(400, "Variation quantities must match total stock.");
  }
  const fingerprint = sha(JSON.stringify([fields, images]));
  const urls = images.map((photo) => publicPhotoUrl(fields.id, photo));
  const listing = { ...fields, image: urls[0], photos: urls.slice(1) };
  const reserved = await staticIds();
  if (reserved.includes(fields.id)) throw fail(409, "An existing catalog listing uses this URL. Choose another name.");
  if (action === "review") {
    const records = await store.get(catalogKey, { type: "json" }) ?? [];
    const existing = existingPublication(records, fields.id, draft, fingerprint);
    if (existing) return listingResult(existing);
    await store.setJSON("reviews/" + draft, { fingerprint });
    return listingResult(listing);
  }
  const review = await store.get("reviews/" + draft, { type: "json" });
  if (review?.fingerprint !== fingerprint) throw fail(409, "Review these listing details and photos before publishing.");
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await store.getWithMetadata(catalogKey, { type: "json" });
    const records = current?.data ?? [];
    const existing = existingPublication(records, fields.id, draft, fingerprint);
    if (existing) return listingResult(existing);
    const published = { ...listing, available:body.saveAsDraft!==true, created: (/* @__PURE__ */ new Date()).toISOString() };
    const record = { draft, fingerprint, product: published, images };
    const condition = current ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
    if ((await store.setJSON(catalogKey, [...records, record], condition)).modified) return listingResult(published);
  }
  throw fail(503, "Another listing is publishing. Try again.");
}

// netlify/functions/inventory-admin.mjs
var json = (data, status = 200, headers = {}) => Response.json(data, {
  status,
  headers: { "Cache-Control": "private, no-store", ...headers }
});
function inventoryAdminHandler({ authorize = requireInventoryAdmin, storeFor = inventoryStore, staticIds = staticProductIds } = {}) {
  return async function handle(request) {
    if (!["GET", "POST", "PUT"].includes(request.method)) {
      return json({ error: "Method not allowed." }, 405, { Allow: "GET, POST, PUT" });
    }
    try {
      await authorize(request);
    } catch (error) {
      const status = [401, 403, 503].includes(error.status) ? error.status : 503;
      return json({ error: error.status === status ? error.message : "Inventory sign-in is temporarily unavailable." }, status);
    }
    if (request.method === "GET") return json({ authorized: true });
    const contentType = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    try {
      const store = storeFor(request);
      if (request.method === "PUT") {
        if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) return json({ error: "Choose a JPEG, PNG, or WebP photo." }, 415);
        if (Number(request.headers.get("content-length")) > maxPhotoBytes) return json({ error: "Choose a photo up to 4 MB." }, 413);
        const { searchParams } = new URL(request.url);
        if (searchParams.has("part")) return json(await savePhotoPart(store, searchParams, await request.arrayBuffer(), contentType));
        return json(await savePhoto(store, searchParams.get("draftId"), searchParams.get("slot"), await request.arrayBuffer(), contentType));
      }
      if (contentType !== "application/json") return json({ error: "Send the listing as JSON." }, 415);
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "Invalid listing data." }, 400);
      }
      return json(await processListing(store, body, staticIds));
    } catch (error) {
      if (error.inventoryValidation) return json({ error: error.message }, error.status);
      console.error("Inventory storage unavailable", error.name);
      return json({ error: "Inventory is temporarily unavailable. Try again." }, 503);
    }
  };
}
var inventory_admin_default = inventoryAdminHandler();
export {
  inventory_admin_default as default,
  inventoryAdminHandler
};
