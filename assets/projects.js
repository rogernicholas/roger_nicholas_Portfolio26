// Projects come from content/projects.json, newest first. The home page shows
// them in a grid with a field filter above, and the projects without images
// in the "Also written" list under it; projects/<slug>.html (made by
// tools/build.py) shows one project expanded.
(function () {
  var list = document.getElementById('project-list');
  var page = document.getElementById('project-page');
  var also = document.getElementById('also');
  var alsoList = document.getElementById('also-list');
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
    return el('p', withKind ? 'meta kicker' : 'meta label', parts.filter(Boolean).join(' · '));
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

  function hasImages(p) { return !!(p.images && p.images.length); }

  // Home: the field filter. The choice is kept in the address (?field=Film) so a
  // filtered view can be shared, and the menu's Fields links set it directly.
  // Each filter shows how many projects with pictures it holds.
  function setupFilters(projects) {
    var buttons = document.querySelectorAll('.filters button');
    var field = new URLSearchParams(location.search).get('field') || '';
    var shown = function () {
      return projects.filter(function (p) { return !field || p.field === field; });
    };
    var mark = function () {
      buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.field === field)); });
    };
    var counts = { '': 0 };
    projects.filter(hasImages).forEach(function (p) {
      counts[''] += 1;
      counts[p.field] = (counts[p.field] || 0) + 1;
    });
    buttons.forEach(function (b) {
      var c = b.querySelector('.count');
      if (c) c.textContent = counts[b.dataset.field] || 0;
    });
    var set = function (f) {
      if (f === field) return;
      field = f;
      mark();
      history.replaceState(null, '', (f ? '?field=' + encodeURIComponent(f) : location.pathname) + '#projects');
      list.classList.add('fading');
      if (also) also.classList.add('fading');
      setTimeout(function () {
        renderList(shown(), true);
        list.classList.remove('fading');
        if (also) also.classList.remove('fading');
      }, 250);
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

  // "Selected work · 2018 — 2026", from the earliest and latest years in the list
  function showYears(projects) {
    var kicker = document.getElementById('projects-years');
    var years = [];
    projects.forEach(function (p) {
      (String(p.year || '').match(/\d{4}/g) || []).forEach(function (y) { years.push(Number(y)); });
    });
    if (kicker && years.length) {
      kicker.textContent = 'Selected work · ' + Math.min.apply(null, years) + ' — ' + Math.max.apply(null, years);
    }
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

  // Home: the grid opens with two wide projects, carries on in rows of three
  // and ends on two wide ones, however many projects the filter shows.
  function rowSizes(n) {
    if (n <= 3) return n ? [n] : [];
    var rows = [2], m = n - 2;
    if (m % 3 === 1) {        // 2, 3 … 3, 2, 2
      for (m -= 4; m > 0; m -= 3) rows.push(3);
      rows.push(2, 2);
    } else {                  // 2, 3 … 3 (, 2)
      for (; m >= 3; m -= 3) rows.push(3);
      if (m === 2) rows.push(2);
    }
    return rows;
  }

  function tile(p, wide) {
    // a project can set its own "cover" for the grid; otherwise its first picture
    var img = p.cover || (p.images || [])[0];
    var a = el('a', wide ? 'tile wide' : 'tile');
    a.href = link(p);
    var shot = Site.shot(img);
    // a very tall picture (a phone screen) keeps its top in the cropped frame
    if (Site.ratio(img && img.ratio) < 0.7) shot.classList.add('tall');
    a.appendChild(shot);
    var text = el('div', 'tile-text');
    text.appendChild(meta(p));
    var h3 = el('h3');
    h3.appendChild(el('span', null, p.title)); // the span moves when the project opens
    text.appendChild(h3);
    if (p.summary) text.appendChild(el('p', 'summary', p.summary));
    a.appendChild(text);
    a.addEventListener('click', function (e) {
      if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) unfold(a, p);
    });
    return a;
  }

  // Projects without images: one line each in "Also written", under the grid.
  function renderMore(projects) {
    if (!also || !alsoList) return;
    alsoList.textContent = '';
    projects.forEach(function (p) {
      var li = el('li');
      var a = el('a');
      a.href = link(p);
      a.appendChild(el('span', 'label', p.year || ''));
      a.appendChild(el('h3', null, p.title));
      a.appendChild(el('p', null, p.summary || ''));
      var arrow = el('span', 'arrow', '→');
      arrow.setAttribute('aria-hidden', 'true');
      a.appendChild(arrow);
      li.appendChild(a);
      alsoList.appendChild(li);
    });
    also.hidden = !projects.length;
  }

  // On phones the grid has two columns: wide tiles fill a row, the others sit in
  // pairs. A tile that would be left alone in its row (before a wide one, or at
  // the end) is marked "solo" so it fills the row too, instead of leaving a gap.
  function markSolo() {
    var open = null; // a narrow tile still waiting for a partner
    Array.prototype.forEach.call(list.querySelectorAll('.tile'), function (t) {
      if (t.classList.contains('wide')) {
        if (open) open.classList.add('solo');
        open = null;
      } else {
        open = open ? null : t;
      }
    });
    if (open) open.classList.add('solo');
  }

  // animate: tiles fade in as they come into view
  function renderList(projects, animate) {
    var more = projects.filter(function (p) { return !hasImages(p); });
    projects = projects.filter(hasImages);
    list.textContent = '';
    var k = 0;
    rowSizes(projects.length).forEach(function (size) {
      for (var i = 0; i < size; i++) list.appendChild(tile(projects[k++], size <= 2));
    });
    markSolo();
    if (!projects.length && !more.length) {
      var none = el('p', 'load-error', 'Nothing here yet.');
      none.style.gridColumn = '1 / -1';
      list.appendChild(none);
    }
    renderMore(more);
    if (animate) Site.reveal(document.querySelectorAll('#project-list .tile, #also-list li'));
  }

  // Project page: the label above its text, by the kind of work
  function aboutLabel(p) {
    if (p.about) return p.about;
    var k = String(p.kind || '').toLowerCase();
    if (/\bplay\b/.test(k)) return 'About the play';
    if (/television|series|\bshow\b/.test(k)) return 'About the show';
    if (p.field === 'Film') return 'About the film';
    if (/exhibition/.test(k)) return 'About the exhibition';
    if (p.field === 'Painting') return 'About the work';
    return 'About the project';
  }

  // Project page: the list under the text. A project's own "credits" in
  // content/projects.json, or else its year, format, running time and tools.
  function creditsOf(p) {
    if (p.credits && p.credits.length) {
      return p.credits.map(function (c) { return Array.isArray(c) ? c : [c.label, c.value]; });
    }
    var parts = String(p.kind || '').split(' · ').filter(Boolean);
    var runtime = parts.filter(function (x) { return /^\d+\s*min$/.test(x); });
    var format = parts.filter(function (x) { return runtime.indexOf(x) === -1; });
    return [
      ['Year', p.year],
      ['Format', format.join(' · ')],
      ['Runtime', runtime.join(' · ')],
      ['Built with', p.tech]
    ].filter(function (c) { return c[1]; });
  }

  // Project page: a picture with its caption
  function figure(img) {
    var fig = el('figure', 'gallery-item');
    fig.appendChild(Site.shot(img));
    if (img.caption) fig.appendChild(el('figcaption', null, img.caption));
    return fig;
  }

  // Project page: the pictures under the text go in rows that run the width of
  // the page, every picture in a row the same height. The breaks are chosen so
  // that each row's height stays close to an ideal (worked out at the full
  // desktop width; the rows then scale with the page). A row that would still
  // be far too tall, like a lone portrait, is kept narrower and centred.
  var GALLERY = { width: 1312, gap: 24, ideal: 560, cap: 720, narrowest: 200, most: 5 };
  function galleryRows(imgs) {
    var g = GALLERY;
    var r = imgs.map(function (img) { return Site.ratio(img.ratio); });
    var size = function (i, j) {
      var sum = 0;
      for (var k = i; k < j; k++) sum += r[k];
      return { sum: sum, h: (g.width - (j - i - 1) * g.gap) / sum };
    };
    var best = [{ cost: 0, from: -1 }];
    for (var j = 1; j <= r.length; j++) {
      best[j] = { cost: Infinity, from: j - 1 };
      for (var i = Math.max(0, j - g.most); i < j; i++) {
        var h = size(i, j).h;
        var miss = Math.log(Math.min(h, g.cap * 1.6) / g.ideal);
        var cost = best[i].cost + miss * miss + (h > g.cap ? 4 : 0);
        for (var k = i; k < j; k++) {
          var w = r[k] * Math.min(h, g.cap);
          if (w < g.narrowest) cost += 1 + 10 * Math.log(g.narrowest / w);
        }
        if (cost < best[j].cost) best[j] = { cost: cost, from: i };
      }
    }
    var rows = [];
    for (var end = r.length; end > 0; end = best[end].from) {
      var start = best[end].from;
      var s = size(start, end);
      rows.unshift({ items: imgs.slice(start, end), sum: s.sum, h: s.h });
    }
    return rows;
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

    // back link, then the label and title on the left with the summary beside them
    var top = el('div', 'wrap detail-top');
    top.appendChild(backLink('← ' + all, 'detail-back', field));
    var head = el('header', 'detail-head');
    var titles = el('div', 'detail-title');
    titles.appendChild(meta(p, true));
    var h1 = el('h1', 'page-title');
    h1.appendChild(el('span', null, p.title));
    titles.appendChild(h1);
    head.appendChild(titles);
    if (p.summary) head.appendChild(el('p', 'summary', p.summary));
    top.appendChild(head);
    page.appendChild(top);

    // across the page: the film, in its Vimeo or YouTube player, or else the
    // first picture. Private Vimeo videos need the hash from the embed code
    // (?h=…). The player isn't faded in, so it isn't redrawn while it loads.
    var stills = (p.images || []).slice();
    var lead = el('div', 'wrap detail-lead');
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
      lead.appendChild(film);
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
    } else if (stills.length) {
      // a tall picture is kept to the height of the screen, centred
      var img0 = stills.shift();
      var first = figure(img0);
      first.style.setProperty('--r', String(Site.ratio(img0.ratio)));
      lead.appendChild(first);
    }
    if (lead.firstChild) page.appendChild(lead);

    // "About the film": the text, then the credits and any links
    var credits = creditsOf(p);
    var links = p.links || [];
    if ((p.body && p.body.length) || credits.length || links.length) {
      var body = el('div', 'wrap split detail-body');
      body.appendChild(el('p', 'kicker body-label', aboutLabel(p)));
      var content = el('div', 'body-content');
      if (p.body && p.body.length) {
        var text = el('div', 'body-text');
        p.body.forEach(function (t) { text.appendChild(el('p', null, t)); });
        content.appendChild(text);
      }
      if (credits.length) {
        var dl = el('dl', 'credits');
        credits.forEach(function (c) {
          var row = el('div');
          row.appendChild(el('dt', null, c[0]));
          row.appendChild(el('dd', null, c[1]));
          dl.appendChild(row);
        });
        content.appendChild(dl);
      }
      if (links.length) {
        var buttons = el('div', 'body-links');
        links.forEach(function (l) {
          var a = el('a', 'pill', l.label);
          a.href = Site.url(l.url);
          if (/^https?:/.test(l.url)) { a.target = '_blank'; a.rel = 'noopener'; }
          buttons.appendChild(a);
        });
        content.appendChild(buttons);
      }
      body.appendChild(content);
      page.appendChild(body);
    }

    // the rest of the pictures, in rows
    if (stills.length) {
      var gallery = el('div', 'wrap gallery');
      galleryRows(stills).forEach(function (row) {
        var line = el('div', 'gallery-row');
        row.items.forEach(function (img) {
          var fig = figure(img);
          fig.style.flex = Site.ratio(img.ratio) + ' 1 0';
          line.appendChild(fig);
        });
        if (row.h > GALLERY.cap) {
          line.style.maxWidth = 'calc(' + row.sum.toFixed(4) + ' * var(--cap-h) + ' + (row.items.length - 1) + ' * var(--s-3))';
        }
        gallery.appendChild(line);
      });
      page.appendChild(gallery);
    }

    // previous, all, next: within the same field
    if (same.length > 1) {
      var nav = el('nav', 'wrap detail-nav');
      nav.setAttribute('aria-label', 'More projects');
      var navRow = el('div', 'detail-nav-row');
      var prev = same[(j - 1 + same.length) % same.length];
      var next = same[(j + 1) % same.length];
      var a1 = el('a', 'prev', '← ' + prev.title); a1.href = link(prev);
      var a2 = backLink(all, 'all', field);
      var a3 = el('a', 'next', next.title + ' →'); a3.href = link(next);
      navRow.appendChild(a1); navRow.appendChild(a2); navRow.appendChild(a3);
      nav.appendChild(navRow);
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
      var picture = page.querySelector('.detail-lead .video, .detail-lead .shot');
      name(picture, 'picture');
      // the picture arriving from the grid is already on screen: no fade, no wait
      var still = picture && picture.querySelector('img');
      if (still) { still.loading = 'eager'; still.classList.remove('loading'); }
      moving = [h, page.querySelector('.detail-lead')];
    }
    Site.reveal(Array.prototype.filter.call(
      page.querySelectorAll('.detail-back, .detail-head, .detail-lead, .detail-body, .gallery-item, .detail-nav'),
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
        showYears(projects);
        renderList(shown(), true);
        if (restore) restore(); else settleHash();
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
