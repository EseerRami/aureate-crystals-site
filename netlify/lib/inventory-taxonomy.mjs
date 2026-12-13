import options from '../../admin/inventory/options.json' with { type: 'json' };

export const categoryLabels = Object.fromEntries(options.categories.map(({ value, label }) => [value, label]));
// Accept existing sale listings when edited without offering Sale on new listings.
export const categories = [...Object.keys(categoryLabels), 'sale'];
export const { chakras, zodiac } = options;
