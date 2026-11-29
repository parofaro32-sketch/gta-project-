// GTA VI — browser world, playable first step.
// Original, code-drawn assets only (no game files ship). Canvas 2D,
// DPR-aware, delta-timed, reduced-motion respected. No dependencies.
(function () {
  "use strict";

  var canvas = document.getElementById("world");
  if (!canvas) return;
  var ctx = canvas.getContext("2d", { alpha: false });

  var scoreEl = document.getElementById("worldScore");
  var winEl = document.getElementById("worldWin");

  var reduce = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---- world config ----
  var BLOCK = 220;      // city block size, px
  var ROAD = 64;        // road width, px
  var GRID = 6;         // blocks per side
  var WORLD = GRID * BLOCK;
  var PICKUP = 34;      // checkpoint pickup radius, px

  // checkpoints sit on road intersections
  var CHECKPOINTS = [
    { i: 1, j: 1 }, { i: 5, j: 1 }, { i: 5, j: 5 },
    { i: 1, j: 5 }, { i: 3, j: 1 }
  ].map(function (c) { return { x: c.i * BLOCK, y: c.j * BLOCK }; });

  // ---- state ----
  var car, cam, keys, raf, last, running, next, time, won;

  function reset() {
    car = { x: WORLD / 2, y: WORLD / 2, a: -Math.PI / 2, v: 0 };
    cam = { x: car.x, y: car.y };
    keys = Object.create(null);
    next = 0;
    time = 0;
    won = false;
    last = 0;
    if (winEl) winEl.hidden = true;
    updateHud();
  }

  function updateHud() {
    if (scoreEl) scoreEl.textContent = next + " / " + CHECKPOINTS.length;
  }

  // ---- sizing ----
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = canvas.clientWidth || window.innerWidth;
    var h = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ---- input ----
  var MAP = {
    ArrowUp: "up", KeyW: "up",
    ArrowDown: "down", KeyS: "down",
    ArrowLeft: "left", KeyA: "left",
    ArrowRight: "right", KeyD: "right"
  };
  function onKey(e, down) {
    var k = MAP[e.code];
    if (!k) return;
    e.preventDefault();
    keys[k] = down;
  }
  function onKeyDown(e) { onKey(e, true); }
  function onKeyUp(e) { onKey(e, false); }
  function onResize() { resize(); }

  // ---- update ----
  function update(dt) {
    if (won) return;
    time += dt;

    var accel = 900, brake = 1400, drag = 0.9, maxV = 420;
    if (keys.up) car.v += accel * dt;
    else if (keys.down) car.v -= brake * dt;
    else car.v *= Math.pow(drag, dt * 60);
    car.v = Math.max(-maxV * 0.4, Math.min(maxV, car.v));

    var turn = 2.6 * dt * Math.min(1, Math.abs(car.v) / 120 + 0.25);
    if (keys.left) car.a -= turn * (car.v < 0 ? -1 : 1);
    if (keys.right) car.a += turn * (car.v < 0 ? -1 : 1);

    car.x += Math.cos(car.a) * car.v * dt;
    car.y += Math.sin(car.a) * car.v * dt;

    var m = 40;
    car.x = Math.max(m, Math.min(WORLD - m, car.x));
    car.y = Math.max(m, Math.min(WORLD - m, car.y));

    // checkpoint pickup
    var target = CHECKPOINTS[next];
    if (target) {
      var dx = target.x - car.x, dy = target.y - car.y;
      if (dx * dx + dy * dy <= PICKUP * PICKUP) {
        next++;
        updateHud();
        if (next >= CHECKPOINTS.length) {
          won = true;
          if (winEl) {
            winEl.textContent = "CITY CLEARED — " + time.toFixed(1) + "s";
            winEl.hidden = false;
          }
        }
      }
    }

    var follow = reduce ? 1 : Math.min(1, dt * 6);
    cam.x += (car.x - cam.x) * follow;
    cam.y += (car.y - cam.y) * follow;
  }

  // ---- draw ----
  function draw() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    ctx.fillStyle = "#0d0018";
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2 - cam.x, h / 2 - cam.y);

    // blocks
    for (var gx = 0; gx < GRID; gx++) {
      for (var gy = 0; gy < GRID; gy++) {
        var bx = gx * BLOCK + ROAD / 2;
        var by = gy * BLOCK + ROAD / 2;
        var bw = BLOCK - ROAD, bh = BLOCK - ROAD;
        ctx.fillStyle = "#1a0033";
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = "rgba(0,229,255,0.35)";
        ctx.lineWidth = 2;
        ctx.strokeRect(bx + 4, by + 4, bw - 8, bh - 8);
      }
    }

    // roads
    ctx.strokeStyle = "#2b0a4a";
    ctx.lineWidth = ROAD;
    ctx.beginPath();
    for (var i = 0; i <= GRID; i++) {
      var p = i * BLOCK;
      ctx.moveTo(p, 0); ctx.lineTo(p, WORLD);
      ctx.moveTo(0, p); ctx.lineTo(WORLD, p);
    }
    ctx.stroke();

    // lane dashes
    ctx.strokeStyle = "rgba(255,211,110,0.5)";
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 16]);
    ctx.beginPath();
    for (var j = 0; j <= GRID; j++) {
      var q = j * BLOCK;
      ctx.moveTo(q, 0); ctx.lineTo(q, WORLD);
      ctx.moveTo(0, q); ctx.lineTo(WORLD, q);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // checkpoints
    for (var c = 0; c < CHECKPOINTS.length; c++) {
      var cp = CHECKPOINTS[c];
      if (c < next) continue;               // collected
      var isTarget = c === next;
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, isTarget ? 16 : 10, 0, Math.PI * 2);
      ctx.fillStyle = isTarget ? "#ffd36e" : "rgba(255,45,149,0.55)";
      ctx.fill();
      if (isTarget) {
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // car
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.a);
    ctx.fillStyle = "#ff2d95";
    ctx.fillRect(-16, -9, 32, 18);
    ctx.fillStyle = "#00e5ff";
    ctx.fillRect(6, -6, 8, 12);
    ctx.restore();

    ctx.restore();
  }

  function frame(t) {
    if (!running) return;
    if (!last) last = t;
    var dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    update(dt);
    draw();
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    reset();
    running = true;
    resize();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("resize", onResize);
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("resize", onResize);
    keys = Object.create(null);
  }

  window.QoinWorld = { start: start, stop: stop, reset: reset };
})();