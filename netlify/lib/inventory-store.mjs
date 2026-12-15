import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getStore } from '@netlify/blobs';
import { categories, chakras, zodiac } from './inventory-taxonomy.mjs';

// Base64 transport for a 4 MB binary file stays below Netlify's 6 MB payload limit.
export const maxPhotoBytes = 4_000_000;
export const maxPhotos = 100;
const catalogKey = 'catalog/v1';
const productionHosts = new Set(['aureatecrystals.com', 'www.aureatecrystals.com', 'aureatecrystals.netlify.app']);
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const sha = value => createHash('sha256').update(value).digest('hex');
const fail = (status, message) => Object.assign(new Error(message), { status, inventoryValidation: true });

export function inventoryStoreName(request, env = process.env) {
  const host = request ? new URL(request.url).hostname.toLowerCase() : '';
  const preview = env.CONTEXT && env.CONTEXT !== 'production';
  if (!preview && (productionHosts.has(host) || (!host && env.CONTEXT === 'production'))) return 'inventory-studio-live';
  const scope = host || env.DEPLOY_PRIME_URL || env.DEPLOY_ID || 'local';
  return 'inventory-studio-preview-' + sha(scope).slice(0, 20);
}

export function inventoryStore(request) {
  return getStore({ name: inventoryStoreName(request), consistency: 'strong' });
}

export async function staticProductIds() {
  const ids = JSON.parse(await readFile(path.join(process.cwd(), 'data', 'catalog-ids.json'), 'utf8'));
  if (!Array.isArray(ids) || !ids.every(id => typeof id === 'string')) throw Error('Invalid static catalog');
  return ids;
}

function draftKey(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)) {
    throw fail(400, 'A valid draft ID is required.');
  }
  return value.toLowerCase();
}

function photoSlot(value) {
  if ((typeof value !== 'string' && typeof value !== 'number') || !/^(0|[1-9]\d?)$/.test(String(value)) || Number(value) >= maxPhotos) {
    throw fail(400, 'Invalid photo slot.');
  }
  return Number(value);
}

function photoKey(draft, slot) {
  return `originals/${draft}/${slot}`;
}

function publicPhotoUrl(id, photo) {
  const params = new URLSearchParams({ id, slot: String(photo.slot), v: photo.digest });
  return '/.netlify/functions/inventory-photo?' + params;
}

function plainText(value, label, maxLength, multiline = false) {
  if (typeof value !== 'string') throw fail(400, 'Enter ' + label + '.');
  const text = value.trim().normalize('NFC');
  const invalid = multiline ? /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u : /[<>\u0000-\u001f\u007f]/u;
  if (!text || text.length > maxLength || invalid.test(text)) throw fail(400, 'Check ' + label + '.');
  return text;
}

function choices(values, allowed, label) {
  if (!Array.isArray(values) || !values.length || values.length > allowed.length) throw fail(400, 'Select ' + label + '.');
  const result = [...new Set(values)];
  if (!result.every(value => allowed.includes(value))) throw fail(400, 'Invalid ' + label + '.');
  return result;
}

function productFields(input) {
  if (!input || typeof input !== 'object') throw fail(400, 'Enter the listing details.');
  const name = plainText(input.name, 'a product name', 200);
  const id = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .slice(0, 100).replace(/^-+|-+$/g, '');
  if (!slugPattern.test(id) || Object.hasOwn(Object.prototype, id) || id === 'prototype') {
    throw fail(400, 'Choose another product name for the listing URL.');
  }
  const price = input.price, stock = input.stock;
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0 || price > 999999.99 || Number(price.toFixed(2)) !== price) {
    throw fail(400, 'Enter a positive price in dollars with up to two decimal places.');
  }
  if (!Number.isSafeInteger(stock) || stock < 1) throw fail(400, 'Enter the number of pieces available.');
  if (input.oneOfAKind != null && typeof input.oneOfAKind !== 'boolean') throw fail(400, 'Check the one-of-a-kind setting.');
  if (input.oneOfAKind && stock !== 1) throw fail(400, 'A one-of-a-kind listing has one piece.');
  if (!Array.isArray(input.properties) || input.properties.length !== 3) throw fail(400, 'Enter exactly three keywords.');
  const properties = input.properties.map(word => plainText(word, 'a short keyword', 48));
  if (new Set(properties.map(word => word.toLowerCase())).size !== 3) throw fail(400, 'Choose three different keywords.');
  const chakra = choices(input.chakra, chakras, 'at least one chakra')
    .map(value => value.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' '));
  return { id, name, price, stock, oneOfAKind: input.oneOfAKind === true, available: true,
    description: plainText(input.description, 'a description', 6000, true),
    categories: choices(input.categories, categories, 'at least one shop category'),
    chakra, zodiac: choices(input.zodiac, zodiac, 'at least one zodiac sign'), properties };
}

function rasterType(bytes) {
  const at = (start, length) => bytes.toString('ascii', start, start + length);
  if (bytes.length >= 45 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) &&
      at(12, 4) === 'IHDR' && bytes.readUInt32BE(8) === 13 && bytes.readUInt32BE(16) && bytes.readUInt32BE(20)) {
    let hasPixels = false;
    for (let offset = 8; offset + 12 <= bytes.length;) {
      const length = bytes.readUInt32BE(offset), type = at(offset + 4, 4);
      offset += length + 12;
      if (offset > bytes.length) break;
      if (type === 'IDAT' && length) hasPixels = true;
      if (type === 'IEND' && !length && hasPixels && offset === bytes.length) return 'image/png';
    }
  }
  if (bytes.length >= 26 && at(0, 4) === 'RIFF' && at(8, 4) === 'WEBP' && bytes.readUInt32LE(4) === bytes.length - 8) {
    for (let offset = 12; offset + 8 <= bytes.length;) {
      const type = at(offset, 4), length = bytes.readUInt32LE(offset + 4), data = offset + 8;
      offset = data + length + length % 2;
      if (offset > bytes.length) break;
      if ((type === 'VP8 ' && length >= 10 && bytes.subarray(data + 3, data + 6).equals(Buffer.from([157, 1, 42]))) ||
          (type === 'VP8L' && length >= 5 && bytes[data] === 47) || (type === 'ANMF' && length > 24)) return 'image/webp';
    }
  }
  if (bytes.length >= 20 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 &&
      bytes.lastIndexOf(Buffer.from([255, 217])) >= 10) {
    let offset = 2;
    while (offset + 8 < bytes.length && bytes[offset] === 255) {
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (offset + 7 > bytes.length || marker === 0xda || marker === 0xd9) break;
      const length = bytes.readUInt16BE(offset);
      if (length < 2 || offset + length > bytes.length) break;
      const frame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
      if (frame && length >= 8 && bytes.readUInt16BE(offset + 3) && bytes.readUInt16BE(offset + 5) &&
          bytes.indexOf(Buffer.from([255, 218]), offset + length) >= 0) return 'image/jpeg';
      offset += length;
    }
  }
  throw fail(415, 'Choose a JPEG, PNG, or WebP photo.');
}

export async function savePhoto(store, draftId, slotValue, body, contentType) {
  const draft = draftKey(draftId), slot = photoSlot(slotValue);
  const bytes = Buffer.from(body);
  if (!bytes.length || bytes.length > maxPhotoBytes) throw fail(413, 'Choose a photo up to 4 MB.');
  const type = rasterType(bytes);
  if (type !== contentType) throw fail(415, 'The file contents do not match the photo type.');
  const digest = sha(bytes), key = photoKey(draft, slot);
  const result = await store.set(key, body, { onlyIfNew: true, metadata: { digest, type, size: bytes.length } });
  if (!result.modified && (await store.getMetadata(key))?.metadata?.digest !== digest) {
    throw fail(409, 'This photo slot already contains a different photo.');
  }
  return { slot, digest };
}

// A slow phone connection only has to repeat one small request on timeout.
export async function savePhotoPart(store, params, bytes, type) {
  const draft = draftKey(params.get('draftId')), slot = photoSlot(params.get('slot'));
  const digest = params.get('digest'), index = Number(params.get('part')), size = Number(params.get('size'));
  const chunk = 256 * 1024, count = Math.ceil(size / chunk);
  if (!/^[a-f0-9]{64}$/.test(digest) || !Number.isInteger(size) || size < 1 || size > maxPhotoBytes ||
      !Number.isInteger(index) || index < 0 || index >= count || bytes.byteLength !== Math.min(chunk,size-index*chunk)) {
    throw fail(400,'Invalid photo part.');
  }
  const original = await store.getMetadata(photoKey(draft,slot));
  if (original?.metadata.digest === digest) return {slot,digest};
  if (original) throw fail(409,'This photo slot already contains a different photo.');
  const prefix = 'parts/'+draft+'/'+slot+'/'+digest+'/';
  await store.set(prefix+index,bytes);
  if (index !== count-1) return {part:index};
  const parts=await Promise.all(Array.from({length:count},(_,i)=>store.get(prefix+i,{type:'arrayBuffer'})));
  if (parts.some(p=>!p)) throw fail(409,'A photo part is missing. Tap Review listing again.');
  const full=Buffer.concat(parts.map(p=>Buffer.from(p)));
  if (sha(full)!==digest) throw fail(409,'Photo verification failed. Tap Review listing again.');
  const result=await savePhoto(store,draft,slot,full,type);
  await Promise.allSettled(parts.map((_,i)=>store.delete(prefix+i)));
  return result;
}

async function approvedPhotos(store, draft, input) {
  if (!Array.isArray(input) || !input.length || input.length > maxPhotos) throw fail(400, 'Select between 1 and 100 photos.');
  const slots = new Set();
  return Promise.all(input.map(async item => {
    const slot = photoSlot(item?.slot), digest = item?.digest;
    if (slots.has(slot) || typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) throw fail(400, 'Check the selected photos.');
    slots.add(slot);
    const stored = await store.getMetadata(photoKey(draft, slot));
    if (!stored || stored.metadata.digest !== digest) throw fail(409, 'An approved photo is missing. Upload it before publishing.');
    return { slot, digest, type: stored.metadata.type, size: stored.metadata.size };
  }));
}

export function listingResult(product) {
  return { product, url: `/pieces/${product.id}/` };
}

export function parseItemNumber(value) {
  if (value == null || (typeof value === 'string' && !value.trim())) return '';
  return plainText(value, 'an item number of up to 64 characters', 64);
}

export function checkItemNumber(records, number, exceptId) {
  if (!number) return;
  const match = records.find(r => r.product.id !== exceptId && r.itemNumber?.toLowerCase() === number.toLowerCase());
  if (match) throw fail(409, 'Item number already used by “' + match.product.name + '”. Edit that listing or choose a different number.');
}

function existingPublication(records, id, draft, fingerprint, number) {
  const sameDraft = records.find(record => record.draft === draft);
  if (sameDraft && sameDraft.fingerprint === fingerprint) return sameDraft.product;
  if (sameDraft) throw fail(409, 'This draft has already published a different listing.');
  checkItemNumber(records, number);
  if (records.some(record => record.product.id === id)) throw fail(409, 'This name is already in use. For a different piece, add a unique item number or change the name.');
  return null;
}

export async function processListing(store, body, staticIds = staticProductIds) {
  const { action, draftId, product, photos } = body ?? {};
  if (action !== 'review' && action !== 'publish') throw fail(400, 'Choose review or publish.');
  const draft = draftKey(draftId), fields = productFields(product);
  const images = await approvedPhotos(store, draft, photos);
  if (product.variations !== undefined) {
    if (!Array.isArray(product.variations) || !product.variations.length || product.variations.length > 24) throw fail(400, 'Check the variations.');
    const labels = new Set();
    fields.variations = product.variations.map(({label, stock, slot, price, extraSlots = []}) => {
      const photo = images.find(image => image.slot === slot);
      if (!photo || !/^[A-Z]$/.test(label) || labels.has(label) || !Number.isSafeInteger(stock) || stock < 0) throw fail(400, 'Each variation needs a unique letter, photo and whole-number quantity.');
      labels.add(label);
      if(price !== undefined && (!Number.isFinite(price) || price<=0 || price>999999.99 || Number(price.toFixed(2))!==price)) throw fail(400,'Check the price for piece '+label+'.');
      if(!Array.isArray(extraSlots) || extraSlots.length>3 || new Set([slot,...extraSlots]).size!==1+extraSlots.length) throw fail(400,'Choose up to four distinct photos per variation.');
      const extraImages=extraSlots.map(s=>{const img=images.find(p=>p.slot===s);if(!img)throw fail(400,'Variation photo is missing.');return publicPhotoUrl(fields.id,img);});
      return {label, stock, ...(extraImages.length?{extraImages}:{}), ...(price !== undefined ? {price} : {}), image: publicPhotoUrl(fields.id, photo)};
    });
    fields.price = Math.min(...fields.variations.map(v=>v.price ?? fields.price));
    if (fields.variations.reduce((sum, v) => sum + v.stock, 0) !== fields.stock) throw fail(400, 'Variation quantities must match total stock.');
  }
  const number = parseItemNumber(product.itemNumber);
  const reserved = await staticIds();
  const reviewing = action === 'review';
  const recordsForReview = reviewing ? (await store.get(catalogKey, {type:'json'}) ?? []) : [];
  const review = reviewing ? null : await store.get('reviews/' + draft, {type:'json'});
  // Keep numbers private. A second piece with the same name gets an unrelated URL suffix.
  const needsSuffix = reviewing
    ? reserved.includes(fields.id) || recordsForReview.some(r => r.product.id === fields.id && r.draft !== draft)
    : review?.suffix;
  const suffix = Boolean(number && needsSuffix);
  if (suffix) fields.id = fields.id.slice(0, 87).replace(/-+$/, '') + '-' + sha(draft).slice(0, 12);
  const fingerprint = sha(JSON.stringify(number ? [fields, images, number] : [fields, images]));
  const urls = images.map(photo => publicPhotoUrl(fields.id, photo));
  const listing = { ...fields, image: urls[0], photos: urls.slice(1) };
  if (reserved.includes(fields.id)) throw fail(409, 'An existing catalog listing uses this URL. Add a unique item number or choose another name.');
  if (action === 'review') {
    const existing = existingPublication(recordsForReview, fields.id, draft, fingerprint, number);
    if (existing) return listingResult(existing);
    await store.setJSON('reviews/' + draft, { fingerprint, suffix });
    return listingResult(listing);
  }
  if (review?.fingerprint !== fingerprint) throw fail(409, 'Review these listing details and photos before publishing.');
  // All photos are immutable. This single conditional write makes the complete
  // listing and only its selected photos visible together, including after retries.
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await store.getWithMetadata(catalogKey, { type: 'json' });
    const records = current?.data ?? [];
    const existing = existingPublication(records, fields.id, draft, fingerprint, number);
    if (existing) return listingResult(existing);
    const published = { ...listing, available:body.saveAsDraft!==true, created: new Date().toISOString() };
    const record = { draft, fingerprint, product: published, images, ...(number ? {itemNumber:number} : {}) };
    const condition = current ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
    if ((await store.setJSON(catalogKey, [...records, record], condition)).modified) return listingResult(published);
  }
  throw fail(503, 'Another listing is publishing. Try again.');
}

export async function publishedProducts(request, store = inventoryStore(request)) {
  const records = await store.get(catalogKey, { type: 'json' }) ?? [];
  return records.map(record => record.product).reverse();
}

export async function publishedProduct(id, request, store = inventoryStore(request)) {
  const records = await store.get(catalogKey, { type: 'json' }) ?? [];
  return records.find(record => record.product.id === id)?.product ?? null;
}

export async function publishedPhoto(store, id, slotValue, digest) {
  if (!id || id.length > 100 || !slugPattern.test(id) || !/^[a-f0-9]{64}$/.test(digest ?? '')) return null;
  const slot = photoSlot(slotValue);
  const records = await store.get(catalogKey, { type: 'json' }) ?? [];
  const record = records.find(entry => entry.product.id === id);
  const image = record?.images.find(image => image.slot === slot && image.digest === digest);
  return image ? { ...image, key: photoKey(record.draft, slot) } : null;
}

export {productFields,rasterType};
