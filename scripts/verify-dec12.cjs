// Run from repository root on a clean checkout, before rebuilding.
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const m = require('../release/dec12/manifest.json');
const check = (path, expected, alg) => assert.equal(crypto.createHash(alg).update(fs.readFileSync(path)).digest('hex'),expected,path);
let count=0, files=0;
for (const [path,sha] of Object.entries(m.publicSHA1)) {
  if (['/netlify.toml','/box-dashboard/dashboard.bundle.js'].includes(path)) continue;
  check(path.slice(1),sha,'sha1');
  count++;
}
for (const [name, entries] of Object.entries(m.entries)) {
  assert.ok(m.functionZipSHA256[name] && entries['netlify/functions/'+name+'.mjs'],name);
  for (const {source,sha256} of Object.values(entries)) {
    check(source,sha256,'sha256');
    files++;
  }
}
for (const name of ['order-sync','inventory-orders','create-checkout','stripe-webhook']) {
  const entry=m.entries[name]['netlify/functions/'+name+'.mjs'];
  assert.ok(entry.source.startsWith('netlify/functions/'),name);
}
assert.equal(count,168);
assert.equal(Object.keys(m.entries).length,17);
console.log('Verified '+count+' public files and '+files+' application files across 17 functions.');
