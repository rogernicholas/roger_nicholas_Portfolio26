// Home contact sheet: the stills from content/work.json, numbered, on one strip
// that drifts right at a steady pace. Hovering eases it down to a crawl; it
// never stops. It can be dragged or swiped, and the arrows move it along.
(function () {
  var track = document.getElementById('track');
  var belt = document.getElementById('belt');
  if (!track || !belt) return;
  var el = Site.el;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function frame(w, i) {
    var fig = el('figure', 'frame');
    var no = el('span', 'frame-no', (i < 9 ? '0' : '') + (i + 1) + ' ▸');
    no.setAttribute('aria-hidden', 'true');
    fig.appendChild(no);
    var shot = Site.shot(w, true);
    var img = shot.querySelector('img');
    if (img) img.draggable = false;
    fig.appendChild(shot);
    fig.appendChild(el('figcaption', null, [w.title, w.caption].filter(Boolean).join(', ')));
    return fig;
  }

  // how far one press of an arrow moves the strip
  function stride() { return Math.min(track.clientWidth * 0.4, 400); }

  function arrows(move) {
    var left = document.getElementById('strip-left');
    var right = document.getElementById('strip-right');
    if (left) left.addEventListener('click', function () { move(-stride()); });
    if (right) right.addEventListener('click', function () { move(stride()); });
  }

  function start(works) {
    // less motion: the strip stands still and scrolls sideways like any list
    if (reduced) {
      arrows(function (d) { track.scrollBy({ left: -d, behavior: 'smooth' }); });
      return;
    }

    // a second copy of the stills so the strip can loop without a seam
    works.forEach(function (w, i) {
      var copy = frame(w, i);
      copy.setAttribute('aria-hidden', 'true');
      belt.appendChild(copy);
    });

    var FAST = 40, SLOW = 10;   // px per second
    var speed = FAST, target = FAST;
    var x = null, then = null;
    var push = 0;               // distance still to travel from an arrow or a fling
    var drag = null;
    var onScreen = true;

    track.addEventListener('pointerenter', function () { target = SLOW; });
    track.addEventListener('pointerleave', function () { target = FAST; });
    arrows(function (d) { push += d; });

    // dragging with the mouse, or swiping sideways on a phone (an upward or
    // downward swipe still scrolls the page)
    track.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, t: e.timeStamp, v: 0, moved: false };
      push = 0;
    });
    window.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x;
      if (!drag.moved) {
        if (Math.abs(dx) < 4) return;
        drag.moved = true;
        track.classList.add('dragging');
        try { track.setPointerCapture(e.pointerId); } catch (err) {}
      }
      var dt = Math.max(1, e.timeStamp - drag.t);
      drag.v = drag.v * 0.6 + (dx / dt) * 0.4; // px per ms, smoothed
      drag.x = e.clientX;
      drag.t = e.timeStamp;
      x += dx;
    });
    function end(e) {
      if (!drag || e.pointerId !== drag.id) return;
      if (drag.moved && e.timeStamp - drag.t < 100) push += drag.v * 250; // let it glide on a little
      drag = null;
      track.classList.remove('dragging');
    }
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);

    // no need to move it while it is scrolled out of sight
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) { onScreen = entries[0].isIntersecting; }).observe(track);
    }

    function tick(now) {
      var half = belt.scrollWidth / 2;
      if (x === null) {
        // start with the first still lined up under the strip's title
        var title = document.querySelector('.strip-head .kicker');
        var lead = title ? title.getBoundingClientRect().left - track.getBoundingClientRect().left : 0;
        x = -half + lead;
      }
      var dt = then === null ? 0 : Math.min(0.1, (now - then) / 1000);
      then = now;
      speed += (target - speed) * Math.min(1, dt * 3);
      if (!drag) {
        x += speed * dt;
        var p = push * Math.min(1, dt * 5);
        x += p;
        push -= p;
        if (Math.abs(push) < 0.5) push = 0;
      }
      if (half > 0) {
        while (x >= 0) x -= half;
        while (x < -half) x += half;
      }
      if (onScreen) belt.style.transform = 'translate3d(' + x + 'px, 0, 0)';
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  Site.load('content/work.json')
    .then(function (data) {
      var works = data.works || [];
      works.forEach(function (w, i) { belt.appendChild(frame(w, i)); });
      var count = document.getElementById('frame-count');
      if (count) count.textContent = works.length + (works.length === 1 ? ' frame' : ' frames');
      if (works.length) start(works);
    })
    .catch(function () {
      track.appendChild(el('p', 'load-error', 'The work could not be loaded. Refresh the page to try again.'));
    });
})();
