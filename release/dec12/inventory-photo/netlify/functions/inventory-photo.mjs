
import {createRequire as ___nfyCreateRequire} from "module";
import {fileURLToPath as ___nfyFileURLToPath} from "url";
import {dirname as ___nfyPathDirname} from "path";
let __filename=___nfyFileURLToPath(import.meta.url);
let __dirname=___nfyPathDirname(___nfyFileURLToPath(import.meta.url));
let require=___nfyCreateRequire(import.meta.url);


// netlify/lib/inventory-store.mjs
import { createHash } from "node:crypto";
import { getStore } from "@netlify/blobs";

// admin/inventory/options.json
var options_default = {
  categories: [
    { value: "crystal-type", label: "Crystals" },
    { value: "crystal-type/polished", label: "Crystals / Polished" },
    { value: "crystal-type/polished/bumblebee-jasper", label: "Crystals / Polished / Bumblebee Jasper" },
    { value: "crystal-type/polished/pyrite", label: "Crystals / Polished / Pyrite" },
    { value: "crystal-type/polished/sumatran-blue-amber", label: "Crystals / Polished / Sumatran Blue Amber" },
    { value: "crystal-type/specimen", label: "Crystals / Specimen" },
    { value: "crystal-type/specimen/black-tourmaline", label: "Crystals / Specimen / Black Tourmaline" },
    { value: "crystal-type/specimen/quartz", label: "Crystals / Specimen / Quartz" },
    { value: "crystal-type/specimen/feldspar", label: "Crystals / Specimen / Feldspar" },
    { value: "statement-pieces", label: "Statement Pieces" },
    { value: "statement-pieces/polished", label: "Statement Pieces / Polished" },
    { value: "statement-pieces/specimen", label: "Statement Pieces / Specimen" },
    { value: "jewelry", label: "Jewelry" },
    { value: "jewelry/wire-wrapped", label: "Jewelry / Wire Wrapped" },
    { value: "jewelry/pendants", label: "Jewelry / Pendants" },
    { value: "jewelry/rings", label: "Jewelry / Rings" },
    { value: "jewelry/bracelets", label: "Jewelry / Bracelets" },
    { value: "cleansing", label: "Cleansing" },
    { value: "sale", label: "Sale" },
    { value: "wholesale", label: "Wholesale" }
  ],
  chakras: ["root", "sacral", "solar-plexus", "heart", "throat", "third-eye", "crown", "all"],
  zodiac: ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"]
};

// netlify/lib/inventory-taxonomy.mjs
var categoryLabels = Object.fromEntries(options_default.categories.map(({ value, label }) => [value, label]));
var categories = Object.keys(categoryLabels);
var { chakras, zodiac } = options_default;

// netlify/lib/inventory-store.mjs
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
function photoSlot(value) {
  if (typeof value !== "string" && typeof value !== "number" || !/^(0|[1-9]\d?)$/.test(String(value)) || Number(value) >= maxPhotos) {
    throw fail(400, "Invalid photo slot.");
  }
  return Number(value);
}
function photoKey(draft, slot) {
  return `originals/${draft}/${slot}`;
}
async function publishedPhoto(store, id, slotValue, digest) {
  if (!id || id.length > 100 || !slugPattern.test(id) || !/^[a-f0-9]{64}$/.test(digest ?? "")) return null;
  const slot = photoSlot(slotValue);
  const records = await store.get(catalogKey, { type: "json" }) ?? [];
  const record = records.find((entry) => entry.product.id === id);
  const image = record?.images.find((image2) => image2.slot === slot && image2.digest === digest);
  return image ? { ...image, key: photoKey(record.draft, slot) } : null;
}

// netlify/functions/inventory-photo.mjs
function unavailable(status) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}
function inventoryPhotoHandler({ storeFor = inventoryStore } = {}) {
  return async function handle(request) {
    if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    try {
      const { searchParams } = new URL(request.url);
      const store = storeFor(request);
      const photo = await publishedPhoto(store, searchParams.get("id"), searchParams.get("slot"), searchParams.get("v"));
      if (!photo) return unavailable(404);
      const etag = '"' + photo.digest + '"';
      const headers = {
        "Content-Type": photo.type,
        "X-Content-Type-Options": "nosniff",
        ETag: etag,
        "Netlify-Vary": "query=id|slot|v",
        "Cache-Control": "public, max-age=31536000, immutable",
        "Content-Security-Policy": "default-src 'none'; sandbox"
      };
      if (request.headers.get("if-none-match")?.split(",").map((tag) => tag.trim()).includes(etag)) {
        return new Response(null, { status: 304, headers });
      }
      headers["Content-Length"] = String(photo.size);
      if (request.method === "HEAD") return new Response(null, { headers });
      const bytes = await store.get(photo.key, { type: "arrayBuffer" });
      if (!bytes) return unavailable(404);
      return new Response(bytes, { headers });
    } catch (error) {
      if (error.inventoryValidation) return unavailable(404);
      console.error("Inventory photo unavailable", error.name);
      return unavailable(503);
    }
  };
}
var inventory_photo_default = inventoryPhotoHandler();
export {
  inventory_photo_default as default,
  inventoryPhotoHandler
};
