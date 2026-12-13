import assert from 'node:assert/strict';
import test from 'node:test';
import { config, servePiece } from '../netlify/functions/inventory-piece.mjs';

const image = '/.netlify/functions/inventory-photo?id=agate&slot=0&v=abcd';
const secondImage = '/.netlify/functions/inventory-photo?id=agate&slot=1&v=bcde';
const agate = {
  id: 'agate', name: 'Agate "A" & B', price: 23.5, stock: 1, oneOfAKind: true,
  image, photos: [image, secondImage], description: 'An <unpolished> face.\n\nSecond paragraph.',
  chakra: ['Root'], zodiac: ['Gemini'], properties: ['Calm', 'Focus', 'Clarity'],
};
const url = 'https://aureatecrystals.com/pieces/agate/';

test('a published piece shares the canonical gallery, menu, pricing and stock controls', async () => {
  const request = new Request(url + '?mode=test');
  const result = await servePiece(request, async (id, context) => {
    assert.equal(id, 'agate');
    assert.equal(context, request);
    return agate;
  });
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  const html = await result.text();
  assert.ok(html.includes('<h1>Agate &quot;A&quot; &amp; B</h1><h2>$23.50</h2>'));
  assert.ok(html.includes('An &lt;unpolished&gt; face.</p><p>Second paragraph.'));
  assert.ok(html.includes('Root') && html.includes('Gemini') && html.includes('Calm, Focus, Clarity'));
  assert.equal((html.match(/data-photo=/g) || []).length, 2);
  assert.ok(html.includes('id=agate&amp;slot=1&amp;v=bcde'));
  assert.ok(html.includes('id="pieceOrder" data-unique'));
  assert.ok(html.includes('<link rel="canonical" href="' + url + '">'));
  assert.ok(html.includes('href="/#shop/statement-pieces/polished"'));
  assert.ok(html.includes('src="/assets/site-menu.js"') && html.includes('/assets/site-shell.css'));
  assert.equal(config.preferStatic, true);
});

test('unavailable and missing products return a real 404, store outages return 503', async () => {
  for (const product of [null, { ...agate, available: false }]) {
    const result = await servePiece(new Request(url), async () => product);
    assert.equal(result.status, 404);
    assert.ok(!(await result.text()).includes(agate.description));
  }
  const outage = await servePiece(new Request(url), async () => { throw Error('offline'); });
  assert.equal(outage.status, 503);
  assert.ok(!(await outage.text()).includes('offline'));
});

test('invalid paths and methods skip lookup while HEAD preserves the GET status', async () => {
  const unexpected = () => assert.fail('lookup should not run');
  for (const path of ['/pieces/-bad/', '/pieces/agate/more', '/pieces/' + 'x'.repeat(101)]) {
    const result = await servePiece(new Request('https://aureatecrystals.com' + path), unexpected);
    assert.equal(result.status, 404);
  }
  const method = await servePiece(new Request(url, { method: 'POST' }), unexpected);
  assert.equal(method.status, 405);
  assert.equal(method.headers.get('allow'), 'GET, HEAD');
  const head = await servePiece(new Request(url.slice(0, -1), { method: 'HEAD' }), async () => agate);
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});
