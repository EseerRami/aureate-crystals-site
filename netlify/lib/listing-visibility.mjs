import originals from '../../admin/inventory/products/catalog.json' with {type:'json'};

const originalById = new Map(originals.map(product => [product.id, product]));
export const originalListing = id => originalById.get(id);

// Original listings have a site-managed catalog. Store their visibility override
// alongside loader entries so every sales surface can read the same snapshot.
export function allListings(records) {
  const saved = new Map(records.map(product => [product.id, product]));
  return [
    ...originals.map(product => ({...product, available: saved.get(product.id)?.available ?? product.available})),
    ...records.filter(product => !originalById.has(product.id)),
  ];
}
