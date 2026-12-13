import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDraft } from '../netlify/functions/inventory-description.mjs';
import { zodiac } from '../netlify/lib/inventory-taxonomy.mjs';

test('irrelevant provider metadata preserves the generated prose and uses seller-confirmed material associations', () => {
  const model = {
    name: 'Polished Rose Quartz Heart',
    description: 'The heart has a pale pink surface with a rounded outline.',
    categories: ['crystal-type/polished'],
    chakra: ['heart', 'heart'],
    zodiac: [...zodiac, ...zodiac],
    properties: ['polished', 'heart shape', 'pink color'],
  };
  const result = validateDraft(model, { name: 'Rose quartz heart' });
  assert.equal(result.description, model.description);
  assert.equal(result.name, model.name);
  assert.deepEqual(result.categories, model.categories);
  assert.deepEqual(result.chakra, ['heart']);
  assert.deepEqual(result.zodiac, ['Taurus', 'Libra']);
  assert.deepEqual(result.properties, ['Love', 'Compassion', 'Harmony']);

  const uncertain = validateDraft(model, { notes: 'Unknown mineral, pink heart shape.' });
  assert.deepEqual(uncertain.zodiac, []);
  assert.deepEqual(uncertain.properties, ['Reflection', 'Intention', 'Awareness']);
});
