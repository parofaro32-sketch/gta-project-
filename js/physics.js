// Centralised physics — cannon.js rigid bodies, fixed timestep, materials.
// Loaded after cannon.min.js. Exposes window.QoinPhysics.
/* global CANNON */
(function () {
  "use strict";
  const C = window.CANNON;

  // surface materials: friction (grip) and restitution (bounce)
  const SURF = {
    asphalt: { f: 0.72, r: 0.05 },
    concrete: { f: 0.62, r: 0.05 },
    grass: { f: 0.90, r: 0.00 },
    dirt: { f: 0.80, r: 0.00 },
    gravel: { f: 0.70, r: 0.05 },
    sand: { f: 0.95, r: 0.00 },
    metal: { f: 0.35, r: 0.25 },
    wood: { f: 0.50, r: 0.10 },
    glass: { f: 0.20, r: 0.35 },
    rubber: { f: 0.90, r: 0.10 },
    ice: { f: 0.05, r: 0.02 },
    mud: { f: 0.85, r: 0.00 },
    car: { f: 0.06, r: 0.10 }
  };

  const FIXED = 1 / 60;
  const MAXSUB = 3;

  let world = null;
  let accum = 0;
  const mats = {};
  const bodies = [];

  function init() {
    if (world) return;
    world = new C.World();
    world.gravity.set(0, -9.82, 0);
    world.broadphase = new C.SAPBroadphase(world);
    world.allowSleep = true;
    if (world.solver && world.solver.iterations !== undefined) world.solver.iterations = 10;
    world.defaultContactMaterial.friction = 0.4;
    world.defaultContactMaterial.restitution = 0.0;

    for (const k in SURF) mats[k] = new C.Material(k);

    const add = (a, b, f, r) => {
      if (a && b) world.addContactMaterial(new C.ContactMaterial(a, b, { friction: f, restitution: r }));
    };
    for (const a in SURF) {
      add(mats[a], mats[a], SURF[a].f, SURF[a].r);
      add(mats[a], mats.rubber, SURF[a].f, SURF[a].r);
      add(mats[a], mats.wood, SURF[a].f, SURF[a].r);
      add(mats[a], mats.metal, SURF[a].f * 0.8, SURF[a].r + 0.05);
      add(mats[a], mats.car, 0.06, 0.1);
    }
    add(mats.rubber, mats.rubber, 0.9, 0.1);
    add(mats.wood, mats.wood, 0.5, 0.1);
    add(mats.metal, mats.metal, 0.35, 0.25);
    add(mats.car, mats.car, 0.06, 0.1);
  }

  function addBody(b) { world.addBody(b); bodies.push(b); return b; }
  function removeBody(b) {
    world.removeBody(b);
    const i = bodies.indexOf(b);
    if (i >= 0) bodies.splice(i, 1);
  }

  function staticBox(cx, cy, cz, hx, hy, hz, matName) {
    const b = new C.Body({ mass: 0, material: mats[matName] || mats.concrete });
    b.addShape(new C.Box(new C.Vec3(hx, hy, hz)));
    b.position.set(cx, cy, cz);
    return addBody(b);
  }

  function ground(y, matName) {
    const b = new C.Body({ mass: 0, material: mats[matName] || mats.asphalt });
    b.addShape(new C.Plane());
    b.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    b.position.set(0, y, 0);
    return addBody(b);
  }

  function box(o) {
    const b = new C.Body({ mass: o.mass || 1, material: mats[o.mat] || mats.wood });
    b.addShape(new C.Box(new C.Vec3(o.hx, o.hy, o.hz)));
    b.position.set(o.x, o.y, o.z);
    b.linearDamping = o.linDamp != null ? o.linDamp : 0.05;
    b.angularDamping = o.angDamp != null ? o.angDamp : 0.05;
    b.allowSleep = true;
    b.sleepSpeedLimit = 0.15;
    b.sleepTimeLimit = 0.6;
    return addBody(b);
  }

  function sphere(o) {
    const b = new C.Body({ mass: o.mass || 1, material: mats[o.mat] || mats.rubber });
    b.addShape(new C.Sphere(o.r));
    b.position.set(o.x, o.y, o.z);
    if (b.angularFactor) b.angularFactor.set(0, 0, 0);
    b.linearDamping = 0.0;
    b.allowSleep = false;
    return addBody(b);
  }

  function cylinder(o) {
    const b = new C.Body({ mass: o.mass || 1, material: mats[o.mat] || mats.metal });
    b.addShape(new C.Cylinder(o.r, o.r, o.h, 10));
    b.position.set(o.x, o.y, o.z);
    b.allowSleep = true;
    b.sleepSpeedLimit = 0.15;
    b.sleepTimeLimit = 0.6;
    return addBody(b);
  }

  function step(dt) {
    accum += Math.min(dt, 0.1);
    let n = 0;
    while (accum >= FIXED && n < MAXSUB) { world.step(FIXED); accum -= FIXED; n++; }
    if (n === MAXSUB) accum = 0; // drop backlog, stay stable on slow frames
  }

  function setMat(body, name) { if (mats[name]) body.material = mats[name]; }

  window.QoinPhysics = {
    init: init, addBody: addBody, removeBody: removeBody,
    staticBox: staticBox, ground: ground, box: box, sphere: sphere, cylinder: cylinder,
    step: step, setMat: setMat, SURF: SURF,
    get world() { return world; }, bodies: bodies, FIXED: FIXED
  };
})();