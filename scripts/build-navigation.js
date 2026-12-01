// Use the storefront menu as the source for every customer page, including category links.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const storefront = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const menu = storefront.match(/<nav class="nav" id="nav">[\s\S]*?<\/nav>/)[0];
const innerMenu = menu.replace('href="#" class="nav-logo"', 'href="/" id="home" class="nav-logo"')
  .replace('href="#home"', 'href="/"').replace('href="#shop"', 'href="/#shop" id="shop"')
  .replaceAll('href="#shop/', 'href="/#shop/')
  .replace(/ aria-controls="cartPanel" onclick="toggleCart\(event\)"/, ' data-cart')
  .replace(' onclick="toggleNav()"', '');
const pages = ['about', 'dream', 'crystal-therapy', 'gift-cards', 'mystery-boxes', 'mystery-boxes/guide',
  ...fs.readdirSync(path.join(root, 'pieces')).map(slug => 'pieces/' + slug)];
for (const page of pages) {
  const file = path.join(root, page, 'index.html');
  let html = fs.readFileSync(file, 'utf8');
  html = html.replace(/<header>[\s\S]*?<\/header>|<nav class="nav" id="nav">[\s\S]*?<\/nav>/, () => innerMenu);
  if (!html.includes('/assets/site-menu.js')) html = html.replace('</body>', '<script src="/assets/site-menu.js"></script></body>');
  fs.writeFileSync(file, html);
}
for (const page of ['', 'testing', ...pages]) {
  const file = path.join(root, page, 'index.html');
  let html = fs.readFileSync(file, 'utf8').replace(/<link[^>]*href="https:\/\/fonts.googleapis.com[^>]*>/g, '');
  if (!html.includes('/assets/site-shell.css')) html = html.replace('</head>', '<link rel="stylesheet" href="/assets/site-shell.css"></head>');
  fs.writeFileSync(file, html);
}
