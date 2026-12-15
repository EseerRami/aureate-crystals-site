import test from 'node:test';
import assert from 'node:assert/strict';
import { createCheckout } from '../netlify/functions/create-checkout.js';
import { serveCatalog } from '../netlify/functions/published-catalog.mjs';

const origin = 'https://deploy-preview-7--aureatecrystals.netlify.app';
const turtle = 'polished-pyrite-mini-turtle';
const listing = {
  id: 'rainbow-quartz', name: 'Rainbow Quartz', price: 38.25, stock: 3,
  image: '/.netlify/functions/inventory-photo?id=rainbow-quartz&slot=0&v=abcdef',
};

function fixture(products) {
  let inventory, params;
  let sessions = 0;
  const store = {
    async getWithMetadata() { return inventory; },
    async setJSON(_key, data) { inventory = { data, etag: 'e' }; return { modified: true }; },
  };
  const deps = {
    listPublished: async request => {
      assert.equal(new URL(request.url).origin, origin);
      if (!products) throw new Error('Studio unavailable');
      return products;
    },
    inventoryStore(mode) { assert.equal(mode, 'test'); return store; },
    stripeClient() {
      return { checkout: { sessions: {
        async create(input) { params = input; return { id: 's' + ++sessions, url: 'https://checkout.stripe.test/' }; },
        async retrieve(id) { return { id, status: 'open', payment_status: 'unpaid' }; },
        async expire() {},
      } } };
    },
  };
  const endpoint = origin + '/.netlify/functions/create-checkout';
  return {
    get params() { return params; },
    get sessions() { return sessions; },
    post(items) { return createCheckout(new Request(endpoint, { method: 'POST', body: JSON.stringify({ items }) }), deps); },
    get() { return createCheckout(new Request(endpoint + '?stock=1'), deps); },
  };
}

test('lettered pieces reserve only the selected photo and units', async t => {
  const previous = process.env.STRIPE_TEST_KEY;
  process.env.STRIPE_TEST_KEY = 'sk_test_fixture';
  t.after(()=>{if(previous===undefined) delete process.env.STRIPE_TEST_KEY; else process.env.STRIPE_TEST_KEY=previous;});
  const product = {...listing, stock:2, variations:[
    {label:'A',stock:1,image:'/a.jpg'},{label:'B',stock:1,image:'/b.jpg'}]};
  const f=fixture([product]);
  const buy=(letter)=>f.post([{id:product.id,variantName:letter,qty:1}]);
  assert.equal((await buy('')).status,400);
  assert.equal((await buy('C')).status,400);
  assert.equal((await buy('A')).status,200);
  assert.equal(f.params.line_items[0].price_data.product_data.images[0],origin+'/a.jpg');
  assert.equal(JSON.parse(f.params.metadata.cart)[0].v,'A');
  const stock=(await (await f.get()).json()).stock;
  assert.equal(stock[product.id],1);
  assert.equal(stock[product.id+':A'],0);
  assert.equal(stock[product.id+':B'],1);
  assert.equal((await buy('A')).status,409);
  assert.equal((await buy('B')).status,200);
});

test('public catalog uses the requesting deployment and omits unavailable entries', async () => {
  const request = new Request(origin + '/.netlify/functions/published-catalog');
  const response = await serveCatalog(request, async inbound => {
    assert.equal(inbound, request);
    return [listing, { ...listing, id: 'withdrawn', available: false }];
  });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const {products}=await response.json();
  assert.deepEqual(products.filter(p=>p.id===listing.id),[listing]);
  assert.ok(products.some(p=>p.id===turtle));
  assert.ok(!products.some(p=>p.id==='withdrawn'));
  assert.equal((await serveCatalog(new Request(request, { method: 'POST' }), assert.fail)).status, 405);
  assert.equal((await serveCatalog(request, () => { throw new Error('Unavailable'); })).status, 503);
});

test('new published items and existing products share checkout and authoritative stock', async t => {
  const prior = process.env.STRIPE_TEST_KEY;
  process.env.STRIPE_TEST_KEY = 'sk_test_fixture';
  t.after(() => { if (prior === undefined) delete process.env.STRIPE_TEST_KEY; else process.env.STRIPE_TEST_KEY = prior; });
  const f = fixture([listing, { ...listing, id: turtle, price: 1, stock: 99 }, { ...listing, id: 'withdrawn', available: false }]);
  const response = await f.post([{ id: turtle, qty: 1, price: 1 }, { id: listing.id, qty: 2, price: 0.01 }]);
  assert.equal(response.status, 200);
  assert.deepEqual(f.params.line_items.map(line => [line.quantity, line.price_data.unit_amount]), [[1, 1200], [2, 3825]]);
  assert.equal(f.params.line_items[1].price_data.product_data.images[0], origin + listing.image);
  assert.equal(f.params.shipping_options[0].shipping_rate_data.fixed_amount.amount, 1000);
  assert.deepEqual(JSON.parse(f.params.metadata.cart).map(row => row.s), [1, 1]);
  const read = await f.get();
  assert.equal(read.headers.get('cache-control'), 'private, no-store');
  const {stock}=await read.json();
  assert.equal(stock[turtle],11);
  assert.equal(stock[listing.id],1);
  assert.equal(stock['sunset-labradorite-xl-statement-freeform'],1);
  assert.equal((await f.post([{ id: listing.id, qty: 4 }])).status, 409);
  assert.equal((await f.post([{ id: listing.id, qty: 1, variantName: 'unlisted' }])).status, 400);
  assert.equal((await f.post([{ id: 'unpublished', qty: 1 }])).status, 400);
  assert.equal((await f.post([{ id: 'withdrawn', qty: 1 }])).status, 400);
  assert.equal(f.sessions, 1);

  const unique = fixture([{ ...listing, oneOfAKind: true, stock: 1 }]);
  assert.equal((await unique.post([{ id: listing.id, qty: 2 }])).status, 400);
  assert.equal((await unique.post([{ id: listing.id }, { id: listing.id }])).status, 400);
  assert.equal((await unique.post([{ id: listing.id }])).status, 200);
  assert.equal((await (await unique.get()).json()).stock[listing.id], 0);

  const offline = fixture(null);
  assert.equal((await offline.get()).status, 200);
  // Checkout requires the current visibility overrides, even for bundled items.
  assert.equal((await offline.post([{ id: turtle }])).status, 503);
  assert.equal((await offline.post([{ id: listing.id }])).status, 503);
});

test('a standalone cleansing kit still registers a receipt without consuming a tracked item',async t=>{
  const old=process.env.STRIPE_TEST_KEY;
  process.env.STRIPE_TEST_KEY='sk_test_fixture';
  t.after(()=>{if(old===undefined)delete process.env.STRIPE_TEST_KEY;else process.env.STRIPE_TEST_KEY=old});
  const f=fixture([]);
  assert.equal((await f.post([{id:'therapy-cleansing-kit',qty:1}])).status,200);
  assert.equal(f.params.metadata.stock_hold,'1');
  assert.equal((await (await f.get()).json()).stock[turtle],12);
});

import {serveEditor} from '../netlify/functions/product-editor.mjs';
import {servePiece} from '../netlify/functions/inventory-piece.mjs';

test('all six original products support full edits and keep their checkout IDs', async t => {
  const prior = process.env.STRIPE_TEST_KEY;
  process.env.STRIPE_TEST_KEY = 'sk_test_fixture';
  t.after(() => { if (prior === undefined) delete process.env.STRIPE_TEST_KEY; else process.env.STRIPE_TEST_KEY = prior; });
  let rows, rev=0;
  const store={
    get:()=>structuredClone(rows),
    getWithMetadata:()=>rows && {data:structuredClone(rows),etag:String(rev)},
    setJSON(key,data,guard){
      assert.equal(key,'catalog/v1');
      assert.deepEqual(guard,rows?{onlyIfMatch:String(rev)}:{onlyIfNew:true});
      rows=structuredClone(data);rev++;
      return {modified:true};
    }
  };
  const edit=(method='GET',body)=>serveEditor(new Request(origin+'/editor',{method,body:JSON.stringify(body)}),async()=>{},()=>store);
  const list=async()=> (await edit()).json();
  const originals=await list();
  assert.equal(originals.length,6);
  for(const product of originals){
    assert.ok(!product.legacy);
    assert.equal(product.stock,product.id===turtle?12:1);
    const response=await edit('POST',{product,version:product.version});
    assert.equal(response.status,200,await response.text());
  }
  const getTurtle=async()=> (await list()).find(p=>p.id===turtle);
  const p=await getTurtle();
  const product={...p,stock:4,price:13.25,name:'Test turtle',categories:[...p.categories,'imperfect']};
  const save=()=>edit('POST',{product,version:p.version});
  assert.equal((await save()).status,200);
  assert.equal((await save()).status,409);
  for(const available of [false,true]){
    const {version}=await getTurtle();
    assert.equal((await edit('PATCH',{id:turtle,version,available})).status,200);
    assert.equal((await getTurtle()).stock,4);
  }
  const records=rows.map(r=>r.product);
  const page=await servePiece(new Request(origin+'/pieces/'+turtle+'/'),async id=>records.find(p=>p.id===id));
  assert.match(await page.text(),/Test turtle/);
  const catalog=await serveCatalog(new Request(origin),async()=>records,{get:()=>({sold:{[turtle]:1},holds:{}})});
  const found=(await catalog.json()).products.filter(p=>p.id===turtle);
  assert.equal(found.length,1);
  assert.equal(found[0].stock,3);
  assert.ok(found[0].categories.includes('imperfect'));
  const f=fixture(records);
  assert.equal((await f.get()).status,200);
  assert.equal((await f.post([{id:turtle,qty:5}])).status,409);
  assert.equal((await f.post([{id:turtle,qty:1}])).status,200);
  assert.equal(f.params.line_items[0].price_data.unit_amount,1325);
  assert.equal((await (await f.get()).json()).stock[turtle],3);
});
