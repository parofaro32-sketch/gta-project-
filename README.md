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

- `index.html` — stage, boot log, title, started screen
- `css/style.css` — CSS-only sunset, sun, grid, palms, scanlines
- `js/main.js` — boot sequence, start/replay, keyboard start
- `vercel.json` — static deploy config + basic headers

## Notes on the field

There is no open-source GTA VI PC build to port. The GitHub field is launchers
(i95), trackers (gta6-pc-race) and emulator experiments — none confirmed
playable. So the first step is the intro, set for the browser. The rest of the
port stays on the stone.

## Performance

No external assets, no framework, CSS transforms only, `prefers-reduced-motion`
respected, responsive down to short viewports.