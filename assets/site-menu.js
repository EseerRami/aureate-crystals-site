(() => {
  const header = document.getElementById('nav');
  const button = document.getElementById('navToggle');
  const links = document.getElementById('navLinks');
  function setOpen(open) {
    links.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    if (!open) header.querySelectorAll('details[open]').forEach(item => item.open = false);
  }
  button.addEventListener('click', () => setOpen(!links.classList.contains('open')));
  document.addEventListener('click', e => { if (!header.contains(e.target)) setOpen(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && links.classList.contains('open')) { setOpen(false); button.focus(); }
  });
  const test = new URLSearchParams(location.search).get('mode') === 'test';
  if (test) {
    for (const link of header.querySelectorAll('a[href^="/"]')) {
      const url = new URL(link.href);
      if (url.pathname === '/') url.pathname = '/testing/';
      else url.searchParams.set('mode', 'test');
      link.href = url.href;
    }
  }
  header.querySelector('[data-cart]').onclick = () => { location.href = (test ? '/testing/' : '/') + '#cart'; };
})();
