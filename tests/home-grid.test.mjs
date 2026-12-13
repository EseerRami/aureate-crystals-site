import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

for (const page of ['index.html', 'testing/index.html']) {
  test(page + ' hides Imperfect only on the unfiltered homepage', () => {
    const html = readFileSync(new URL('../' + page, import.meta.url), 'utf8');
    const code = html.slice(html.indexOf('function normalizeSearch('), html.indexOf('function init(){'))
      + html.slice(html.indexOf('function filterProducts()'), html.indexOf('function shopHash('));
    const piece = {name:'Rose Quartz', categories:['jewelry','imperfect']};
    const products = [{name:'Amber'}, piece];
    const context = {
      PRODUCTS:products, location:{}, shopSearch:{}, VARIANTS:{},
      matchesShopFacets:{matches:()=>true,hasSelection:()=>false},
      sortCurrentProducts(){}, renderShop(){}
    };
    runInNewContext(code,context);
    function grid(hash, activeCategory='', value='') {
      context.location.hash = hash;
      context.activeCategory = activeCategory;
      context.shopSearch.value = value;
      context.filterProducts();
      return context.filteredProducts;
    }
    assert.deepEqual(grid(''), [products[0]]);
    assert.deepEqual(grid('#home'), [products[0]]);
    assert.deepEqual(grid('#shop'), products);
    assert.deepEqual(grid('#shop/imperfect','imperfect'), [piece]);
    assert.deepEqual(grid('#shop/jewelry','jewelry'), [piece]);
    assert.deepEqual(grid('#shop?q=rose','','rose'), [piece]);
    assert.deepEqual(grid(''), [products[0]]);
    piece.categories = ['jewelry'];
    assert.deepEqual(grid(''), products);
  });
}
