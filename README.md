# GTA VI — Browser Intro (first step)

The first step of a browser port: a self-contained, web-optimized intro/title
screen. No game files, no downloads, no affiliation with Rockstar Games or
Take-Two. Fan-made homage only.

## Run

Any static server. For example:

```sh
python3 -m http.server 8080
# open http://localhost:8080
```

Or deploy straight to Vercel — `vercel.json` is included for a zero-build
static deploy.

## What's here

- `index.html` — stage, boot log, title, startup, 3D world screen
- `css/style.css` — CSS-only sunset, sun, grid, palms, scanlines
- `js/main.js` — boot sequence, startup, start/replay, keyboard start
- `js/game3d.js` — 3D city (Three.js): player character, NPC walkers,
  traffic, collectible rings, loading screen
- `engine.html` / `js/engine.js` — Grand-V engine boot harness (step 2)
- `vercel.json` — static deploy config + basic headers

## The 3D world

`js/game3d.js` builds a 3D city with Three.js (vendored at `js/three.min.js`,
loaded as a plain script — no CDN, works offline and over `file://`). The map
is expanded: downtown towers, a residential fringe, parks with trees and a
pond, and a central plaza with a fountain you spawn in. A player character you
move with WASD (hold Shift to run), NPC characters walking the block
perimeters, cars driving the road grid, and five glowing rings to collect. A
loading screen fills while the city is built. All geometry is code-built — no
external art, no game files.

## Fullscreen and mobile

The start button asks for fullscreen (where the browser allows it) and the
stage fills `100dvh`. On touch devices a virtual stick (left) and a RUN button
(right) appear; the renderer scales its pixel ratio and shadow map down on
mobile to hold the frame rate.

## Notes on the field

There is no open-source GTA VI PC build to port. The GitHub field is launchers
(i95), trackers (gta6-pc-race) and emulator experiments — none confirmed
playable. So the first step is the intro, set for the browser. The rest of the
port stays on the stone.

## Performance

No external assets, no framework, CSS transforms only, `prefers-reduced-motion`
respected, responsive down to short viewports.

## Engine boot harness (step 2)

`engine.html` probes for the open Grand-V (playgta5) engine — `game.js`,
`loader.js`, `wgpu_worker.js`, `io_worker.js` — and the game data. The engine
is open (WASM + WebGPU); the game data is **not** in this repo and is never
fetched here. If the data is absent the harness fails closed with a precise
message. Supply your own `.mirror` at `./data` (about 19.7 GB) to boot the
port. No copyrighted file ships in this repository.
## Rendering (latest three.js)

The world now runs on three.js r169 (WebGL2) via an ES-module import map
(see `index.html`): PBR materials, a physical `Sky`, PMREM room environment
for reflections, ACES tone mapping, sRGB output, plus postprocessing —
UnrealBloom, SMAA anti-aliasing and OutputPass. The import map pulls three
and its addons from unpkg, so the 3D scene needs network access (or vendor
`three.module.js` + `examples/jsm/` locally and point the map at them for
offline use). cannon.js and the game scripts remain classic scripts.

Note: three.js r169 and the used addons are vendored under js/vendor/ and the import map points at them, so the 3D scene loads offline with no CDN.
