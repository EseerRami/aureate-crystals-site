import originals from '../../admin/inventory/products/catalog.json' with {type:'json'};

const originalById = new Map(originals.map(product => [product.id, product]));
export const originalListing = id => originalById.get(id);

// Older status-only saves contain a copy of the original. Only a validated
// full edit can replace the original product details.
export function resolveListing(id, saved) {
  const original = originalListing(id);
  if (!original || saved?.editedOriginal === true) return saved;
  return {...original, stock:original.stock ?? 1, available:saved?.available ?? original.available};
}

export function allListings(records) {
  const saved = new Map(records.map(product => [product.id, product]));
  return [
    ...originals.map(product => resolveListing(product.id, saved.get(product.id))),
    ...records.filter(product => !originalById.has(product.id)),
  ];
}
