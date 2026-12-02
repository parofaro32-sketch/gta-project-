// GTA VI — browser boot: intro -> startup -> world. Second step.
// No dependencies. The startup mirrors the title's boot stages; original
// assets only, no game files. Web-optimized.

(function () {
  "use strict";

  var stage = document.getElementById("stage");
  var bootLog = document.getElementById("bootLog");
  var bootBar = document.getElementById("bootBar");
  var startBtn = document.getElementById("startBtn");
  var againBtn = document.getElementById("againBtn");

  var boot = document.querySelector(".screen--boot");
  var title = document.querySelector(".screen--title");
  var startup = document.querySelector(".screen--startup");
  var world = document.querySelector(".screen--world");

  var startupStage = document.getElementById("startupStage");
  var startupText = document.getElementById("startupText");
  var startupBtn = document.getElementById("startupBtn");
  var startupBar = document.getElementById("startupBar");

  var loadEl = document.getElementById("worldLoad");
  var loadBar = document.getElementById("worldLoadBar");
  var loadStage = document.getElementById("worldLoadStage");
  var loadErr = null;
  window.addEventListener("error", function (e) { loadErr = (e && e.message) ? e.message : String(e); });
  window.addEventListener("unhandledrejection", function (e) { loadErr = (e && e.reason) ? (e.reason.message || String(e.reason)) : String(e); });

  // game3d.js is a deferred module that runs after this one, so read the
  // handle lazily at call time — not at load time.
  function gameApi() { return window.QoinGame3D; }

  var reduce = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var BOOT_LINES = [
    "> mount /vice-city .......... ok",
    "> load intro.rom ............ ok",
    "> warm shaders .............. ok",
    "> ready."
  ];

  // startup stages — the title's boot order, original text
  var STARTUP = [
    { stage: "LEGAL", text: "fan-made browser startup. no game files ship. not affiliated with Rockstar Games or Take-Two." },
    { stage: "ACCESSIBILITY", text: "subtitles on. reduced motion follows your system." },
    { stage: "LANGUAGE", text: "english (us)." },
    { stage: "SETTINGS", text: "display: borderless. audio: on." },
    { stage: "PROFILE", text: "no saves. local only." }
  ];

  var bootTimers = [];
  function clearTimers() {
    bootTimers.forEach(clearTimeout);
    bootTimers = [];
  }

  function show(el) {
    [boot, title, startup, world].forEach(function (s) { s.hidden = s !== el; });
  }

  function setStage(state) {
    stage.setAttribute("data-state", state);
  }

  // ---- boot (intro) ----
  function runBoot(done) {
    clearTimers();
    if (reduce) { show(title); setStage("title"); done(); return; }
    var i = 0;
    var step = function () {
      if (i < BOOT_LINES.length) {
        bootLog.textContent = BOOT_LINES[i];
        bootBar.style.width = Math.round(((i + 1) / BOOT_LINES.length) * 100) + "%";
        i++;
        bootTimers.push(setTimeout(step, 420));
      } else {
        bootTimers.push(setTimeout(function () {
          show(title); setStage("title"); done();
        }, 500));
      }
    };
    step();
  }

  // ---- startup ----
  var sIndex = 0;

  function renderStartup() {
    var s = STARTUP[sIndex];
    startupStage.textContent = s.stage;
    startupText.textContent = s.text;
    startupBtn.textContent = sIndex >= STARTUP.length - 1 ? "LOAD" : "CONTINUE";
    startupBar.style.width = Math.round((sIndex / STARTUP.length) * 100) + "%";
  }

  function beginStartup() {
    clearTimers();          // kill any boot timers still pending
    sIndex = 0;
    show(startup);
    setStage("startup");
    renderStartup();
  }

  function advanceStartup() {
    if (sIndex < STARTUP.length - 1) {
      sIndex++;
      renderStartup();
      return;
    }
    // last stage -> loading into world
    startupBtn.disabled = true;
    startupBtn.textContent = "LOADING";
    startupStage.textContent = "LOADING";
    startupText.textContent = "loading into the world\u2026";
    var p = 0;
    var tick = function () {
      p += 4;
      startupBar.style.width = Math.min(100, p) + "%";
      if (p < 100) { bootTimers.push(setTimeout(tick, reduce ? 0 : 60)); }
      else { bootTimers.push(setTimeout(enterWorld, 350)); }
    };
    tick();
  }

  function enterWorld() {
    startupBtn.disabled = false;
    show(world);
    setStage("world");
    var api = gameApi();
    if (api) api.start();
    else if (loadStage) {
      loadStage.textContent = loadErr ? ("3D ERROR: " + loadErr).slice(0, 80) : "3D ENGINE OFFLINE";
      if (loadBar) loadBar.style.width = "100%";
      if (loadEl) loadEl.hidden = false;
      console.error("QoinGame3D missing", loadErr);
    }
  }

  // ---- flow ----
  function start() { beginStartup(); }

  function replay() {
    clearTimers();
    var api = gameApi();
    if (api) api.stop();
    bootLog.textContent = "";
    bootBar.style.width = "0%";
    show(boot);
    setStage("boot");
    runBoot(function () {});
  }

  startBtn.addEventListener("click", function () {
    // user gesture — go fullscreen where the browser allows it
    try {
      var d = document.documentElement;
      if (!document.fullscreenElement) {
        var req = d.requestFullscreen || d.webkitRequestFullscreen;
        if (req) req.call(d);
      }
    } catch (e) {}
    start();
  });
  startupBtn.addEventListener("click", advanceStartup);
  againBtn.addEventListener("click", replay);

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (!title.hidden) { e.preventDefault(); start(); }
    else if (!startup.hidden && !startupBtn.disabled) { e.preventDefault(); advanceStartup(); }
  });

  show(boot);
  setStage("boot");
  runBoot(function () {});
})();