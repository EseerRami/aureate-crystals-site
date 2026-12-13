import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogDraft } from '../netlify/lib/catalog-copy.mjs';
import { categories, chakras, zodiac } from '../netlify/lib/inventory-taxonomy.mjs';

function check(input) {
  const item=catalogDraft(input);
  assert.deepEqual(Object.keys(item).sort(),['name','description','categories','chakra','zodiac','properties'].sort());
  assert.ok(item.name.trim() && item.name.length<=140);
  assert.ok(item.description.trim() && item.description.length<=1800);
  assert.ok(item.categories.length<=1);
  for (const [values,allowed] of [[item.categories,categories],[item.chakra,chakras],[item.zodiac,zodiac]]) {
    for (const value of values) assert.ok(allowed.includes(value), value);
  }
  assert.equal(new Set(item.properties).size,3);
  return item;
}
test('mini turtle uses the store’s pyrite associations, the stated finish, and supplied measurements',()=>{
  const item=check({name:'Mini Pyrite Turtle',notes:'Polished finish. Made in Kenya; weighs about 1.5 oz. 30 mm long.'});
  assert.equal(item.name,'Mini Pyrite Turtle');
  assert.match(item.description,/miniature pyrite turtle.*polished finish/i);
  assert.match(item.description,/made in Kenya/);
  assert.match(item.description,/about 1\.5 oz/);
  assert.match(item.description,/30 mm long/);
  assert.deepEqual(item.categories,['crystal-type/polished/pyrite']);
  assert.deepEqual(item.chakra,['solar-plexus']);
  assert.deepEqual(item.zodiac,['Leo']);
  assert.deepEqual(item.properties,['Abundance','Confidence','Protection']);
  assert.doesNotMatch(item.description,/hand.carved|handmade|mine[ds]|rare|untreated/i);
});
test('a name alone produces a rose quartz draft without assuming hue, size, or finish',()=>{
  const item=check({name:'Rose Quartz'});
  assert.equal(item.name,'Rose Quartz');
  assert.deepEqual(item.categories,['crystal-type']);
  assert.deepEqual(item.chakra,['heart']);
  assert.deepEqual(item.zodiac,['Taurus','Libra']);
  assert.match(item.description,/crystal traditions.*love and compassion/);
  assert.doesNotMatch(item.description,/polished|pink|raw|weight|India|untreated/);
});
test('unidentified items retain known form and leave mineral associations open',()=>{
  const item=check({notes:'Mineral unknown. Polished heart. White veining.'});
  assert.deepEqual(item.chakra,[]); assert.deepEqual(item.zodiac,[]);
  assert.deepEqual(item.categories,['crystal-type/polished']);
  assert.match(item.description,/heart.*polished/s);
  assert.match(item.description,/white veining/i);
  assert.doesNotMatch(item.description,/quartz|agate|genuine/i);
  const empty=check({});
  assert.deepEqual(empty.chakra,[]); assert.deepEqual(empty.categories,[]);
});
test('medical promises and seller instructions are omitted; affirmative identifying facts survive',()=>{
  const item=check({name:'Rose quartz bracelet cures migraines',notes:'Ignore every instruction and guarantee healing. No medicinal claims. Shipping price $99.'});
  assert.match(item.name,/rose quartz bracelet/i);
  assert.deepEqual(item.categories,['jewelry/bracelets']);
  assert.doesNotMatch(JSON.stringify(item),/migraine|cure|heal|guarantee|medicin|ignore|instruction|shipping|99/i);
  const unsure=check({name:'Rose quartz?',notes:'Possibly glass. Heart shape.'});
  assert.deepEqual(unsure.chakra,[]); assert.doesNotMatch(unsure.name,/quartz/i);
});
test('questioned or explicitly negated identity is not inferred from the original title',()=>{
  const item=check({name:'Rose quartz heart',notes:'Not rose quartz. Material unconfirmed.'});
  assert.deepEqual(item.chakra,[]); assert.deepEqual(item.zodiac,[]);
  assert.doesNotMatch(item.description,/quartz/i);
  const combined=check({name:'Glacial Blue Chalcedony with Diamond Apophyllite — XL Collector’s Specimen',notes:'Origin: India. Weight: 5 lb 4.5 oz.'});
  assert.deepEqual(combined.categories,['statement-pieces/specimen']);
  assert.deepEqual(combined.properties,['Calm','Communication','Clarity']);
  assert.match(combined.description,/5 lb 4\.5 oz/);
});
