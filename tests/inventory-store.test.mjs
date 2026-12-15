import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { inventoryAdminHandler } from '../netlify/functions/inventory-admin.mjs';
import { inventoryPhotoHandler } from '../netlify/functions/inventory-photo.mjs';
import { inventoryStoreName, publishedProducts } from '../netlify/lib/inventory-store.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/2P8AAAAASUVORK5CYII=', 'base64');
const otherPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const origin = 'https://aureatecrystals.com';
const owner = { Authorization: 'Bearer owner' };
const product = { name: 'Sunstone Flower', price: 18.50, stock: 3, description: 'Polished sunstone with golden flecks.',
  categories: ['statement-pieces/polished'], chakra: ['solar-plexus'], zodiac: ['Leo'], properties: ['Warmth', 'Clarity', 'Confidence'] };

function memoryStore() {
  const rows = new Map();
  let version = 0;
  return {
    async get(key) { return structuredClone(rows.get(key)?.data ?? null); },
    async getWithMetadata(key) { return structuredClone(rows.get(key) ?? null); },
    async getMetadata(key) {
      const row = rows.get(key);
      return row ? { metadata: structuredClone(row.metadata), etag: row.etag } : null;
    },
    async set(key, data, options = {}) {
      const previous = rows.get(key);
      if (options.onlyIfNew && previous || options.onlyIfMatch && previous?.etag !== options.onlyIfMatch) return { modified: false };
      rows.set(key, { data: structuredClone(data), metadata: options.metadata ?? {}, etag: String(++version) });
      return { modified: true };
    },
    async setJSON(key, data, options) { return this.set(key, data, options); },
  };
}

test('saving a reviewed listing as a draft retains its photos and quantity across retries', async () => {
  const f=fixture(),draftId=randomUUID();
  const photo=await (await f.upload(draftId,0)).json();
  const body={draftId,product,photos:[photo]};
  assert.equal((await f.submit(body,'review')).status,200);
  const response=await f.submit({...body,saveAsDraft:true},'publish');
  assert.equal(response.status,200);
  const saved=await response.json();
  assert.equal(saved.product.available,false);
  assert.equal(saved.product.stock,product.stock);
  assert.ok(saved.product.image);
  assert.deepEqual(await (await f.submit({...body,saveAsDraft:true},'publish')).json(),saved);
  assert.equal((await publishedProducts(null,f.store)).length,1);
});

function fixture() {
  const store = memoryStore(), storeFor = () => store;
  const admin = inventoryAdminHandler({ storeFor, staticIds: async () => ['hidden-piece', 'therapy-cleansing-kit'],
    authorize: async request => {
      if (request.headers.get('authorization') !== owner.Authorization) throw Object.assign(Error('Sign in.'), { status: 401 });
    } });
  const photo = inventoryPhotoHandler({ storeFor });
  const adminUrl = origin + '/.netlify/functions/inventory-admin';
  const upload = (draft, slot, bytes = png, headers = {}) => admin(new Request(adminUrl + '?draftId=' + draft + '&slot=' + slot,
    { method: 'PUT', body: bytes, headers: { ...owner, 'Content-Type': 'image/png', ...headers } }));
  const submit = (body, action) => admin(new Request(adminUrl, { method: 'POST',
    headers: { ...owner, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, action }) }));
  const read = (url, options) => photo(new Request(new URL(url, origin), options));
  return { store, admin, adminUrl, upload, submit, read };
}

test('owner uploads privately, reviews, and atomically publishes original bytes and ordered gallery once', async () => {
  const f = fixture(), draftId = randomUUID();
  assert.equal((await f.admin(new Request(f.adminUrl))).status, 401);
  assert.equal((await f.upload(draftId, 0, png, { Authorization: '' })).status, 401);
  const first = await (await f.upload(draftId, 0)).json();
  assert.deepEqual(await (await f.upload(draftId, 0)).json(), first);
  assert.equal((await f.upload(draftId, 0, otherPng)).status, 409);
  const cover = await (await f.upload(draftId, 1, otherPng)).json();
  const unapproved = await (await f.upload(draftId, 2)).json();
  const body = { draftId, product, photos: [cover, first] };
  assert.equal((await f.submit(body, 'publish')).status, 409);
  const review = await (await f.submit(body, 'review')).json();
  assert.equal(review.product.chakra[0], 'Solar Plexus');
  assert.equal((await f.read(review.product.image)).status, 404);
  assert.deepEqual(await publishedProducts(null, f.store), []);
  assert.equal((await f.submit({ ...body, product: { ...product, price: 22 } }, 'publish')).status, 409);
  const [resA, resB] = await Promise.all([f.submit(body, 'publish'), f.submit(body, 'publish')]);
  const published = await resA.json();
  assert.equal(resA.status, 200);
  assert.deepEqual(await resB.json(), published);
  assert.equal(published.url, '/pieces/sunstone-flower/');
  assert.deepEqual(await publishedProducts(null, f.store), [published.product]);
  const response = await f.read(published.product.image);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.match(response.headers.get('cache-control'), /immutable/);
  assert.equal(response.headers.get('netlify-vary'), 'query=id|slot|v');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), otherPng);
  assert.deepEqual(Buffer.from(await (await f.read(published.product.photos[0])).arrayBuffer()), png);
  assert.equal((await f.read(published.product.image, { headers: { 'If-None-Match': response.headers.get('etag') } })).status, 304);
  assert.equal((await f.read(published.product.image.replace('slot=1', 'slot=2').replace(cover.digest, unapproved.digest))).status, 404);
  assert.equal((await f.submit({ ...body, product: { ...product, name: 'Renamed' } }, 'review')).status, 409);
});

test('concurrent publications cannot reuse a URL, including hidden and reserved static IDs', async () => {
  const f = fixture();
  const inputs = await Promise.all([randomUUID(), randomUUID()].map(async draftId => ({
    draftId, product, photos: [await (await f.upload(draftId, 0)).json()],
  })));
  for (const name of ['Hidden Piece', 'Therapy Cleansing Kit']) {
    assert.equal((await f.submit({ ...inputs[0], product: { ...product, name } }, 'review')).status, 409);
  }
  for (const body of inputs) assert.equal((await f.submit(body, 'review')).status, 200);
  assert.deepEqual((await Promise.all(inputs.map(body => f.submit(body, 'publish')))).map(r => r.status).sort(), [200, 409]);
});

test('rejects malformed photos, an unverified digest, and invalid shop metadata', async () => {
  const f = fixture(), draftId = randomUUID();
  assert.equal((await f.upload(draftId, 0, Buffer.from('<svg/>'))).status, 415);
  assert.equal((await f.upload(draftId, 0, png, { 'Content-Type': 'image/jpeg' })).status, 415);
  assert.equal((await f.upload(draftId, 0, Buffer.alloc(4_000_001))).status, 413);
  assert.equal((await f.upload(draftId, 99)).status, 200);
  assert.equal((await f.upload(draftId, 100)).status, 400);
  const image = await (await f.upload(draftId, 0)).json();
  const body = { draftId, product, photos: [image] };
  for (const invalid of [{ stock: 0 }, { price: 1.111 }, { properties: ['One', 'One', 'Two'] },
    { categories: ['bogus'] }, { chakra: [] }, { oneOfAKind: true }, { name: 'Constructor' }, { name: '<script>' }]) {
    assert.equal((await f.submit({ ...body, product: { ...product, ...invalid } }, 'review')).status, 400);
  }
  assert.equal((await f.submit({ ...body, photos: [{ slot: 0, digest: 'b'.repeat(64) }] }, 'review')).status, 409);
});

test('published data persists across production deploys and is isolated from previews', () => {
  const production = new Request(origin), preview = new Request('https://deploy-preview-7--aureatecrystals.netlify.app');
  assert.equal(inventoryStoreName(production, {}), inventoryStoreName(new Request('https://www.aureatecrystals.com'), { CONTEXT: 'production' }));
  assert.notEqual(inventoryStoreName(preview, {}), inventoryStoreName(production, {}));
  assert.notEqual(inventoryStoreName(production, { CONTEXT: 'deploy-preview' }), inventoryStoreName(production, {}));
  assert.equal(inventoryStoreName(preview, { DEPLOY_ID: 'first' }), inventoryStoreName(preview, { DEPLOY_ID: 'second' }));
});

test('the standalone Imperfect collection survives review and publication alongside existing categories',async()=>{
  const f=fixture(),draftId=randomUUID();
  const photo=await (await f.upload(draftId,0)).json();
  const categories=['crystal-type/polished','jewelry','imperfect'];
  const body={draftId,product:{...product,categories},photos:[photo]};
  for(const step of ['review','publish']){
    const response=await f.submit(body,step);
    assert.equal(response.status,200);
    const saved=await response.json();
    assert.deepEqual(saved.product.categories,categories);
    assert.equal(saved.product.price,product.price);
    assert.equal(saved.product.stock,product.stock);
  }
});

import {serveEditor} from '../netlify/functions/product-editor.mjs';

test('private numbers distinguish same-name pieces and survive edits without changing the URL',async()=>{
  const f=fixture();
  async function prepare(itemNumber){
    const draftId=randomUUID();
    const photo=await (await f.upload(draftId,0)).json();
    return {draftId,photos:[photo],product:{...product,itemNumber}};
  }
  const first=await prepare('001151'), second=await prepare('OP-002');
  for(const body of [first,second]){
    assert.equal((await f.submit(body,'review')).status,200);
    const result=await f.submit(body,'publish');
    assert.equal(result.status,200);
    assert.equal((await f.submit(body,'publish')).status,200);
  }
  const publicRows=await publishedProducts(null,f.store);
  assert.equal(new Set(publicRows.map(p=>p.id)).size,2);
  assert.equal(publicRows.some(p=>'itemNumber' in p || p.id.includes('op-002')),false);
  assert.equal((await f.submit(await prepare('op-002'),'review')).status,409);
  const edit=(method='GET',body)=>serveEditor(new Request(origin+'/editor',{method,body:JSON.stringify(body)}),async()=>{},()=>f.store);
  const find=async()=> (await (await edit()).json()).find(p=>p.id==='sunstone-flower');
  const p=await find();
  assert.equal(p.itemNumber,'001151');
  const save=(row,itemNumber)=>edit('POST',{version:row.version,product:{...row,itemNumber}});
  assert.equal((await save(p,'OP-002')).status,409);
  assert.equal((await save(p,'1151')).status,200);
  assert.equal((await save(p,'other')).status,409);
  const updated=await find();
  assert.equal(updated.itemNumber,'1151');
  assert.equal((await edit('PATCH',{id:p.id,version:updated.version,available:false})).status,200);
  assert.equal((await find()).itemNumber,'1151');
  assert.equal((await save(await find(),'')).status,200);
  assert.equal((await find()).itemNumber,undefined);
  assert.equal((await publishedProducts(null,f.store)).some(row=>'itemNumber' in row),false);
});
