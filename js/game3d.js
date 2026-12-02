// GTA 6-like browser game — high-fidelity 3D city with a real physics engine.
// Three.js r128 (vendored) + cannon.js (vendored) via js/physics.js.
// Standard materials, shadows, tone mapping, procedural facades, detailed
// characters, clouds, sun, contact shadows, mobile touch controls, vehicles,
// and a full pedestrian AI (personality, perception, memory, states).
// Original code-built geometry only — no game files, no external art.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Sky } from "three/addons/objects/Sky.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
const PHYS = window.QoinPhysics;

const BLOCK = 44;
const ROAD = 13;
const GRID = 12;
const WORLD = GRID * BLOCK;
const HALF = WORLD / 2;

const IS_TOUCH = (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) ||
  ("ontouchstart" in window);
const LOW = IS_TOUCH || window.innerWidth < 820;

const canvasHost = document.getElementById("world3d");
const scoreEl = document.getElementById("worldScore");
const winEl = document.getElementById("worldWin");
const loadEl = document.getElementById("worldLoad");
const loadBar = document.getElementById("worldLoadBar");
const loadStage = document.getElementById("worldLoadStage");
const touchEl = document.getElementById("touch");
const stickEl = document.getElementById("stick");
const knobEl = document.getElementById("knob");
const runBtn = document.getElementById("runBtn");
const physdbgEl = document.getElementById("physdbg");

const reduce = window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let renderer, scene, camera, clock;
let running = false;
let raf = 0;

const player = { group: null, limbs: null, body: null, x: 0, z: 0, vx: 0, vz: 0, angle: 0, phase: 0, radius: 1.1 };
const camOffset = new THREE.Vector3(0, 26, 34);
const camLook = new THREE.Vector3();

let traffic = [];
let peds = [];
let rings = [];
let clouds = [];
let solids = [];
let props = [];
let collected = 0;
let won = false;
let elapsed = 0;

let debugOn = false;
const dbgMeshes = new Map();
let physMs = 0;
let timeOfDay = 8;      // hours, advances in update
let raining = false;
let skyMat = null, sunLight = null, hemiLight = null;
let windowMats = [];
let rainPts = null;
let composer = null, bloomPass = null, smaaPass = null;
let sky = null, pmrem = null;

const keys = Object.create(null);

const CAR_TYPES = {
  sedan: { power: 26, mass: 1200, brake: 34, grip: 1.0, max: 33, steer: 1.0, roll: 0.5 },
  taxi: { power: 24, mass: 1250, brake: 32, grip: 0.95, max: 31, steer: 0.95, roll: 0.55 },
  van: { power: 18, mass: 1900, brake: 26, grip: 0.85, max: 26, steer: 0.8, roll: 0.9 },
  sports: { power: 40, mass: 1000, brake: 40, grip: 1.15, max: 48, steer: 1.15, roll: 0.35 }
};
let inCar = null;

// ---------- audio ----------
let actx = null, engOsc = null, engGain = null;
function initAudio() {
  if (actx) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    actx = new AC();
    engOsc = actx.createOscillator(); engOsc.type = "sawtooth";
    engGain = actx.createGain(); engGain.gain.value = 0;
    engOsc.connect(engGain); engGain.connect(actx.destination);
    engOsc.start();
  } catch (e) { actx = null; }
}
function audioEngine(rpm, load) {
  if (!actx || !engOsc) return;
  const t = actx.currentTime;
  engOsc.frequency.setTargetAtTime(55 + rpm * 230, t, 0.05);
  engGain.gain.setTargetAtTime(0.015 + load * 0.05, t, 0.05);
}
function audioHush() { if (actx && engGain) engGain.gain.setTargetAtTime(0, actx.currentTime, 0.1); }
function audioBeep(freq, dur, vol) {
  if (!actx) return;
  try {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = "square"; o.frequency.value = freq; g.gain.value = vol || 0.12;
    o.connect(g); g.connect(actx.destination); o.start();
    g.gain.setTargetAtTime(0, actx.currentTime + 0.02, 0.03);
    o.stop(actx.currentTime + (dur || 0.3));
  } catch (e) {}
}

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
  t.anisotropy = LOW ? 2 : 4;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function glassTexture() {
  return canvasTex(128, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, "#2a3a5a"); grd.addColorStop(0.5, "#1a2a4a"); grd.addColorStop(1, "#0e1a30");
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const cols = 4, rows = 10, cw = w / cols, ch = h / rows;
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        g.fillStyle = Math.random() < 0.35 ? "rgba(255,224,150,0.95)" : "rgba(120,170,220,0.25)";
        g.fillRect(x * cw + 2, y * ch + 2, cw - 4, ch - 4);
      }
    g.strokeStyle = "rgba(10,20,40,0.8)"; g.lineWidth = 2;
    for (let x = 0; x <= cols; x++) { g.beginPath(); g.moveTo(x * cw, 0); g.lineTo(x * cw, h); g.stroke(); }
  });
}
function brickTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = "#6a2f22"; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) {
      const off = (y / 8) % 2 ? 12 : 0;
      for (let x = -24; x < w + 24; x += 24) { g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(x + off, y, 22, 6); }
    }
    for (let y = 16; y < h - 16; y += 40)
      for (let x = 16; x < w - 16; x += 40) {
        g.fillStyle = Math.random() < 0.4 ? "rgba(255,224,150,0.9)" : "rgba(30,40,60,0.9)";
        g.fillRect(x, y, 16, 20);
      }
  });
}
function concreteTexture() {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = "#8a8a92"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(0,0,0,0.15)"; g.lineWidth = 2;
    for (let y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    const cols = 3, rows = 8, cw = w / cols, ch = h / rows;
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        g.fillStyle = Math.random() < 0.3 ? "rgba(255,224,150,0.85)" : "rgba(40,60,90,0.85)";
        g.fillRect(x * cw + 4, y * ch + 4, cw - 8, ch - 8);
      }
  });
}
function asphaltTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#1b1b22"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1200; i++) { const v = 20 + Math.random() * 30; g.fillStyle = `rgba(${v},${v},${v + 6},0.5)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.strokeStyle = "rgba(255,211,110,0.55)"; g.lineWidth = 4; g.setLineDash([18, 22]);
    g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
  });
}
function groundTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#0f2a17"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2000; i++) { const v = 20 + Math.random() * 40; g.fillStyle = `rgba(${v * 0.4},${v},${v * 0.5},0.5)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  });
}
function skyTexture() {
  return canvasTex(16, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, "#241048"); grd.addColorStop(0.5, "#6a2a8a");
    grd.addColorStop(0.78, "#ff8a5a"); grd.addColorStop(1, "#1a0a2a");
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
}
function radialTexture(inner, outer) {
  return canvasTex(128, 128, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grd.addColorStop(0, inner); grd.addColorStop(0.5, outer); grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
}

// ---------- materials ----------
const tex = {};
function initTextures() {
  tex.asphalt = asphaltTexture();
  tex.ground = groundTexture(); tex.ground.repeat.set(30, 30);
  tex.sky = skyTexture();
  tex.glass = glassTexture();
  tex.brick = brickTexture();
  tex.concrete = concreteTexture();
  tex.shadow = radialTexture("rgba(0,0,0,0.5)", "rgba(0,0,0,0.25)");
  tex.sun = radialTexture("rgba(255,240,200,1)", "rgba(255,150,90,0.5)");
}
function mat(color, opts) { return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85, metalness: 0.05 }, opts || {})); }
function box(w, h, d, material) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); }

function contactShadow(size) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ map: tex.shadow, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.03;
  return m;
}

// ---------- character ----------
function makeCharacter(o) {
  const g = new THREE.Group();
  const s = o.scale || 1;
  const shirt = mat(o.shirt, { roughness: 0.75 });
  const pants = mat(o.pants, { roughness: 0.85 });
  const skinM = mat(o.skin, { roughness: 0.55, metalness: 0.0 });
  const hairM = mat(o.hair, { roughness: 0.85 });
  const shoeM = mat(0x14141b, { roughness: 0.6 });
  const whiteM = mat(0xf2f2f0, { roughness: 0.3 });
  const pupilM = mat(0x101014, { roughness: 0.2 });
  const lipM = mat(0x8a4a4a, { roughness: 0.5 });

  // torso (tapered: shoulders wider than waist)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.34, 1.5, 12), shirt);
  torso.position.y = 2.05; torso.castShadow = true; g.add(torso);
  // neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.3, 8), skinM);
  neck.position.y = 2.95; g.add(neck);

  // head group (for look)
  const head = new THREE.Group();
  head.position.y = 3.2;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 20), skinM);
  skull.scale.set(0.92, 1.05, 0.95); skull.castShadow = true; head.add(skull);
  // eyes
  const eyelids = [];
  for (const ex of [-0.16, 0.16]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), whiteM);
    eye.position.set(ex, 0.06, 0.34); head.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), pupilM);
    pupil.position.set(ex, 0.06, 0.41); head.add(pupil);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.06), skinM);
    lid.position.set(ex, 0.13, 0.37); head.add(lid); eyelids.push(lid);
    // brow
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.05), hairM);
    brow.position.set(ex, 0.2, 0.36); head.add(brow);
  }
  // nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 6), skinM);
  nose.rotation.x = Math.PI / 2; nose.position.set(0, -0.02, 0.4); head.add(nose);
  // mouth
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.04), lipM);
  mouth.position.set(0, -0.18, 0.38); head.add(mouth);
  // ears
  for (const ex of [-0.4, 0.4]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), skinM);
    ear.scale.set(0.5, 1, 0.7); ear.position.set(ex, 0, 0); head.add(ear);
  }
  // hair variants
  const hs = o.hairStyle != null ? o.hairStyle : Math.floor(Math.random() * 4);
  if (hs === 0) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), hairM);
    cap.position.y = 0.08; head.add(cap);
  } else if (hs === 1) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.44, 12, 10), hairM);
    cap.scale.set(1, 0.8, 1); cap.position.y = 0.12; head.add(cap);
  } else if (hs === 2) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 0.7), hairM);
    cap.position.y = 0.34; head.add(cap);
  } else {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), hairM);
    cap.scale.set(1, 1.1, 1); cap.position.y = 0.06; head.add(cap);
  }
  g.add(head);

  function limb(x, y, len, material, rad) {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 0.9, len, 8), material);
    m.position.y = -len / 2; m.castShadow = true; pivot.add(m); g.add(pivot); return pivot;
  }
  const armL = limb(-0.55, 2.6, 1.15, shirt, 0.12);
  const armR = limb(0.55, 2.6, 1.15, shirt, 0.12);
  // hands
  for (const [hx, hy] of [[-0.55, 1.45], [0.55, 1.45]]) {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), skinM);
    hand.position.set(hx, hy, 0); g.add(hand);
  }
  const legL = limb(-0.22, 1.3, 1.3, pants, 0.16);
  const legR = limb(0.22, 1.3, 1.3, pants, 0.16);
  for (const sx of [-0.22, 0.22]) { const sh = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.5), shoeM); sh.position.set(sx, 0.08, 0.08); g.add(sh); }
  g.scale.set(s, s, s);
  return { group: g, limbs: { armL, armR, legL, legR }, head: head, eyelids: eyelids };
}

function animateWalk(limbs, phase, amp) {
  const s = Math.sin(phase) * amp;
  limbs.armL.rotation.x = s; limbs.armR.rotation.x = -s; limbs.legL.rotation.x = -s; limbs.legR.rotation.x = s;
}

// ---------- world ----------
function buildSky() {
  sky = new Sky();
  sky.scale.setScalar(10000);
  scene.add(sky);
  skyMat = null;
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.sun, transparent: true, depthWrite: false, fog: false }));
  sun.scale.set(140, 140, 1); sun.position.set(220, 190, 150); scene.add(sun);
}

function setupRender() {
  const size = hostSize();
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(size.w, size.h), 0.5, 0.4, 0.85);
  composer.addPass(bloomPass);
  smaaPass = new SMAAPass(size.w, size.h);
  composer.addPass(smaaPass);
  composer.addPass(new OutputPass());
  pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
}
function buildLights() {
  hemiLight = new THREE.HemisphereLight(0xffd9b0, 0x2a0a4a, 0.6); scene.add(hemiLight);
  const sun = new THREE.DirectionalLight(0xfff0d0, 1.4); sunLight = sun;
  sun.position.set(120, 200, 90); sun.castShadow = true;
  sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
  const c = sun.shadow.camera;
  c.left = -HALF - 40; c.right = HALF + 40; c.top = HALF + 40; c.bottom = -HALF - 40; c.near = 1; c.far = 520;
  sun.shadow.bias = -0.0004; scene.add(sun);
  const fill = new THREE.DirectionalLight(0x88aaff, 0.4); fill.position.set(-80, 100, -60); scene.add(fill);
}
function buildClouds() {
  clouds = [];
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
  const n = LOW ? 6 : 12;
  for (let i = 0; i < n; i++) {
    const g = new THREE.Group();
    const puffs = 3 + Math.floor(Math.random() * 3);
    for (let k = 0; k < puffs; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(rnd(7, 14), 8, 8), m); s.position.set(rnd(-14, 14), rnd(-2, 2), rnd(-8, 8)); g.add(s); }
    g.position.set(rnd(-HALF, HALF), rnd(130, 200), rnd(-HALF, HALF)); scene.add(g); clouds.push(g);
  }
}
function buildGround() {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD * 1.6, WORLD * 1.6), mat(0xffffff, { map: tex.ground, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.06; ground.receiveShadow = true; scene.add(ground);
  const roadMat = mat(0xffffff, { map: tex.asphalt, roughness: 0.95 });
  for (let i = 0; i <= GRID; i++) {
    const p = -HALF + i * BLOCK;
    const h = new THREE.Mesh(new THREE.BoxGeometry(WORLD, 0.12, ROAD), roadMat); h.position.set(0, 0, p); h.receiveShadow = true; scene.add(h);
    const v = new THREE.Mesh(new THREE.BoxGeometry(ROAD, 0.12, WORLD), roadMat); v.position.set(p, 0, 0); v.receiveShadow = true; scene.add(v);
  }
}
function districtFor(gx, gz) {
  const cx = gx - (GRID / 2 - 0.5), cz = gz - (GRID / 2 - 0.5);
  if (Math.abs(cx) < 1 && Math.abs(cz) < 1) return "plaza";
  if ((gx * 3 + gz * 5) % 7 === 0) return "park";
  return Math.hypot(cx, cz) < 2.4 ? "downtown" : "residential";
}
function addRooftop(g, w, d, h, type) {
  const para = box(w + 0.6, 0.8, d + 0.6, mat(0x3a3a44)); para.position.y = h + 0.4; g.add(para);
  const acM = mat(0x9aa0a8, { roughness: 0.7, metalness: 0.3 });
  const nAC = 1 + Math.floor(Math.random() * 3);
  for (let i = 0; i < nAC; i++) { const ac = box(rnd(1.5, 3), rnd(0.8, 1.6), rnd(1.5, 3), acM); ac.position.set(rnd(-w / 3, w / 3), h + 1, rnd(-d / 3, d / 3)); ac.castShadow = true; g.add(ac); }
  if (type === "downtown" && Math.random() < 0.6) {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 8, 6), mat(0x777a82)); ant.position.set(0, h + 4.5, 0); g.add(ant);
    const blink = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3040 })); blink.position.set(0, h + 8.6, 0); g.add(blink);
  }
  if (type === "residential" && Math.random() < 0.4) {
    const wt = new THREE.Group();
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 2.6, 12), mat(0x6a4a2a)); tank.position.y = 3; wt.add(tank);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.8, 1.2, 12), mat(0x4a2f1a)); cap.position.y = 4.9; wt.add(cap);
    wt.position.set(rnd(-w / 4, w / 4), h, rnd(-d / 4, d / 4)); g.add(wt);
  }
}
function makeBuilding(cx, cz, type) {
  const g = new THREE.Group();
  const foot = BLOCK - ROAD - 2;
  if (type === "downtown") {
    const h = rnd(40, 72);
    const fac = pick([tex.glass, tex.concrete]);
    const t = fac.clone(); t.needsUpdate = true; t.repeat.set(2, Math.max(2, Math.round(h / 12)));
    const material = mat(0xffffff, { map: t, roughness: fac === tex.glass ? 0.25 : 0.8, metalness: fac === tex.glass ? 0.55 : 0.1, emissive: 0x0a1420, emissiveIntensity: 0.35 });
    windowMats.push(material);
    const lowerH = h * 0.62;
    const lower = box(foot, lowerH, foot, material); lower.position.y = lowerH / 2; lower.castShadow = true; lower.receiveShadow = true; g.add(lower);
    const upper = box(foot * 0.68, h - lowerH, foot * 0.68, material); upper.position.y = lowerH + (h - lowerH) / 2; upper.castShadow = true; g.add(upper);
    const neon = box(0.3, h * 0.45, 1.4, mat(pick([0xff2d95, 0x00e5ff, 0xffd36e]), { emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4 }));
    neon.position.set(foot * 0.34 + 0.2, h * 0.5, 0); g.add(neon);
    addRooftop(g, foot * 0.68, foot * 0.68, h, type);
    g.position.set(cx, 0, cz); scene.add(g); return;
  }
  const h = rnd(10, 22);
  const t = tex.brick.clone(); t.needsUpdate = true; t.repeat.set(2, Math.max(1, Math.round(h / 8)));
  const bmat = mat(0xffffff, { map: t, roughness: 0.9, metalness: 0.05 });
  windowMats.push(bmat);
  const b = box(foot, h, foot, bmat);
  b.position.y = h / 2; b.castShadow = true; b.receiveShadow = true; g.add(b);
  const band = box(foot + 0.2, 2.4, foot + 0.2, mat(0x0a1420, { emissive: 0x2a3a4a, emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.4 }));
  band.position.y = 1.3; g.add(band);
  const balM = mat(0x777a82, { roughness: 0.8 });
  const floors = Math.floor(h / 4);
  for (let f = 1; f <= floors; f++) {
    const by = f * 4; if (by > h - 1.5) break;
    const bal = box(foot * 0.5, 0.2, 1.3, balM); bal.position.set(0, by, foot / 2 + 0.6); bal.castShadow = true; g.add(bal);
    const rail = box(foot * 0.5, 0.5, 0.1, mat(0x555866)); rail.position.set(0, by + 0.35, foot / 2 + 1.2); g.add(rail);
  }
  addRooftop(g, foot, foot, h, type);
  g.position.set(cx, 0, cz); scene.add(g);
}
function buildBlocks() {
  solids = [];
  windowMats = [];
  const sidewalkMat = mat(0x9a9aa2, { roughness: 0.95 });
  for (let gx = 0; gx < GRID; gx++) {
    for (let gz = 0; gz < GRID; gz++) {
      const cx = -HALF + gx * BLOCK + BLOCK / 2;
      const cz = -HALF + gz * BLOCK + BLOCK / 2;
      const type = districtFor(gx, gz);
      if (type === "park") { buildPark(cx, cz); continue; }
      if (type === "plaza") { buildPlaza(cx, cz); continue; }
      const sw = box(BLOCK - ROAD, 0.25, BLOCK - ROAD, sidewalkMat);
      sw.position.set(cx, 0.02, cz); sw.receiveShadow = true; scene.add(sw);
      const foot = BLOCK - ROAD - 2;
      const h = type === "downtown" ? rnd(40, 72) : rnd(10, 22);
      solids.push({ minX: cx - foot / 2, maxX: cx + foot / 2, minZ: cz - foot / 2, maxZ: cz + foot / 2, maxY: h });
      makeBuilding(cx, cz, type);
    }
  }
}
function makeTree(x, z) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 3.4, 8), mat(0x5a3a1a)); trunk.position.y = 1.7; trunk.castShadow = true; g.add(trunk);
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(2.4, 10, 10), mat(0x2e8b3a, { roughness: 1 })); leaf.position.y = 4.4; leaf.castShadow = true; g.add(leaf);
  const leaf2 = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 8), mat(0x37a344, { roughness: 1 })); leaf2.position.set(1.2, 5.2, 0.6); g.add(leaf2);
  g.position.set(x, 0, z); scene.add(g);
}
function buildPark(cx, cz) {
  const s = BLOCK - ROAD - 2;
  const lawn = box(s, 0.2, s, mat(0x1e5a2a, { roughness: 1 })); lawn.position.set(cx, 0.05, cz); lawn.receiveShadow = true; scene.add(lawn);
  const pond = new THREE.Mesh(new THREE.CircleGeometry(6, 24), mat(0x1a6fa0, { roughness: 0.15, metalness: 0.2 })); pond.rotation.x = -Math.PI / 2; pond.position.set(cx + 7, 0.22, cz - 5); scene.add(pond);
  for (const [tx, tz] of [[-11, -11], [11, -11], [-11, 11], [11, 11], [0, 0]]) makeTree(cx + tx, cz + tz);
  const path = box(s, 0.15, 3, mat(0x8a7a5a, { roughness: 1 })); path.position.set(cx, 0.12, cz); path.receiveShadow = true; scene.add(path);
  solids.push({ minX: cx - s / 2, maxX: cx + s / 2, minZ: cz - s / 2, maxZ: cz + s / 2, maxY: 0.3, mat: "grass" });
}
function buildPlaza(cx, cz) {
  const s = BLOCK - ROAD - 2;
  const pad = box(s, 0.2, s, mat(0x3a3550, { roughness: 0.9 })); pad.position.set(cx, 0.05, cz); pad.receiveShadow = true; scene.add(pad);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.4, 1, 20), mat(0x555066)); base.position.set(cx, 0.6, cz); base.castShadow = true; scene.add(base);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.6, 20), mat(0x2a9fd0, { roughness: 0.1, metalness: 0.3, emissive: 0x0a3a4a })); water.position.set(cx, 1.2, cz); scene.add(water);
  solids.push({ minX: cx - s / 2, maxX: cx + s / 2, minZ: cz - s / 2, maxZ: cz + s / 2, maxY: 0.3, mat: "concrete" });
}
function buildStreetProps() {
  const poleMat = mat(0x2a2a33, { metalness: 0.6, roughness: 0.4 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xfff0c0, emissive: 0xffd36e, emissiveIntensity: 1.0, roughness: 0.4 });
  for (let i = 0; i <= GRID; i += 3) {
    for (let j = 0; j <= GRID; j += 3) {
      const x = -HALF + i * BLOCK + ROAD / 2 + 2;
      const z = -HALF + j * BLOCK + ROAD / 2 + 2;
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 5, 6), poleMat);
      pole.position.y = 2.5; pole.castShadow = true; g.add(pole);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), glowMat);
      lamp.position.y = 5; g.add(lamp);
      g.position.set(x, 0, z); scene.add(g);
    }
  }
  const woodM = mat(0x6a4a2a, { roughness: 0.9 });
  const binM = mat(0x2a4a3a, { metalness: 0.3, roughness: 0.6 });
  for (let k = 0; k < 12; k++) {
    const i = Math.floor(rnd(0, GRID)), j = Math.floor(rnd(0, GRID));
    const x = -HALF + i * BLOCK + ROAD / 2 + 1.5;
    const z = -HALF + j * BLOCK + ROAD / 2 + 1.5;
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2, 0.2, 0.6), woodM);
    bench.position.set(x, 0.5, z); bench.castShadow = true; scene.add(bench);
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.8, 8), binM);
    bin.position.set(x + 1.2, 0.4, z); scene.add(bin);
  }
  windowMats.push(glowMat);
}

function initRain() {
  try {
  const n = LOW ? 400 : 900;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = rnd(-40, 40); pos[i * 3 + 1] = rnd(0, 60); pos[i * 3 + 2] = rnd(-40, 40); }
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  rainPts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x88aaff, size: 0.15, transparent: true, opacity: 0.6 }));
  rainPts.visible = false;
  scene.add(rainPts);
  } catch (e) {}
}

function buildRings() {
  rings = [];
  const pts = [[1, 1], [7, 1], [7, 7], [1, 7], [4, 4]];
  for (const [i, j] of pts) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.55, 16, 32),
      new THREE.MeshStandardMaterial({ color: 0xffd36e, emissive: 0xffa030, emissiveIntensity: 1.4, roughness: 0.4 }));
    m.rotation.x = Math.PI / 2; m.position.set(-HALF + i * BLOCK, 2.4, -HALF + j * BLOCK);
    m.castShadow = true; scene.add(m); rings.push(m);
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

// ---------- cars ----------
function makeCar(kind, color) {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: color, metalness: 0.4, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  const glass = mat(0x0a0f18, { roughness: 0.1, metalness: 0.6 });
  const tire = mat(0x0a0a0f, { roughness: 0.9 });
  const rim = mat(0x9aa0a8, { metalness: 0.85, roughness: 0.3 });
  let bodyW = 3, bodyH = 1.1, bodyLen = 5.6, cabH = 0.9;
  if (kind === "van") { bodyW = 3.1; bodyH = 1.7; bodyLen = 6.2; cabH = 1.0; }
  const body = box(bodyW, bodyH, bodyLen, paint); body.position.y = 0.9; body.castShadow = true; g.add(body);
  const hood = box(bodyW * 0.92, 0.35, bodyLen * 0.46, paint); hood.position.set(0, 0.9 + bodyH * 0.55, bodyLen * 0.2); hood.castShadow = true; g.add(hood);
  const cab = box(bodyW * 0.86, cabH, bodyLen * 0.44, glass); cab.position.set(0, 0.9 + bodyH * 0.5 + cabH / 2, -0.3); cab.castShadow = true; g.add(cab);
  const ws = box(bodyW * 0.8, cabH * 0.75, 0.14, glass); ws.position.set(0, 0.9 + bodyH * 0.5 + cabH * 0.45, bodyLen * 0.1); ws.rotation.x = -0.5; g.add(ws);
  const hl = mat(0xfff2c0, { emissive: 0xffe0a0, emissiveIntensity: 1.2 });
  const headlights = [];
  for (const hx of [-bodyW * 0.3, bodyW * 0.3]) { const l = box(0.5, 0.28, 0.1, hl); l.position.set(hx, 0.9, bodyLen / 2 + 0.02); g.add(l); headlights.push(l); }
  const tl = mat(0xff2020, { emissive: 0xff0000, emissiveIntensity: 1.0 });
  const taillights = [];
  for (const hx of [-bodyW * 0.3, bodyW * 0.3]) { const l = box(0.5, 0.28, 0.1, tl); l.position.set(hx, 0.9, -bodyLen / 2 - 0.02); g.add(l); taillights.push(l); }
  for (const [wx, wz] of [[-bodyW / 2, bodyLen * 0.3], [bodyW / 2, bodyLen * 0.3], [-bodyW / 2, -bodyLen * 0.3], [bodyW / 2, -bodyLen * 0.3]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 16), tire); w.rotation.z = Math.PI / 2; w.position.set(wx, 0.55, wz); g.add(w);
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.42, 12), rim); r.rotation.z = Math.PI / 2; r.position.set(wx, 0.55, wz); g.add(r);
  }
  if (kind === "taxi") { const sign = box(0.8, 0.3, 0.4, mat(0xffd36e, { emissive: 0xffa030, emissiveIntensity: 0.9 })); sign.position.set(0, 0.9 + bodyH * 0.5 + cabH + 0.2, -0.3); g.add(sign); }
  g.add(contactShadow(6));
  g.userData = { body: body, paint: paint, headlights: headlights, taillights: taillights };
  return g;
}
function spawnTraffic() {
  traffic = [];
  const colors = [0xff2d95, 0x00e5ff, 0xffd36e, 0x8affc1, 0xc77dff, 0xff9e6d, 0xe8e8ee, 0x2b2b33];
  const kinds = ["sedan", "sedan", "taxi", "van", "sports"];
  const n = LOW ? 8 : 14;
  for (let k = 0; k < n; k++) {
    const i = Math.floor(rnd(0, GRID + 1));
    const j = Math.floor(rnd(0, GRID + 1));
    const t = pick(neighbors(i, j));
    const kind = pick(kinds);
    const g = makeCar(kind, kind === "taxi" ? 0xffc61a : pick(colors));
    scene.add(g);
    const cfg = CAR_TYPES[kind] || CAR_TYPES.sedan;
    const car = {
      i: i, j: j, pi: -1, pj: -1, ti: t[0], tj: t[1],
      x: -HALF + i * BLOCK, z: -HALF + j * BLOCK,
      speed: rnd(9, 17), group: g, kind: kind, cfg: cfg, body: null, vx: 0, vz: 0,
      dmg: 0, engine: true, firstPerson: false, lightsOn: true,
      paint: g.userData.paint, headlights: g.userData.headlights, taillights: g.userData.taillights
    };
    car.heading = Math.atan2(t[1] * BLOCK - car.z, t[0] * BLOCK - car.x);
    g.rotation.y = car.heading;
    traffic.push(car);
  }
}

const SKINS = [0xf0c9a0, 0xd9a066, 0xa9713f, 0x7a4a28, 0x5a3418];
const SHIRTS = [0xff2d95, 0x00e5ff, 0xffd36e, 0x8affc1, 0xc77dff, 0xff9e6d, 0xf4eef7, 0x4a90d9];
const PANTS = [0x2b2b3a, 0x3a3a55, 0x1f3a2a, 0x4a2f1a, 0x222228];
const HAIR = [0x1a1a1a, 0x4a2f1a, 0x8a5a2a, 0xd9c07a, 0x2a2a2a];

// ---------- pedestrian AI ----------
function makePersonality() {
  return {
    confidence: Math.random(),
    aggression: Math.random(),
    fear: Math.random(),
    awareness: 0.3 + Math.random() * 0.7,
    patience: Math.random(),
    sociability: Math.random(),
    pace: 0.7 + Math.random() * 0.7
  };
}

function spawnPeds() {
  peds = [];
  const n = LOW ? 14 : 26;
  for (let k = 0; k < n; k++) {
    const ch = makeCharacter({ skin: pick(SKINS), shirt: pick(SHIRTS), pants: pick(PANTS), hair: pick(HAIR), scale: rnd(0.88, 1.12) });
    ch.group.add(contactShadow(3.2));
    scene.add(ch.group);
    const p = {
      bi: Math.floor(rnd(0, GRID)), bj: Math.floor(rnd(0, GRID)),
      t: rnd(0, 4), speed: rnd(0.08, 0.26), dir: Math.random() < 0.5 ? 1 : -1,
      phase: rnd(0, 6.28), limbs: ch.limbs, group: ch.group,
      pers: makePersonality(),
      state: "walk", stateT: 0, decisionT: rnd(0, 0.25),
      mem: null, faceX: 0, faceZ: 0, fall: 0
    };
    p.speed *= p.pers.pace;
    peds.push(p);
  }
}

function pedPos(p) {
  const x0 = -HALF + p.bi * BLOCK + ROAD / 2, z0 = -HALF + p.bj * BLOCK + ROAD / 2;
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

function segAABB(x0, z0, x1, z1, s) {
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dz = z1 - z0;
  const p = [-dx, dx, -dz, dz];
  const q = [x0 - s.minX, s.maxX - x0, z0 - s.minZ, s.maxZ - z0];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return false; }
    else {
      const r = q[i] / p[i];
      if (p[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
  }
  return true;
}
function los(x0, z0, x1, z1) {
  for (const s of solids) { if (s.maxY > 1 && segAABB(x0, z0, x1, z1, s)) return false; }
  return true;
}

function setPState(p, state, dur) {
  p.state = state;
  p.stateT = dur;
  if (state === "flee" || state === "panic") {
    const pos = pedPos(p);
    const tx = p.mem ? p.mem.x : pos.x + 1;
    const tz = p.mem ? p.mem.z : pos.z + 1;
    const a = pedPos({ bi: p.bi, bj: p.bj, t: p.t + 0.1 });
    const b = pedPos({ bi: p.bi, bj: p.bj, t: p.t - 0.1 });
    const da = (a.x - tx) ** 2 + (a.z - tz) ** 2;
    const db = (b.x - tx) ** 2 + (b.z - tz) ** 2;
    p.dir = da > db ? 1 : -1;
  }
}

function pedDecide(p) {
  const pos = pedPos(p);
  const fx = Math.sin(p.group.rotation.y), fz = Math.cos(p.group.rotation.y);
  const vision = 6 + p.pers.awareness * 16;
  let threat = null, tdist = 1e9;

  const consider = (cx, cz, spd) => {
    const dx = cx - pos.x, dz = cz - pos.z;
    const d = Math.hypot(dx, dz);
    if (d > vision || d >= tdist || d < 0.001) return;
    const dot = (dx * fx + dz * fz) / d;
    if (dot < 0.25) return;
    if (!los(pos.x, pos.z, cx, cz)) return;
    if (d < 11 && spd > 4) { threat = { x: cx, z: cz }; tdist = d; }
  };

  for (const c of traffic) { if (c !== inCar) consider(c.x, c.z, c.speed); }
  if (inCar && inCar.body) {
    const b = inCar.body;
    consider(b.position.x, b.position.z, Math.hypot(b.velocity.x, b.velocity.z));
  }

  if (threat) {
    p.mem = { x: threat.x, z: threat.z, t: elapsed };
    p.faceX = threat.x; p.faceZ = threat.z;
    const danger = 1 - Math.min(1, tdist / 11);
    if (p.pers.fear > 0.55 + danger * 0.3 || p.pers.confidence < 0.35) {
      setPState(p, p.pers.fear > 0.8 ? "panic" : "flee", 2.5 + Math.random() * 2.5);
    } else {
      setPState(p, "watch", 1.0 + Math.random() * 1.6);
    }
    return;
  }

  if (p.state === "walk" && p.pers.sociability > 0.55 && Math.random() < 0.08) {
    let best = null, bd = 9;
    for (const o of peds) {
      if (o === p) continue;
      const d = Math.hypot(o.group.position.x - pos.x, o.group.position.z - pos.z);
      if (d < bd) { bd = d; best = o; }
    }
    if (best && best.state === "walk") {
      setPState(p, "social", 1.5 + Math.random() * 2);
      setPState(best, "social", 1.5 + Math.random() * 2);
      p.faceX = best.group.position.x; p.faceZ = best.group.position.z;
      best.faceX = pos.x; best.faceZ = pos.z;
    }
  }
}

function updatePeds(dt) {
  for (const p of peds) {
    const pos0 = pedPos(p);
    p.decisionT -= dt;
    if (p.decisionT <= 0) { p.decisionT = 0.2 + Math.random() * 0.15; pedDecide(p); }

    if (p.mem && elapsed - p.mem.t > 8) p.mem = null;

    if (p.state !== "injured") {
      let hit = false;
      if (inCar && inCar.body) {
        const b = inCar.body;
        if (Math.hypot(b.position.x - pos0.x, b.position.z - pos0.z) < 2.6 && Math.hypot(b.velocity.x, b.velocity.z) > 5) hit = true;
      }
      if (!hit) for (const c of traffic) {
        if (c === inCar) continue;
        if (Math.hypot(c.x - pos0.x, c.z - pos0.z) < 2.0 && c.speed > 6) { hit = true; break; }
      }
      if (hit) { setPState(p, "injured", 3.5 + Math.random() * 2); p.fall = 1; audioBeep(140, 0.12, 0.14); }
    }

    p.stateT -= dt;
    if (p.stateT <= 0 && (p.state === "flee" || p.state === "panic" || p.state === "watch" || p.state === "social")) { p.state = "walk"; p.stateT = 0; }
    if (p.stateT <= 0 && p.state === "injured") { p.state = "walk"; p.fall = 0; }

    let mult;
    if (p.state === "walk") mult = 1;
    else if (p.state === "flee") mult = 2.6;
    else if (p.state === "panic") mult = 3.2;
    else if (p.state === "injured") mult = 0.15;
  else mult = 0;
    p.t += p.dir * p.speed * mult * dt;
    p.phase += dt * (p.state === "walk" ? 6 : mult * 6);

    const pos = pedPos(p);
    p.group.position.set(pos.x, 0, pos.z);
    p.group.rotation.z += (p.fall * Math.PI / 2 - p.group.rotation.z) * Math.min(1, dt * 6);

    let fx, fz;
    if (p.state === "watch" || p.state === "flee" || p.state === "panic") {
      if (p.mem) { fx = p.mem.x - pos.x; fz = p.mem.z - pos.z; }
      else { fx = Math.sin(p.group.rotation.y); fz = Math.cos(p.group.rotation.y); }
    } else if (p.state === "social") {
      fx = p.faceX - pos.x; fz = p.faceZ - pos.z;
    } else if (p.state === "injured") {
      fx = Math.sin(p.group.rotation.y); fz = Math.cos(p.group.rotation.y);
    } else {
      const ahead = pedPos({ bi: p.bi, bj: p.bj, t: p.t + 0.02 * p.dir });
      fx = ahead.x - pos.x; fz = ahead.z - pos.z;
    }
    if (Math.hypot(fx, fz) > 0.001) p.group.rotation.y = Math.atan2(fx, fz);
    animateWalk(p.limbs, p.phase, (p.state === "walk" || p.state === "flee" || p.state === "panic") ? 0.6 : 0);
  }
}

// ---------- player build ----------
function buildPlayer() {
  const ch = makeCharacter({ skin: 0xf0c9a0, shirt: 0xff2d95, pants: 0x22222c, hair: 0x1a1a1a, scale: 1.05 });
  ch.group.add(contactShadow(3.6));
  player.group = ch.group; player.limbs = ch.limbs;
  scene.add(ch.group);
  ch.group.position.set(0, 0, 0);
}

// ---------- physics integration ----------
function buildPhysicsWorld() {
  if (!PHYS) return;
  PHYS.init();
  PHYS.ground(0, "asphalt");
  for (const s of solids) {
    const cx = (s.minX + s.maxX) / 2, cz = (s.minZ + s.maxZ) / 2;
    const hx = (s.maxX - s.minX) / 2, hz = (s.maxZ - s.minZ) / 2;
    if (s.maxY <= 0.4) PHYS.staticBox(cx, s.maxY / 2, cz, hx, s.maxY / 2, hz, s.mat || "concrete");
    else PHYS.staticBox(cx, s.maxY / 2, cz, hx, s.maxY / 2, hz, "concrete");
  }
  player.body = PHYS.sphere({ x: 0, y: 1.0, z: 0, r: 1.0, mass: 70, mat: "rubber" });
  player.body.addEventListener("collide", onPlayerCollide);
  spawnProps();
}
function spawnProps() {
  props = [];
  const spots = [[2, 2], [5, 3], [3, 6], [6, 6], [1, 4], [4, 1], [7, 4], [2, 7]];
  for (const [i, j] of spots) {
    const cx = -HALF + i * BLOCK + rnd(-6, 6);
    const cz = -HALF + j * BLOCK + rnd(-6, 6);
    const cm = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat(0x8a5a2a, { roughness: 0.9 }));
    cm.castShadow = true; scene.add(cm);
    const cb = PHYS.box({ x: cx, y: 0.5, z: cz, hx: 0.5, hy: 0.5, hz: 0.5, mass: 18, mat: "wood" });
    props.push({ mesh: cm, body: cb, kind: "box" });
    const bm = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1, 12), mat(0x3a6a8a, { metalness: 0.6, roughness: 0.4 }));
    bm.castShadow = true; scene.add(bm);
    const bb = PHYS.cylinder({ x: cx + 1.6, y: 0.5, z: cz + 1.2, r: 0.4, h: 1, mass: 26, mat: "metal" });
    props.push({ mesh: bm, body: bb, kind: "cyl" });
  }
}
function makeCarBody(car) {
  const b = PHYS.sphere({ x: car.x, y: 2.0, z: car.z, r: 2.0, mass: car.cfg.mass, mat: "car" });
  b.fixedRotation = true;
  b.allowSleep = false;
  b.wakeUp();
  b.quaternion.setFromEuler(0, car.heading, 0);
  b.addEventListener("collide", (e) => onCarCollide(car, e));
  car.body = b;
}
function removeCarBody(car) { if (car.body && PHYS) { PHYS.removeBody(car.body); car.body = null; } }
function onPlayerCollide(e) { const v = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (v > 5) audioBeep(120, 0.12, 0.15); }
function onCarCollide(car, e) {
  const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
  if (v > 3) {
    car.dmg = Math.min(1, car.dmg + Math.min(0.4, v * 0.012));
    if (car.paint && car.paint.color && car.paint.color.multiplyScalar) car.paint.color.multiplyScalar(1 - 0.05);
    if (car.dmg > 0.5) { for (const l of car.headlights) l.material.emissiveIntensity = 0; for (const l of car.taillights) l.material.emissiveIntensity = 0; }
    audioBeep(90, 0.18, 0.2);
    if (scoreEl && car === inCar) scoreEl.textContent = car.kind.toUpperCase() + " · " + Math.round(car.dmg * 100) + "% dmg";
  }
}

function ensureDbg(body, geo, color) {
  let m = dbgMeshes.get(body);
  if (!m) { m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: color, wireframe: true, transparent: true, opacity: 0.9 })); scene.add(m); dbgMeshes.set(body, m); }
  m.visible = debugOn; return m;
}
function updateDebug() {
  if (!PHYS) return;
  if (player.body) { const m = ensureDbg(player.body, new THREE.SphereGeometry(1, 8, 6), 0x00ff88); m.position.copy(player.body.position); m.quaternion.copy(player.body.quaternion); }
  if (inCar && inCar.body) { const m = ensureDbg(inCar.body, new THREE.SphereGeometry(2, 10, 8), 0xffd36e); m.position.copy(inCar.body.position); }
  for (const pr of props) {
    const geo = pr.kind === "box" ? new THREE.BoxGeometry(1, 1, 1) : new THREE.CylinderGeometry(0.4, 0.4, 1, 8);
    const m = ensureDbg(pr.body, geo, 0x00e5ff);
    m.position.copy(pr.body.position); m.quaternion.copy(pr.body.quaternion);
  }
  if (physdbgEl) {
    physdbgEl.hidden = !debugOn;
    if (debugOn) physdbgEl.textContent =
      "PHYSICS DEBUG (B)\n" +
      "bodies: " + PHYS.world.bodies.length + "  props: " + props.length + "\n" +
      "step: " + physMs.toFixed(2) + " ms\n" +
      "fixed: " + (PHYS.FIXED * 1000).toFixed(1) + " ms  gravity -9.82\n" +
      "player y: " + player.body.position.y.toFixed(2) + "\n" +
      "car: " + (inCar ? inCar.kind + " " + Math.round(inCar.dmg * 100) + "%" : "none") + "\n" +
      "peds: " + peds.length + "  states: " + JSON.stringify(peds.reduce((a, p) => (a[p.state] = (a[p.state] || 0) + 1, a), {}));
  }
}
function toggleDebug() { debugOn = !debugOn; for (const m of dbgMeshes.values()) m.visible = debugOn; if (physdbgEl) physdbgEl.hidden = !debugOn; }

// ---------- vehicles ----------
function nearestCar() {
  let best = null, bd = 4.2 * 4.2;
  for (const c of traffic) {
    if (c === inCar || c.body) continue;
    const dx = c.x - player.x, dz = c.z - player.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bd) { bd = d2; best = c; }
  }
  return best;
}
function enterCar(c) {
  inCar = c;
  c.engine = true;
  player.group.visible = false;
  if (player.body) player.body.collisionResponse = false;
  makeCarBody(c);
  initAudio();
  if (scoreEl) scoreEl.textContent = c.kind.toUpperCase() + " · " + Math.round(c.dmg * 100) + "% dmg";
}
function exitCar() {
  const c = inCar;
  if (!c) return;
  const side = c.heading + Math.PI / 2;
  const px = c.body ? c.body.position.x : c.x;
  const pz = c.body ? c.body.position.z : c.z;
  player.x = px + Math.cos(side) * 3.2;
  player.z = pz + Math.sin(side) * 3.2;
  if (player.body) {
    player.body.position.set(player.x, 1.0, player.z);
    player.body.velocity.set(0, 0, 0);
    player.body.collisionResponse = true;
  }
  player.group.visible = true;
  removeCarBody(c);
  c.x = px; c.z = pz;
  inCar = null;
  audioHush();
  if (scoreEl) scoreEl.textContent = collected + " / " + rings.length;
}
function toggleLights() {
  if (!inCar) return;
  inCar.lightsOn = !inCar.lightsOn;
  const on = inCar.lightsOn && inCar.dmg < 0.5;
  for (const l of inCar.headlights) l.material.emissiveIntensity = on ? 1.2 : 0;
  audioBeep(inCar.lightsOn ? 660 : 440, 0.08, 0.08);
}

// ---------- update ----------
function updatePlayer(dt) {
  const b = player.body;
  if (b) { player.x = b.position.x; player.z = b.position.z; }
  let ix = 0, iz = 0;
  if (keys.up) iz -= 1;
  if (keys.down) iz += 1;
  if (keys.left) ix -= 1;
  if (keys.right) ix += 1;
  const moving = ix !== 0 || iz !== 0;
  const speed = keys.run ? 8 : 4.6;
  if (b) {
    if (moving) { const len = Math.hypot(ix, iz) || 1; b.velocity.x = (ix / len) * speed; b.velocity.z = (iz / len) * speed; }
    else { b.velocity.x = 0; b.velocity.z = 0; }
    player.group.position.set(b.position.x, Math.max(0, b.position.y - 1.0), b.position.z);
  } else player.group.position.set(player.x, 0, player.z);
  const spd = Math.hypot(b ? b.velocity.x : 0, b ? b.velocity.z : 0);
  const movingNow = spd > 0.3;
  if (movingNow) {
    const target = Math.atan2(b.velocity.x, b.velocity.z);
    let d = target - player.angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    player.angle += d * Math.min(1, dt * 12);
    player.phase += dt * spd * 1.2;
  }
  player.group.rotation.y = player.angle;
  animateWalk(player.limbs, player.phase, movingNow ? 0.75 : 0);

  if (!won) {
    elapsed += dt;
    for (let r = collected; r < rings.length; r++) {
      const dx = rings[r].position.x - player.x, dz = rings[r].position.z - player.z;
      if (dx * dx + dz * dz < 40) {
        scene.remove(rings[r]); collected++;
        if (scoreEl) scoreEl.textContent = collected + " / " + rings.length;
        if (collected >= rings.length) { won = true; if (winEl) { winEl.textContent = "CITY CLEARED — " + elapsed.toFixed(1) + "s"; winEl.hidden = false; } }
        break;
      }
    }
  }
  const want = new THREE.Vector3(player.x + camOffset.x, camOffset.y, player.z + camOffset.z);
  camera.position.lerp(want, reduce ? 1 : Math.min(1, dt * 4));
  camLook.set(player.x, 2.2, player.z);
  camera.lookAt(camLook);
}

function updateDriving(dt) {
  const c = inCar, b = c.body, cfg = c.cfg;
  const throttle = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
  const hand = keys.handbrake;
  if (throttle !== 0 || keys.left || keys.right) b.wakeUp();
  const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
  const vF = b.velocity.x * fx + b.velocity.z * fz;

  const grip = raining ? 0.55 : 1;
  const power = cfg.power * (1 - c.dmg * 0.6) * (c.engine ? 1 : 0) * 900 * grip;
  if (throttle > 0) { if (vF < cfg.max) { b.force.x += fx * power; b.force.z += fz * power; } }
  else if (throttle < 0) {
    if (vF > 0.6) { b.force.x -= fx * cfg.brake * 900 * grip; b.force.z -= fz * cfg.brake * 900 * grip; }
    else if (vF > -cfg.max * 0.4) { b.force.x -= fx * power * 0.6; b.force.z -= fz * power * 0.6; }
  }

  const sp = Math.hypot(b.velocity.x, b.velocity.z);
  const speedFactor = Math.min(1, sp / 8);
  const steerInput = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
  c.heading += steerInput * cfg.steer * 1.4 * speedFactor * dt * (vF < 0 ? -1 : 1) * (1 - c.dmg * 0.3);
  b.quaternion.setFromEuler(0, c.heading, 0);
  b.angularVelocity.set(0, 0, 0);
  b.linearDamping = hand ? 0.6 : 0.05;

  c.x = b.position.x; c.z = b.position.z;
  c.vx = b.velocity.x; c.vz = b.velocity.z;
  c.group.position.set(b.position.x, Math.max(0, b.position.y - 2.0), b.position.z);
  c.group.quaternion.copy(b.quaternion);

  const braking = (throttle < 0 && vF > 0.6) || hand;
  if (c.dmg <= 0.5) for (const l of c.taillights) l.material.emissiveIntensity = braking ? 2.2 : 1.0;
  audioEngine(Math.min(1, sp / cfg.max), throttle > 0 ? 1 : 0.25);

  const back = 9 + sp * 0.18;
  let want, look;
  if (c.firstPerson) {
    want = new THREE.Vector3(b.position.x + fx * 0.6, 1.7, b.position.z + fz * 0.6);
    look = new THREE.Vector3(b.position.x + fx * 10, 1.6, b.position.z + fz * 10);
  } else {
    want = new THREE.Vector3(b.position.x - fx * back, 4.6 + sp * 0.02, b.position.z - fz * back);
    look = new THREE.Vector3(b.position.x + fx * 4, 1.4, b.position.z + fz * 4);
  }
  camera.position.lerp(want, reduce ? 1 : Math.min(1, dt * 5));
  camLook.copy(look); camera.lookAt(camLook);
}

function updateTraffic(dt) {
  for (const c of traffic) {
    if (c === inCar) continue;
    const tx = -HALF + c.ti * BLOCK, tz = -HALF + c.tj * BLOCK;
    const dx = tx - c.x, dz = tz - c.z;
    const dist = Math.hypot(dx, dz) || 1;
    const near = Math.hypot(c.x - player.x, c.z - player.z) < 9;
    const step = c.speed * (near ? 0.15 : 1) * dt;
    if (dist <= step) {
      c.x = tx; c.z = tz; c.i = c.ti; c.j = c.tj;
      let nb = neighbors(c.i, c.j);
      const fwd = nb.filter((n) => !(n[0] === c.pi && n[1] === c.pj));
      if (fwd.length) nb = fwd;
      const t = pick(nb);
      c.pi = c.i; c.pj = c.j; c.ti = t[0]; c.tj = t[1];
    } else { c.x += (dx / dist) * step; c.z += (dz / dist) * step; }
    c.group.position.set(c.x, 0, c.z);
    c.group.rotation.y = Math.atan2(dx, dz);
  }
}

function syncProps() {
  for (const pr of props) { pr.mesh.position.copy(pr.body.position); pr.mesh.quaternion.copy(pr.body.quaternion); }
}

function updateDayNight(dt) {
  timeOfDay += dt * (24 / 240);
  if (timeOfDay >= 24) timeOfDay -= 24;
  const day = Math.max(0, Math.sin((timeOfDay - 6) / 24 * Math.PI * 2));
  const ang = (timeOfDay / 24) * Math.PI * 2 - Math.PI / 2;
  if (sunLight) { sunLight.position.set(Math.cos(ang) * 160, Math.max(25, Math.sin(ang) * 180), Math.sin(ang * 0.5) * 120); sunLight.intensity = 0.25 + day * 1.2; }
  if (hemiLight) hemiLight.intensity = 0.2 + day * 0.5;
  if (sky) {
    const u = sky.material.uniforms;
    u.sunPosition.value.set(Math.cos(ang), Math.max(-0.2, Math.sin(ang)), Math.sin(ang * 0.5)).normalize();
    u.turbidity.value = raining ? 12 : 8;
    u.rayleigh.value = 0.5 + day * 2.5;
  }
  if (skyMat && skyMat.color && skyMat.color.setScalar) skyMat.color.setScalar(0.35 + day * 0.65);
  if (scene && scene.fog && scene.fog.color && scene.fog.color.setRGB) scene.fog.color.setRGB(0.08 + day * 0.16, 0.04 + day * 0.1, 0.14 + day * 0.22);
  const glow = 1.2 - day * 0.9;
  for (const m of windowMats) if (m && m.emissiveIntensity !== undefined) m.emissiveIntensity = glow;
  if (raining && rainPts && rainPts.geometry && rainPts.geometry.attributes) {
    const p = rainPts.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { let y = p.getY(i) - dt * 40; if (y < 0) y = 60; p.setY(i, y); }
    p.needsUpdate = true;
    rainPts.position.set(camera.position.x, 0, camera.position.z);
  }
}

function update(dt) {
  updateDayNight(dt);
  if (inCar) updateDriving(dt); else updatePlayer(dt);
  updateTraffic(dt);
  updatePeds(dt);
  for (const r of rings) r.rotation.z += dt * 1.5;
  for (const c of clouds) { c.position.x += dt * 1.6; if (c.position.x > HALF + 40) c.position.x = -HALF - 40; }

  if (PHYS && player.body) {
    const t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    PHYS.step(dt);
    const t1 = (window.performance && performance.now) ? performance.now() : Date.now();
    physMs = physMs * 0.9 + (t1 - t0) * 0.1;
    syncProps();
    if (debugOn) updateDebug();
  }
  if (player.body && !inCar) {
    player.group.position.set(player.body.position.x, Math.max(0, player.body.position.y - 1.0), player.body.position.z);
    player.x = player.body.position.x; player.z = player.body.position.z;
  }
}

// ---------- loop ----------
function frame() {
  if (!running) return;
  const dt = Math.min(0.05, clock.getDelta());
  update(dt);
  if (composer) composer.render(); else renderer.render(scene, camera);
  raf = requestAnimationFrame(frame);
}

// ---------- input ----------
const MAP = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  ShiftLeft: "run", ShiftRight: "run",
  Space: "handbrake"
};
function onKey(e, down) { const k = MAP[e.code]; if (!k) return; e.preventDefault(); keys[k] = down; }
function onDown(e) {
  onKey(e, true);
  if (actx && actx.state === "suspended") actx.resume();
  if (e.code === "KeyE") { if (inCar) exitCar(); else { const c = nearestCar(); if (c) enterCar(c); } }
  else if (e.code === "KeyL") toggleLights();
  else if (e.code === "KeyH") audioBeep(420, 0.35, 0.18);
  else if (e.code === "KeyC" && inCar) inCar.firstPerson = !inCar.firstPerson;
  else if (e.code === "KeyB") toggleDebug();
  else if (e.code === "KeyR" && rainPts) { raining = !raining; rainPts.visible = raining; }
}
const onUp = (e) => onKey(e, false);
function hostSize() {
  const w = (canvasHost && canvasHost.clientWidth) || window.innerWidth;
  const h = (canvasHost && canvasHost.clientHeight) || window.innerHeight;
  return { w: w, h: h };
}
function onResize() {
  if (!renderer) return;
  const s = hostSize();
  renderer.setSize(s.w, s.h, false);
  if (composer) composer.setSize(s.w, s.h);
  if (smaaPass) smaaPass.setSize(s.w, s.h);
  camera.aspect = s.w / s.h;
  camera.updateProjectionMatrix();
}

// ---------- touch ----------
let stickId = null;
function setStick(clientX, clientY) {
  const r = stickEl.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = clientX - cx, dy = clientY - cy;
  const max = r.width / 2;
  const len = Math.hypot(dx, dy);
  if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
  knobEl.style.transform = "translate(" + dx + "px," + dy + "px)";
  const nx = dx / max, ny = dy / max;
  keys.left = nx < -0.3; keys.right = nx > 0.3;
  keys.up = ny < -0.3; keys.down = ny > 0.3;
}
function resetStick() { knobEl.style.transform = "translate(0,0)"; keys.left = keys.right = keys.up = keys.down = false; stickId = null; }
function bindTouch() {
  if (!IS_TOUCH) return;
  if (touchEl) touchEl.hidden = false;
  stickEl.addEventListener("touchstart", (e) => { e.preventDefault(); const t = e.changedTouches[0]; stickId = t.identifier; setStick(t.clientX, t.clientY); }, { passive: false });
  stickEl.addEventListener("touchmove", (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === stickId) setStick(t.clientX, t.clientY); }, { passive: false });
  const end = (e) => { for (const t of e.changedTouches) if (t.identifier === stickId) resetStick(); };
  stickEl.addEventListener("touchend", end);
  stickEl.addEventListener("touchcancel", resetStick);
  runBtn.addEventListener("touchstart", (e) => { e.preventDefault(); keys.run = true; }, { passive: false });
  runBtn.addEventListener("touchend", (e) => { e.preventDefault(); keys.run = false; }, { passive: false });
  runBtn.addEventListener("touchcancel", () => { keys.run = false; });
}
function unbindTouch() { if (touchEl) touchEl.hidden = true; resetStick(); keys.run = false; }

// ---------- loading ----------
let loadTimers = [];
function clearLoad() { loadTimers.forEach(clearTimeout); loadTimers = []; }
function runLoad(done) {
  clearLoad();
  if (loadEl) loadEl.hidden = false;
  const steps = [
    { label: "MIXING TEXTURES", fn: initTextures },
    { label: "BUILDING CITY", fn: () => { buildSky(); buildGround(); buildBlocks(); buildStreetProps(); initRain(); } },
    { label: "STARTING PHYSICS", fn: buildPhysicsWorld },
    { label: "SPAWNING TRAFFIC", fn: spawnTraffic },
    { label: "SPAWNING PEDESTRIANS", fn: spawnPeds },
    { label: "PLACING RINGS", fn: buildRings },
    { label: "WARMING SHADERS", fn: () => {} }
  ];
  let i = 0;
  function step() {
    if (i < steps.length) {
      if (loadStage) loadStage.textContent = steps[i].label;
      if (loadBar) loadBar.style.width = Math.round((i / steps.length) * 100) + "%";
      steps[i].fn(); i++;
      loadTimers.push(setTimeout(step, reduce ? 0 : 220));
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
  collected = 0; won = false; elapsed = 0; inCar = null;
  if (player.group) player.group.visible = true;
  player.x = 0; player.z = 0; player.vx = 0; player.vz = 0; player.angle = 0; player.phase = 0;
  if (player.body) { player.body.position.set(0, 1, 0); player.body.velocity.set(0, 0, 0); player.body.collisionResponse = true; }
  if (scoreEl) scoreEl.textContent = "0 / 5";
  if (winEl) winEl.hidden = true;
}
function start() {
  if (running) return;
  reset();
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x3a1a4a, 160, 400);
  camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 900);
  camera.position.set(0, 26, 34);
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LOW ? 1.5 : 2));
  const hs = hostSize();
  renderer.setSize(hs.w, hs.h, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  if (canvasHost) canvasHost.appendChild(renderer.domElement);
  clock = new THREE.Clock();
  buildLights(); buildClouds(); buildPlayer();
  setupRender();
  window.addEventListener("keydown", onDown);
  window.addEventListener("keyup", onUp);
  window.addEventListener("resize", onResize);
  window.addEventListener("fullscreenchange", onResize);
  window.addEventListener("orientationchange", onResize);
  initAudio();
  bindTouch();
  onResize();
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
  window.removeEventListener("fullscreenchange", onResize);
  window.removeEventListener("orientationchange", onResize);
  unbindTouch();
  audioHush();
  if (loadEl) loadEl.hidden = true;
  if (physdbgEl) physdbgEl.hidden = true;
  if (renderer) {
    renderer.dispose();
    if (renderer.domElement && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    renderer = null;
  }
  scene = null; camera = null;
  keys = Object.create(null);
}
window.QoinGame3D = { start, stop, reset };
