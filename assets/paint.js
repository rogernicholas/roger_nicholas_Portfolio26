// Wet blue paint for the landing sheet. Strokes are smooth and wet: they swell
// where the hand slows down, and paint that pools there runs down the paper in drips.
// The brush splats where it lands, and a fast or sudden move flings droplets off it.
(function () {
  var canvas = document.getElementById('paper');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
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
    canvas.width = w;
    canvas.height = h;
    if (keep) ctx.drawImage(keep, 0, 0);
  }

  function setup() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = COLOR;
    ctx.fillStyle = COLOR;
    ctx.globalAlpha = 1;
  }

  function point(e) {
    var r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function blob(x, y, r) {
    setup();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // an uneven round of paint: a circle whose edge wobbles a little
  function splat(x, y, r) {
    setup();
    var n = 24, k = Math.random() * 6;
    ctx.beginPath();
    for (var i = 0; i <= n; i++) {
      var a = (i / n) * Math.PI * 2;
      var rr = r * (0.82 + 0.18 * Math.sin(a * 3 + k) * Math.cos(a * 2 - k) + Math.random() * 0.14);
      var px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  // a droplet in flight lands as a teardrop: round head, thin tail pointing
  // back where it came from
  function droplet(x, y, r, ang, stretch) {
    setup();
    var tail = r * stretch;
    var bx = x - Math.cos(ang) * tail, by = y - Math.sin(ang) * tail;
    var nx = -Math.sin(ang), ny = Math.cos(ang);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(x - Math.cos(ang) * r + nx * r, y - Math.sin(ang) * r + ny * r, x + nx * r, y + ny * r);
    ctx.arc(x, y, r, ang + Math.PI / 2, ang - Math.PI / 2, true);
    ctx.quadraticCurveTo(x - Math.cos(ang) * r - nx * r, y - Math.sin(ang) * r - ny * r, bx, by);
    ctx.fill();
  }

  // the brush hitting the paper: a splat with a ring of small spatters
  function landing(x, y, size) {
    splat(x, y, size);
    var n = 3 + Math.floor(Math.random() * 6);
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var d = size * (1.3 + Math.random() * Math.random() * 3.2);
      var r = Math.max(1.2, size * (0.42 - (d / size) * 0.07) * (0.45 + Math.random() * 0.7));
      droplet(x + Math.cos(a) * d, y + Math.sin(a) * d, r, a, 0.6 + Math.random() * 1.6);
    }
  }

  // paint thrown off a moving brush: droplets fan out ahead along the motion,
  // the faster the move the further and the more of them
  function fling(x, y, dx, dy, speed, w) {
    var ang = Math.atan2(dy, dx);
    var n = Math.min(12, Math.round(2 + speed * 2.5 + Math.random() * 3));
    for (var i = 0; i < n; i++) {
      var a = ang + (Math.random() - 0.5) * 0.9;
      var d = w * 0.8 + Math.random() * Math.random() * (30 + speed * 45);
      var r = (1.1 + Math.random() * Math.random() * 5.5) * (1 - Math.min(0.6, d / 260));
      var sx = x + Math.cos(a) * d + (Math.random() - 0.5) * w;
      var sy = y + Math.sin(a) * d + (Math.random() - 0.5) * w;
      droplet(sx, sy, r, a, 0.6 + Math.random() * 1.8 + speed * 0.5);
      // now and then a bigger drop lands heavy enough to run
      if (r > 2.6 && Math.random() < 0.12) addDrip(sx, sy + r * 0.5, r * 0.55);
    }
  }

  function addDrip(x, y, size) {
    drips.push({
      x: x, y: y,
      r: Math.max(1.6, size),        // half the drip's width
      v: 0.4 + Math.random() * 0.6,  // px per frame
      paint: 12 + size * 6 + Math.random() * 40 // how far it can run
    });
    if (reduce) { while (drips.length) tick(true); return; }
    if (!running) { running = true; requestAnimationFrame(loop); }
  }

  function tick() {
    setup();
    for (var i = drips.length - 1; i >= 0; i--) {
      var d = drips[i];
      var ny = d.y + d.v;
      var nx = d.x + (Math.random() - 0.5) * 0.35;
      ctx.lineWidth = d.r * 2;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      d.paint -= d.v;
      d.x = nx;
      d.y = ny;
      // runs faster while heavy, then slows and thins as it empties
      d.v = Math.min(3, d.v * 1.015 + 0.01) * (d.paint < 30 ? 0.94 : 1);
      d.r = Math.max(0.9, d.r * 0.9985);
      if (d.paint <= 0 || d.v < 0.08) {
        blob(d.x, d.y, d.r * 1.45); // bead at the end of the run
        drips.splice(i, 1);
      }
    }
  }

  function loop() {
    tick();
    if (drips.length) requestAnimationFrame(loop);
    else running = false;
  }

  function segment(a, b, c, wA, wB) {
    // quadratic curve between the midpoints of a-b and b-c, drawn in small steps
    // so the width can swell and thin smoothly
    var m1x = (a.x + b.x) / 2, m1y = (a.y + b.y) / 2;
    var m2x = (b.x + c.x) / 2, m2y = (b.y + c.y) / 2;
    var len = Math.hypot(m2x - m1x, m2y - m1y);
    var steps = Math.max(1, Math.ceil(len / 2));
    var px = m1x, py = m1y;
    setup();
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
    vel = { x: 0, y: 0, t: e.timeStamp, speed: 0 };
    landing(p.x, p.y, 9 + Math.random() * 5);
  });

  canvas.addEventListener('pointermove', function (e) {
    if (!down) return;
    var events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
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
      var turn = vel.speed > 0.6 && (vx * vel.x + vy * vel.y) < 0.2 * vel.speed * Math.hypot(vx, vy);
      var oldX = vel.x, oldY = vel.y, oldSpeed = vel.speed;
      vel.x += (vx - vel.x) * 0.4;
      vel.y += (vy - vel.y) * 0.4;
      vel.speed = Math.hypot(vel.x, vel.y);
      vel.t = ev.timeStamp;
      if (ev.timeStamp - lastFling > 90) {
        if (turn) {
          fling(last.x, last.y, oldX, oldY, oldSpeed, width);
          lastFling = ev.timeStamp;
        } else if (vel.speed > 2.2 && Math.random() < 0.08) {
          fling(p.x, p.y, vel.x, vel.y, vel.speed * 0.5, width);
          lastFling = ev.timeStamp;
        }
      }
      // slow hand = fat, wet stroke; fast hand = thin, stretched stroke
      var target = Math.max(4, 20 - dist * 0.7);
      width += (target - width) * 0.2;
      pts.push(p);
      if (pts.length > 3) pts.shift();
      segment(pts[0], pts[1], pts[2] || p, prevW, width);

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
    blob(p.x, p.y, width * 0.6);
    // lifted while still moving: the brush flicks its paint on ahead
    if (vel.speed > 0.9 && performance.now() - vel.t < 80) fling(p.x, p.y, vel.x, vel.y, vel.speed, width);
    // the paint left on the brush runs off where it was lifted
    var n = Math.random() < 0.4 ? 1 : 0;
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
