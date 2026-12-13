import options from '../../admin/inventory/options.json' with { type: 'json' };

export const categoryLabels = Object.fromEntries(options.categories.map(({ value, label }) => [value, label]));
export const categories = Object.keys(categoryLabels);
export const { chakras, zodiac } = options;
