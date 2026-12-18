// Shared by the home, project and CV pages: small DOM helpers, the image/placeholder
// box used everywhere, the content loader, light and dark mode and the full-screen menu.
window.Site = (function () {
  // Pages in a folder (projects/oils.html) set data-root="../" on <html>, so
  // the content paths, which are written from the site's root, still resolve.
  var ROOT = document.documentElement.getAttribute('data-root') || '';
  function url(path) {
    return !path || /^([a-z]+:|\/|#)/i.test(path) ? path : ROOT + path;
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) {
      n.textContent = text;
      if (/^\[.*\]$/.test(text)) n.classList.add('ph'); // still a placeholder
    }
    return n;
  }

  // "3 / 2" -> 1.5
  function ratio(r) {
    var parts = String(r || '4 / 5').split('/');
    var v = parseFloat(parts[0]) / parseFloat(parts[1] || 1);
    return isFinite(v) && v > 0 ? v : 0.8;
  }

  // An image from content, or a tinted box of the same shape until it has a src.
  // eager: load straight away instead of when it nears the screen (the
  // carousel, whose pictures slide in from outside the screen)
  function shot(img, eager) {
    img = img || {};
    var box = el('div', 'shot');
    box.style.setProperty('--ratio', img.ratio || '4 / 5');
    if (img.tone) box.style.setProperty('--tone', img.tone);
    if (img.src) {
      var i = document.createElement('img');
      // a smaller copy for phones and ordinary screens (made by tools/build.py)
      var full = parseInt(String(img.ratio || '').split('/')[0], 10);
      if (img.small && full > 1000) {
        i.srcset = url(img.small) + ' 1000w, ' + url(img.src) + ' ' + full + 'w';
        i.sizes = '(max-width: 640px) 85vw, 50vw'; // phones: about 3x their width, plenty
      }
      i.src = url(img.src);
      i.alt = img.alt || '';
      i.loading = eager ? 'eager' : 'lazy';
      i.decoding = 'async';
      // fade in once loaded; one already in the cache shows straight away
      if (!i.complete) {
        i.classList.add('loading');
        var shown = function () { i.classList.remove('loading'); };
        i.addEventListener('load', shown);
        i.addEventListener('error', shown);
      }
      // no ratio given: take the shape from the file once it has loaded
      if (!img.ratio) i.addEventListener('load', function () {
        box.style.setProperty('--ratio', i.naturalWidth + ' / ' + i.naturalHeight);
      });
      box.appendChild(i);
    } else {
      var ph = el('span', 'ph-label label');
      ph.textContent = '[' + (img.label || 'Image') + ']';
      box.appendChild(ph);
    }
    return box;
  }

  // Fade elements up as they come into view, a little after one another when
  // several arrive together. Without IntersectionObserver they simply show.
  var observer = 'IntersectionObserver' in window && new IntersectionObserver(function (entries) {
    entries
      .filter(function (e) { return e.isIntersecting; })
      .sort(function (a, b) {
        return a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left;
      })
      .forEach(function (e, i) {
        e.target.style.setProperty('--delay', Math.min(i, 6) * 90 + 'ms');
        e.target.classList.add('shown');
        observer.unobserve(e.target);
      });
  }, { rootMargin: '0px 0px -8% 0px' });
  function reveal(nodes) {
    if (!observer) return;
    // hide them at once rather than fading out first, then watch for them
    Array.prototype.forEach.call(nodes, function (n) {
      n.style.transition = 'none';
      n.classList.add('reveal');
    });
    void document.body.offsetWidth;
    Array.prototype.forEach.call(nodes, function (n) {
      n.style.transition = '';
      observer.observe(n);
    });
  }

  var cache = {};
  function load(path) {
    if (!cache[path]) {
      cache[path] = fetch(url(path)).then(function (r) {
        if (!r.ok) throw new Error(path + ' ' + r.status);
        return r.json();
      });
    }
    return cache[path];
  }

  // Mark where the visitor is: CV on the CV page, Projects on a project page.
  var here = location.pathname;
  var onProject = /\/projects\/[^/]+$|project\.html$/.test(here);
  var onCv = /cv\.html$/.test(here);
  document.querySelectorAll('.nav-links a, .menu-main a').forEach(function (a) {
    var href = a.getAttribute('href') || '';
    if ((onCv && /cv\.html$/.test(href)) || (onProject && /#projects$/.test(href))) {
      a.setAttribute('aria-current', 'page');
    }
  });

  // Light and dark: the moon in the nav bar turns the white page black with
  // white text (and the sun turns it back). The choice is kept for the next
  // visit; until a visitor makes one, the page follows their system setting.
  // The <head> of every page sets it before the first paint.
  var root = document.documentElement;
  var toggle = document.getElementById('theme-toggle');
  var stored = function () { try { return localStorage.getItem('theme'); } catch (e) { return null; } };
  var showTheme = function () {
    if (!toggle) return;
    var dark = root.getAttribute('data-theme') === 'dark';
    toggle.setAttribute('aria-pressed', String(dark));
    toggle.title = dark ? 'Light mode' : 'Dark mode';
  };
  var setTheme = function (theme, save) {
    root.classList.add('theme-switching');
    root.setAttribute('data-theme', theme);
    showTheme();
    if (save) { try { localStorage.setItem('theme', theme); } catch (e) {} }
    clearTimeout(setTheme.timer);
    setTheme.timer = setTimeout(function () { root.classList.remove('theme-switching'); }, 400);
  };
  if (toggle) {
    toggle.addEventListener('click', function () {
      setTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true);
    });
  }
  if (window.matchMedia) {
    var system = window.matchMedia('(prefers-color-scheme: dark)');
    var follow = function (e) { if (!stored()) setTheme(e.matches ? 'dark' : 'light', false); };
    if (system.addEventListener) system.addEventListener('change', follow);
    else if (system.addListener) system.addListener(follow);
  }
  showTheme();

  // Menu overlay
  var menu = document.getElementById('menu');
  var openBtn = document.getElementById('menu-open');
  var closeBtn = document.getElementById('menu-close');
  if (menu && openBtn && closeBtn) {
    var closing = null;
    var setMenu = function (open) {
      // fade in and out; hidden only once the fade has finished
      clearTimeout(closing);
      if (open) {
        menu.hidden = false;
        void menu.offsetWidth;
        menu.classList.add('open');
      } else {
        menu.classList.remove('open');
        closing = setTimeout(function () { menu.hidden = true; }, 250);
      }
      openBtn.setAttribute('aria-expanded', String(open));
      document.body.style.overflow = open ? 'hidden' : '';
      (open ? closeBtn : openBtn).focus();
    };
    openBtn.addEventListener('click', function () { setMenu(true); });
    closeBtn.addEventListener('click', function () { setMenu(false); });
    menu.addEventListener('click', function (e) {
      if (e.target.closest('a')) setMenu(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menu.classList.contains('open')) setMenu(false);
    });
  }

  // Smooth wheel scrolling: the mouse wheel sets a target and the page eases
  // towards it. Touch, keyboard and scrollbar scrolling stay native.
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      window.matchMedia('(pointer: fine)').matches) {
    var target = window.scrollY, current = target, running = false;
    var maxY = function () { return document.documentElement.scrollHeight - window.innerHeight; };
    var step = function () {
      current += (target - current) * 0.12;
      if (Math.abs(target - current) < 0.5) { current = target; running = false; }
      window.scrollTo({ top: current, behavior: 'instant' });
      if (running) requestAnimationFrame(step);
    };
    window.addEventListener('wheel', function (e) {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // zoom, sideways
      if (menu && menu.classList.contains('open')) return;                                 // menu scrolls itself
      e.preventDefault();
      if (!running) target = current = window.scrollY;
      var d = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? window.innerHeight : 1);
      target = Math.max(0, Math.min(maxY(), target + d));
      if (!running) { running = true; requestAnimationFrame(step); }
    }, { passive: false });
  }

  // the CV fades in entry by entry
  reveal(document.querySelectorAll('.cv-head, .cv-heading, .cv-list > li'));

  return { el: el, ratio: ratio, shot: shot, load: load, reveal: reveal, url: url };
})();
