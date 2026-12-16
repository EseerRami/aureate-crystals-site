// The storefront overlay and individual piece pages share this viewer.
(() => {
  const main = document.querySelector('#mainPhoto, #pdpMainImg');
  if (!main || !window.HTMLDialogElement) return;
  const launch = document.createElement('button');
  launch.type = 'button';
  launch.className = 'photo-launch';
  launch.setAttribute('aria-label', 'Enlarge product photo');
  launch.setAttribute('aria-haspopup', 'dialog');
  main.before(launch);
  launch.append(main);
  launch.insertAdjacentHTML('beforeend', '<span aria-hidden="true"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M6 10h8M10 6v8"/></svg>Zoom</span>');

  const dialog = document.createElement('dialog');
  dialog.className = 'photo-viewer';
  dialog.setAttribute('aria-label', 'Product photo viewer');
  dialog.innerHTML = `
    <div class="photo-bar">
      <span class="photo-count" aria-live="polite"></span>
      <button type="button" aria-label="Close photo viewer" autofocus>×</button>
    </div>
    <div class="photo-stage"><img draggable="false" alt=""><span hidden>Photo unavailable</span></div>
    <div class="photo-bar">
      <button type="button" aria-label="Previous photo">‹</button>
      <div class="photo-controls">
        <button type="button" aria-label="Zoom out">−</button>
        <button type="button" aria-label="Reset zoom">100%</button>
        <button type="button" aria-label="Zoom in">+</button>
      </div>
      <button type="button" aria-label="Next photo">›</button>
    </div>`;
  document.body.append(dialog);
  const [close, prev, minus, reset, plus, next] = dialog.querySelectorAll('button');
  const stage = dialog.querySelector('.photo-stage');
  const photo = stage.querySelector('img');
  const error = stage.querySelector('span');
  const count = dialog.querySelector('.photo-count');
  let sources = [], index = 0, scale = 1, x = 0, y = 0;
  const pointers = new Map();
  let start, lastTap;
  const clamp = (n, max) => Math.min(max, Math.max(-max, n));
  function draw() {
    const w = stage.clientWidth, h = stage.clientHeight;
    const fit = photo.naturalWidth ? Math.min(w / photo.naturalWidth, h / photo.naturalHeight) : 0;
    x = clamp(x, Math.max(0, (photo.naturalWidth * fit * scale - w) / 2));
    y = clamp(y, Math.max(0, (photo.naturalHeight * fit * scale - h) / 2));
    photo.style.transform = 'translate('+x+'px,'+y+'px) scale('+scale+')';
    reset.textContent = Math.round(scale * 100) + '%';
    minus.disabled = scale <= 1;
    plus.disabled = scale >= 6;
    stage.style.cursor = scale > 1 ? 'grab' : 'zoom-in';
  }
  // Preserve the point under the fingers as their center and distance change.
  function zoom(to, from = {x:0,y:0}, center = from) {
    const old = scale;
    scale = Math.max(1, Math.min(6, to));
    x = center.x - (from.x - x) * scale / old;
    y = center.y - (from.y - y) * scale / old;
    draw();
  }
  function show(i) {
    index = (i + sources.length) % sources.length;
    pointers.clear();
    start = lastTap = null;
    scale = 1; x = y = 0;
    error.hidden = true;
    photo.style.visibility = 'hidden';
    photo.src = sources[index];
    count.textContent = 'Photo ' + (index + 1) + ' of ' + sources.length;
    photo.alt = (document.querySelector('.piece-layout h1, #pdpName')?.textContent || main.alt) + ', ' + count.textContent;
    prev.hidden = next.hidden = sources.length < 2;
    draw();
  }
  photo.onload = () => { photo.style.visibility = 'visible'; draw(); };
  photo.onerror = () => { error.hidden = false; };
  launch.onclick = () => {
    if (!main.getAttribute('src')) return;
    // Respect the selected letter without firing thumbnail or cart events.
    const views = [...document.querySelectorAll('.gallery [data-photo], #pdpThumbs [data-src]')]
      .filter(b => !b.hidden).map(b => new URL(b.dataset.photo || b.dataset.src, document.baseURI).href);
    sources = [...new Set(views)];
    if (!sources.includes(main.src)) sources.unshift(main.src);
    dialog.showModal();
    document.documentElement.classList.add('viewing-photo');
    show(sources.indexOf(main.src));
  };
  dialog.onclose = () => {
    document.documentElement.classList.remove('viewing-photo');
    pointers.clear();
    launch.focus({preventScroll:true});
  };
  close.onclick = () => dialog.close();
  prev.onclick = () => show(index - 1);
  next.onclick = () => show(index + 1);
  minus.onclick = () => zoom(scale - 1);
  plus.onclick = () => zoom(scale + 1);
  reset.onclick = () => zoom(1);
  dialog.onkeydown = e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const action = {ArrowLeft:prev, ArrowRight:next, '+':plus, '=':plus, '-':minus, '0':reset}[e.key];
    if (action) { e.preventDefault(); action.click(); }
  };
  new ResizeObserver(draw).observe(stage);
  function point(e) {
    const box = stage.getBoundingClientRect();
    return {x:e.clientX-box.left-box.width/2, y:e.clientY-box.top-box.height/2};
  }
  const distance = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);
  const middle = (a,b) => ({x:(a.x+b.x)/2, y:(a.y+b.y)/2});
  stage.onpointerdown = e => {
    if (e.button !== 0 || pointers.size >= 2) return;
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, point(e));
    start = pointers.size === 1 ? point(e) : null;
    if (!start) lastTap = null;
  };
  stage.onpointermove = e => {
    if (!pointers.has(e.pointerId)) return;
    const [a,b] = pointers.values();
    pointers.set(e.pointerId, point(e));
    const [c,d] = pointers.values();
    if (b) zoom(scale * distance(c,d) / Math.max(1,distance(a,b)), middle(a,b), middle(c,d));
    else if (scale > 1) zoom(scale,a,c);
  };
  stage.onpointerup = e => {
    if (!pointers.delete(e.pointerId) || !start) return;
    const end = point(e), dx = end.x-start.x, dy = end.y-start.y;
    start = null;
    if (scale === 1 && Math.abs(dx) > Math.max(45, Math.abs(dy)*1.4)) {
      show(index + (dx < 0 ? 1 : -1));
    } else if (Math.hypot(dx,dy) < 9) {
      if (e.pointerType === 'mouse' || (lastTap && e.timeStamp-lastTap.time < 320 && distance(end,lastTap)<35)) {
        zoom(scale > 1 ? 1 : 2.5,end);
        lastTap = null;
      } else lastTap = {...end,time:e.timeStamp};
    }
  };
  stage.onpointercancel = e => { pointers.delete(e.pointerId); start = lastTap = null; };
  stage.addEventListener('wheel', e => {
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    zoom(scale*Math.exp(-e.deltaY*0.002), point(e));
  }, {passive:false});
})();

