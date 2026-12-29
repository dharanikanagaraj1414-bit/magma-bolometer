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
      this.bolometer = ns.RadiantBolometer ? new ns.RadiantBolometer(config) : null;
      this.spotlights = ns.SpotlightSystem ? new ns.SpotlightSystem(config) : null;
      this.scoring = ns.HeatScoringSystem ? new ns.HeatScoringSystem(config) : null;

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
        coreDripTimer: 0,
        shakeTime: 0,
        shakeStrength: 0,
        stats: {
          detected: 0,
          perfect: 0,
          clutch: 0,
          peakTempK: this.config.bolometer.ambientTempK,
          maxCombo: 1,
        },
        player: {
          x: this.config.canvas.width * 0.5,
          y: this.config.canvas.height * 0.5,
          vx: 0,
          vy: 0,
          dirX: 0,
          dirY: -1,
          dashTimer: 0,
          dashCooldown: 0,
          dashDirX: 0,
          dashDirY: -1,
          trail: [],
          heat: 0,
          boosting: false,
          overheatTimer: 0,
        },
        plumes: [],
        particles: [],
        floatingTexts: [],
        sensor: {
          flux: 0,
          temperatureK: this.config.bolometer.ambientTempK,
          status: "SEEKING",
          signalRatio: 0,
        },
        bolometer: this.bolometer,
        spotlights: this.spotlights,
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

      this.input.onDash = () => {
        this.audio.unlock();
        if (this.state.mode === "PLAYING") {
          this._triggerDash();
        }
      };
    }

    _triggerDash() {
      const player = this.state.player;
      const cfg = this.config.player;
      if (player.dashCooldown > 0 || player.dashTimer > 0) return;

      const move = this.input.getMoveVector();
      let dx = move.dx;
      let dy = move.dy;

      if (dx === 0 && dy === 0) {
        if (this.input.pointerActive) {
          const toPtrX = this.input.pointerX - player.x;
          const toPtrY = this.input.pointerY - player.y;
          const dist = Math.hypot(toPtrX, toPtrY);
          if (dist > 6) {
            dx = toPtrX / dist;
            dy = toPtrY / dist;
          }
        }
        if (dx === 0 && dy === 0) {
          dx = player.dirX;
          dy = player.dirY;
        }
      }

      player.dashDirX = dx;
      player.dashDirY = dy;
      player.dirX = dx;
      player.dirY = dy;
      player.dashTimer = cfg.dashDuration;
      player.dashCooldown = cfg.dashCooldown;
      player.vx = dx * cfg.dashSpeed;
      player.vy = dy * cfg.dashSpeed;

      // Dash works immediately even if mouse was active
      this.input.pointerActive = false;
      this.audio.playDash();

      for (let i = 0; i < 6; i++) {
        this.state.particles.push(
          ns.Entities.createParticle(player.x, player.y, 178, 30, 120, 2, 5, 0.25 + Math.random() * 0.12)
        );
      }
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
      this.input.clearTransient();
      if (this.bolometer) this.bolometer.reset();
      if (this.spotlights) this.spotlights.reset();
      this.state = this._createInitialState("PLAYING");
      this._spawnPlume();
      this._syncUI();
      this._syncOverlays();
      this.ui.setStatusHint("WASD/Arrows or Mouse to move · Hold Click/Space to scan · Shift/Right-Click to dash");
    }

    pause() {
      if (this.state.mode !== "PLAYING") return;
      this.state.mode = "PAUSED";
      this.input.clearTransient();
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
      this.input.clearTransient();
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
        // Gentle background animation including sweeping spotlights
        if (this.spotlights) this.spotlights.update(dt, s.elapsed);
        for (const p of s.plumes) {
          p.age = (p.age + dt * 0.25) % 4;
        }
        return;
      }

      if (s.mode === "PAUSED") return;

      if (this.spotlights) this.spotlights.update(dt, s.elapsed);
      this._updateParticles(dt);
      this._updateFloatingTexts(dt);

      if (s.mode !== "PLAYING") return;

      this._updatePlayer(dt);
      this._updateCombo(dt);
      this._updateSpawner(dt);
      this._updatePlumes(dt);
      if (this.bolometer) {
        this.bolometer.update(dt, s);
        s.sensor = this.bolometer.getSnapshot();
        if (s.sensor.temperatureK > s.stats.peakTempK) {
          s.stats.peakTempK = s.sensor.temperatureK;
        }
      }
      this._syncUI();
    }

    _updatePlayer(dt) {
      const player = this.state.player;
      const cfg = this.config.player;
      const b = cfg.bounds;

      // Update dash cooldown timer
      if (player.dashCooldown > 0) {
        player.dashCooldown = Math.max(0, player.dashCooldown - dt);
      }

      const prevX = player.x;
      const prevY = player.y;

      if (player.dashTimer > 0) {
        player.dashTimer = Math.max(0, player.dashTimer - dt);
        player.vx = player.dashDirX * cfg.dashSpeed;
        player.vy = player.dashDirY * cfg.dashSpeed;
        player.x += player.vx * dt;
        player.y += player.vy * dt;
        if (player.dashTimer === 0) {
          // Smooth carry-over momentum after dash ends
          player.vx *= 0.35;
          player.vy *= 0.35;
        }
      } else if (this.input.pointerActive) {
        const follow = 1 - Math.exp(-cfg.pointerSmoothing * dt);
        player.x += (this.input.pointerX - player.x) * follow;
        player.y += (this.input.pointerY - player.y) * follow;
        if (dt > 0) {
          player.vx = (player.x - prevX) / dt;
          player.vy = (player.y - prevY) / dt;
        }
      } else {
        const move = this.input.getMoveVector();
        if (move.dx !== 0 || move.dy !== 0) {
          player.vx += move.dx * cfg.accel * dt;
          player.vy += move.dy * cfg.accel * dt;
          const speed = Math.hypot(player.vx, player.vy);
          if (speed > cfg.moveSpeed) {
            const scale = cfg.moveSpeed / speed;
            player.vx *= scale;
            player.vy *= scale;
          }
        } else {
          const damp = Math.exp(-cfg.friction * dt);
          player.vx *= damp;
          player.vy *= damp;
          if (Math.abs(player.vx) < 4) player.vx = 0;
          if (Math.abs(player.vy) < 4) player.vy = 0;
        }
        player.x += player.vx * dt;
        player.y += player.vy * dt;
      }

      // Clamp reticle safely inside the volcanic cave walls and above the magma river
      if (player.x < b.left) {
        player.x = b.left;
        if (player.vx < 0) player.vx = 0;
      } else if (player.x > b.right) {
        player.x = b.right;
        if (player.vx > 0) player.vx = 0;
      }

      if (player.y < b.top) {
        player.y = b.top;
        if (player.vy < 0) player.vy = 0;
      } else if (player.y > b.bottom) {
        player.y = b.bottom;
        if (player.vy > 0) player.vy = 0;
      }

      // Track last facing direction for directional indicators and idle dashes
      const speedNow = Math.hypot(player.vx, player.vy);
      if (speedNow > 30) {
        player.dirX = player.vx / speedNow;
        player.dirY = player.vy / speedNow;
      }

      // Record lightweight motion trail when dashing or moving rapidly
      if (player.dashTimer > 0 || speedNow > 290) {
        player.trail.push({
          x: player.x,
          y: player.y,
          life: player.dashTimer > 0 ? 0.24 : 0.14,
          maxLife: player.dashTimer > 0 ? 0.24 : 0.14,
          isDash: player.dashTimer > 0,
        });
        if (player.trail.length > 14) {
          player.trail.shift();
        }
      }
      for (let i = player.trail.length - 1; i >= 0; i--) {
        player.trail[i].life -= dt;
        if (player.trail[i].life <= 0) {
          player.trail.splice(i, 1);
        }
      }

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
      const sCfg = this.config.scoring;
      const reticleR = pCfg.reticleRadius + (s.player.boosting ? pCfg.boostRadiusBonus : 0);
      let anyCoreLocked = false;

      for (let i = s.plumes.length - 1; i >= 0; i--) {
        const plume = s.plumes[i];
        plume.age += dt;
        if (plume.detectPulseTimer > 0) {
          plume.detectPulseTimer = Math.max(0, plume.detectPulseTimer - dt);
        }

        // Update thermal tier & estimated plume temperature
        if (this.scoring) {
          const info = this.scoring.classifyPlume(plume);
          plume.thermalTier = info.tier;
          plume.estimatedTempK = info.estimatedTempK;

          // First-time proximity heat detection ping
          if (!plume.detected) {
            const check = this.scoring.isInDetectionRange(plume, s.player);
            if (check.inRange) {
              this._detectPlume(plume);
            }
          }
        }

        const dist = Math.hypot(plume.x - s.player.x, plume.y - s.player.y);
        plume.beingScanned = dist <= reticleR + plume.radius * 0.72;
        plume.illuminated = this.spotlights ? this.spotlights.isPointLit(plume.x, plume.y) : false;

        if (plume.beingScanned) {
          if (this.scoring && this.scoring.getPrecisionLevel(plume, s.player).level === "PERFECT") {
            anyCoreLocked = true;
          }
          const boostMult = s.player.boosting ? pCfg.boostScanMultiplier : 1;
          const lightMult = plume.illuminated ? this.config.spotlights.scanBoostMultiplier : 1;
          plume.scanProgress += pCfg.baseScanRate * plume.scanMultiplier * boostMult * lightMult * dt;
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

      // Continuous small score drip while holding dead-center precision on a plume core
      if (anyCoreLocked && s.player.overheatTimer <= 0) {
        s.coreDripTimer += dt;
        if (s.coreDripTimer >= sCfg.coreDripInterval) {
          s.coreDripTimer -= sCfg.coreDripInterval;
          s.score += sCfg.coreDripPoints;
          this._saveBestScore(s.score);
        }
      } else {
        s.coreDripTimer = 0;
      }
    }

    _detectPlume(plume) {
      const s = this.state;
      plume.detected = true;
      plume.detectPulseTimer = 0.55;
      s.stats.detected += 1;

      const pts = this.scoring ? this.scoring.computeDetectionPoints(s.combo) : 25;
      s.score += pts;
      this._saveBestScore(s.score);

      this.audio.playDetect();
      s.floatingTexts.push(
        ns.Entities.createFloatingText(plume.x, plume.y - plume.radius - 8, `+${pts} PING`, "#ffb347", {
          fontSize: 12,
          life: 0.72,
          vy: -28,
        })
      );
    }

    _capturePlume(plume, index) {
      const s = this.state;
      const gCfg = this.config.game;

      s.plumes.splice(index, 1);
      s.readings += 1;

      let earned = Math.round(gCfg.baseScorePerReading * plume.scoreMultiplier * s.combo);
      let tags = [];
      if (this.scoring) {
        const breakdown = this.scoring.computeCaptureScore({
          plume,
          player: s.player,
          sensor: s.sensor,
          combo: s.combo,
        });
        earned = breakdown.total;
        tags = breakdown.tags;
        if (breakdown.isPerfect) s.stats.perfect += 1;
        if (breakdown.isClutch) s.stats.clutch += 1;
      }

      s.score += earned;
      this._saveBestScore(s.score);

      s.combo = Math.min(gCfg.maxCombo, s.combo + 1);
      if (s.combo > s.stats.maxCombo) s.stats.maxCombo = s.combo;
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
      if (tags.length > 0) {
        s.floatingTexts.push(
          ns.Entities.createFloatingText(plume.x, plume.y - 30, tags.join(" · "), "#ffb347", {
            fontSize: 11,
            life: 1.0,
            vy: -36,
          })
        );
      }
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
        comboRatio:
          this.state.combo > 1
            ? Math.max(0, Math.min(1, this.state.comboTimer / this.config.game.comboWindowSeconds))
            : 0,
        best: this.bestScore,
        level: this.state.level,
        heat: this.state.player.heat,
        tempK: this.state.sensor ? this.state.sensor.temperatureK : this.config.bolometer.ambientTempK,
        shields: this.state.shields,
        maxShields: this.config.game.maxShields,
        readings: this.state.readings,
        stats: this.state.stats,
      });
    }

    _syncOverlays() {
      this.ui.showOverlay(this.state.mode);
    }
  }

  ns.Game = Game;
})(window);
