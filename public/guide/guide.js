/* YACquest Admin Guide: search, area filters, problem cards, scroll-spy, Sections menu, theme. Vanilla JS. */
(function () {
  'use strict';
  var doc = document;
  var root = doc.documentElement;
  root.classList.add('js');

  var AREAS = {
    emails: { label: 'Emails', emoji: '✉️' },
    events: { label: 'Events', emoji: '📅' },
    points: { label: 'Points', emoji: '🪙' },
    wardrobe: { label: 'Wardrobe', emoji: '👕' },
    accounts: { label: 'Accounts & roles', emoji: '🔑' },
    prizes: { label: 'Prizes', emoji: '🎁' },
    technical: { label: 'Technical', emoji: '🛠️' },
  };

  function $(sel, el) {
    return (el || doc).querySelector(sel);
  }
  function $$(sel, el) {
    return Array.prototype.slice.call((el || doc).querySelectorAll(sel));
  }
  function store(key, val) {
    try {
      if (val === undefined) return localStorage.getItem(key);
      if (val === null) localStorage.removeItem(key);
      else localStorage.setItem(key, val);
    } catch (e) {
      /* storage blocked: fine */
    }
    return null;
  }

  /* ───────── Header height → CSS var (sticky offsets) ───────── */
  var topbar = $('.topbar');
  function setHdr() {
    if (topbar) root.style.setProperty('--hdr', topbar.offsetHeight + 'px');
  }
  setHdr();
  window.addEventListener('resize', setHdr);

  /* ───────── Theme ───────── */
  var themeBtn = $('#theme-btn');
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function effectiveDark() {
    var t = root.getAttribute('data-theme');
    if (t === 'dark') return true;
    if (t === 'light') return false;
    return !!(mq && mq.matches);
  }
  function syncTheme() {
    root.classList.toggle('dark-auto', !!(mq && mq.matches));
    var dark = effectiveDark();
    if (themeBtn) {
      themeBtn.setAttribute('aria-pressed', dark ? 'true' : 'false');
      themeBtn.setAttribute('title', dark ? 'Switch to light mode' : 'Switch to dark mode');
    }
  }
  if (mq && mq.addEventListener) mq.addEventListener('change', syncTheme);
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var next = effectiveDark() ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      store('yacquest-guide-theme', next);
      syncTheme();
    });
  }
  syncTheme();

  /* ───────── Sections menu (phones) ───────── */
  var toc = $('#toc');
  var menuBtn = $('#menu-btn');
  var wide = window.matchMedia ? window.matchMedia('(min-width: 960px)') : null;
  function setMenu(open, focusBtn) {
    if (!toc || !menuBtn) return;
    toc.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      var first = $('a', toc);
      if (first) first.focus();
    } else if (focusBtn) {
      menuBtn.focus();
    }
  }
  if (menuBtn) {
    menuBtn.addEventListener('click', function () {
      setMenu(menuBtn.getAttribute('aria-expanded') !== 'true');
    });
  }
  if (toc) {
    toc.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('a') && !(wide && wide.matches)) setMenu(false);
    });
  }
  doc.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && menuBtn && menuBtn.getAttribute('aria-expanded') === 'true') setMenu(false, true);
  });
  doc.addEventListener('click', function (e) {
    if (!toc || !menuBtn || menuBtn.getAttribute('aria-expanded') !== 'true') return;
    if (!toc.contains(e.target) && !menuBtn.contains(e.target)) setMenu(false);
  });

  /* ───────── Stacked tables on phones: label each cell with its column header ───────── */
  $$('.table-wrap.stack table').forEach(function (t) {
    var heads = $$('thead th', t).map(function (th) { return th.textContent.trim(); });
    $$('tbody tr', t).forEach(function (tr) {
      Array.prototype.forEach.call(tr.children, function (td, i) {
        if (heads[i]) td.setAttribute('data-label', heads[i]);
      });
    });
  });

  /* ───────── Problems: grid from the cards ───────── */
  var problemsSec = $('#problems');
  var cards = $$('.problem');
  var grid = $('#qgrid');
  var chipsEl = $('#chips');
  var statusEl = $('#problem-status');
  var area = 'all';
  var query = '';

  function areaOf(card) {
    return card.getAttribute('data-area') || 'technical';
  }
  function titleOf(card) {
    var h = $('h3', card);
    return h ? h.textContent.trim() : card.id;
  }

  // Area tag, back link and prev/next on each card.
  cards.forEach(function (card, i) {
    var a = AREAS[areaOf(card)] || AREAS.technical;
    var top = doc.createElement('div');
    top.className = 'card-top';
    top.innerHTML =
      '<a class="back-link" href="#problems">← All problems</a>' +
      '<span class="area-tag"><span aria-hidden="true">' + a.emoji + ' </span>' + a.label + '</span>';
    card.insertBefore(top, card.firstChild);
    var nav = doc.createElement('nav');
    nav.className = 'card-nav';
    nav.setAttribute('aria-label', 'More problems');
    var prev = cards[i - 1];
    var next = cards[i + 1];
    nav.innerHTML =
      (prev ? '<a href="#' + prev.id + '">← ' + escapeHtml(titleOf(prev)) + '</a>' : '<span></span>') +
      (next ? '<a href="#' + next.id + '">' + escapeHtml(titleOf(next)) + ' →</a>' : '<a href="#problems">All problems →</a>');
    card.appendChild(nav);
  });

  function escapeHtml(s) {
    return s.replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  var items = cards.map(function (card) {
    var li = doc.createElement('li');
    var a = doc.createElement('a');
    var ar = AREAS[areaOf(card)] || AREAS.technical;
    a.className = 'q';
    a.href = '#' + card.id;
    a.innerHTML =
      '<span class="q-emoji" aria-hidden="true">' + (card.getAttribute('data-emoji') || ar.emoji) + '</span>' +
      '<span class="q-text"><span class="q-title">' + escapeHtml(titleOf(card)) + '</span>' +
      '<span class="q-area">' + ar.label + '</span></span>';
    li.appendChild(a);
    if (grid) grid.appendChild(li);
    return { card: card, li: li, title: $('.q-title', a), text: '' };
  });

  // Chips with counts
  if (chipsEl) {
    var counts = { all: cards.length };
    cards.forEach(function (c) {
      counts[areaOf(c)] = (counts[areaOf(c)] || 0) + 1;
    });
    var keys = ['all'].concat(Object.keys(AREAS));
    chipsEl.innerHTML = keys
      .filter(function (k) {
        return counts[k];
      })
      .map(function (k) {
        var label = k === 'all' ? 'All' : AREAS[k].label;
        return (
          '<li><button type="button" class="chip" data-area="' + k + '" aria-pressed="' + (k === 'all') + '">' +
          label + ' <span class="n">(' + counts[k] + ')</span></button></li>'
        );
      })
      .join('');
    chipsEl.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button.chip') : null;
      if (!b) return;
      area = b.getAttribute('data-area');
      $$('button.chip', chipsEl).forEach(function (x) {
        x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
      });
      applyFilters();
    });
  }

  /* ───────── Search ───────── */
  var input = $('#q');
  var clearBtn = $('#q-clear');
  var searchStatus = $('#search-status');
  var sections = $$('.doc');
  var tocItems = $$('#toc li[data-for]');

  function norm(s) {
    return (s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[’‘]/g, "'")
      .replace(/[“”]/g, '"');
  }
  // Cache searchable text (problem cards: title + body).
  items.forEach(function (it) {
    it.text = norm(it.card.textContent);
  });
  var blocks = []; // { el, section, text }
  sections.forEach(function (sec) {
    var subs = $$('.sub', sec);
    var intro = [];
    Array.prototype.forEach.call(sec.children, function (ch) {
      if (!ch.classList.contains('sub')) intro.push(ch);
    });
    blocks.push({ el: null, intro: intro, section: sec, text: norm(intro.map(function (n) { return n.textContent; }).join(' ')) });
    subs.forEach(function (s) {
      blocks.push({ el: s, section: sec, text: norm(s.textContent) });
    });
  });

  function terms(q) {
    return norm(q)
      .split(/\s+/)
      .filter(function (t) {
        return t.length > 0;
      });
  }
  function matches(text, ts) {
    for (var i = 0; i < ts.length; i++) if (text.indexOf(ts[i]) === -1) return false;
    return true;
  }

  // Highlighting
  function clearMarks() {
    $$('mark[data-hit]').forEach(function (m) {
      var p = m.parentNode;
      p.replaceChild(doc.createTextNode(m.textContent), m);
      p.normalize();
    });
  }
  function markIn(el, ts) {
    if (!el || !ts.length) return;
    var re = new RegExp(
      '(' + ts.map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')',
      'gi'
    );
    var walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (!n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        var p = n.parentNode;
        if (p && (p.nodeName === 'SCRIPT' || p.nodeName === 'STYLE' || p.nodeName === 'MARK')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (n) {
      var v = n.nodeValue;
      re.lastIndex = 0;
      if (!re.test(v)) return;
      re.lastIndex = 0;
      var frag = doc.createDocumentFragment();
      var last = 0;
      v.replace(re, function (m, _g, idx) {
        if (idx > last) frag.appendChild(doc.createTextNode(v.slice(last, idx)));
        var mk = doc.createElement('mark');
        mk.setAttribute('data-hit', '');
        mk.textContent = m;
        frag.appendChild(mk);
        last = idx + m.length;
        return m;
      });
      if (last < v.length) frag.appendChild(doc.createTextNode(v.slice(last)));
      n.parentNode.replaceChild(frag, n);
    });
  }

  function plural(n, one, many) {
    return n + ' ' + (n === 1 ? one : many);
  }

  function applyFilters() {
    var ts = terms(query);
    var searching = ts.length > 0;
    clearMarks();
    root.classList.toggle('searching', searching);
    if (clearBtn) clearBtn.hidden = !query;

    // Problems
    var shown = 0;
    items.forEach(function (it) {
      var okArea = area === 'all' || areaOf(it.card) === area;
      var okText = !searching || matches(it.text, ts);
      var ok = okArea && okText;
      it.li.hidden = !ok;
      if (ok) {
        shown++;
        if (searching) markIn(it.title, ts);
      }
    });
    var emptyEl = $('#qgrid-empty');
    if (emptyEl) emptyEl.hidden = shown > 0;
    if (statusEl) {
      var areaLabel = area === 'all' ? '' : ' in ' + AREAS[area].label;
      statusEl.textContent = searching
        ? plural(shown, 'problem matches', 'problems match') + ' “' + query.trim() + '”' + areaLabel + '.'
        : area === 'all'
          ? 'Tap a question to open its fix.'
          : 'Showing ' + plural(shown, 'problem', 'problems') + areaLabel + '.';
    }

    // Sections (subsection level)
    var secHits = 0;
    var visibleSecs = {};
    blocks.forEach(function (b) {
      if (!b.el) return;
      var ok = !searching || matches(b.text, ts);
      b.el.classList.toggle('search-hidden', !ok);
      if (ok) visibleSecs[b.section.id] = (visibleSecs[b.section.id] || 0) + 1;
    });
    sections.forEach(function (sec) {
      var introBlock = blocks.filter(function (b) {
        return !b.el && b.section === sec;
      })[0];
      var introHit = searching && introBlock && matches(introBlock.text, ts);
      var anySub = !!visibleSecs[sec.id];
      var hasSubs = !!$('.sub', sec);
      var show = !searching || introHit || anySub;
      // If only the intro matches, keep all its subsections hidden except matching ones (none): show intro only.
      if (searching && introHit && !anySub && !hasSubs) show = true;
      sec.classList.toggle('search-hidden', !show);
      if (show && searching) {
        secHits++;
        markIn(sec, ts);
      }
    });
    tocItems.forEach(function (li) {
      var id = li.getAttribute('data-for');
      var sec = doc.getElementById(id);
      li.classList.toggle('dim', searching && sec && sec.classList.contains('search-hidden'));
    });
    var noSec = $('#no-section-hits');
    if (noSec) noSec.hidden = !(searching && secHits === 0);
    if (searchStatus) {
      searchStatus.textContent = searching
        ? 'Search “' + query.trim() + '”: ' + plural(shown, 'problem', 'problems') + ' and ' + plural(secHits, 'guide section', 'guide sections') + ' match.'
        : '';
    }
  }

  var debounce;
  if (input) {
    input.addEventListener('input', function () {
      clearTimeout(debounce);
      debounce = setTimeout(function () {
        query = input.value;
        if (query.trim() && problemsSec && problemsSec.classList.contains('card-open')) closeCard(false);
        applyFilters();
      }, 120);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && input.value) {
        e.preventDefault();
        clearSearch();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        var first = (grid && $$('li:not([hidden]) a.q', grid)[0]) || null;
        var target = first ? problemsSec : $('.doc:not(.search-hidden)');
        if (target) target.scrollIntoView();
      }
    });
    var form = input.form;
    if (form) form.addEventListener('submit', function (e) { e.preventDefault(); });
    // "/" focuses search (when not typing somewhere else)
    doc.addEventListener('keydown', function (e) {
      var t = e.target;
      if (e.key === '/' && !(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable))) {
        e.preventDefault();
        input.focus();
      }
    });
  }
  function clearSearch() {
    if (!input) return;
    input.value = '';
    query = '';
    applyFilters();
    input.focus();
  }
  if (clearBtn) clearBtn.addEventListener('click', clearSearch);

  /* ───────── Open one problem card (#fix-…) ───────── */
  function closeCard(scroll) {
    if (!problemsSec) return;
    problemsSec.classList.remove('card-open');
    cards.forEach(function (c) {
      c.classList.remove('active');
    });
    if (scroll) problemsSec.scrollIntoView();
  }
  function onHash() {
    var id = decodeURIComponent((location.hash || '').slice(1));
    var card = id && id.indexOf('fix-') === 0 ? doc.getElementById(id) : null;
    if (card && card.classList.contains('problem')) {
      if (query) {
        if (input) input.value = '';
        query = '';
        applyFilters();
      }
      cards.forEach(function (c) {
        c.classList.toggle('active', c === card);
      });
      problemsSec.classList.add('card-open');
      var h = $('h3', card);
      card.scrollIntoView();
      if (h) {
        h.setAttribute('tabindex', '-1');
        h.focus({ preventScroll: true });
      }
      doc.title = titleOf(card) + ' · YACquest Admin Guide';
      return;
    }
    doc.title = 'YACquest Admin Guide';
    if (problemsSec && problemsSec.classList.contains('card-open')) {
      var wasProblems = id === 'problems';
      closeCard(false);
      if (wasProblems) {
        problemsSec.scrollIntoView();
        var last = lastCard && $('a[href="#' + lastCard + '"]', grid);
        if (last) last.focus({ preventScroll: true });
      }
    }
  }
  var lastCard = null;
  window.addEventListener('hashchange', function () {
    onHash();
  });
  doc.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href^="#fix-"]') : null;
    if (a) lastCard = a.getAttribute('href').slice(1);
  });

  /* ───────── Scroll-spy ───────── */
  var spyTargets = $$('#toc a[href^="#"]')
    .map(function (a) {
      return { a: a, el: doc.getElementById(a.getAttribute('href').slice(1)) };
    })
    .filter(function (x) {
      return x.el;
    });
  function spy() {
    var y = (topbar ? topbar.offsetHeight : 0) + 40;
    var current = null;
    for (var i = 0; i < spyTargets.length; i++) {
      var t = spyTargets[i];
      if (t.el.classList.contains('search-hidden') || t.el.offsetParent === null) continue;
      if (t.el.getBoundingClientRect().top <= y) current = t;
    }
    spyTargets.forEach(function (t) {
      if (t === current) t.a.setAttribute('aria-current', 'true');
      else t.a.removeAttribute('aria-current');
    });
  }
  var ticking = false;
  window.addEventListener(
    'scroll',
    function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        spy();
      });
    },
    { passive: true }
  );

  applyFilters();
  onHash();
  spy();

  /* ───────── Offline: cache this guide (scope: this folder only) ───────── */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () {
        /* offline caching is a bonus */
      });
    });
  }
})();
