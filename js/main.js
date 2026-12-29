(function (global) {
  "use strict";

  const ns = (global.MagmaGame = global.MagmaGame || {});

  function createUIController(maxShields) {
    const el = {
      score: document.getElementById("hud-score"),
      combo: document.getElementById("hud-combo"),
      best: document.getElementById("hud-best"),
      level: document.getElementById("hud-level"),
      temp: document.getElementById("hud-temp"),
      heatFill: document.getElementById("hud-heat-fill"),
      heatTrack: document.getElementById("heat-bar-track"),
      shields: document.getElementById("hud-shields"),
      btnMute: document.getElementById("btn-mute"),
      btnPause: document.getElementById("btn-pause"),
      overlayMenu: document.getElementById("overlay-menu"),
      overlayPause: document.getElementById("overlay-pause"),
      overlayGameOver: document.getElementById("overlay-gameover"),
      finalScore: document.getElementById("final-score"),
      finalBest: document.getElementById("final-best"),
      finalReadings: document.getElementById("final-readings"),
      finalLevel: document.getElementById("final-level"),
      statusHint: document.getElementById("status-hint"),
    };

    // Build shield dots once
    el.shields.innerHTML = "";
    const shieldDots = [];
    for (let i = 0; i < maxShields; i++) {
      const dot = document.createElement("span");
      dot.className = "shield-dot";
      el.shields.appendChild(dot);
      shieldDots.push(dot);
    }

    return {
      updateHud({ score, combo, best, level, heat, tempK, shields, readings }) {
        el.score.textContent = String(score);
        el.combo.textContent = `x${combo}`;
        el.best.textContent = String(best);
        el.level.textContent = String(level);
        if (el.temp && Number.isFinite(tempK)) {
          el.temp.textContent = `${tempK} K`;
        }

        const clampedHeat = Math.round(Math.max(0, Math.min(100, heat)));
        el.heatFill.style.width = `${clampedHeat}%`;
        el.heatTrack.setAttribute("aria-valuenow", String(clampedHeat));

        for (let i = 0; i < shieldDots.length; i++) {
          shieldDots[i].classList.toggle("lost", i >= shields);
        }

        el.finalScore.textContent = String(score);
        el.finalBest.textContent = String(best);
        el.finalReadings.textContent = String(readings);
        el.finalLevel.textContent = String(level);
      },

      showOverlay(mode) {
        el.overlayMenu.classList.toggle("hidden", mode !== "MENU");
        el.overlayPause.classList.toggle("hidden", mode !== "PAUSED");
        el.overlayGameOver.classList.toggle("hidden", mode !== "GAMEOVER");
        el.btnPause.textContent = mode === "PAUSED" ? "▶" : "⏸";
      },

      setMuted(muted) {
        el.btnMute.textContent = muted ? "🔇" : "🔊";
      },

      setStatusHint(text) {
        el.statusHint.textContent = text;
      },
    };
  }

  function init() {
    const canvas = document.getElementById("game-canvas");
    const config = ns.CONFIG;
    const audio = new ns.AudioManager();
    const input = new ns.InputHandler(canvas, config.canvas.width, config.canvas.height);
    const renderer = new ns.Renderer(canvas, config);
    const ui = createUIController(config.game.maxShields);

    const game = new ns.Game({ config, input, renderer, audio, ui });

    document.getElementById("btn-start").addEventListener("click", () => game.start());
    document.getElementById("btn-resume").addEventListener("click", () => game.resume());
    document.getElementById("btn-restart-pause").addEventListener("click", () => game.start());
    document.getElementById("btn-restart").addEventListener("click", () => game.start());

    document.getElementById("btn-pause").addEventListener("click", () => {
      if (game.state.mode === "PLAYING") game.pause();
      else if (game.state.mode === "PAUSED") game.resume();
    });

    document.getElementById("btn-mute").addEventListener("click", () => {
      audio.unlock();
      ui.setMuted(audio.toggleMute());
    });

    game.startLoop();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window);
