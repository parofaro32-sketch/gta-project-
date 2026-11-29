// GTA 6-like browser game — high-fidelity 3D city. Step by step.
// Three.js r128 (vendored, global THREE). Standard materials, shadows,
// tone mapping, procedural textures, rounded characters. Original
// code-built geometry only — no game files, no external art.
/* global THREE */

const BLOCK = 44;
const ROAD = 13;
const GRID = 6;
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

let renderer, scene, camera, clock;
let running = false;
let raf = 0;

const player = { group: null, limbs: null, x: 0, z: 0, angle: 0, phase: 0 };
const camOffset = new THREE.Vector3(0, 26, 34);
const camLook = new THREE.Vector3();

let traffic = [];
let peds = [];
let rings = [];
let collected = 0;
let won = false;
let elapsed = 0;

const keys = Object.create(null);

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ---------- procedural textures ----------
function canvasTex(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 4;
  return t;
}

function buildingTexture(base, lit) {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const cols = 4, rows = 8;
    const cw = w / cols, ch = h / rows;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const on = Math.random() < 0.5;
        g.fillStyle = on ? lit : "rgba(0,0,0,0.35)";
        g.fillRect(x * cw + cw * 0.2, y * ch + ch * 0.2, cw * 0.6, ch * 0.6);
      }
    }
  });
}

function asphaltTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#1b1b22";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      const v = 20 + Math.random() * 30;
      g.fillStyle = `rgba(${v},${v},${v + 6},0.5)`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    g.strokeStyle = "rgba(255,211,110,0.55)";
    g.lineWidth = 4;
    g.setLineDash([18, 22]);
    g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
  });
}

function groundTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#0f2a17";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      const v = 20 + Math.random() * 40;
      g.fillStyle = `rgba(${v * 0.4},${v},${v * 0.5},0.5)`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  });
}

function skyTexture() {
  return canvasTex(16, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, "#2b0a4a");
    grd.addColorStop(0.55, "#7a1f7a");
    grd.addColorStop(0.8, "#ff7a59");
    grd.addColorStop(1, "#14001f");
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
  });
}

// ---------- materials ----------
const tex = {};
function initTextures() {
  tex.asphalt = asphaltTexture();
  tex.asphalt.wrapS = tex.asphalt.wrapT = THREE.RepeatWrapping;
  tex.ground = groundTexture();
  tex.ground.wrapS = tex.ground.wrapT = THREE.RepeatWrapping;
  tex.ground.repeat.set(24, 24);
  tex.sky = skyTexture();
  tex.buildings = [
    buildingTexture("#1a0033", "#ffd36e"),
    buildingTexture("#22003f", "#00e5ff"),
    buildingTexture("#241a3a", "#ff2d95"),
    buildingTexture("#160029", "#8affc1")
  ];
  tex.buildings.forEach((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
}

// ---------- geometry helpers ----------
function mat(color, opts) {
  return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85, metalness: 0.05 }, opts || {}));
}

function box(w, h, d, material) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
}

// ---------- character ----------
function makeCharacter(color) {
  const g = new THREE.Group();
  const skin = 0xf0c9a0;
  const shirt = mat(color, { roughness: 0.7 });
  const pants = mat(0x2b2b3a);
  const skinM = mat(skin, { roughness: 0.6 });

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 1.5, 12), shirt);
  torso.position.y = 2.05;
  torso.castShadow = true;
  g.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 16), skinM);
  head.position.y = 3.15;
  head.castShadow = true;
  g.add(head);

  function limb(x, y, len, material, rad) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 0.9, len, 8), material);
    m.position.y = -len / 2;
    m.castShadow = true;
    pivot.add(m);
    g.add(pivot);
    return pivot;
  }

  const armL = limb(-0.55, 2.6, 1.2, shirt, 0.13);
  const armR = limb(0.55, 2.6, 1.2, shirt, 0.13);
  const legL = limb(-0.22, 1.3, 1.3, pants, 0.16);
  const legR = limb(0.22, 1.3, 1.3, pants, 0.16);

  return { group: g, limbs: { armL, armR, legL, legR } };
}

function animateWalk(limbs, phase, amp) {
  const s = Math.sin(phase) * amp;
  limbs.armL.rotation.x = s;
  limbs.armR.rotation.x = -s;
  limbs.legL.rotation.x = -s;
  limbs.legR.rotation.x = s;
}

// ---------- world ----------
function buildSky() {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(520, 32, 16),
    new THREE.MeshBasicMaterial({ map: tex.sky, side: THREE.BackSide, fog: false })
  );
  scene.add(sky);
}

function buildLights() {
  const hemi = new THREE.HemisphereLight(0xffd9b0, 0x2a0a4a, 0.55);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff0d0, 1.35);
  sun.position.set(80, 160, 60);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.left = -HALF - 40; c.right = HALF + 40;
  c.top = HALF + 40; c.bottom = -HALF - 40;
  c.near = 1; c.far = 420;
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x88aaff, 0.35);
  fill.position.set(-60, 80, -40);
  scene.add(fill);
}

function buildGround() {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD * 1.6, WORLD * 1.6),
    mat(0xffffff, { map: tex.ground, roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  scene.add(ground);

  const roadMat = mat(0xffffff, { map: tex.asphalt, roughness: 0.95 });
  for (let i = 0; i <= GRID; i++) {
    const p = -HALF + i * BLOCK;
    const h = new THREE.Mesh(new THREE.BoxGeometry(WORLD, 0.12, ROAD), roadMat);
    h.position.set(0, 0, p);
    h.receiveShadow = true;
    scene.add(h);
    const v = new THREE.Mesh(new THREE.BoxGeometry(ROAD, 0.12, WORLD), roadMat);
    v.position.set(p, 0, 0);
    v.receiveShadow = true;
    scene.add(v);
  }
}

function buildBlocks() {
  for (let gx = 0; gx < GRID; gx++) {
    for (let gz = 0; gz < GRID; gz++) {
      const cx = -HALF + gx * BLOCK + BLOCK / 2;
      const cz = -HALF + gz * BLOCK + BLOCK / 2;
      const h = rnd(14, 52);
      const t = pick(tex.buildings).clone();
      t.needsUpdate = true;
      t.repeat.set(Math.max(1, Math.round(h / 14)), 1);
      const b = box(BLOCK - ROAD - 2, h, BLOCK - ROAD - 2, mat(0xffffff, { map: t, roughness: 0.8 }));
      b.position.set(cx, h / 2, cz);
      b.castShadow = true;
      b.receiveShadow = true;
      scene.add(b);
    }
  }
}

function buildRings() {
  rings = [];
  const pts = [[1, 1], [5, 1], [5, 5], [1, 5], [3, 1]];
  for (const [i, j] of pts) {
    const m = new THREE.Mesh(
      new THREE.TorusGeometry(3.4, 0.55, 16, 32),
      new THREE.MeshStandardMaterial({ color: 0xffd36e, emissive: 0xffa030, emissiveIntensity: 1.4, roughness: 0.4 })
    );
    m.rotation.x = Math.PI / 2;
    m.position.set(-HALF + i * BLOCK, 2.4, -HALF + j * BLOCK);
    m.castShadow = true;
    scene.add(m);
    rings.push(m);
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

function spawnTraffic() {
  traffic = [];
  const colors = [0xff2d95, 0x00e5ff, 0xffd36e, 0x8affc1, 0xc77dff, 0xff9e6d];
  const wheelMat = mat(0x0a0a0f, { roughness: 0.9 });
  for (let n = 0; n < 12; n++) {
    const i = Math.floor(rnd(0, GRID + 1));
    const j = Math.floor(rnd(0, GRID + 1));
    const t = pick(neighbors(i, j));
    const g = new THREE.Group();
    const body = box(3, 1.1, 5.6, mat(pick(colors), { roughness: 0.4, metalness: 0.3 }));
    body.position.y = 1.05; body.castShadow = true;
    const cab = box(2.2, 0.9, 2.4, mat(0x111018, { roughness: 0.2, metalness: 0.6 }));
    cab.position.set(0, 1.85, -0.3); cab.castShadow = true;
    g.add(body, cab);
    for (const [wx, wz] of [[-1.5, 1.7], [1.5, 1.7], [-1.5, -1.7], [1.5, -1.7]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 12), wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.55, wz);
      g.add(w);
    }
    scene.add(g);
    traffic.push({ i, j, pi: -1, pj: -1, ti: t[0], tj: t[1], x: -HALF + i * BLOCK, z: -HALF + j * BLOCK, speed: rnd(9, 17), group: g });
  }
}

function spawnPeds() {
  peds = [];
  const colors = [0xf4eef7, 0xffd36e, 0x8affc1, 0xff9e6d, 0x9ad0ff, 0xff8fb1, 0xc77dff];
  for (let n = 0; n < 20; n++) {
    const ch = makeCharacter(pick(colors));
    scene.add(ch.group);
    peds.push({
      bi: Math.floor(rnd(0, GRID)), bj: Math.floor(rnd(0, GRID)),
      t: rnd(0, 4), speed: rnd(0.1, 0.3), dir: Math.random() < 0.5 ? 1 : -1,
      phase: rnd(0, 6.28), limbs: ch.limbs, group: ch.group
    });
  }
}

function buildPlayer() {
  const ch = makeCharacter(0xff2d95);
  player.group = ch.group;
  player.limbs = ch.limbs;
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
  const maxSpeed = keys.run ? 36 : 21;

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
  }

  const lim = HALF - 4;
  player.x = Math.max(-lim, Math.min(lim, player.x));
  player.z = Math.max(-lim, Math.min(lim, player.z));

  player.group.position.set(player.x, 0, player.z);
  player.group.rotation.y = player.angle;
  animateWalk(player.limbs, player.phase, moving ? 0.75 : 0);

  if (!won) {
    elapsed += dt;
    for (let r = collected; r < rings.length; r++) {
      const dx = rings[r].position.x - player.x;
      const dz = rings[r].position.z - player.z;
      if (dx * dx + dz * dz < 40) {
        scene.remove(rings[r]);
        collected++;
        if (scoreEl) scoreEl.textContent = collected + " / " + rings.length;
        if (collected >= rings.length) {
          won = true;
          if (winEl) { winEl.textContent = "CITY CLEARED — " + elapsed.toFixed(1) + "s"; winEl.hidden = false; }
        }
        break;
      }
    }
  }

  const want = new THREE.Vector3(player.x + camOffset.x, camOffset.y, player.z + camOffset.z);
  camera.position.lerp(want, reduce ? 1 : Math.min(1, dt * 4));
  camLook.set(player.x, 2.2, player.z);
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
      c.x = tx; c.z = tz; c.i = c.ti; c.j = c.tj;
      let nb = neighbors(c.i, c.j);
      const fwd = nb.filter((n) => !(n[0] === c.pi && n[1] === c.pj));
      if (fwd.length) nb = fwd;
      const t = pick(nb);
      c.pi = c.i; c.pj = c.j; c.ti = t[0]; c.tj = t[1];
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
    const ahead = pedPos({ bi: p.bi, bj: p.bj, t: p.t + 0.02 * p.dir });
    p.group.rotation.y = Math.atan2(ahead.x - pos.x, ahead.z - pos.z);
    animateWalk(p.limbs, p.phase, 0.6);
  }
}

function update(dt) {
  updatePlayer(dt);
  updateTraffic(dt);
  updatePeds(dt);
  for (const r of rings) r.rotation.z += dt * 1.5;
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
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  ShiftLeft: "run", ShiftRight: "run"
};
function onKey(e, down) { const k = MAP[e.code]; if (!k) return; e.preventDefault(); keys[k] = down; }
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
    { label: "MIXING TEXTURES", fn: initTextures },
    { label: "BUILDING CITY", fn: () => { buildSky(); buildGround(); buildBlocks(); } },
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
      loadTimers.push(setTimeout(step, reduce ? 0 : 240));
    } else {
      if (loadBar) loadBar.style.width = "100%";
      if (loadStage) loadStage.textContent = "READY";
      loadTimers.push(setTimeout(() => { if (loadEl) loadEl.hidden = true; done(); }, reduce ? 0 : 300));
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
  scene.fog = new THREE.Fog(0x2a0a3a, 150, 360);
  camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 900);
  camera.position.set(0, 26, 34);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  if (canvasHost) canvasHost.appendChild(renderer.domElement);

  clock = new THREE.Clock();
  buildLights();
  buildPlayer();

  window.addEventListener("keydown", onDown);
  window.addEventListener("keyup", onUp);
  window.addEventListener("resize", onResize);

  running = true;
  runLoad(() => { clock.getDelta(); raf = requestAnimationFrame(frame); });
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
    if (renderer.domElement && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    renderer = null;
  }
  scene = null; camera = null;
  keys = Object.create(null);
}

window.QoinGame3D = { start, stop, reset };