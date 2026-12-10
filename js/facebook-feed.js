/* Facebook feed widget. Reads data/facebook.json (kept fresh by the GitHub Action). */
(() => {
  'use strict';
  const root = document.getElementById('fb-widget');
  if (!root) return;

  const SRC = root.dataset.src || 'data/facebook.json';
  const FALLBACK_URL = root.dataset.page || 'https://www.facebook.com/cruzconnect2026';
  const FALLBACK_AVATAR = root.dataset.avatar || 'img/LOGO.png';

  /* ---------- helpers ---------- */
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const icon = (cls) => { const i = el('i', cls); i.setAttribute('aria-hidden', 'true'); return i; };
  const safeUrl = (u) => (/^https?:\/\//i.test(u) ? u : '#');

  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'always' });
  function timeAgo(iso) {
    const s = (new Date(iso).getTime() - Date.now()) / 1000;
    if (Number.isNaN(s)) return '';
    const a = Math.abs(s);
    if (a < 60) return 'just now';
    if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
    if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
    if (a < 86400 * 7) return rtf.format(Math.round(s / 86400), 'day');
    return new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  const count = (n) => {
    n = Number(n) || 0;
    return n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'
         : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(n);
  };

  // text -> DOM, linking #hashtags and urls (never uses innerHTML)
  function renderText(target, text) {
    text.split(/(https?:\/\/[^\s]+|#[\p{L}\p{N}_]+)/gu).forEach((part) => {
      if (!part) return;
      if (/^https?:\/\//.test(part)) {
        const a = el('a', null, part.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40));
        a.href = safeUrl(part); a.target = '_blank'; a.rel = 'noopener noreferrer nofollow';
        target.append(a);
      } else if (part[0] === '#') {
        const a = el('a', null, part);
        a.href = 'https://www.facebook.com/hashtag/' + encodeURIComponent(part.slice(1));
        a.target = '_blank'; a.rel = 'noopener noreferrer';
        target.append(a);
      } else {
        target.append(document.createTextNode(part));
      }
    });
  }

  /* ---------- pieces ---------- */
  function buildProfile(page) {
    const wrap = el('div', 'fb-profile');
    const img = el('img', 'fb-avatar');
    img.src = page.avatar || FALLBACK_AVATAR; img.alt = ''; img.width = 72; img.height = 72;
    img.onerror = () => { img.onerror = null; img.src = FALLBACK_AVATAR; };

    const info = el('div', 'fb-profile-info');
    info.append(el('div', 'fb-profile-name', page.name || 'CruzConnect'));
    if (page.about) info.append(el('div', 'fb-profile-about', page.about));
    if (page.followers != null) info.append(el('div', 'fb-profile-stats', count(page.followers) + ' followers'));

    const follow = el('a', 'fb-follow');
    follow.href = safeUrl(page.url || FALLBACK_URL); follow.target = '_blank'; follow.rel = 'noopener noreferrer';
    follow.append(icon('fab fa-facebook-f'), document.createTextNode('Follow'));

    wrap.append(img, info, follow);
    return wrap;
  }

  function buildMedia(post) {
    const items = (post.media || []).slice(0, 4);
    if (!items.length) return null;
    const total = post.media.length;
    const wrap = el('div', `fb-media fb-media--${items.length}`);

    items.forEach((m, i) => {
      // a single playable video gets a real player
      if (m.type === 'video' && m.src && items.length === 1) {
        const tile = el('div', 'fb-tile');
        tile.style.aspectRatio = m.width && m.height ? `${m.width} / ${m.height}` : '16 / 9';
        const v = document.createElement('video');
        v.controls = true; v.preload = 'none'; v.playsInline = true;
        if (m.poster) v.poster = m.poster;
        v.src = m.src;
        tile.append(v); wrap.append(tile);
        return;
      }
      const tile = el('a', 'fb-tile');
      tile.href = safeUrl(post.url); tile.target = '_blank'; tile.rel = 'noopener noreferrer';
      tile.setAttribute('aria-label', m.type === 'video' ? 'Watch video on Facebook' : 'View photo on Facebook');
      const img = el('img');
      img.src = m.poster || m.src; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      tile.append(img);

      if (items.length === 1) {
        const r = m.width && m.height ? m.width / m.height : 4 / 3;
        tile.style.aspectRatio = String(Math.min(Math.max(r, 0.8), 1.78));
      }
      if (m.type === 'video') { const p = el('span', 'fb-play'); p.append(icon('fa-solid fa-play')); tile.append(p); }
      if (i === 3 && total > 4) { tile.classList.add('fb-tile--more'); tile.dataset.more = '+' + (total - 4); }
      wrap.append(tile);
    });
    return wrap;
  }

  function buildCard(post, page) {
    const card = el('article', 'fb-card');

    const head = el('div', 'fb-card-head');
    const av = el('img', 'fb-card-avatar');
    av.src = page.avatar || FALLBACK_AVATAR; av.alt = ''; av.width = 40; av.height = 40;
    av.onerror = () => { av.onerror = null; av.src = FALLBACK_AVATAR; };
    const who = el('div', 'fb-card-who');
    who.append(el('div', 'fb-card-name', page.name || 'CruzConnect'));
    const time = el('a', 'fb-card-time', timeAgo(post.created));
    time.href = safeUrl(post.url); time.target = '_blank'; time.rel = 'noopener noreferrer';
    time.title = new Date(post.created).toLocaleString('en-AU');
    who.append(time);
    const brand = el('a', 'fb-card-brand');
    brand.href = safeUrl(post.url); brand.target = '_blank'; brand.rel = 'noopener noreferrer';
    brand.setAttribute('aria-label', 'Open post on Facebook');
    brand.append(icon('fab fa-facebook-f'));
    head.append(av, who, brand);
    card.append(head);

    if (post.text) {
      const t = el('div', 'fb-text');
      renderText(t, post.text);
      card.append(t);
      if (post.text.length > 320) {
        t.classList.add('is-clamped');
        const more = el('button', 'fb-more', 'See more');
        more.type = 'button';
        more.addEventListener('click', () => {
          const open = t.classList.toggle('is-clamped');
          more.textContent = open ? 'See more' : 'See less';
        });
        card.append(more);
      }
    }

    const media = buildMedia(post);
    if (media) card.append(media);

    const stats = el('div', 'fb-stats');
    [['fa-solid fa-heart', post.reactions, 'reactions'],
     ['fa-regular fa-comment', post.comments, 'comments'],
     ['fa-solid fa-share-nodes', post.shares, 'shares']].forEach(([cls, n, label]) => {
      const s = el('span'); s.title = `${n} ${label}`;
      s.append(icon(cls), document.createTextNode(count(n)));
      stats.append(s);
    });
    card.append(stats);
    return card;
  }

  /* ---------- masonry ---------- */
  let cards = [], grid = null, cols = 0;
  const colsFor = (w) => (w >= 820 ? 3 : w >= 520 ? 2 : 1);

  function layout() {
    const n = colsFor(grid.clientWidth || root.clientWidth);
    cols = n;
    grid.replaceChildren();
    const columns = Array.from({ length: n }, () => grid.appendChild(el('div', 'fb-col')));
    // newest first, each card goes to the currently shortest column
    cards.forEach((card) => {
      const shortest = columns.reduce((a, b) => (b.offsetHeight < a.offsetHeight ? b : a));
      shortest.append(card);
    });
  }

  let timer;
  window.addEventListener('resize', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (grid && colsFor(grid.clientWidth || root.clientWidth) !== cols) layout();
    }, 150);
  });

  /* ---------- boot ---------- */
  function showEmpty(page) {
    const box = el('div', 'fb-empty');
    box.append(el('p', null, 'Our latest posts will appear here. In the meantime, follow us on Facebook.'));
    const a = el('a', 'btn btn-primary');
    a.href = safeUrl(page.url || FALLBACK_URL); a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.append(icon('fab fa-facebook-f'), document.createTextNode(' Visit our Facebook page'));
    box.append(a);
    root.append(box);
  }

  fetch(SRC, { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .catch(() => ({ page: {}, posts: [] }))
    .then((data) => {
      const page = data.page || {};
      root.replaceChildren(buildProfile(page));
      if (!data.posts || !data.posts.length) return showEmpty(page);

      grid = el('div', 'fb-grid');
      root.append(grid);
      cards = data.posts.map((p) => buildCard(p, page));
      layout();

      const foot = el('div', 'fb-foot');
      foot.append(el('span', null, data.updated ? 'Updated ' + timeAgo(data.updated) : ''));
      const more = el('a', null, 'See all posts on Facebook');
      more.href = safeUrl(page.url || FALLBACK_URL); more.target = '_blank'; more.rel = 'noopener noreferrer';
      foot.append(more);
      root.append(foot);
    });
})();
