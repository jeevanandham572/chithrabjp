(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const rawPosts = [...(window.POSTS_DATA || [])];
  const sortKey = p => `${p.date} ${p.time || ''}`;
  const escape = s =>
    String(s || '').replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));

  const formatDate = s =>
    new Date(`${s}T12:00:00`).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });

  const imagePath = name => `images/${encodeURIComponent(name)}`;
  const formatCaption = text => escape(text).replace(/\s*\|\s*/g, '\n\n');

  const years = [...new Set(rawPosts.map(p => p.date.slice(0, 4)))].sort().reverse();

  let year = 'all';
  let query = '';
  let sortDesc = true;
  let viewMode = 'list';
  let matches = [];
  let shown = 0;
  let viewerImages = [];
  let viewerIndex = 0;
  let resizeObservers = [];

  // Populate summary stats
  $('#post-count').textContent = rawPosts.length.toLocaleString();
  $('#photo-count').textContent = rawPosts
    .reduce((sum, p) => sum + (p.images ? p.images.length : 0), 0)
    .toLocaleString();
  $('#year-span').textContent = years.length ? `${years.at(-1)}–${years[0]}` : '—';

  // Populate year filter pills
  $('#year-filters').innerHTML = ['all', ...years]
    .map(
      y =>
        `<button type="button" data-year="${y}" aria-pressed="${y === 'all'}">${
          y === 'all' ? 'All years' : y
        }</button>`
    )
    .join('');

  // Mobile navigation drawer
  const menuToggle = $('#menu-toggle');
  const mobileNav = $('#mobile-nav');

  function setMenuOpen(open) {
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
    mobileNav.hidden = !open;
    document.body.classList.toggle('menu-open', open);
  }

  menuToggle.addEventListener('click', () => {
    const isOpen = menuToggle.getAttribute('aria-expanded') === 'true';
    setMenuOpen(!isOpen);
  });

  mobileNav.addEventListener('click', e => {
    if (e.target.closest('a')) setMenuOpen(false);
  });

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true') {
      setMenuOpen(false);
      menuToggle.focus();
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 720 && menuToggle.getAttribute('aria-expanded') === 'true') {
      setMenuOpen(false);
    }
  });

  // Card renderer
  function card(p) {
    const imgs = p.images || [];
    const enCaption = formatCaption(p.caption) || 'A moment from the activity archive.';
    const hasTamil = Boolean(p.caption_tamil && p.caption_tamil.trim());
    const isLong = (p.caption || '').length > 260;
    const formattedDate = formatDate(p.date);

    return `
      <article class="post" id="post-${p.post_number}" data-post="${p.post_number}">
        <div class="carousel" role="region" aria-roledescription="carousel" aria-label="Photographs from ${formattedDate}">
          <div class="carousel-track" tabindex="0" aria-label="Swipe or use arrow keys to browse photographs">
            ${imgs
              .map(
                (img, i) => `
                  <button
                    type="button"
                    class="slide"
                    data-photo="${i}"
                    data-post="${p.post_number}"
                    aria-label="Open photograph ${i + 1} of ${imgs.length}"
                  >
                    <img
                      src="${imagePath(img)}"
                      alt="Activity on ${formattedDate}, photograph ${i + 1}"
                      loading="lazy"
                      decoding="async"
                      width="800"
                      height="600"
                    >
                  </button>`
              )
              .join('')}
          </div>
          <div class="carousel-controls">
            <span class="slide-count" aria-live="polite">${imgs.length ? 1 : 0} / ${imgs.length}</span>
            <span class="open-hint">CLICK PHOTO TO ENLARGE ↗</span>
            <div class="carousel-nav">
              <button type="button" data-step="-1" aria-label="Previous photograph" disabled>‹</button>
              <button type="button" data-step="1" aria-label="Next photograph" ${imgs.length < 2 ? 'disabled' : ''}>›</button>
            </div>
          </div>
        </div>

        <div class="post-copy">
          <div class="post-meta">
            <span>ACTIVITY ${String(p.post_number).padStart(3, '0')} · ${imgs.length} ${imgs.length === 1 ? 'PHOTO' : 'PHOTOS'}</span>
            ${
              hasTamil
                ? `<button type="button" class="lang-toggle" data-lang="en" aria-label="Switch caption to Tamil">தமிழ்</button>`
                : ''
            }
          </div>

          <h3>${formattedDate}</h3>

          <p class="caption${isLong ? ' is-clamped' : ''}">${enCaption}</p>

          ${
            isLong
              ? `<button type="button" class="expand-btn" aria-expanded="false">Read full activity</button>`
              : ''
          }

          ${
            p.source_url
              ? `<div class="post-footer-links">
                   <a class="text-link post-source" href="${escape(p.source_url)}" target="_blank" rel="noopener noreferrer">
                     View original post <span aria-hidden="true">↗</span>
                   </a>
                 </div>`
              : ''
          }
        </div>
      </article>`;
  }

  function initCarousels() {
    $$('.carousel-track:not([data-ready])').forEach(track => {
      track.dataset.ready = 'true';
      const controls = track.nextElementSibling;
      const update = () => {
        const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
        const total = track.children.length;
        controls.querySelector('.slide-count').textContent = `${total ? i + 1 : 0} / ${total}`;
        controls.querySelector('[data-step="-1"]').disabled = i <= 0;
        controls.querySelector('[data-step="1"]').disabled = i >= total - 1;
      };

      track.addEventListener('scroll', update, { passive: true });
      controls.addEventListener('click', e => {
        const btn = e.target.closest('[data-step]');
        if (!btn) return;
        track.scrollBy({
          left: Number(btn.dataset.step) * track.clientWidth,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
        });
      });

      track.addEventListener('keydown', e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          track.scrollBy({ left: (e.key === 'ArrowRight' ? 1 : -1) * track.clientWidth });
        }
      });

      const observer = new ResizeObserver(update);
      observer.observe(track);
      resizeObservers.push(observer);
    });
  }

  function append() {
    const batch = matches.slice(shown, shown + 12);
    $('#posts').insertAdjacentHTML('beforeend', batch.map(card).join(''));
    shown += batch.length;

    $('#results').textContent = `Showing ${shown} of ${matches.length} ${
      matches.length === 1 ? 'activity' : 'activities'
    }${year === 'all' ? '' : ` in ${year}`}${query ? ' matching your search' : ''}`;

    const remaining = matches.length - shown;
    const loadBtn = $('#load-more');
    loadBtn.hidden = remaining <= 0;
    if (remaining > 0) {
      loadBtn.textContent = `Show more activities (${remaining} remaining) ↓`;
    }

    initCarousels();
  }

  function filter() {
    resizeObservers.forEach(o => o.disconnect());
    resizeObservers = [];

    matches = rawPosts
      .filter(p => {
        const yearOk = year === 'all' || p.date.startsWith(year);
        if (!yearOk) return false;
        if (!query) return true;
        const haystack = `${p.caption || ''} ${p.caption_tamil || ''} ${p.date}`.toLowerCase();
        return haystack.includes(query);
      })
      .sort((a, b) => (sortDesc ? sortKey(b).localeCompare(sortKey(a)) : sortKey(a).localeCompare(sortKey(b))));

    shown = 0;
    $('#posts').replaceChildren();

    if (!matches.length) {
      $('#results').textContent = '0 activities found';
      $('#load-more').hidden = true;
      $('#posts').innerHTML = `
        <div class="empty">
          <h3>No activities found</h3>
          <p>Try selecting another year or clearing your search filter.</p>
          <button type="button" class="button" id="reset-search">Clear all filters</button>
        </div>`;
      return;
    }

    append();
  }

  // Year filter clicks
  $('#year-filters').addEventListener('click', e => {
    const btn = e.target.closest('[data-year]');
    if (!btn) return;
    year = btn.dataset.year;
    $$('[data-year]').forEach(el => el.setAttribute('aria-pressed', String(el === btn)));
    filter();
  });

  // Search input & clear button
  const searchInput = $('#search');
  const clearSearchBtn = $('#clear-search');
  let searchTimer;

  function syncSearchClear() {
    clearSearchBtn.hidden = searchInput.value.length === 0;
  }

  searchInput.addEventListener('input', e => {
    query = e.target.value.trim().toLowerCase();
    syncSearchClear();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(filter, 180);
  });

  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    query = '';
    syncSearchClear();
    filter();
    searchInput.focus();
  });

  // Sort toggle
  const sortToggle = $('#sort-toggle');
  sortToggle.addEventListener('click', () => {
    sortDesc = !sortDesc;
    sortToggle.setAttribute('aria-pressed', String(!sortDesc));
    $('#sort-label').textContent = sortDesc ? 'Newest first' : 'Oldest first';
    filter();
  });

  // View mode toggle (List / Grid)
  $$('.view-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextView = btn.dataset.view;
      if (nextView === viewMode) return;
      viewMode = nextView;
      $$('.view-btn').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      const postsEl = $('#posts');
      postsEl.classList.toggle('posts-list', viewMode === 'list');
      postsEl.classList.toggle('posts-grid', viewMode === 'grid');
    });
  });

  // Load more
  $('#load-more').addEventListener('click', () => {
    const previous = shown;
    append();
    const first = $('#posts').children[previous];
    if (first) {
      first.tabIndex = -1;
      first.focus({ preventScroll: true });
    }
  });

  // Posts container delegation (reset search, expand caption, language toggle, open lightbox)
  const viewer = $('#viewer');

  function updateViewer() {
    $('#viewer-image').src = imagePath(viewerImages[viewerIndex]);
    $('#viewer-image').alt = `Photograph ${viewerIndex + 1} of ${viewerImages.length}`;
    $('#viewer-count').textContent = `${viewerIndex + 1} / ${viewerImages.length}`;
    $('#viewer-prev').disabled = viewerIndex === 0;
    $('#viewer-next').disabled = viewerIndex === viewerImages.length - 1;
  }

  $('#posts').addEventListener('click', e => {
    if (e.target.closest('#reset-search')) {
      year = 'all';
      query = '';
      searchInput.value = '';
      syncSearchClear();
      $$('[data-year]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.year === 'all')));
      filter();
      return;
    }

    const expandBtn = e.target.closest('.expand-btn');
    if (expandBtn) {
      const copy = expandBtn.closest('.post-copy');
      const captionEl = $('.caption', copy);
      const isExpanded = expandBtn.getAttribute('aria-expanded') === 'true';
      captionEl.classList.toggle('is-clamped', isExpanded);
      expandBtn.setAttribute('aria-expanded', String(!isExpanded));
      expandBtn.textContent = isExpanded ? 'Read full activity' : 'Show less';
      return;
    }

    const langBtn = e.target.closest('.lang-toggle');
    if (langBtn) {
      const article = langBtn.closest('.post');
      const post = rawPosts.find(p => String(p.post_number) === article.dataset.post);
      if (!post) return;
      const captionEl = $('.caption', article);
      const nextLang = langBtn.dataset.lang === 'en' ? 'ta' : 'en';
      langBtn.dataset.lang = nextLang;
      langBtn.textContent = nextLang === 'ta' ? 'English' : 'தமிழ்';
      langBtn.setAttribute('aria-label', nextLang === 'ta' ? 'Switch caption to English' : 'Switch caption to Tamil');
      captionEl.innerHTML = nextLang === 'ta' ? formatCaption(post.caption_tamil) : formatCaption(post.caption);
      return;
    }

    const slideBtn = e.target.closest('[data-photo]');
    if (!slideBtn) return;

    const post = rawPosts.find(p => String(p.post_number) === slideBtn.dataset.post);
    if (!post) return;

    viewerImages = post.images;
    viewerIndex = Number(slideBtn.dataset.photo);
    $('#viewer-title').textContent = `Activity ${String(post.post_number).padStart(3, '0')}`;
    $('#viewer-subtitle').textContent = formatDate(post.date);
    updateViewer();
    viewer.showModal();
    document.body.classList.add('viewer-open');
  });

  // Lightbox controls
  $('#close-viewer').addEventListener('click', () => viewer.close());
  viewer.addEventListener('close', () => document.body.classList.remove('viewer-open'));
  viewer.addEventListener('click', e => {
    if (e.target === viewer || e.target.classList.contains('viewer-img-wrap')) {
      viewer.close();
    }
  });

  function moveViewer(step) {
    viewerIndex = Math.max(0, Math.min(viewerImages.length - 1, viewerIndex + step));
    updateViewer();
  }

  $('#viewer-prev').addEventListener('click', () => moveViewer(-1));
  $('#viewer-next').addEventListener('click', () => moveViewer(1));

  viewer.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      moveViewer(e.key === 'ArrowRight' ? 1 : -1);
    }
  });

  let touchX = 0;
  $('#viewer-image').addEventListener(
    'touchstart',
    e => {
      touchX = e.changedTouches[0].clientX;
    },
    { passive: true }
  );

  $('#viewer-image').addEventListener(
    'touchend',
    e => {
      const dx = e.changedTouches[0].clientX - touchX;
      if (Math.abs(dx) > 48) moveViewer(dx < 0 ? 1 : -1);
    },
    { passive: true }
  );

  // Back to top button
  const backToTop = $('#back-to-top');
  window.addEventListener(
    'scroll',
    () => {
      backToTop.hidden = window.scrollY < 500;
    },
    { passive: true }
  );

  backToTop.addEventListener('click', () => {
    window.scrollTo({
      top: 0,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    });
  });

  filter();
})();
