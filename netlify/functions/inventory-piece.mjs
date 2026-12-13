import {allListings,originalListing} from '../lib/listing-visibility.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import piecePage from '../lib/piece-page.cjs';
import { publishedProduct } from '../lib/inventory-store.mjs';

// Published files keep their canonical URLs. Newly added listings use this
// handler until a static page for the same path is present in a later deploy.
export const config = { path: ['/pieces/:id', '/pieces/:id/'], preferStatic: true };
const headers = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};
let navigation;
function navigationHtml() {
  navigation ??= piecePage.pieceNavigation(readFileSync(join(process.cwd(), 'index.html'), 'utf8'));
  return navigation;
}

function statusPage(message) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${message} · Aureate Crystals</title><link rel="stylesheet" href="/assets/journal.css"></head><body><main><h1>${message}</h1><p><a href="/#shop">Shop available pieces</a></p></main></body></html>`;
}

export async function servePiece(request, lookup) {
  const head = request.method === 'HEAD';
  const reply = (status, body, extraHeaders) => new Response(head ? null : body, {
    status, headers: { ...headers, ...extraHeaders },
  });
  if (!head && request.method !== 'GET') return reply(405, '', { Allow: 'GET, HEAD' });
  const match = new URL(request.url).pathname.match(/^\/pieces\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/);
  if (!match || match[1].length > 100) return reply(404, statusPage('Piece not found'));
  try {
    const product = await lookup(match[1], request) ?? originalListing(match[1]);
    if (!product || product.available === false) return reply(404, statusPage('Piece not found'));
    const listing = product.oneOfAKind && product.stock == null ? {...product,stock:1} : product;
    return reply(200, piecePage.renderPiecePage(listing, navigationHtml()));
  } catch (error) {
    console.error('Published piece lookup unavailable', error.name);
    return reply(503, statusPage('Please try again shortly'));
  }
}

export default function handler(request) {
  return servePiece(request, publishedProduct);
}
