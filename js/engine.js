// Grand-V (playgta5) engine boot harness — step 2.
// The engine is open (WASM + WebGPU). The game assets are not in the repo
// and are never fetched here. This harness probes for them and fails closed.
(function () {
  "use strict";

  var stageEl = document.getElementById("engStage");
  var textEl = document.getElementById("engText");
  var barEl = document.getElementById("engBar");
  var footEl = document.getElementById("engFoot");

  // the open engine files the port ships
  var ENGINE = ["game.js", "loader.js", "wgpu_worker.js", "io_worker.js"];
  // the data the port reads at boot — copyrighted, user-supplied, never fetched
  var DATA = ["data/bootset.json", "data-manifest.json"];

  function setBar(p) { barEl.style.width = Math.max(0, Math.min(100, p)) + "%"; }

  function probe(url) {
    return fetch(url, { method: "GET", cache: "no-store" })
      .then(function (r) { return r.ok; })
      .catch(function () { return false; });
  }

  function run() {
    var results = [];
    var all = ENGINE.concat(DATA);
    var done = 0;

    stageEl.textContent = "ENGINE";
    textEl.textContent = "probing the port…";

    all.forEach(function (f) {
      probe(f).then(function (ok) {
        results.push({ file: f, ok: ok });
        done++;
        setBar(Math.round((done / all.length) * 100));
        if (done === all.length) finish(results);
      });
    });
  }

  function finish(results) {
    var engineOk = results.filter(function (r) { return ENGINE.indexOf(r.file) !== -1 && r.ok; }).length;
    var dataOk = results.filter(function (r) { return DATA.indexOf(r.file) !== -1 && r.ok; }).length;

    if (engineOk < ENGINE.length) {
      stageEl.textContent = "ENGINE ABSENT";
      textEl.textContent = "the open engine files are not on this page. add game.js, loader.js, wgpu_worker.js, io_worker.js beside engine.html.";
      footEl.textContent = "fail closed — nothing ran.";
      return;
    }

    if (dataOk < DATA.length) {
      stageEl.textContent = "ASSETS ABSENT";
      textEl.textContent = "engine present. the game data is not — and is not fetched here. supply your own .mirror (about 19.7 GB) at ./data. no copyrighted file ships in this repo.";
      footEl.textContent = "fail closed — the port boots the moment the data is yours.";
      return;
    }

    // engine and data both present — hand off to the port's own loader
    stageEl.textContent = "ENGINE READY";
    textEl.textContent = "engine and data present. handing off to the port's loader.";
    footEl.textContent = "the port runs from here.";
    setBar(100);
  }

  run();
})();