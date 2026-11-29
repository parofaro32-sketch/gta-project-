// GTA 6-like browser game — 3D city with characters. Step by step.
// Three.js (WebGL, vendored at js/three.min.js, global THREE). Original,
// code-built geometry only — no game files, no external art. Loading screen,
// player character, NPC walkers, traffic.
/* global THREE */

const BLOCK = 40;        // city block size, world units
const ROAD = 12;         // road width
const GRID = 6;          // blocks per side
const WORLD = GRID * BLOCK;
const HALF = WORLD / 2;

const canvasHost = document.getElementById("world3d");
const scoreEl = document.getElementById("worldScore");
const winEl = document.getElementById("worldWin");
const loadEl = document.getElementById("worldLoad");
const loadBar = document.getElementById("worldLoadBar");
const loadStage = document.getElementById("worldLoadStage");

const reduce = window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- three setup ----------
let renderer, scene, camera, clock;
let running = false;
let raf = 0;

const player = {
  group: null, limbs: null,
  x: 0, z: 0, angle: 0, speed: 0, phase: 0,
  radius: 1.2
};
const camOffset = new THREE.Vector3(0, 24, 30);
const camLook = new THREE.Vector3();

let traffic = [];
let peds = [];
let rings = [];
let collected = 0;
let won = false;
let elapsed = 0;

const keys = Object.create(null);

// ---------- helpers ----------
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

function lam(color) {
  return new THREE.MeshLambertMaterial({ color });
}

function box(w, h, d, color) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(color));
}

// ---------- character ----------
function makeCharacter(color) {
  const g = new THREE.Group();
  const skin = 0xf0c9a0;
  const shirt = color;
  const pants = 0x2b2b3a;

  const torso = box(1.3, 1.6, 0.7, shirt);
  torso.position.y = 2.1;
  g.add(torso);

  const head = box(0.8, 0.8, 0.8, skin);
  head.position.y = 3.35;
  g.add(head);

  const armL = box(0.35, 1.4, 0.35, shirt);
  armL.position.set(-0.85, 2.1, 0);
  const armR = box(0.35, 1.4, 0.35, shirt);
  armR.position.set(0.85, 2.1, 0);
  g.add(armL, armR);

  const legL = box(0.45, 1.5, 0.45, pants);
  legL.position.set(-0.35, 0.75, 0);
  const legR = box(0.45, 1.5, 0.45, pants);
  legR.position.set(0.35, 0.75, 0);
  g.add(legL, legR);

  return { group: g, limbs: { armL, armR, legL, legR } };
}

function animateWalk(limbs, phase, amp) {
  const s = Math.sin(phase) * amp;
  limbs.armL.rotation.x = s;
  limbs.armR.rotation.x = -s;
  limbs.legL.rotation.x = -s;
  limbs.legR.rotation.x = s;
}

// ---------- world build ----------
function buildLights() {
  const hemi = new THREE.HemisphereLight(0xffd9b0, 0x2a0a4a, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d0, 1.1);
  sun.position.set(60, 120, 40);
  scene.add(sun);
}

function buildGround() {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD * 1.4, WORLD * 1.4),
    lam(0x14001f)
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  scene.add(ground);

  // road strips
  const roadMat = lam(0x241033);
  for (let i = 0; i <= GRID; i++) {
    const p = -HALF + i * BLOCK;
    const h = new THREE.Mesh(new THREE.BoxGeometry(WORLD, 0.1, ROAD), roadMat);
    h.position.set(0, 0, p);
    scene.add(h);
    const v = new THREE.Mesh(new THREE.BoxGeometry(ROAD, 0.1, WORLD), roadMat);
    v.position.set(p, 0, 0);
    scene.add(v);
  }
}

function buildBlocks() {
  const shades = [0x1a0033, 0x22003f, 0x160029, 0x2a0a4a, 0x241a3a];
  for (let gx = 0; gx < GRID; gx++) {
    for (let gz = 0; gz < GRID; gz++) {
      const cx = -HALF + gx * BLOCK + BLOCK / 2;
      const cz = -HALF + gz * BLOCK + BLOCK / 2;
      const h = rnd(10, 38);
      const b = box(BLOCK - ROAD - 2, h, BLOCK - ROAD - 2, pick(shades));
      b.position.set(cx, h / 2, cz);
      scene.add(b);
    }
  }
}

function buildRings() {
  rings = [];
  const pts = [[1, 1], [5, 1], [5, 5], [1, 5], [3, 1]];
  for (const [i, j] of pts) {
    const m = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.6, 8, 20),
      new THREE.MeshBasicMaterial({ color: 0xffd36e })
    );
    m.rotation.x = Math.PI / 2;
    m.position.set(-HALF + i * BLOCK, 2.2, -HALF + j * BLOCK);
    scene.add(m);
    rings.push(m);
  }
}

function spawnTraffic() {
  traffic = [];
  const colors = [0xff2d95, 0x00e5ff, 0xffd36e, 0x8affc1, 0xc77dff];
  for (let n = 0; n < 14; n++) {
    const i = Math.floor(rnd(0, GRID + 1));
    const j = Math.floor(rnd(0, GRID + 1));
    const nb = neighbors(i, j);
    const t = pick(nb);
    const g = new THREE.Group();
    const body = box(3.2, 1.1, 6, pick(colors));
    body.position.y = 1;
    const cab = box(2.4, 0.9, 2.6, 0x111018);
    cab.position.set(0, 1.8, -0.4);
    g.add(body, cab);
    scene.add(g);
    traffic.push({
      i, j, pi: -1, pj: -1, ti: t[0], tj: t[1],
      x: -HALF + i * BLOCK, z: -HALF + j * BLOCK,
      speed: rnd(8, 16), group: g
    });
  }
}

function spawnPeds() {
  peds = [];
  const colors = [0xf4eef7, 0xffd36e, 0x8affc1, 0xff9e6d, 0x9ad0ff, 0xff8fb1];
  for (let n = 0; n < 22; n++) {
    const ch = makeCharacter(pick(colors));
    scene.add(ch.group);
    peds.push({
      bi: Math.floor(rnd(0, GRID)),
      bj: Math.floor(rnd(0, GRID)),
      t: rnd(0, 4),
      speed: rnd(0.1, 0.3),
      dir: Math.random() < 0.5 ? 1 : -1,
      phase: rnd(0, 6.28),
      limbs: ch.limbs,
      group: ch.group
    });
  }
}

function neighbors(i, j) {
  const out = [];
  if (i > 0) out.push([i - 1, j]);
  if (i < GRID) out.push([i + 1, j]);
  if (j > 0) out.push([i, j - 1]);
  if (j < GRID) out.push([i, j + 1]);
  return out;
}

// ---------- player ----------
function buildPlayer() {
  const ch = makeCharacter(0xff2d95);
  player.group = ch.group;
  player.limbs = ch.limbs;
  player.x = 0; player.z = 0; player.angle = 0;
  scene.add(ch.group);
  ch.group.position.set(0, 0, 0);
}

// ---------- update ----------
function updatePlayer(dt) {
  let ix = 0, iz = 0;
  if (keys.up) iz -= 1;
  if (keys.down) iz += 1;
  if (keys.left) ix -= 1;
  if (keys.right) ix += 1;

  const moving = ix !== 0 || iz !== 0;
  const run = keys.run;
  const maxSpeed = run ? 34 : 20;

  if (moving) {
    const len = Math.hypot(ix, iz) || 1;
    ix /= len; iz /= len;
    player.x += ix * maxSpeed * dt;
    player.z += iz * maxSpeed * dt;
    const target = Math.atan2(ix, iz);
    let d = target - player.angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    player.angle += d * Math.min(1, dt * 12);
    player.phase += dt * maxSpeed * 0.9;
    player.speed = maxSpeed;
  } else {
    player.speed = 0;
  }

  const lim = HALF - 4;
  player.x = Math.max(-lim, Math.min(lim, player.x));
  player.z = Math.max(-lim, Math.min(lim, player.z));

  player.group.position.set(player.x, 0, player.z);
  player.group.rotation.y = player.angle;
  animateWalk(player.limbs, player.phase, moving ? 0.7 : 0);

  // rings
  if (!won) {
    elapsed += dt;
    for (let r = collected; r < rings.length; r++) {
      const dx = rings[r].position.x - player.x;
      const dz = rings[r].position.z - player.z;
      if (dx * dx + dz * dz < 36) {
        scene.remove(rings[r]);
        collected++;
        if (scoreEl) scoreEl.textContent = collected + " / " + rings.length;
        if (collected >= rings.length) {
          won = true;
          if (winEl) {
            winEl.textContent = "CITY CLEARED — " + elapsed.toFixed(1) + "s";
            winEl.hidden = false;
          }
        }
        break;
      }
    }
  }

  // camera chase
  const want = new THREE.Vector3(
    player.x + camOffset.x,
    camOffset.y,
    player.z + camOffset.z
  );
  camera.position.lerp(want, reduce ? 1 : Math.min(1, dt * 4));
  camLook.set(player.x, 2, player.z);
  camera.lookAt(camLook);
}

function updateTraffic(dt) {
  for (const c of traffic) {
    const tx = -HALF + c.ti * BLOCK;
    const tz = -HALF + c.tj * BLOCK;
    let dx = tx - c.x, dz = tz - c.z;
    const dist = Math.hypot(dx, dz) || 1;
    const step = c.speed * dt;
    if (dist <= step) {
      c.x = tx; c.z = tz;
      c.i = c.ti; c.j = c.tj;
      let nb = neighbors(c.i, c.j);
      const fwd = nb.filter((n) => !(n[0] === c.pi && n[1] === c.pj));
      if (fwd.length) nb = fwd;
      const t = pick(nb);
      c.pi = c.i; c.pj = c.j;
      c.ti = t[0]; c.tj = t[1];
    } else {
      c.x += (dx / dist) * step;
      c.z += (dz / dist) * step;
    }
    c.group.position.set(c.x, 0, c.z);
    c.group.rotation.y = Math.atan2(dx, dz);
  }
}

function pedPos(p) {
  const x0 = -HALF + p.bi * BLOCK + ROAD / 2;
  const z0 = -HALF + p.bj * BLOCK + ROAD / 2;
  const w = BLOCK - ROAD, h = BLOCK - ROAD;
  const t = ((p.t % 4) + 4) % 4;
  const seg = Math.floor(t), f = t - seg;
  let x, z;
  if (seg === 0) { x = x0 + w * f; z = z0; }
  else if (seg === 1) { x = x0 + w; z = z0 + h * f; }
  else if (seg === 2) { x = x0 + w * (1 - f); z = z0 + h; }
  else { x = x0; z = z0 + h * (1 - f); }
  return { x, z };
}

function updatePeds(dt) {
  for (const p of peds) {
    p.t += p.dir * p.speed * dt;
    p.phase += dt * 6;
    const pos = pedPos(p);
    p.group.position.set(pos.x, 0, pos.z);
    // face along the walk
    const ahead = pedPos({ bi: p.bi, bj: p.bj, t: p.t + 0.02 * p.dir });
    p.group.rotation.y = Math.atan2(ahead.x - pos.x, ahead.z - pos.z);
    animateWalk(p.limbs, p.phase, 0.6);
  }
}

function update(dt) {
  updatePlayer(dt);
  updateTraffic(dt);
  updatePeds(dt);
  for (const r of rings) r.rotation.z += dt;
}

// ---------- loop ----------
function frame() {
  if (!running) return;
  const dt = Math.min(0.05, clock.getDelta());
  update(dt);
  renderer.render(scene, camera);
  raf = requestAnimationFrame(frame);
}

// ---------- input ----------
const MAP = {
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
  ShiftLeft: "run", ShiftRight: "run"
};
function onKey(e, down) {
  const k = MAP[e.code];
  if (!k) return;
  e.preventDefault();
  keys[k] = down;
}
const onDown = (e) => onKey(e, true);
const onUp = (e) => onKey(e, false);
function onResize() {
  if (!renderer) return;
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

// ---------- loading ----------
let loadTimers = [];
function clearLoad() { loadTimers.forEach(clearTimeout); loadTimers = []; }

function runLoad(done) {
  clearLoad();
  if (loadEl) loadEl.hidden = false;
  const steps = [
    { label: "BUILDING CITY", fn: () => { buildGround(); buildBlocks(); } },
    { label: "SPAWNING TRAFFIC", fn: spawnTraffic },
    { label: "SPAWNING CHARACTERS", fn: spawnPeds },
    { label: "PLACING RINGS", fn: buildRings },
    { label: "WARMING SHADERS", fn: () => {} }
  ];
  let i = 0;
  function step() {
    if (i < steps.length) {
      if (loadStage) loadStage.textContent = steps[i].label;
      if (loadBar) loadBar.style.width = Math.round((i / steps.length) * 100) + "%";
      steps[i].fn();
      i++;
      loadTimers.push(setTimeout(step, reduce ? 0 : 260));
    } else {
      if (loadBar) loadBar.style.width = "100%";
      if (loadStage) loadStage.textContent = "READY";
      loadTimers.push(setTimeout(() => {
        if (loadEl) loadEl.hidden = true;
        done();
      }, reduce ? 0 : 300));
    }
  }
  step();
}

// ---------- lifecycle ----------
function reset() {
  collected = 0; won = false; elapsed = 0;
  player.x = 0; player.z = 0; player.angle = 0; player.phase = 0;
  if (scoreEl) scoreEl.textContent = "0 / 5";
  if (winEl) winEl.hidden = true;
}

function start() {
  if (running) return;
  reset();

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x14001f, 120, 320);
  camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 800);
  camera.position.set(0, 24, 30);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (canvasHost) canvasHost.appendChild(renderer.domElement);

  clock = new THREE.Clock();
  buildLights();
  buildPlayer();

  window.addEventListener("keydown", onDown);
  window.addEventListener("keyup", onUp);
  window.addEventListener("resize", onResize);

  running = true;
  runLoad(() => {
    clock.getDelta();
    raf = requestAnimationFrame(frame);
  });
}

function stop() {
  running = false;
  cancelAnimationFrame(raf);
  clearLoad();
  window.removeEventListener("keydown", onDown);
  window.removeEventListener("keyup", onUp);
  window.removeEventListener("resize", onResize);
  if (loadEl) loadEl.hidden = true;
  if (renderer) {
    renderer.dispose();
    if (renderer.domElement && renderer.domElement.parentNode) {
      renderer.domElement.parentNode.removeChild(renderer.domElement);
    }
    renderer = null;
  }
  scene = null;
  camera = null;
  keys = Object.create(null);
}

window.QoinGame3D = { start, stop, reset };