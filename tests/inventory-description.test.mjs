import test from 'node:test';
import assert from 'node:assert/strict';
import { setEnvironmentContext } from '@netlify/blobs';
import { requireInventoryAdmin } from '../netlify/lib/inventory-auth.mjs';
import inventoryDescription, { claimDraft } from '../netlify/functions/inventory-description.mjs';

const editor = 'inventory-editor-id';
const identityUrl = 'https://aureatecrystals.com/.netlify/identity/user';
const listing = {
  name: 'Polished pyrite turtle', description: 'The carving has a rounded shell and a metallic finish.',
  categories: ['crystal-type/polished/pyrite'], chakra: ['solar-plexus'], zodiac: ['Leo'],
  properties: ['Abundance', 'Confidence', 'Protection'],
};
const request = body => new Request('https://studio.example/.netlify/functions/inventory-description', {
  method: 'POST', headers: { authorization: 'Bearer editor-session', 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
function setEnv(t, key, value) {
  const original = process.env[key];
  if (value == null) delete process.env[key]; else process.env[key] = value;
  t.after(() => { if (original == null) delete process.env[key]; else process.env[key] = original; });
}

test('only the configured confirmed CMS editor may generate drafts, independent of host or user metadata', async t => {
  setEnv(t, 'INVENTORY_NETLIFY_EDITOR_ID', editor);
  let account = { id: 'other', confirmed_at: '2026-12-01', user_metadata: { role: 'admin' } };
  const upstream = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(String(url), identityUrl);
    assert.equal(options.headers.Authorization, 'Bearer editor-session');
    return Response.json(account);
  });
  assert.equal((await inventoryDescription(new Request('https://studio.example', { method: 'POST' }))).status, 401);
  assert.equal(upstream.mock.callCount(), 0);
  assert.equal((await inventoryDescription(request({ name: 'Pyrite turtle' }))).status, 403);
  await assert.rejects(requireInventoryAdmin(request({})), { status: 403 });
  account = { id: editor };
  await assert.rejects(requireInventoryAdmin(request({})), { status: 403 });
  account = { id: editor, confirmed_at: '2026-12-01' };
  assert.deepEqual(await requireInventoryAdmin(request({})), { user: { id: editor } });
});

test('missing editor configuration and malformed or excessive submissions never call AI', async t => {
  setEnv(t, 'INVENTORY_NETLIFY_EDITOR_ID', null);
  const upstream = t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(String(url), identityUrl);
    return Response.json({ id: editor, confirmed_at: '2026-12-01' });
  });
  assert.equal((await inventoryDescription(request({ name: 'Turtle' }))).status, 503);
  assert.equal(upstream.mock.callCount(), 0);
  process.env.INVENTORY_NETLIFY_EDITOR_ID = editor;
  for (const [body, status] of [
    [{}, 400], [{ name: 'a'.repeat(141) }, 400], [{ photos: ['https://elsewhere.example/photo'] }, 400],
    [{ photos: ['data:image/jpeg;base64,YmFk'] }, 400], [{ photos: ['a', 'b', 'c'] }, 400],
    [{ notes: 'x'.repeat(700000) }, 413],
  ]) {
    assert.equal((await inventoryDescription(request(body))).status, status);
  }
});

test('parallel draft attempts cannot exceed the per-account hourly limit', async () => {
  let data = { hour: 0, count: 19 };
  let etag = 1;
  const store = {
    async getWithMetadata() { return { data: { ...data }, etag }; },
    async setJSON(key, update, condition) {
      if (condition.onlyIfMatch !== etag) return { modified: false };
      data = update; etag++; return { modified: true };
    },
  };
  const results = await Promise.allSettled([claimDraft(store, editor, 0), claimDraft(store, editor, 0)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.find(r => r.status === 'rejected').reason.status, 429);
  assert.equal(data.count, 20);
  await claimDraft(store, editor, 3600000);
  assert.deepEqual(data, { hour: 1, count: 1 });
});

test('a verified draft uses small photo previews and returns only editable catalog fields', async t => {
  setEnv(t, 'INVENTORY_NETLIFY_EDITOR_ID', editor);
  setEnv(t, 'BOX_RECEIPT_API_KEY', null);
  setEnv(t, 'DREAM_OPENAI_API_KEY', null);
  setEnv(t, 'OPENAI_API_KEY', 'unit-test-key');
  setEnv(t, 'OPENAI_BASE_URL', 'https://gateway.example/v1');
  setEnvironmentContext({ siteID: 'site', token: 'local-token', edgeURL: 'https://blobs.example',
    uncachedEdgeURL: 'https://blobs.example' });
  const photo = 'data:image/jpeg;base64,' + Buffer.from([255, 216, 255, 219, 255, 217]).toString('base64');
  let providerCalls = 0;
  const mock = t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = String(input?.url || input);
    if (url === identityUrl) return Response.json({ id: editor, email_confirmed_at: '2026-12-01' });
    if (url.startsWith('https://blobs.example/')) {
      return options.method?.toUpperCase() === 'PUT' ? new Response(null, { status: 200 }) : new Response(null, { status: 404 });
    }
    assert.equal(url, 'https://gateway.example/v1/responses');
    providerCalls++;
    const payload = JSON.parse(options.body);
    assert.equal(payload.store, false);
    assert.equal(payload.max_output_tokens, 550);
    assert.deepEqual(payload.input[0].content[1], { type: 'input_image', image_url: photo, detail: 'low' });
    assert(!payload.input[0].content[0].text.includes('99.95'));
    const generated = providerCalls === 1 ? { ...listing, price: 0, stock: 1000 } : { ...listing, properties: ['Hope'] };
    return Response.json({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(generated) }] }] });
  });
  const body = { name: 'Pyrite turtle', notes: 'Polished carving.', photos: [photo], price: 99.95 };
  const generated = await inventoryDescription(request(body));
  assert.equal(generated.status, 200, JSON.stringify(await generated.clone().json()) + ' (' + mock.mock.callCount() + ' calls)');
  assert.deepEqual(await generated.json(), { draft: listing });
  const repaired = await inventoryDescription(request(body));
  assert.equal(repaired.status, 200);
  assert.equal((await repaired.json()).source, 'catalog');
  assert.equal(providerCalls, 2);
});

test('provider outages use the catalog only for authorized text drafts within the usage limit', async t => {
  setEnv(t, 'INVENTORY_NETLIFY_EDITOR_ID', editor);
  setEnv(t, 'BOX_RECEIPT_API_KEY', null);
  setEnv(t, 'DREAM_OPENAI_API_KEY', null);
  setEnv(t, 'OPENAI_API_KEY', null);
  setEnv(t, 'OPENAI_BASE_URL', 'https://gateway.example/v1');
  setEnvironmentContext({ siteID: 'site', token: 'local-token', edgeURL: 'https://blobs.example',
    uncachedEdgeURL: 'https://blobs.example' });
  let provider, calls = 0, writes = 0, atLimit = false;
  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = String(input?.url || input);
    if (url === identityUrl) return Response.json({ id: editor, confirmed_at: '2026-12-01' });
    if (url.startsWith('https://blobs.example/')) {
      if (options.method?.toUpperCase() === 'PUT') { writes++; return new Response(null, {status: 200}); }
      return atLimit
        ? Response.json({ hour: Math.floor(Date.now() / 3600000), count: 20 }, {headers: {etag: 'full'}})
        : new Response(null, {status: 404});
    }
    assert.equal(url, 'https://gateway.example/v1/responses');
    calls++;
    return provider();
  });
  const item = {notes: 'Mini pyrite turtle. Polished.'};
  async function checkCatalog() {
    const response = await inventoryDescription(request(item));
    assert.equal(response.status, 200);
    const { source, draft } = await response.json();
    assert.equal(source, 'catalog');
    assert.match(draft.name, /pyrite turtle/i);
    assert.deepEqual(draft.properties, ['Abundance', 'Confidence', 'Protection']);
  }
  await checkCatalog();
  assert.equal(writes, 1);
  assert.equal(calls, 0);
  const photo = 'data:image/jpeg;base64,' + Buffer.from([255, 216, 255, 219, 255, 217]).toString('base64');
  const noDetails = await inventoryDescription(request({name:' ', photos:[photo]}));
  assert.equal(noDetails.status, 422);
  assert.match((await noDetails.json()).error, /add an item name or a few identifying notes/i);
  atLimit = true;
  let response = await inventoryDescription(request(item));
  assert.equal(response.status, 429);
  assert.equal((await response.json()).draft, undefined);
  atLimit = false;
  process.env.OPENAI_API_KEY = 'unit-test-key';
  for (const unavailable of [
    () => { throw new TypeError('Disconnected'); },
    () => { throw new DOMException('Timed out', 'TimeoutError'); },
    () => new Response(null, {status: 503}),
    () => new Response('malformed reply'),
  ]) {
    provider = unavailable;
    await checkCatalog();
  }
  for (const [upstreamStatus, expected] of [[429, 429], [403, 502], [400, 502]]) {
    provider = () => new Response(null, {status: upstreamStatus});
    response = await inventoryDescription(request(item));
    assert.equal(response.status, expected);
    assert.equal((await response.json()).draft, undefined);
  }
  assert.equal(calls, 7);
});
