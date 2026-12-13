(() => {
  if (document.currentScript?.hasAttribute('data-footer-only')) return;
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

(() => {
  const existing = document.querySelector('body > footer, .shop-footer');
  const opener = document.getElementById('newsletter-open');
  const footer = document.createElement('footer');
  footer.className = 'aureate-footer';
  footer.innerHTML = `
    <div class="af-inner">
      <div class="af-brand"><img src="/assets/logo.png" alt="" width="48" height="48"><span>Aureate Crystals</span></div>
      <p class="af-tag">Energy Refined, Light Remembered</p>
      <nav aria-label="Footer" class="af-links">
        <div><h2>Shop</h2><a href="/#shop">All crystals</a><a href="/#shop/statement-pieces">Statement pieces</a><a href="/#shop/jewelry">Jewelry</a><a href="/#shop/home-decor">Home decor</a><a href="/#shop/accessories">Accessories</a></div>
        <div><h2>Explore</h2><a href="/crystal-therapy/">Crystal Therapy</a><a href="/mystery-boxes/">Build a mystery box</a><a href="/gift-cards/">Gift cards</a></div>
        <div><h2>Customer care</h2><a href="/about/">About Aureate</a><a href="mailto:aureatecrystals@gmail.com">Contact &amp; order help</a></div>
        <div><h2>Crystal Circle</h2><a data-circle-link href="/?newsletter=1">Join the newsletter</a><a href="https://www.instagram.com/aureate_crystals/">Instagram</a><a href="https://www.tiktok.com/@aureate_crystals">TikTok live sales</a></div>
      </nav>
    </div>`;
  if (opener) footer.querySelector('[data-circle-link]').replaceWith(opener);
  if (existing) existing.replaceWith(footer);
  else document.body.append(footer);
  const styles = document.createElement('link');
  styles.rel = 'stylesheet';
  styles.href = '/assets/shop-footer.css';
  document.head.append(styles);
})();