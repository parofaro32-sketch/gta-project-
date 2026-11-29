// GTA VI — browser intro, first step.
// No dependencies. Boot sequence -> title -> started. Web-optimized.

(function () {
  "use strict";

  var stage = document.getElementById("stage");
  var bootLog = document.getElementById("bootLog");
  var bootBar = document.getElementById("bootBar");
  var startBtn = document.getElementById("startBtn");
  var againBtn = document.getElementById("againBtn");

  var boot = document.querySelector(".screen--boot");
  var title = document.querySelector(".screen--title");
  var started = document.querySelector(".screen--started");

  var reduce = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var LINES = [
    "> mount /vice-city .......... ok",
    "> load intro.rom ............ ok",
    "> warm shaders .............. ok",
    "> ready."
  ];

  function show(el) {
    [boot, title, started].forEach(function (s) { s.hidden = s !== el; });
  }

  function setStage(state) {
    stage.setAttribute("data-state", state);
  }

  function runBoot(done) {
    if (reduce) { show(title); setStage("title"); done(); return; }

    var i = 0;
    var step = function () {
      if (i < LINES.length) {
        bootLog.textContent = LINES[i];
        bootBar.style.width = Math.round(((i + 1) / LINES.length) * 100) + "%";
        i++;
        setTimeout(step, 420);
      } else {
        setTimeout(function () {
          show(title);
          setStage("title");
          done();
        }, 500);
      }
    };
    step();
  }

  function start() {
    show(started);
    setStage("started");
  }

  function replay() {
    bootLog.textContent = "";
    bootBar.style.width = "0%";
    show(boot);
    setStage("boot");
    runBoot(function () {});
  }

  startBtn.addEventListener("click", start);
  againBtn.addEventListener("click", replay);

  // Enter / Space starts from the title.
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (!title.hidden) { e.preventDefault(); start(); }
  });

  show(boot);
  setStage("boot");
  runBoot(function () {});
})();