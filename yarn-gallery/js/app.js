(() => {
  'use strict';

  const EXT = /\.(jpe?g|png|gif|webp|avif|svg)$/i;
  const STORE_KEY = 'yarn-gallery-v1';
  const AUTOPLAY_MS = 3500;
  const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;

  const ICON = {
    heart: '<svg viewBox="0 0 24 24"><path d="M12 21.350l-1.450-1.320C5.400 15.360 2 12.280 2 8.500 2 5.420 4.420 3 7.500 3c1.740 0 3.410.810 4.500 2.090C13.090 3.810 14.760 3 16.500 3 19.580 3 22 5.420 22 8.500c0 3.780-3.400 6.860-8.550 11.540L12 21.350z"/></svg>',
    prev: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>',
  };

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

  const gallery = $('#gallery');
  const lightbox = $('#lightbox');

  let config = { title: '', subtitle: '', imgDir: 'img', repo: '', folder: '', branch: '' };
  let items = [];      // { id, name, src, raw, title, ratio, broken }
  let order = [];      // item ids in display order
  let filesKey = null; // detects changes of the image folder
  let favOnly = false;
  let current = 0;     // position in visible(), shared by swipe view and lightbox
  let autoplay = null;
  let lastRefresh = 0;

  /* ---------- browser storage: view, favourites, picture shapes, last file list ---------- */

  const store = {
    data: { view: 'grid', favs: [], ratios: {}, files: null, filesFor: '' },
    load() {
      try { Object.assign(this.data, JSON.parse(localStorage.getItem(STORE_KEY)) || {}); } catch { /* private mode */ }
    },
    save() {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        try { localStorage.setItem(STORE_KEY, JSON.stringify(this.data)); } catch { /* private mode */ }
      }, 200);
    },
  };

  /* ---------- finding the images ---------- */

  // owner/repo/folder of this site, read from the github.io address unless set in config.json
  function repoInfo() {
    const host = location.hostname;
    const onPages = host.endsWith('.github.io');
    if (!config.repo && !onPages) return null;
    const segs = location.pathname.split('/').filter(Boolean);
    if (segs.length && /\.\w+$/.test(segs.at(-1))) segs.pop();
    if (config.repo) {
      const [owner, repo] = config.repo.split('/');
      return { owner, repo, folder: config.folder || '' };
    }
    const owner = host.split('.')[0];
    if (!segs.length) return { owner, repo: host, folder: config.folder || '' };
    return { owner, repo: segs[0], folder: config.folder || segs.slice(1).join('/') };
  }

  // GitHub knows the folder content right after a commit, no build step needed
  async function listFromGitHub(info) {
    const dir = [info.folder, config.imgDir].filter(Boolean).join('/').split('/').map(encodeURIComponent).join('/');
    const url = `https://api.github.com/repos/${info.owner}/${info.repo}/contents/${dir}${config.branch ? `?ref=${encodeURIComponent(config.branch)}` : ''}`;
    try {
      const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
      const files = (await res.json())
        .filter((f) => f.type === 'file' && EXT.test(f.name))
        .map((f) => ({ name: f.name, raw: f.download_url }));
      store.data.files = files;
      store.data.filesFor = url;
      store.save();
      return files;
    } catch (err) {
      // offline or hourly limit reached: show what we saw last time
      if (store.data.filesFor === url && store.data.files) return store.data.files;
      throw err;
    }
  }

  // local test server (python3 -m http.server) answers a folder request with a link list
  async function listFromServer() {
    const res = await fetch(`${config.imgDir}/`);
    if (!res.ok) throw new Error(`Folder ${config.imgDir}/ not readable (${res.status})`);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    return $$('a', doc)
      .map((a) => {
        try { return decodeURIComponent(a.getAttribute('href') || ''); } catch { return ''; }
      })
      .filter((name) => EXT.test(name) && !name.includes('/'))
      .map((name) => ({ name }));
  }

  // "03-rainbow_scarf.jpg" -> "Rainbow Scarf"; camera names like IMG_1234 give no title
  function titleOf(name) {
    const base = name.replace(/\.[^.]+$/, '').replace(/^\d+[\s._-]*/, '').replace(/[\s._-]+/g, ' ').trim();
    if (!base || /^\d+$/.test(base) || /^(img|dsc|dscn|pxl|image|photo|pic|whatsapp|screenshot|copy)\b/i.test(base)) return '';
    return base.replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  }

  function setFiles(files) {
    files = [...files].sort((a, b) => byName(a.name, b.name));
    const key = files.map((f) => f.name).join('|');
    if (key === filesKey) return false;
    filesKey = key;
    items = files.map((f, id) => ({
      id,
      name: f.name,
      raw: f.raw || '',
      src: `${config.imgDir}/${encodeURIComponent(f.name)}`,
      title: titleOf(f.name) || `Creation #${id + 1}`,
      ratio: store.data.ratios[f.name] || 1.33,
      broken: false,
    }));
    order = items.map((item) => item.id);
    const names = new Set(files.map((f) => f.name));
    for (const name of Object.keys(store.data.ratios)) if (!names.has(name)) delete store.data.ratios[name];
    return true;
  }

  async function refresh() {
    lastRefresh = Date.now();
    const info = repoInfo();
    try {
      const files = info ? await listFromGitHub(info) : await listFromServer();
      if (setFiles(files)) {
        closeLightbox();
        render();
      }
    } catch (err) {
      console.error(err);
      if (!items.length) {
        gallery.className = 'gallery';
        gallery.innerHTML = `<p class="message">The pictures are hiding right now.<small>${esc(err.message)}. Try again in a little while.</small></p>`;
      }
    }
  }

  /* ---------- helpers shared by all views ---------- */

  const favs = () => store.data.favs;
  const isFav = (item) => favs().includes(item.name);
  const visible = () => order.map((id) => items[id]).filter((item) => !item.broken && (!favOnly || isFav(item)));

  const heartBtn = (item) => `<button class="heart${isFav(item) ? ' on' : ''}" data-fav="${item.id}" aria-label="Favourite" aria-pressed="${isFav(item)}">${ICON.heart}</button>`;

  function updateChrome() {
    const total = items.filter((item) => !item.broken).length;
    $('#count').textContent = total ? `🧶 ${total} ${total === 1 ? 'creation' : 'creations'}` : '';
    $('#fav-count').textContent = items.filter((item) => !item.broken && isFav(item)).length;
    $('#fav-filter').setAttribute('aria-pressed', favOnly);
    const views = $$('#views button');
    views.forEach((btn) => btn.classList.toggle('active', btn.dataset.view === store.data.view));
    $('#views').style.setProperty('--i', views.findIndex((btn) => btn.dataset.view === store.data.view));
  }

  function render() {
    stopAutoplay();
    const list = visible();
    current = clamp(current, 0, Math.max(list.length - 1, 0));
    updateChrome();
    gallery.className = `gallery ${store.data.view}`;
    if (!items.length) {
      gallery.className = 'gallery';
      gallery.innerHTML = `<p class="message">No pictures yet.<small>Add some to the <code>${esc(config.imgDir)}</code> folder.</small></p>`;
    } else if (!list.length) {
      gallery.className = 'gallery';
      gallery.innerHTML = '<p class="message">No favourites yet.<small>Tap the heart on a picture you love.</small></p>';
    } else if (store.data.view === 'swipe') {
      renderSwipe(list);
    } else {
      renderCards(list);
    }
  }

  // fresh layout with a soft cross-fade where the browser supports it
  function rerender(after) {
    const run = () => {
      render();
      after?.();
    };
    if (document.startViewTransition) document.startViewTransition(run);
    else run();
  }

  /* ---------- grid + list ---------- */

  function renderCards(list) {
    gallery.innerHTML = list.map((item, pos) => `
      <figure class="card" data-pos="${pos}" data-r="${item.id}" style="--r:${item.ratio};--d:${Math.min(pos, 14) * 55}ms">
        <div class="pic"><img src="${esc(item.src)}" alt="${esc(item.title)}" data-id="${item.id}" loading="lazy" decoding="async" draggable="false"></div>
        <figcaption>${esc(item.title)}</figcaption>
        ${heartBtn(item)}
      </figure>`).join('');
  }

  /* ---------- swipe (cover flow) ---------- */

  function renderSwipe(list) {
    gallery.innerHTML = `
      <div class="swipe-wrap">
        <div class="ambient"></div>
        <div class="stage no-anim">
          ${list.map((item, pos) => `<div class="slide" data-pos="${pos}" data-r="${item.id}" style="--r:${item.ratio}"><img alt="${esc(item.title)}" data-id="${item.id}" data-src="${esc(item.src)}" draggable="false"></div>`).join('')}
          <button class="round prev" aria-label="Previous">${ICON.prev}</button>
          <button class="round next" aria-label="Next">${ICON.next}</button>
        </div>
        <div class="swipe-caption"><h2></h2><span class="heart-slot"></span></div>
        <div class="swipe-controls">
          <button class="round play" aria-label="Slideshow">${ICON.play}</button>
          <span class="counter"></span>
        </div>
        <div class="strip">
          ${list.map((item, pos) => `<button class="thumb" data-pos="${pos}" aria-label="${esc(item.title)}"><img src="${esc(item.src)}" alt="" data-id="${item.id}" loading="lazy" decoding="async" draggable="false"></button>`).join('')}
        </div>
      </div>`;

    const stage = $('.stage');
    const step = () => Math.min(stage.clientWidth * 0.42, 470);
    let drag = null;

    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.round')) return;
      drag = { x: e.clientX, dx: 0 };
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener('pointermove', (e) => {
      if (!drag) return;
      drag.dx = e.clientX - drag.x;
      if (Math.abs(drag.dx) < 6) return;
      stopAutoplay();
      stage.classList.add('dragging');
      layoutSwipe(current - drag.dx / step());
    });
    const release = (e) => {
      if (!drag) return;
      const { dx } = drag;
      drag = null;
      stage.classList.remove('dragging');
      if (e.type === 'pointerup' && Math.abs(dx) < 6) {
        // a tap: centre picture opens big, side picture comes to the centre
        const slide = document.elementFromPoint(e.clientX, e.clientY)?.closest('.slide');
        if (!slide) return;
        const pos = Number(slide.dataset.pos);
        if (pos === current) openLightbox(pos);
        else goTo(pos);
        return;
      }
      // a small flick is enough to reach the neighbour
      goTo(Math.round(current - dx / step() - Math.sign(dx) * 0.3));
    };
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', release);

    $('.prev', stage).onclick = () => goTo(current - 1);
    $('.next', stage).onclick = () => goTo(current + 1);
    $('.play').onclick = () => (autoplay ? stopAutoplay() : startAutoplay());
    $('.strip').addEventListener('click', (e) => {
      const thumb = e.target.closest('.thumb');
      if (thumb) goTo(Number(thumb.dataset.pos));
    });

    syncSwipe();
    void stage.offsetWidth; // first layout without animation
    stage.classList.remove('no-anim');
  }

  const slideScale = (dist) => 1 - Math.min(dist, 3) * 0.16;

  // x of every nearby slide when `center` sits in the middle: each one tucks
  // behind its inner neighbour, whatever the widths of the two pictures are
  function slideXs(center, widths) {
    const xs = { [center]: 0 };
    for (const dir of [1, -1]) {
      let x = 0;
      for (let k = 1; k <= 4; k++) {
        const i = center + dir * k;
        if (i < 0 || i >= widths.length) break;
        const w = widths[i] * slideScale(k);
        const inner = widths[i - dir] * slideScale(k - 1);
        x += dir * (inner / 2 + w * 0.08);
        xs[i] = x;
      }
    }
    return xs;
  }

  function layoutSwipe(pos = current) {
    const stage = $('.stage');
    if (!stage) return;
    const slides = $$('.slide', stage);
    const widths = slides.map((el) => el.offsetWidth);
    const last = slides.length - 1;
    const from = clamp(Math.floor(pos), 0, last);
    const to = clamp(Math.ceil(pos), 0, last);
    const xsFrom = slideXs(from, widths);
    const xsTo = to === from ? xsFrom : slideXs(to, widths);
    const t = clamp(pos, 0, last) - from;
    // dragged past the first or last picture: everything follows a little
    const over = (clamp(pos, 0, last) - pos) * stage.clientWidth * 0.3;
    slides.forEach((el, i) => {
      const off = i - pos;
      const dist = Math.abs(off);
      const img = el.firstElementChild;
      if (dist <= 3 && !img.getAttribute('src')) img.src = img.dataset.src;
      const a = xsFrom[i] ?? xsTo[i] ?? Math.sign(off) * stage.clientWidth;
      const b = xsTo[i] ?? a;
      const x = a + (b - a) * t + over;
      el.style.transform = `translate(-50%, -50%) translateX(${x}px) rotateY(${clamp(off, -1, 1) * -34}deg) scale(${slideScale(dist)})`;
      el.style.zIndex = 100 - Math.round(dist * 10);
      el.style.opacity = dist > 2.5 ? 0 : 1;
      el.style.setProperty('--fade', Math.min(dist * 0.3, 0.75));
      el.style.visibility = dist > 3.5 ? 'hidden' : 'visible';
      el.classList.toggle('active', i === Math.round(pos));
    });
  }

  // caption, counter, thumbnails and glow follow the current picture
  function syncSwipe() {
    const stage = $('.stage');
    if (!stage) return;
    const list = visible();
    const item = list[current];
    if (!item) return;
    layoutSwipe();
    $('.swipe-caption h2').textContent = item.title;
    $('.heart-slot').innerHTML = heartBtn(item);
    $('.counter').textContent = `${current + 1} / ${list.length}`;
    $('.ambient').style.backgroundImage = `url("${item.src}")`;
    $('.prev', stage).disabled = current === 0;
    $('.next', stage).disabled = current === list.length - 1;
    const strip = $('.strip');
    $$('.thumb', strip).forEach((thumb, i) => thumb.classList.toggle('active', i === current));
    const active = strip.children[current];
    strip.scrollTo({ left: active.offsetLeft - strip.clientWidth / 2 + active.offsetWidth / 2, behavior: 'smooth' });
  }

  function goTo(pos) {
    current = clamp(pos, 0, visible().length - 1);
    syncSwipe();
  }

  function startAutoplay() {
    const btn = $('.play');
    if (!btn || visible().length < 2) return;
    btn.classList.add('on');
    btn.innerHTML = ICON.pause;
    autoplay = setInterval(() => goTo((current + 1) % visible().length), AUTOPLAY_MS);
  }

  function stopAutoplay() {
    clearInterval(autoplay);
    autoplay = null;
    const btn = $('.play');
    if (!btn) return;
    btn.classList.remove('on');
    btn.innerHTML = ICON.play;
  }

  /* ---------- lightbox ---------- */

  function showInLightbox() {
    const list = visible();
    const item = list[current];
    if (!item) return closeLightbox();
    const img = $('#lb-img');
    img.dataset.id = item.id;
    img.src = item.src;
    img.alt = item.title;
    img.classList.remove('swap');
    void img.offsetWidth; // restart animation
    img.classList.add('swap');
    $('#lb-title').textContent = item.title;
    $('#lb-count').textContent = `${current + 1} / ${list.length}`;
  }

  function openLightbox(pos) {
    stopAutoplay();
    current = pos;
    lightbox.hidden = false;
    document.body.style.overflow = 'hidden';
    showInLightbox();
  }

  function closeLightbox() {
    if (lightbox.hidden) return;
    lightbox.hidden = true;
    document.body.style.overflow = '';
    syncSwipe();
  }

  function stepLightbox(by) {
    const n = visible().length;
    current = (current + by + n) % n;
    showInLightbox();
  }

  let touchX = null;
  lightbox.addEventListener('pointerdown', (e) => { touchX = e.clientX; });
  lightbox.addEventListener('pointerup', (e) => {
    const dx = touchX === null ? 0 : e.clientX - touchX;
    touchX = null;
    if (Math.abs(dx) > 50) return stepLightbox(dx < 0 ? 1 : -1);
    if (e.target.closest('.lb-prev')) stepLightbox(-1);
    else if (e.target.closest('.lb-next')) stepLightbox(1);
    else if (!e.target.closest('img')) closeLightbox(); // backdrop or close button
  });

  /* ---------- events ---------- */

  // picture finished loading: remember its shape so every layout can adapt to it
  document.addEventListener('load', (e) => {
    const img = e.target;
    if (img.tagName !== 'IMG' || !img.dataset.id) return;
    img.classList.add('loaded');
    const item = items[img.dataset.id];
    if (!item || !img.naturalWidth) return;
    const ratio = Math.round((img.naturalWidth / img.naturalHeight) * 1000) / 1000;
    if (ratio === item.ratio) return;
    item.ratio = ratio;
    store.data.ratios[item.name] = ratio;
    store.save();
    $$(`[data-r="${item.id}"]`).forEach((el) => el.style.setProperty('--r', ratio));
  }, true);

  // picture missing on the site (fresh commit, site not rebuilt yet): take it straight from the repo
  let rerenderTimer;
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (img.tagName !== 'IMG' || !img.dataset.id) return;
    const item = items[img.dataset.id];
    if (!item) return;
    if (item.raw && item.src !== item.raw) {
      item.src = item.raw;
      $$(`img[data-id="${item.id}"]`).forEach((el) => {
        if (el.dataset.src) el.dataset.src = item.raw;
        if (el.getAttribute('src')) el.src = item.raw;
      });
      return;
    }
    if (img.getAttribute('src') !== item.src) return; // stale event from before the fallback
    item.broken = true;
    clearTimeout(rerenderTimer);
    rerenderTimer = setTimeout(render, 100);
  }, true);

  gallery.addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (card && !e.target.closest('.heart')) openLightbox(Number(card.dataset.pos));
  });

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-fav]');
    if (!btn) return;
    const item = items[btn.dataset.fav];
    if (isFav(item)) store.data.favs = favs().filter((name) => name !== item.name);
    else favs().push(item.name);
    store.save();
    if (favOnly) return render();
    $$(`[data-fav="${item.id}"]`).forEach((el) => {
      el.classList.toggle('on', isFav(item));
      el.setAttribute('aria-pressed', isFav(item));
    });
    updateChrome();
  });

  $('#views').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn.dataset.view === store.data.view) return;
    store.data.view = btn.dataset.view;
    store.save();
    rerender(scrollToGallery);
  });

  $('#fav-filter').onclick = () => {
    favOnly = !favOnly;
    current = 0;
    rerender(scrollToGallery);
  };

  $('#shuffle').onclick = () => {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    current = 0;
    rerender(scrollToGallery);
  };

  // new layout starts at its top; swipe view always gets the whole stage in sight
  function scrollToGallery() {
    const top = gallery.getBoundingClientRect().top + scrollY - $('.toolbar').offsetHeight - 36;
    if (store.data.view === 'swipe' || scrollY > top) scrollTo({ top });
  }

  document.addEventListener('keydown', (e) => {
    if (!lightbox.hidden) {
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') stepLightbox(-1);
      else if (e.key === 'ArrowRight') stepLightbox(1);
    } else if (store.data.view === 'swipe' && $('.stage')) {
      if (e.key === 'ArrowLeft') goTo(current - 1);
      else if (e.key === 'ArrowRight') goTo(current + 1);
    }
  });

  window.addEventListener('resize', () => layoutSwipe());

  // back on the tab: look for new pictures
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - lastRefresh > 60000) refresh();
  });

  async function init() {
    store.load();
    if (!['grid', 'list', 'swipe'].includes(store.data.view)) store.data.view = 'grid';
    try {
      const res = await fetch('config.json', { cache: 'no-cache' });
      if (res.ok) Object.assign(config, await res.json());
    } catch { /* defaults are fine */ }
    config.imgDir = (config.imgDir || 'img').replace(/^\/+|\/+$/g, '');
    if (config.title) {
      document.title = config.title;
      $('#title').textContent = config.title;
    }
    $('#subtitle').textContent = config.subtitle || '';
    updateChrome();
    refresh();
  }

  init();
})();
