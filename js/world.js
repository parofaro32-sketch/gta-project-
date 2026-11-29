// GTA 6-like browser game — living city, step by step.
// Map + player car + NPC traffic + pedestrians + loading screen.
// Original, code-drawn assets only. Canvas 2D, DPR-aware, delta-timed,
// reduced-motion respected. No dependencies, no external assets.
(function () {
  "use strict";

  var canvas = document.getElementById("world");
  if (!canvas) return;
  var ctx = canvas.getContext("2d", { alpha: false });

  var scoreEl = document.getElementById("worldScore");
  var winEl = document.getElementById("worldWin");
  var loadEl = document.getElementById("worldLoad");
  var loadBar = document.getElementById("worldLoadBar");
  var loadStage = document.getElementById("worldLoadStage");

  var reduce = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---- world config ----
  var BLOCK = 220;      // city block size, px
  var ROAD = 64;        // road width, px
  var GRID = 6;         // blocks per side
  var WORLD = GRID * BLOCK;
  var PICKUP = 34;      // checkpoint pickup radius, px

  var CHECKPOINTS = [
    { i: 1, j: 1 }, { i: 5, j: 1 }, { i: 5, j: 5 },
    { i: 1, j: 5 }, { i: 3, j: 1 }
  ].map(function (c) { return { x: c.i * BLOCK, y: c.j * BLOCK }; });

  var CAR_COLORS = ["#ff2d95", "#00e5ff", "#ffd36e", "#8affc1", "#c77dff", "#ff9e6d"];
  var PED_COLORS = ["#f4eef7", "#ffd36e", "#8affc1", "#ff9e6d", "#9ad0ff", "#ff8fb1"];

  // ---- state ----
  var car, cam, keys, raf, last, running, next, time, won;
  var traffic = [], peds = [], blocks = [];
  var loadTimers = [];

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  function clearLoadTimers() {
    loadTimers.forEach(clearTimeout);
    loadTimers = [];
  }

  function neighbors(i, j) {
    var out = [];
    if (i > 0) out.push([i - 1, j]);
    if (i < GRID) out.push([i + 1, j]);
    if (j > 0) out.push([i, j - 1]);
    if (j < GRID) out.push([i, j + 1]);
    return out;
  }

  function buildBlocks() {
    blocks = [];
    var shades = ["#1a0033", "#22003f", "#160029", "#2a0a4a"];
    for (var gx = 0; gx < GRID; gx++) {
      blocks[gx] = [];
      for (var gy = 0; gy < GRID; gy++) {
        blocks[gx][gy] = pick(shades);
      }
    }
  }

  function spawnTraffic() {
    traffic = [];
    for (var n = 0; n < 16; n++) {
      var i = Math.floor(rnd(0, GRID + 1));
      var j = Math.floor(rnd(0, GRID + 1));
      var nb = neighbors(i, j);
      var t = pick(nb);
      traffic.push({
        i: i, j: j, pi: -1, pj: -1,
        ti: t[0], tj: t[1],
        x: i * BLOCK, y: j * BLOCK,
        speed: rnd(55, 115),
        color: pick(CAR_COLORS)
      });
    }
  }

  function spawnPeds() {
    peds = [];
    for (var n = 0; n < 44; n++) {
      peds.push({
        bi: Math.floor(rnd(0, GRID)),
        bj: Math.floor(rnd(0, GRID)),
        t: rnd(0, 4),
        speed: rnd(0.12, 0.35),
        dir: Math.random() < 0.5 ? 1 : -1,
        color: pick(PED_COLORS)
      });
    }
  }

  function reset() {
    car = { x: WORLD / 2, y: WORLD / 2, a: -Math.PI / 2, v: 0 };
    cam = { x: car.x, y: car.y };
    keys = Object.create(null);
    next = 0; time = 0; won = false; last = 0;
    traffic = []; peds = [];
    if (winEl) winEl.hidden = true;
    buildBlocks();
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
  function updatePlayer(dt) {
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

    var target = CHECKPOINTS[next];
    if (target) {
      var dx = target.x - car.x, dy = target.y - car.y;
      if (dx * dx + dy * dy <= PICKUP * PICKUP) {
        next++; updateHud();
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

  function updateTraffic(dt) {
    for (var k = 0; k < traffic.length; k++) {
      var c = traffic[k];
      var tx = c.ti * BLOCK, ty = c.tj * BLOCK;
      var dx = tx - c.x, dy = ty - c.y;
      var dist = Math.hypot(dx, dy) || 1;
      var step = c.speed * dt;
      if (dist <= step) {
        c.x = tx; c.y = ty;
        c.i = c.ti; c.j = c.tj;
        var nb = neighbors(c.i, c.j);
        var fwd = nb.filter(function (n) { return !(n[0] === c.pi && n[1] === c.pj); });
        if (fwd.length) nb = fwd;
        var t = pick(nb);
        c.pi = c.i; c.pj = c.j;
        c.ti = t[0]; c.tj = t[1];
      } else {
        c.x += (dx / dist) * step;
        c.y += (dy / dist) * step;
      }
    }
  }

  function updatePeds(dt) {
    for (var k = 0; k < peds.length; k++) peds[k].t += peds[k].dir * peds[k].speed * dt;
  }

  function update(dt) {
    updatePlayer(dt);
    updateTraffic(dt);
    updatePeds(dt);
  }

  // ---- draw helpers ----
  function pedPos(p) {
    var x0 = p.bi * BLOCK + ROAD / 2, y0 = p.bj * BLOCK + ROAD / 2;
    var w = BLOCK - ROAD, h = BLOCK - ROAD;
    var t = ((p.t % 4) + 4) % 4;
    var seg = Math.floor(t), f = t - seg, x, y;
    if (seg === 0) { x = x0 + w * f; y = y0; }
    else if (seg === 1) { x = x0 + w; y = y0 + h * f; }
    else if (seg === 2) { x = x0 + w * (1 - f); y = y0 + h; }
    else { x = x0; y = y0 + h * (1 - f); }
    return { x: x, y: y };
  }

  function drawCar(x, y, angle, color, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.fillRect(-16 * s, -9 * s, 32 * s, 18 * s);
    ctx.fillStyle = "rgba(0,229,255,0.9)";
    ctx.fillRect(6 * s, -6 * s, 8 * s, 12 * s);
    ctx.restore();
  }

  function inView(x, y, w, h, pad) {
    var cx = cam.x, cy = cam.y;
    return Math.abs(x - cx) < w / 2 + pad && Math.abs(y - cy) < h / 2 + pad;
  }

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
        ctx.fillStyle = blocks[gx][gy];
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = "rgba(0,229,255,0.35)";
        ctx.lineWidth = 2;
        ctx.strokeRect(bx + 4, by + 4, bw - 8, bh - 8);
        // a little roof detail
        ctx.fillStyle = "rgba(255,45,149,0.12)";
        ctx.fillRect(bx + bw * 0.25, by + bh * 0.25, bw * 0.5, bh * 0.5);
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
      if (c < next) continue;
      var cp = CHECKPOINTS[c];
      var isTarget = c === next;
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, isTarget ? 16 : 10, 0, Math.PI * 2);
      ctx.fillStyle = isTarget ? "#ffd36e" : "rgba(255,45,149,0.55)";
      ctx.fill();
      if (isTarget) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke(); }
    }

    // pedestrians
    for (var pi = 0; pi < peds.length; pi++) {
      var pp = pedPos(peds[pi]);
      if (!inView(pp.x, pp.y, w, h, 20)) continue;
      ctx.fillStyle = peds[pi].color;
      ctx.fillRect(pp.x - 2, pp.y - 2, 4, 4);
    }

    // traffic
    for (var ti = 0; ti < traffic.length; ti++) {
      var tc = traffic[ti];
      if (!inView(tc.x, tc.y, w, h, 40)) continue;
      var ang = Math.atan2(tc.tj * BLOCK - tc.y, tc.ti * BLOCK - tc.x);
      drawCar(tc.x, tc.y, ang, tc.color, 0.8);
    }

    // player
    drawCar(car.x, car.y, car.a, "#ff2d95", 1);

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

  // ---- loading screen ----
  function runLoad(done) {
    clearLoadTimers();
    loadEl.hidden = false;
    var steps = [
      { label: "BUILDING CITY", fn: function () {} },
      { label: "SPAWNING TRAFFIC", fn: spawnTraffic },
      { label: "SPAWNING PEDESTRIANS", fn: spawnPeds },
      { label: "WARMING SHADERS", fn: function () {} }
    ];
    var i = 0;
    function step() {
      if (i < steps.length) {
        loadStage.textContent = steps[i].label;
        loadBar.style.width = Math.round((i / steps.length) * 100) + "%";
        steps[i].fn();
        i++;
        loadTimers.push(setTimeout(step, reduce ? 0 : 280));
      } else {
        loadBar.style.width = "100%";
        loadStage.textContent = "READY";
        loadTimers.push(setTimeout(function () {
          loadEl.hidden = true;
          done();
        }, reduce ? 0 : 320));
      }
    }
    step();
  }

  function bind() {
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("resize", onResize);
  }
  function unbind() {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("resize", onResize);
  }

  function start() {
    if (running) return;
    reset();
    resize();
    bind();
    running = true;
    runLoad(function () {
      last = 0;
      raf = requestAnimationFrame(frame);
    });
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    clearLoadTimers();
    unbind();
    if (loadEl) loadEl.hidden = true;
    keys = Object.create(null);
  }

  window.QoinWorld = { start: start, stop: stop, reset: reset };
})();