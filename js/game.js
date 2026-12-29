(function (global) {
  "use strict";

  const ns = (global.MagmaGame = global.MagmaGame || {});

  /**
   * Core game controller: manages state machine, simulation loop, scoring, and HUD sync.
   */
  class Game {
    constructor({ config, input, renderer, audio, ui }) {
      this.config = config;
      this.input = input;
      this.renderer = renderer;
      this.audio = audio;
      this.ui = ui;

      this.rafId = null;
      this.lastTimestamp = 0;
      this.bestScore = this._loadBestScore();

      this.state = this._createInitialState("MENU");
      this._seedAmbientPlumes();
      this._bindInputCallbacks();
      this._syncUI();
      this._syncOverlays();
    }

    _loadBestScore() {
      try {
        const raw = global.localStorage.getItem(this.config.game.storageKey);
        const parsed = parseInt(raw, 10);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
      } catch {
        return 0;
      }
    }

    _saveBestScore(score) {
      if (score <= this.bestScore) return;
      this.bestScore = score;
      try {
        global.localStorage.setItem(this.config.game.storageKey, String(score));
      } catch {
        // Ignore storage errors (e.g., restricted file:// contexts)
      }
    }

    _createInitialState(mode) {
      return {
        mode, // "MENU" | "PLAYING" | "PAUSED" | "GAMEOVER"
        elapsed: 0,
        score: 0,
        combo: 1,
        comboTimer: 0,
        readings: 0,
        level: 1,
        shields: this.config.game.maxShields,
        spawnTimer: 0.4,
        shakeTime: 0,
        shakeStrength: 0,
        player: {
          x: this.config.canvas.width * 0.5,
          y: this.config.canvas.height * 0.5,
          heat: 0,
          boosting: false,
          overheatTimer: 0,
        },
        plumes: [],
        particles: [],
        floatingTexts: [],
      };
    }

    _seedAmbientPlumes() {
      for (let i = 0; i < 3; i++) {
        this._spawnPlume(999);
      }
    }

    _bindInputCallbacks() {
      this.input.onPauseToggle = () => {
        if (this.state.mode === "PLAYING") this.pause();
        else if (this.state.mode === "PAUSED") this.resume();
      };

      this.input.onMuteToggle = () => {
        const muted = this.audio.toggleMute();
        this.ui.setMuted(muted);
      };

      this.input.onRestart = () => {
        if (this.state.mode === "PLAYING" || this.state.mode === "PAUSED" || this.state.mode === "GAMEOVER") {
          this.start();
        }
      };

      this.input.onAction = () => {
        this.audio.unlock();
        if (this.state.mode === "MENU") {
          this.start();
        }
      };
    }

    startLoop() {
      if (this.rafId !== null) return;
      this.lastTimestamp = performance.now();
      const tick = (now) => {
        const rawDt = (now - this.lastTimestamp) / 1000;
        this.lastTimestamp = now;
        const dt = Math.min(this.config.maxDeltaTime, Math.max(0, rawDt));

        this._update(dt);
        this.renderer.render(this.state);

        this.rafId = global.requestAnimationFrame(tick);
      };
      this.rafId = global.requestAnimationFrame(tick);
    }

    start() {
      this.audio.unlock();
      this.audio.playStart();
      this.state = this._createInitialState("PLAYING");
      this._spawnPlume();
      this._syncUI();
      this._syncOverlays();
      this.ui.setStatusHint("Hold Click or Space over a plume to boost-scan!");
    }

    pause() {
      if (this.state.mode !== "PLAYING") return;
      this.state.mode = "PAUSED";
      this._syncOverlays();
      this.ui.setStatusHint("Paused — press P or Esc to resume");
    }

    resume() {
      if (this.state.mode !== "PAUSED") return;
      this.state.mode = "PLAYING";
      this._syncOverlays();
      this.ui.setStatusHint("Scanning active...");
    }

    _endGame() {
      this.state.mode = "GAMEOVER";
      this._saveBestScore(this.state.score);
      this.audio.playGameOver();
      this._syncUI();
      this._syncOverlays();
      this.ui.setStatusHint("Thermal breach! Press R or click Play Again.");
    }

    _update(dt) {
      const s = this.state;
      s.elapsed += dt;

      if (s.shakeTime > 0) {
        s.shakeTime = Math.max(0, s.shakeTime - dt);
      }

      if (s.mode === "MENU") {
        // Gentle background animation
        for (const p of s.plumes) {
          p.age = (p.age + dt * 0.25) % 4;
        }
        return;
      }

      if (s.mode === "PAUSED") return;

      this._updateParticles(dt);
      this._updateFloatingTexts(dt);

      if (s.mode !== "PLAYING") return;

      this._updatePlayer(dt);
      this._updateCombo(dt);
      this._updateSpawner(dt);
      this._updatePlumes(dt);
      this._syncUI();
    }

    _updatePlayer(dt) {
      const player = this.state.player;
      const cfg = this.config.player;
      const w = this.config.canvas.width;
      const h = this.config.canvas.height;

      if (this.input.pointerActive) {
        player.x = this.input.pointerX;
        player.y = this.input.pointerY;
      } else {
        const move = this.input.getMoveVector();
        player.x += move.dx * cfg.moveSpeed * dt;
        player.y += move.dy * cfg.moveSpeed * dt;
      }

      player.x = Math.max(16, Math.min(w - 16, player.x));
      player.y = Math.max(16, Math.min(h - 16, player.y));

      if (player.overheatTimer > 0) {
        player.overheatTimer = Math.max(0, player.overheatTimer - dt);
        player.boosting = false;
        player.heat = Math.max(0, player.heat - cfg.heatCoolRate * 1.45 * dt);
        return;
      }

      const wantsBoost = this.input.isBoostHeld();
      player.boosting = wantsBoost;

      if (wantsBoost) {
        player.heat = Math.min(100, player.heat + cfg.heatBuildRate * dt);
        if (player.heat >= 100) {
          player.overheatTimer = cfg.overheatLockTime;
          player.boosting = false;
          this.audio.playOverheat();
          this.state.floatingTexts.push(
            ns.Entities.createFloatingText(player.x, player.y - 42, "OVERHEAT!", "#ff3b5c")
          );
        }
      } else {
        player.heat = Math.max(0, player.heat - cfg.heatCoolRate * dt);
      }
    }

    _updateCombo(dt) {
      if (this.state.combo > 1) {
        this.state.comboTimer -= dt;
        if (this.state.comboTimer <= 0) {
          this.state.combo = 1;
          this.state.comboTimer = 0;
        }
      }
    }

    _updateSpawner(dt) {
      const gCfg = this.config.game;
      this.state.spawnTimer -= dt;
      if (this.state.spawnTimer <= 0 && this.state.plumes.length < gCfg.maxActivePlumes) {
        this._spawnPlume();
        const interval = Math.max(
          gCfg.minSpawnInterval,
          gCfg.baseSpawnInterval - (this.state.level - 1) * gCfg.spawnSpeedupPerLevel
        );
        this.state.spawnTimer = interval;
      }
    }

    _spawnPlume(overrideLifetime = null) {
      const pad = this.config.canvas.padding;
      const w = this.config.canvas.width;
      const h = this.config.canvas.height;
      const gCfg = this.config.game;

      let x = pad + Math.random() * (w - pad * 2);
      let y = pad + Math.random() * (h - pad * 2);

      // Try to avoid spawning directly on top of another plume
      for (let attempt = 0; attempt < 12; attempt++) {
        const cx = pad + Math.random() * (w - pad * 2);
        const cy = pad + Math.random() * (h - pad * 2);
        const overlaps = this.state.plumes.some((p) => Math.hypot(p.x - cx, p.y - cy) < 92);
        if (!overlaps) {
          x = cx;
          y = cy;
          break;
        }
      }

      const lifetime =
        overrideLifetime !== null
          ? overrideLifetime
          : Math.max(
              gCfg.minPlumeLifetime,
              gCfg.basePlumeLifetime - (this.state.level - 1) * gCfg.lifetimeReductionPerLevel
            );

      this.state.plumes.push(ns.Entities.createPlume(x, y, lifetime, this.config));
    }

    _updatePlumes(dt) {
      const s = this.state;
      const pCfg = this.config.player;
      const gCfg = this.config.game;
      const reticleR = pCfg.reticleRadius + (s.player.boosting ? pCfg.boostRadiusBonus : 0);

      for (let i = s.plumes.length - 1; i >= 0; i--) {
        const plume = s.plumes[i];
        plume.age += dt;

        const dist = Math.hypot(plume.x - s.player.x, plume.y - s.player.y);
        plume.beingScanned = dist <= reticleR + plume.radius * 0.72;

        if (plume.beingScanned) {
          const boostMult = s.player.boosting ? pCfg.boostScanMultiplier : 1;
          plume.scanProgress += pCfg.baseScanRate * plume.scanMultiplier * boostMult * dt;
        } else {
          // Very slow decay so brief reticle slips feel forgiving
          plume.scanProgress = Math.max(0, plume.scanProgress - 0.08 * dt);
        }

        if (plume.scanProgress >= 1) {
          this._capturePlume(plume, i);
        } else if (plume.age >= plume.lifetime) {
          this._eruptPlume(plume, i);
          if (s.shields <= 0) {
            this._endGame();
            return;
          }
        }
      }
      void gCfg;
    }

    _capturePlume(plume, index) {
      const s = this.state;
      const gCfg = this.config.game;

      s.plumes.splice(index, 1);
      s.readings += 1;

      const earned = Math.round(gCfg.baseScorePerReading * plume.scoreMultiplier * s.combo);
      s.score += earned;
      this._saveBestScore(s.score);

      s.combo = Math.min(gCfg.maxCombo, s.combo + 1);
      s.comboTimer = gCfg.comboWindowSeconds;
      s.level = 1 + Math.floor(s.readings / gCfg.readingsPerLevel);
      s.player.heat = Math.max(0, s.player.heat - 10);

      this.audio.playCapture(s.combo);

      for (let k = 0; k < 14; k++) {
        s.particles.push(
          ns.Entities.createParticle(plume.x, plume.y, 178, 55, 190, 3, 7, 0.5 + Math.random() * 0.25)
        );
      }
      s.floatingTexts.push(
        ns.Entities.createFloatingText(plume.x, plume.y - 12, `+${earned}`, "#4adede")
      );
    }

    _eruptPlume(plume, index) {
      const s = this.state;

      s.plumes.splice(index, 1);
      s.shields = Math.max(0, s.shields - 1);
      s.combo = 1;
      s.comboTimer = 0;
      s.shakeTime = 0.35;
      s.shakeStrength = 11;

      this.audio.playErupt();

      for (let k = 0; k < 22; k++) {
        s.particles.push(
          ns.Entities.createParticle(plume.x, plume.y, 14, 70, 260, 4, 10, 0.65 + Math.random() * 0.3)
        );
      }
      s.floatingTexts.push(
        ns.Entities.createFloatingText(plume.x, plume.y - 10, "BREACH!", "#ff3b5c")
      );
    }

    _updateParticles(dt) {
      const list = this.state.particles;
      for (let i = list.length - 1; i >= 0; i--) {
        const pt = list[i];
        pt.life -= dt;
        if (pt.life <= 0) {
          list.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.96;
        pt.vy *= 0.96;
      }
    }

    _updateFloatingTexts(dt) {
      const list = this.state.floatingTexts;
      for (let i = list.length - 1; i >= 0; i--) {
        const ft = list[i];
        ft.life -= dt;
        if (ft.life <= 0) {
          list.splice(i, 1);
          continue;
        }
        ft.y += ft.vy * dt;
      }
    }

    _syncUI() {
      this.ui.updateHud({
        score: this.state.score,
        combo: this.state.combo,
        best: this.bestScore,
        level: this.state.level,
        heat: this.state.player.heat,
        shields: this.state.shields,
        maxShields: this.config.game.maxShields,
        readings: this.state.readings,
      });
    }

    _syncOverlays() {
      this.ui.showOverlay(this.state.mode);
    }
  }

  ns.Game = Game;
})(window);
