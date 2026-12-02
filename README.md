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

Or open `index.html` directly (`file://`) — the 3D bundle is a classic script,
so no server or CDN is required. `vercel.json` is included for a zero-build
static deploy.

## What's here

- `index.html` — stage, boot log, title, startup, 3D world screen
- `css/style.css` — CSS-only sunset, sun, grid, palms, scanlines
- `js/main.js` — boot sequence, startup, start/replay, keyboard start
- `js/game3d.js` — 3D city source (Three.js r169, ESM)
- `js/game3d.bundle.js` — built classic-script bundle loaded by the page
  (three r169 + addons + game code, offline/file:// ready)
- `js/cannon.min.js`, `js/physics.js` — cannon.js physics + wrapper
- `js/vendor/` — vendored three.js r169 module and addon sources
- `engine.html` / `js/engine.js` — Grand-V engine boot harness (step 2)
- `vercel.json` — static deploy config + basic headers

## The 3D world

`js/game3d.bundle.js` builds a 3D city with Three.js r169 (WebGL2). The bundle
includes three, postprocessing addons, and the game code as a single classic
deferred script — no import map, no CDN, no module CORS, works offline and
over `file://`.

The map is a 12×12 block grid with downtown towers, a residential fringe, parks
with trees and a pond, and a central plaza fountain. A player character moves
with WASD (Shift to run), NPC pedestrians walk the block perimeters with
personality/perception/state AI, cars drive the road grid, and five glowing
rings are collectible. A loading screen fills while the city is built. All
geometry is code-built — no external art, no game files.

## Rendering

- three.js r169, WebGL2, ACESFilmic tone mapping, sRGB output
- Physical `Sky` with day/night sun cycle, fog, and window/streetlight glow
- PMREM room-environment IBL for PBR reflections
- Postprocessing: RenderPass → UnrealBloom → SMAA → OutputPass
- PBR materials, clearcoat cars, emissive windows, contact shadows
- Rain toggle (R) with particles, denser fog, and reduced vehicle grip

## Fullscreen and mobile

The start button asks for fullscreen (where the browser allows it) and the
stage fills `100dvh`. On touch devices a virtual stick (left) and a RUN button
(right) appear; the renderer scales its pixel ratio and shadow map down on
mobile to hold the frame rate.

## Controls

- WASD / arrows — move (Shift run)
- E — enter / exit car
- C — camera mode (in car)
- L — headlights
- H — horn
- Space — handbrake
- B — physics debug
- R — rain toggle

## Notes on the field

There is no open-source GTA VI PC build to port. The GitHub field is launchers
(i95), trackers (gta6-pc-race) and emulator experiments — none confirmed
playable. So the first step is the intro, set for the browser. The rest of the
port stays on the stone.

## Performance

No external assets, no framework, procedural textures, `prefers-reduced-motion`
respected, responsive down to short viewports. Shadow map and pixel ratio
scale down on mobile/low-width devices.

## Engine boot harness (step 2)

`engine.html` probes for the open Grand-V (playgta5) engine — `game.js`,
`loader.js`, `wgpu_worker.js`, `io_worker.js` — and the game data. The engine
is open (WASM + WebGPU); the game data is **not** in this repo and is never
fetched here. If the data is absent the harness fails closed with a precise
message. Supply your own `.mirror` at `./data` (about 19.7 GB) to boot the
port. No copyrighted file ships in this repository.
