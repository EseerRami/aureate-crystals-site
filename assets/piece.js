const image=document.getElementById('mainPhoto');
const buttons=document.querySelectorAll('[data-photo]');
for(const button of buttons) button.addEventListener('click',()=>{
  if (letter && !letter.value) {
    const matches = Array.from(letter.options).filter(option => (JSON.parse(option.dataset.views || '[]')).includes(button.dataset.photo));
    letter.value = matches.length === 1 && !matches[0].disabled ? matches[0].value : '';
    letter.dispatchEvent(new Event('change'));
  }
  image.src=button.dataset.photo;
  image.alt=document.querySelector('h1').textContent+', '+button.textContent;
  for(const other of buttons) other.setAttribute('aria-pressed',String(button===other));
});
const pieceOrder = document.getElementById('pieceOrder');
const testLink = new URLSearchParams(location.search).get('mode') === 'test';
const cartUrl = testLink ? '/testing/#cart' : '/#cart';
const pieceId = document.body.dataset.id;
const letter = document.getElementById('pieceLetter');
function openCartWithPiece(quantity) {
  sessionStorage.setItem('ac_add_piece', JSON.stringify({ id: pieceId, quantity, variantName: letter?.value || '' }));
  location.assign(cartUrl);
}
if (pieceOrder) {
  const quantity = document.getElementById('pieceQuantity');
  const orderLimit = pieceOrder.hasAttribute('data-unique') ? 1 : 99;
  let inventory = null;
  const mode = testLink || location.hostname.startsWith('deploy-preview-') ? 'test' : 'live';
  const viewCart = document.getElementById('pieceViewCart');
  viewCart.href = cartUrl;
  function updateAvailableQuantity() {
    const stock = availableAureateUnits(inventory, letter ? pieceId + ':' + letter.value : pieceId);
    let used = 0;
    try {
      const cart = JSON.parse(sessionStorage.getItem('ac_cart_' + mode));
      if (Array.isArray(cart)) {
        used = cart.reduce((sum, item) => sum + (item?.id === pieceId && (!letter || item.variantName === letter.value) && Number.isSafeInteger(item.qty) ? item.qty : 0), 0);
      }
    } catch {}
    const remaining = stock === null ? 0 : Math.max(0, Math.min(stock, orderLimit) - used);
    quantity.max = String(remaining);
    quantity.disabled = remaining === 0;
    if (remaining > 0 && quantity.valueAsNumber > remaining) quantity.value = String(remaining);
    document.getElementById('buy').disabled = remaining === 0;
    const status = letter && !letter.value ? 'Select the piece you want.' : stock === null ? 'Availability temporarily unavailable' : stock === 0 ? 'Sold out' : stock + ' available';
    document.getElementById('pieceAvailability').textContent = used > 0 ? status + ' · ' + used + ' in your cart' : status;
    viewCart.hidden = used === 0;
  }
  const heading = document.querySelector('main h2');
  const startingPrice = heading.textContent;
  if (letter) letter.onchange = () => {
    const selected = letter.selectedOptions[0];
    const views=JSON.parse(selected?.dataset.views || '[]');
    for(const button of buttons){button.hidden=!!letter.value && !views.includes(button.dataset.photo);button.style.display=button.hidden?'none':'';}
    heading.textContent = selected?.dataset.price ? '$'+selected.dataset.price : startingPrice;
    if (selected?.dataset.image) {
      image.src = selected.dataset.image;
      image.alt = document.querySelector('h1').textContent + ', piece ' + letter.value;
      for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.photo === selected.dataset.image));
    }
    updateAvailableQuantity();
  };
  watchAureateStock(mode, current => {
    inventory = current;
    if (letter) for (const option of Array.from(letter.options).slice(1)) {
      const amount = availableAureateUnits(inventory, pieceId + ':' + option.value);
      option.disabled = amount === null || amount === 0;
      option.textContent = 'Piece ' + option.value + ' — $' + option.dataset.price + (amount === 0 ? ' — Sold out' : '');
    }
    updateAvailableQuantity();
  });
  pieceOrder.addEventListener('submit', event => {
    event.preventDefault();
    if (!quantity.disabled && quantity.reportValidity()) openCartWithPiece(quantity.valueAsNumber);
  });
} else {
  document.getElementById('buy')?.addEventListener('click', () => openCartWithPiece(1));
}
