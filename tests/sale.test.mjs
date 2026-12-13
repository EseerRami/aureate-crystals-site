import test from 'node:test';
import assert from 'node:assert/strict';
import {changeSale, isSale} from '../admin/inventory/products/sale.mjs';
import options from '../admin/inventory/options.json' with {type:'json'};

test('Imperfects implies Sale and neither setting overwrites other collections',()=>{
  const initial=['crystal-type/polished','jewelry'];
  const both=changeSale(initial,'sale/imperfects',true);
  assert.deepEqual(both,[...initial,'sale','sale/imperfects']);
  assert.deepEqual(changeSale(both,'sale/imperfects',true),both);
  assert.deepEqual(changeSale(both,'sale/imperfects',false),[...initial,'sale']);
  assert.deepEqual(changeSale(both,'sale',false),initial);
  assert.deepEqual(changeSale(initial,'sale',true),[...initial,'sale']);
  assert.deepEqual(options.collections.filter(isSale),['sale','sale/imperfects']);
  assert.equal(isSale('wholesale'),false);
});
