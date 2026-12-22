// Wet blue paint for the landing sheet. Strokes are smooth and wet: they swell
// where the hand slows down, and paint that pools there runs down the paper in drips.
// The brush splats where it lands, and a fast or sudden move throws strings of it that snap into beads.
(function () {
  var canvas = document.getElementById('paper');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var layer = document.createElement('canvas'); // paint that is still moving
  layer.className = 'wet';
  layer.setAttribute('aria-hidden', 'true');
  canvas.after(layer);
  var live = layer.getContext('2d');
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var COLOR = '#2B3FA0';
  var down = false;
  var pts = [];      // recent points of the current stroke, for smoothing
  var width = 10;
  var pool = 0;      // paint gathering under the brush while it moves slowly
  var drips = [];
  var running = false;
  var vel = { x: 0, y: 0, t: 0, speed: 0 }; // smoothed brush motion, px per ms
  var lastFling = 0;
  var along = 0;     // length of the stroke so far
  var sunk = null;   // last point along it that was left to sag
  var phase = 0;

  function fit() {
    var r = canvas.getBoundingClientRect();
    var w = Math.max(1, Math.round(r.width * dpr));
    var h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width === w && canvas.height === h) return;
    var keep = null;
    if (canvas.width > 1) {
      keep = document.createElement('canvas');
      keep.width = canvas.width;
      keep.height = canvas.height;
      keep.getContext('2d').drawImage(canvas, 0, 0);
    }
    canvas.width = layer.width = w;
    canvas.height = layer.height = h;
    if (keep) ctx.drawImage(keep, 0, 0);
  }

  function setup(c) {
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = COLOR;
    c.fillStyle = COLOR;
    c.globalAlpha = 1;
  }

  function point(e) {
    var r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function blob(x, y, r) {
    setup(ctx);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // a soft, uneven round of paint: a few gentle lobes joined by smooth curves.
  // droop is how far gravity has pulled its lower side down, like a pear.
  function splat(c, x, y, r, k, droop) {
    var n = 16, xs = [], ys = [];
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2;
      var rr = r * (1 + 0.08 * Math.sin(a * 2 + k) + 0.05 * Math.sin(a * 3 + k * 1.7));
      xs.push(x + Math.cos(a) * rr);
      ys.push(y + Math.sin(a) * rr + (droop || 0) * Math.pow((1 + Math.sin(a)) / 2, 1.6));
    }
    c.beginPath();
    c.moveTo((xs[n - 1] + xs[0]) / 2, (ys[n - 1] + ys[0]) / 2);
    for (var j = 0; j < n; j++) {
      var q = (j + 1) % n;
      c.quadraticCurveTo(xs[j], ys[j], (xs[j] + xs[q]) / 2, (ys[j] + ys[q]) / 2);
    }
    c.closePath();
    c.fill();
  }

  // Splashes move like thick paint. While they move they live on their own layer,
  // redrawn every frame, so a string of paint can thin, snap and pull back into a
  // bead. Once still, they are painted onto the sheet for good.
  // Gravity pulls on all of it, and by weight: small beads stick where they land,
  // bigger ones and thick strokes sag, and the heaviest paint runs.
  var blobs = [];    // paint that has landed and is still spreading or sagging
  var strands = [];  // paint in flight
  var sags = [];     // the wet lower edge of thick strokes
  var MAX_MOVING = 90;

  function ease(t) { t = Math.min(1, Math.max(0, t)); return 1 - Math.pow(1 - t, 3); }

  function smooth(t) { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }

  // from: how far it has already spread when it lands (1 = fully)
  function land(x, y, r, from, k) {
    blobs.push({
      x: x, y: y, r: r, from: from, k: k, age: 0,
      dur: 1100 + r * 60,
      droop: r * Math.min(0.75, 0.12 + r * 0.045) * (0.8 + Math.random() * 0.4)
    });
    wake();
  }

  // A thick stroke creeps down after it is laid, more in some places than
  // others, so its lower edge ends up softly uneven. from and to are points
  // along it: { x, y, h: half its width, d: how far it will sink there }.
  function addSag(from, to) {
    sags.push({ from: from, to: to, age: 0 });
    wake();
  }

  function sink(p, h, along) {
    var wave = (2 + Math.sin(along / 19 + phase) + Math.sin(along / 43 + phase * 2)) / 4;
    return { x: p.x, y: p.y, h: h, d: h * h * 0.085 * (0.1 + wave * wave) };
  }

  function drawSag(c, g, t) {
    c.lineWidth = g.from.h + g.to.h;
    c.beginPath();
    c.moveTo(g.from.x, g.from.y + g.from.d * t);
    c.lineTo(g.to.x, g.to.y + g.to.d * t);
    c.stroke();
  }

  // throw paint from (x, y) at angle a; it comes to rest about d px away as a
  // bead of radius r. root is how thick the paint is where it leaves.
  function strand(x, y, a, d, r, root) {
    if (strands.length >= MAX_MOVING) return;
    strands.push({
      x: x, y: y, a: a, d: d, r: r, root: root,
      bend: (Math.random() - 0.5) * d * 0.15,
      drop: 7 + d * 0.38,                // how far it falls on the way
      age: 0,
      dur: 700 + d * 4 + Math.random() * 160,
      snap: 0.3 + Math.random() * 0.2,   // when the string breaks, as a share of dur
      cut: 0.3 + Math.random() * 0.3,    // where along it
      k: Math.random() * 6
    });
    wake();
  }

  // the brush hitting the paper: a blob that spreads and pushes out two or
  // three short fingers, which break off as beads
  function landing(x, y, size) {
    land(x, y, size, 0.5, Math.random() * 6);
    var n = 2 + Math.floor(Math.random() * 2);
    var turn = Math.random() * 6;
    for (var i = 0; i < n; i++) {
      var a = turn + (i + Math.random() * 0.8) / n * Math.PI * 2;
      var d = size * (1.6 + Math.random() * 0.8);
      strand(x, y, a, d, size * (0.13 + Math.random() * 0.2), size * 0.5);
    }
  }

  // paint thrown off a moving brush: it fans out ahead along the motion, the
  // faster the move the further and the more of it
  function fling(x, y, dx, dy, speed, w) {
    var ang = Math.atan2(dy, dx);
    var n = Math.min(3, Math.round(1 + speed * 0.5 + Math.random() * 0.6));
    var reach = Math.min(70, 16 + speed * 18);
    for (var i = 0; i < n; i++) {
      var far = Math.random();
      var r = 2.6 + Math.random() * Math.random() * 5 * (1 - far * 0.5);
      strand(x, y, ang + (Math.random() - 0.5) * 0.7, 14 + far * reach, r, w * 0.45);
    }
  }

  // one piece of paint in flight, drawn as a single smooth outline
  function drawStrand(c, s) {
    var t = s.age / s.dur;
    var go = ease(t);      // the throw: fast, then dragging to a stop
    var fall = smooth(t);  // gravity: slow to take hold, then winning
    var cos = Math.cos(s.a), sin = Math.sin(s.a);
    var len = s.d * go;
    var r = s.r * (0.75 + 0.25 * go);
    var off = ease((t - s.snap) / 0.45);  // 0 whole, 1 pulled back
    var neck = Math.min(s.root, r) * (0.9 - 0.5 * go);

    function at(u) {
      var l = len * u, side = s.bend * go * u * u;
      return [s.x + cos * l - sin * side, s.y + sin * l + cos * side + s.drop * fall * (u * u + 0.5 * u * (1 - u))];
    }
    function piece(from, to, tipFrom, tipTo) {
      var n = 22, left = [], right = [];
      for (var i = 0; i <= n; i++) {
        var u = from + (to - from) * i / n;
        var p = at(u), q = at(u + 0.01), z = at(u - 0.01);
        var m = Math.hypot(q[0] - z[0], q[1] - z[1]) || 1;
        var nx = -(q[1] - z[1]) / m, ny = (q[0] - z[0]) / m;
        var e0 = u * len / (s.root * 1.3), e1 = (1 - u) * len / (r * 1.7);
        // thick at both ends, thin in between
        var h = neck + (s.root - neck) * Math.exp(-e0 * e0) + Math.max(0, r - neck) * Math.exp(-e1 * e1);
        h = Math.min(h, Math.max(s.root, r));
        // where the string snapped, each end closes to a soft tip
        if (tipFrom) h *= Math.sqrt(Math.min(1, i / n * 1.4));
        if (tipTo) h *= Math.sqrt(Math.min(1, (n - i) / n * 1.4));
        left.push([p[0] + nx * h, p[1] + ny * h]);
        right.push([p[0] - nx * h, p[1] - ny * h]);
      }
      var pts = left.concat(right.reverse());
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      for (var j = 1; j < pts.length; j++) c.lineTo(pts[j][0], pts[j][1]);
      c.closePath();
      c.fill();
    }

    if (len > 0.5) {
      if (off <= 0) piece(0, 1, false, false);
      else if (off < 1) {
        piece(0, s.cut * (1 - off), false, true);
        piece(s.cut + (1 - s.cut) * off, 1, true, false);
      }
    }
    var head = at(1);
    splat(c, head[0], head[1], r, s.k);
    return head;
  }

  function flow(ms) {
    live.setTransform(1, 0, 0, 1, 0, 0);
    live.clearRect(0, 0, layer.width, layer.height);
    setup(live);
    setup(ctx);
    sags = sags.filter(function (g) {
      g.age += ms;
      var t = g.age / 1900, done = t >= 1;
      drawSag(done ? ctx : live, g, smooth(t));
      return !done;
    });
    strands = strands.filter(function (s) {
      s.age = Math.min(s.dur, s.age + ms);
      var done = s.age >= s.dur;
      var head = drawStrand(live, s);
      if (done) land(head[0], head[1], s.r, 1, s.k);
      return !done;
    });
    blobs = blobs.filter(function (b) {
      b.age += ms;
      var t = b.age / b.dur, done = t >= 1;
      splat(done ? ctx : live, b.x, b.y, b.r * (b.from + (1 - b.from) * ease(t * 1.3)), b.k, b.droop * smooth(t));
      return !done;
    });
  }

  function addDrip(x, y, size) {
    drips.push({
      x: x, y: y, k: Math.random() * 6,
      r: Math.max(1.6, size),        // half the drip's width
      v: 0,                          // px per 60th of a second
      paint: 12 + size * 6 + Math.random() * 40 // how far it can run
    });
    wake();
  }

  function busy() { return drips.length || blobs.length || strands.length || sags.length; }

  function wake() {
    if (reduce) {
      // no motion: let everything settle at once
      if (running) return;
      running = true;
      for (var g = 0; g < 2000 && busy(); g++) { flow(16); tick(16); }
      running = false;
      return;
    }
    if (!running) { running = true; requestAnimationFrame(loop); }
  }

  // A run: a heavy bead hangs, lets go, gathers speed, and slows as it leaves
  // its paint behind in the trail. The heavier the bead, the faster it falls.
  function tick(ms) {
    var f = ms / 16;
    drips = drips.filter(function (d) {
      var left = Math.min(1, d.paint / 28);
      d.v += ((0.2 + d.r * d.r * 0.09) * left - d.v) * Math.min(1, 0.045 * f);
      var step = Math.max(0.04, d.v) * f;
      var nx = d.x + Math.sin(d.y * 0.05 + d.k) * 0.06 * step;
      ctx.lineWidth = d.r * (1.35 + 0.35 * left);
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(nx, d.y + step);
      ctx.stroke();
      d.x = nx;
      d.y += step;
      d.paint -= step;
      d.r = Math.max(0.9, d.r * (1 - 0.0012 * f));
      var done = d.paint < 1;
      splat(done ? ctx : live, d.x, d.y, d.r * 1.12, d.k, d.r * 0.7);
      return !done;
    });
  }

  var before = 0;
  function loop(now) {
    // real time, so the paint is as thick on a 120 Hz screen as on a 60 Hz one
    var ms = before ? Math.min(40, now - before) : 16;
    before = now;
    flow(ms);
    tick(ms);
    if (busy()) requestAnimationFrame(loop);
    else { running = false; before = 0; }
  }

  function segment(a, b, c, wA, wB) {
    // quadratic curve between the midpoints of a-b and b-c, drawn in small steps
    // so the width can swell and thin smoothly
    var m1x = (a.x + b.x) / 2, m1y = (a.y + b.y) / 2;
    var m2x = (b.x + c.x) / 2, m2y = (b.y + c.y) / 2;
    var len = Math.hypot(m2x - m1x, m2y - m1y);
    var steps = Math.max(1, Math.ceil(len / 2));
    var px = m1x, py = m1y;
    setup(ctx);
    for (var s = 1; s <= steps; s++) {
      var t = s / steps, u = 1 - t;
      var x = u * u * m1x + 2 * u * t * b.x + t * t * m2x;
      var y = u * u * m1y + 2 * u * t * b.y + t * t * m2y;
      ctx.lineWidth = wA + (wB - wA) * t;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(x, y);
      ctx.stroke();
      px = x; py = y;
    }
  }

  canvas.addEventListener('pointerdown', function (e) {
    fit();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    down = true;
    var p = point(e);
    pts = [p, p];
    width = 12;
    pool = 0;
    along = 0;
    sunk = null;
    phase = Math.random() * 6;
    vel = { x: 0, y: 0, t: e.timeStamp, speed: 0 };
    landing(p.x, p.y, 11 + Math.random() * 6);
  });

  canvas.addEventListener('pointermove', function (e) {
    if (!down) return;
    var events = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    if (!events.length) events = [e];
    for (var i = 0; i < events.length; i++) {
      var p = point(events[i]);
      var last = pts[pts.length - 1];
      var dist = Math.hypot(p.x - last.x, p.y - last.y);
      if (dist < 1) continue;
      var prevW = width;
      var ev = events[i];
      var dt = Math.max(1, ev.timeStamp - vel.t);
      var vx = (p.x - last.x) / dt, vy = (p.y - last.y) / dt;
      // a sharp turn at speed throws paint off the brush, like a flick of the wrist
      var turn = vel.speed > 1.1 && (vx * vel.x + vy * vel.y) < 0.2 * vel.speed * Math.hypot(vx, vy);
      var oldX = vel.x, oldY = vel.y, oldSpeed = vel.speed;
      vel.x += (vx - vel.x) * 0.4;
      vel.y += (vy - vel.y) * 0.4;
      vel.speed = Math.hypot(vel.x, vel.y);
      vel.t = ev.timeStamp;
      if (turn && ev.timeStamp - lastFling > 400) {
        // from the painted corner, which the smoothing rounds off a little
        var pre = pts[pts.length - 2] || last;
        fling((pre.x + 6 * last.x + p.x) / 8, (pre.y + 6 * last.y + p.y) / 8, oldX, oldY, oldSpeed, width);
        lastFling = ev.timeStamp;
      }
      // slow hand = fat, wet stroke; fast hand = thin, stretched stroke
      var target = Math.max(4, 20 - dist * 0.7);
      width += (target - width) * 0.2;
      pts.push(p);
      if (pts.length > 3) pts.shift();
      segment(pts[0], pts[1], pts[2] || p, prevW, width);

      along += dist;
      if (pts.length > 2 && (!sunk || along - sunk.along > 5)) {
        var on = { x: (pts[0].x + 6 * pts[1].x + pts[2].x) / 8, y: (pts[0].y + 6 * pts[1].y + pts[2].y) / 8 };
        var next = sink(on, width / 2, along);
        next.along = along;
        if (sunk && width > 7) addSag(sunk, next);
        sunk = next;
      }

      pool += Math.max(0, 4 - dist) * 0.025;
      if (pool > 1 && Math.random() < 0.25) {
        addDrip(p.x + (Math.random() - 0.5) * width * 0.4, p.y + width * 0.3, width * (0.18 + Math.random() * 0.12));
        pool = 0;
      }
    }
  });

  function end() {
    if (!down) return;
    down = false;
    var p = pts[pts.length - 1];
    if (!p) return;
    // the smoothed stroke stops half a step short of the hand: finish it
    var q = pts[pts.length - 2] || p;
    setup(ctx);
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo((q.x + p.x) / 2, (q.y + p.y) / 2);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    blob(p.x, p.y, width * 0.6);
    // lifted while still moving: the brush flicks its paint on ahead
    if (vel.speed > 1.1 && performance.now() - vel.t < 80) fling(p.x, p.y, vel.x, vel.y, vel.speed, width);
    // the paint left on the brush runs off where it was lifted
    var n = Math.random() < 0.2 ? 1 : 0;
    for (var i = 0; i < n; i++) {
      addDrip(p.x + (Math.random() - 0.5) * width * 0.6, p.y + width * 0.3, width * (0.2 + Math.random() * 0.12));
    }
    pts = [];
  }
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  window.addEventListener('resize', fit);
  fit();

  // Hint that the name leads in: underline it shortly after the first stroke,
  // or after a while if the visitor hasn't touched the paper at all.
  var name = document.querySelector('.name');
  var hinted = false;
  var timer = null;
  function hint() {
    if (hinted || !name) return;
    if (down) { schedule(800); return; } // never mid-stroke
    hinted = true;
    name.classList.add('hint');
  }
  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(hint, ms);
  }
  schedule(5000);
  canvas.addEventListener('pointerup', function () { if (!hinted) schedule(1000); });
})();
