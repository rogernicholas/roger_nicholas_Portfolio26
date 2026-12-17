// Projects come from content/projects.json, newest first. The home page lays them
// out side by side in rows with a field filter above; projects/<slug>.html
// (made by tools/build.py) shows one project expanded.
(function () {
  var list = document.getElementById('project-list');
  var page = document.getElementById('project-page');
  if (!list && !page) return;
  var el = Site.el;

  function link(p) { return Site.url('projects/' + p.slug + '.html'); }

  // "2026 · Film", plus the kind on the project page; any part may be missing.
  // The field is left out where the kind already says it ("Short film").
  function meta(p, withKind) {
    var parts = [p.year, p.field];
    if (withKind && p.kind) {
      if (p.field && p.kind.toLowerCase().indexOf(p.field.toLowerCase()) !== -1) parts.pop();
      parts.push(p.kind);
    }
    return el('p', 'meta label', parts.filter(Boolean).join(' · '));
  }

  // newest first by the latest year mentioned ("2023 – 2026" counts as 2026);
  // a year with no number in it ("Coming soon") goes first, projects without a
  // year go last, in file order
  function byYear(projects) {
    return projects
      .map(function (p, i) {
        var years = String(p.year || '').match(/\d{4}/g);
        var y = years ? Math.max.apply(null, years.map(Number)) : p.year ? Infinity : 0;
        return { p: p, y: y, i: i };
      })
      .sort(function (a, b) { return b.y - a.y || a.i - b.i; })
      .map(function (x) { return x.p; });
  }

  // Coming back to the home page, by the browser's back button or the project
  // page's "All projects", lands where the visitor left the list, filter
  // included. The spot is kept for this tab only; without storage the links
  // simply open the projects section.
  var SPOT = 'home-spot', RETURNING = 'home-return';
  function recall(key) { try { return sessionStorage.getItem(key); } catch (e) { return null; } }
  function remember(key, value) {
    try { value == null ? sessionStorage.removeItem(key) : sessionStorage.setItem(key, value); } catch (e) {}
  }
  function spot() {
    try { return JSON.parse(recall(SPOT)); } catch (e) { return null; }
  }
  function here() { return location.pathname + location.search; }

  // without a spot to return to (someone opened a project from a link Roger
  // sent), "All …" shows the projects of the same field only
  function backLink(text, cls, field) {
    var a = el('a', cls, text);
    a.href = Site.url('home.html' + (field ? '?field=' + encodeURIComponent(field) : '') + '#projects');
    a.addEventListener('click', function (e) {
      var s = spot();
      if (!s || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      remember(RETURNING, '1');
      location.href = s.url;
    });
    return a;
  }

  // Home: hide the page until the list is drawn and scrolled back to the spot,
  // so it doesn't flash at the top first.
  function setupReturn() {
    var nav = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || {};
    var asked = recall(RETURNING) === '1';
    remember(RETURNING, null);
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.addEventListener('pagehide', function () {
      remember(SPOT, JSON.stringify({ y: Math.round(window.scrollY), url: here() }));
    });
    var s = spot();
    if (!s || s.url !== here() || !(asked || nav.type === 'back_forward' || nav.type === 'reload')) return null;
    var root = document.documentElement;
    var done = function () { root.classList.remove('returning'); };
    root.classList.add('returning');
    setTimeout(done, 1500); // never stay hidden
    return function () {
      (document.fonts ? document.fonts.ready : Promise.resolve()).then(function () {
        var max = root.scrollHeight - window.innerHeight;
        window.scrollTo({ top: Math.min(s.y, max), behavior: 'instant' });
        done();
      });
    };
  }

  // Home: arriving at home.html#projects (or #contact) from another page, the
  // browser heads for the section before the carousel, the list and the fonts
  // have pushed it down, so glide there again once they're in.
  function settleHash() {
    var target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (!target) return;
    Promise.all([Site.load('content/work.json').catch(function () {}), document.fonts && document.fonts.ready])
      .then(function () { target.scrollIntoView(); });
  }

  // Home: the field filter. The choice is kept in the address (?field=Film) so a
  // filtered view can be shared, and the menu's Fields links set it directly.
  function setupFilters(projects) {
    var buttons = document.querySelectorAll('.filters button');
    var field = new URLSearchParams(location.search).get('field') || '';
    var shown = function () {
      return projects.filter(function (p) { return !field || p.field === field; });
    };
    var mark = function () {
      buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.field === field)); });
    };
    var set = function (f) {
      if (f === field) return;
      field = f;
      mark();
      history.replaceState(null, '', (f ? '?field=' + encodeURIComponent(f) : location.pathname) + '#projects');
      list.classList.add('fading');
      setTimeout(function () { renderList(shown(), true); list.classList.remove('fading'); }, 250);
    };
    buttons.forEach(function (b) {
      b.addEventListener('click', function () { set(b.dataset.field); });
    });
    document.querySelectorAll('.menu a[data-field]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        set(a.dataset.field);
        // after the menu has closed and the page can scroll again
        setTimeout(function () { document.getElementById('projects').scrollIntoView(); }, 0);
      });
    });
    mark();
    return shown;
  }

  // Opening a project from the grid unfolds it into its page: the picture,
  // title, label and summary move to where the project page has them while the
  // rest of the page fades in. Browsers without cross-page view transitions
  // (and anyone who prefers less motion) simply open the page.
  var MORPH = 'project-morph';
  var parts = ['meta', 'title', 'summary', 'picture'];
  function name(node, part) { if (node) node.style.viewTransitionName = part ? 'project-' + part : ''; }
  var morphing = false;
  function unfold(a, p) {
    morphing = true;
    remember(MORPH, p.slug);
    name(a.querySelector('.meta'), 'meta');
    name(a.querySelector('h3 span'), 'title');
    name(a.querySelector('.summary'), 'summary');
    name(a.querySelector('.shot'), 'picture');
  }
  // only the grid-to-project step is animated; every other page change is plain
  window.addEventListener('pageswap', function (e) {
    if (e.viewTransition && !morphing) e.viewTransition.skipTransition();
  });
  window.addEventListener('pagereveal', function (e) {
    if (e.viewTransition && !document.querySelector('[style*="view-transition-name"]')) e.viewTransition.skipTransition();
  });
  // back from a project, the tile it left from shouldn't stay marked
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    morphing = false;
    parts.forEach(function (part) {
      document.querySelectorAll('[style*="project-' + part + '"]').forEach(function (n) { name(n); });
    });
  });

  // Home: one to three projects per row depending on how wide each one's first
  // image is. Every image in a row shares one height.
  function tile(p) {
    var img = (p.images || [])[0];
    // a very tall picture (a phone screen) is shown cropped to 3:4 here, so it
    // doesn't squeeze its project into a sliver
    var r = Math.max(0.75, Site.ratio(img && img.ratio));
    var a = el('a', 'tile');
    a.href = link(p);
    var shot = Site.shot(img);
    shot.style.setProperty('--ratio', String(r));
    a.appendChild(shot);
    var text = el('div', 'tile-text');
    text.appendChild(meta(p));
    var h3 = el('h3');
    h3.appendChild(el('span', null, p.title)); // the span moves when the project opens
    text.appendChild(h3);
    text.appendChild(el('p', 'summary', p.summary));
    a.appendChild(text);
    a.addEventListener('click', function (e) {
      if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) unfold(a, p);
    });
    return { node: a, r: r };
  }

  // Projects without images: one line each under the image rows.
  function renderMore(projects) {
    var ol = el('ol', 'project-more');
    projects.forEach(function (p) {
      var li = el('li');
      li.appendChild(el('span', 'label', p.year || ''));
      var a = el('a');
      a.href = link(p);
      a.appendChild(el('h3', null, p.title));
      a.appendChild(el('p', null, p.summary));
      li.appendChild(a);
      ol.appendChild(li);
    });
    return ol;
  }

  // animate: tiles fade in as they come into view (not when the window resizes)
  function renderList(projects, animate) {
    var more = projects.filter(function (p) { return !(p.images && p.images.length); });
    projects = projects.filter(function (p) { return p.images && p.images.length; });
    var w = list.clientWidth;
    var narrow = w < 640;
    var rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 10;
    var gap = narrow ? 0 : 4 * rem; // matches --s-4 between tiles
    var h = 30 * rem;               // ideal image height for a row
    var cap = h * 1.6;              // a row never gets taller than this
    var tiles = projects.map(tile);

    // Justified rows: every image in a row shares one height and the row runs
    // exactly from edge to edge. Rows keep the newest-first order and hold one
    // to three projects; the breaks are chosen so that every row's height stays
    // as close to the ideal as possible.
    var minW = 26 * rem;            // narrowest a project may get, for its text
    var height = function (i, j) { // tiles i..j-1 in one row
      var sum = 0;
      for (var k = i; k < j; k++) sum += tiles[k].r;
      return { sum: sum, h: (w - (j - i - 1) * gap) / sum };
    };
    var best = [{ cost: 0, from: -1 }];
    for (var j = 1; j <= tiles.length; j++) {
      best[j] = { cost: Infinity, from: j - 1 };
      for (var i = Math.max(0, j - (narrow ? 1 : 3)); i < j; i++) {
        var hh = height(i, j).h;
        var miss = Math.log(Math.min(hh, cap * 1.6) / h);
        var cost = best[i].cost + miss * miss + (hh > cap ? 4 : 0);
        for (var k = i; k < j && !narrow; k++) {
          var tw = tiles[k].r * Math.min(hh, cap);
          if (tw < minW) cost += 1 + 10 * Math.log(minW / tw);
        }
        if (cost < best[j].cost) best[j] = { cost: cost, from: i };
      }
    }
    var rows = [];
    for (var end = tiles.length; end > 0; end = best[end].from) {
      var start = best[end].from;
      var size = height(start, end);
      rows.unshift({ items: tiles.slice(start, end), sum: size.sum, h: size.h });
    }

    list.textContent = '';
    if (!projects.length && !more.length) list.appendChild(el('p', 'load-error', 'Nothing here yet.'));
    rows.forEach(function (rw) {
      var line = el('div', 'project-row');
      rw.items.forEach(function (t) {
        t.node.style.flex = (t.r / rw.sum) + ' 1 0'; // shares of the row's width
        line.appendChild(t.node);
      });
      // only a row that would be far too tall (a lone portrait) keeps a
      // smaller size, centred
      if (!narrow && rw.h > cap) line.style.maxWidth = Math.round(rw.sum * cap + (rw.items.length - 1) * gap) + 'px';
      list.appendChild(line);
    });
    if (more.length) list.appendChild(renderMore(more));
    if (animate) Site.reveal(list.querySelectorAll('.tile, .project-more li'));
  }

  function renderPage(projects) {
    var slug = document.documentElement.getAttribute('data-slug') || decodeURIComponent(location.hash.slice(1));
    var k = 0;
    for (var i = 0; i < projects.length; i++) if (projects[i].slug === slug) k = i;
    var p = projects[k];
    // each project page stands on its own: its links lead only to projects of
    // the same field, so a film link never pulls the visitor towards painting
    var field = p.field;
    // came here from the home list: "All projects" goes back to where they were
    var s = spot();
    var fromHome = s && s.url.indexOf('field=') === -1;
    if (fromHome) field = null;
    var all = field ? 'All ' + field.toLowerCase() : 'All projects';
    var same = projects.filter(function (q) { return q.field === p.field; });
    var j = same.indexOf(p);
    document.title = p.title + ', Roger Nicholas';
    page.textContent = '';
    page.appendChild(backLink('← ' + all, 'detail-back', field));

    var head = el('header', 'detail-head');
    head.appendChild(meta(p, true));
    var h1 = el('h1');
    h1.appendChild(el('span', null, p.title));
    head.appendChild(h1);
    head.appendChild(el('p', 'summary', p.summary));
    page.appendChild(head);

    // the film, in its Vimeo or YouTube player above the stills. Private Vimeo
    // videos need the hash from the embed code (?h=…). It isn't faded in, so
    // the player isn't redrawn while it loads.
    var stills = p.images || [];
    var v = p.video || {};
    var player = v.vimeo ? {
      src: 'https://player.vimeo.com/video/' + v.vimeo + '?' + (v.hash ? 'h=' + v.hash + '&' : '') +
        'dnt=1&title=0&byline=0&portrait=0&color=2B3FA0',
      page: 'https://vimeo.com/' + v.vimeo + (v.hash ? '/' + v.hash : ''),
      host: 'player.vimeo.com', name: 'Vimeo'
    } : v.youtube ? {
      src: 'https://www.youtube-nocookie.com/embed/' + v.youtube + '?rel=0',
      page: 'https://www.youtube.com/watch?v=' + v.youtube,
      host: 'youtube', name: 'YouTube'
    } : null;
    if (player) {
      var film = el('div', 'video');
      var frame = document.createElement('iframe');
      frame.src = player.src;
      frame.title = p.title;
      frame.allow = 'autoplay; fullscreen; picture-in-picture; clipboard-write; encrypted-media';
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.allowFullscreen = true;
      film.appendChild(frame);
      page.appendChild(film);
      // where outside players are blocked (like the claude.ai preview), show
      // the first still with a button that opens the film on Vimeo or YouTube
      document.addEventListener('securitypolicyviolation', function (e) {
        if (!film.isConnected || frame.parentNode !== film) return;
        if (String(e.blockedURI).indexOf(player.host) === -1) return;
        var link = el('a', 'video-link');
        link.href = player.page;
        link.target = '_blank';
        link.rel = 'noopener';
        link.appendChild(Site.shot(stills[0]));
        link.appendChild(el('span', 'play pill', '▶ Watch on ' + player.name));
        film.classList.add('blocked');
        film.replaceChildren(link);
      });
    }

    var gallery = el('div', 'gallery');
    stills.forEach(function (img) {
      var fig = el('figure', 'gallery-item');
      fig.appendChild(Site.shot(img));
      if (img.caption) fig.appendChild(el('figcaption', null, img.caption));
      gallery.appendChild(fig);
    });
    page.appendChild(gallery);

    if ((p.body && p.body.length) || p.tech || (p.links && p.links.length)) {
      var body = el('div', 'detail-body');
      (p.body || []).forEach(function (t) { body.appendChild(el('p', null, t)); });
      if (p.tech) body.appendChild(el('p', 'tech label', p.tech));
      (p.links || []).forEach(function (l) {
        var a = el('a', 'pill', l.label);
        a.href = Site.url(l.url);
        if (/^https?:/.test(l.url)) { a.target = '_blank'; a.rel = 'noopener'; }
        body.appendChild(a);
      });
      page.appendChild(body);
    }

    if (same.length > 1) {
      var nav = el('nav', 'detail-nav');
      nav.setAttribute('aria-label', 'More projects');
      var prev = same[(j - 1 + same.length) % same.length];
      var next = same[(j + 1) % same.length];
      var a1 = el('a', null, '← ' + prev.title); a1.href = link(prev);
      var a2 = backLink(all, null, field);
      var a3 = el('a', null, next.title + ' →'); a3.href = link(next);
      nav.appendChild(a1); nav.appendChild(a2); nav.appendChild(a3);
      page.appendChild(nav);
    }
    window.scrollTo(0, 0);
    // the project fades in piece by piece each time one is opened
    // arriving from the grid, the moving parts take their names and skip the
    // fade-in; everything else fades in around them
    var landing = recall(MORPH) === p.slug;
    remember(MORPH, null);
    var moving = [];
    if (landing) {
      var h = page.querySelector('.detail-head');
      name(h.querySelector('.meta'), 'meta');
      name(h.querySelector('h1 span'), 'title');
      name(h.querySelector('.summary'), 'summary');
      var picture = page.querySelector('.video, .gallery-item .shot');
      name(picture, 'picture');
      // the picture arriving from the grid is already on screen: no fade, no wait
      var still = picture && picture.querySelector('img');
      if (still) { still.loading = 'eager'; still.classList.remove('loading'); }
      moving = [h, page.querySelector('.gallery-item')];
    }
    Site.reveal(Array.prototype.filter.call(
      page.querySelectorAll('.detail-back, .detail-head, .gallery-item, .detail-body, .detail-nav'),
      function (n) { return moving.indexOf(n) === -1; }));
  }

  var restore = list ? setupReturn() : null;

  // The project page reads the list straight away, while it is still loading,
  // so it is drawn before its first paint (the project page holds that paint back
  // until it is). The home page loads it as usual.
  function loadNow(path) {
    try {
      var x = new XMLHttpRequest();
      x.open('GET', path, false);
      x.send();
      if (x.status === 200 || (x.status === 0 && x.responseText)) return JSON.parse(x.responseText);
    } catch (e) {}
    return null;
  }
  var now = page ? loadNow(Site.url('content/projects.json')) : null;

  (now ? Promise.resolve(now) : Site.load('content/projects.json'))
    .then(function (data) {
      var projects = byYear(data.projects || []);
      if (!projects.length) return;
      if (list) {
        var shown = setupFilters(projects);
        renderList(shown(), true);
        if (restore) restore(); else settleHash();
        var lastW = list.clientWidth, timer;
        window.addEventListener('resize', function () {
          clearTimeout(timer);
          timer = setTimeout(function () {
            if (list.clientWidth !== lastW) { lastW = list.clientWidth; renderList(shown()); }
          }, 150);
        });
      }
      if (page) {
        renderPage(projects);
        window.addEventListener('hashchange', function () { renderPage(projects); });
      }
    })
    .catch(function () {
      document.documentElement.classList.remove('returning');
      var target = list || page;
      if (target) target.appendChild(el('p', 'load-error', 'Projects could not be loaded. Refresh the page to try again.'));
    });
})();
