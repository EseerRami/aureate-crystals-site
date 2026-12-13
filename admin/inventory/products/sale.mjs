export const isSale = value => value === 'sale' || value.startsWith('sale/');

export function changeSale(categories, key, checked) {
  const values = new Set(categories);
  if (checked) {
    values.add('sale');
    values.add(key);
  } else if (key === 'sale') {
    return categories.filter(value => !isSale(value));
  } else {
    values.delete(key);
  }
  return [...values];
}

// Both editors read the latest selection so editing another collection never loses a sale tag.
export function saleFields(read, write) {
  const group = document.createElement('fieldset');
  group.className = 'sale-fields';
  const legend = document.createElement('legend');
  legend.textContent = 'Sale (optional)';
  const row = document.createElement('div');
  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.textContent = 'Imperfects also appear in Sale. Enter the selling price in the price field.';
  group.append(legend, row, hint);
  const inputs = new Map();
  function sync() {
    const categories = read();
    inputs.get('sale').checked = categories.some(isSale);
    inputs.get('sale/imperfects').checked = categories.includes('sale/imperfects');
  }
  for (const [key, label] of [['sale','On sale'], ['sale/imperfects','Imperfects']]) {
    const wrap = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = key;
    box.onchange = () => {
      write(changeSale(read(), key, box.checked));
      sync();
    };
    inputs.set(key, box);
    wrap.append(box, label);
    row.append(wrap);
  }
  sync();
  return group;
}
