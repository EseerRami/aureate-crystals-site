// The catalog stores total units supplied. Checkout reports what is still available.
function watchAureateStock(mode, onChange) {
  let pending;
  let updated = 0;
  async function refresh() {
    if (pending || document.hidden || Date.now() - updated < 10000) return pending;
    pending = (async () => {
      let stock = null;
      try {
        const response = await fetch('/.netlify/functions/create-checkout?stock=1&mode=' + mode, { cache: 'no-store' });
        if (!response.ok) throw new Error('Stock unavailable');
        const body = await response.json();
        if (body.stock && typeof body.stock === 'object' && !Array.isArray(body.stock)) stock = body.stock;
      } catch {}
      updated = Date.now();
      pending = null;
      onChange(stock);
    })();
    return pending;
  }
  refresh();
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', refresh);
  window.setInterval(refresh, 60000);
  return refresh;
}

function availableAureateUnits(stock, id) {
  const value = stock?.[id];
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}
