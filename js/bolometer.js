(function (global) {
  "use strict";

  const ns = (global.MagmaGame = global.MagmaGame || {});

  /**
   * Radiant Bolometer Sensor model & telemetry renderer.
   * Simulates an infrared thermal absorber element reacting to magma plumes
   * with inverse-distance flux falloff, thermal time-constant smoothing,
   * brightness temperature estimation (K), peak hold, homing bearing, and
   * a live scrolling strip-chart oscilloscope.
   */
  class RadiantBolometer {
    constructor(config) {
      this.config = config.bolometer;
      this.playerConfig = config.player;
      this.reset();
    }

    reset() {
      const cfg = this.config;
      this.flux = 0; // smoothed radiant flux (mW/cm^2)
      this.rawFlux = 0;
      this.peakFlux = 0;
      this.peakHoldTimer = 0;
      this.temperatureK = cfg.ambientTempK;
      this.signalRatio = 0; // 0..1 normalized flux
      this.lockedPlume = null;
      this.lockedCount = 0;
      this.bearingAngle = null;
      this.bearingUrgency = 0;
      this.status = "SEEKING"; // "SEEKING" | "LOCKED" | "CRITICAL" | "OVERHEAT"

      this.history = new Array(cfg.historyLength).fill(0);
      this._sampleAccum = 0;
    }

    update(dt, state) {
      const cfg = this.config;
      const pCfg = this.playerConfig;
      const player = state.player;
      const plumes = state.plumes;

      const reticleR = pCfg.reticleRadius + (player.boosting ? pCfg.boostRadiusBonus : 0);
      let totalFlux = 0;
      let lockedCount = 0;
      let strongestPlume = null;
      let strongestScore = 0;
      let homingPlume = null;
      let homingScore = 0;

      for (const plume of plumes) {
        const dx = plume.x - player.x;
        const dy = plume.y - player.y;
        const dist = Math.hypot(dx, dy);
        const urgency = Math.min(1, plume.age / plume.lifetime);

        // Kind-based thermal emissivity weight
        const kindGain =
          plume.kind === "surge" ? 1.38 : plume.kind === "crystal" ? 1.2 : 1.0;
        const sizeGain = plume.radius / 34;
        const tempEscalation = 1 + urgency * 1.45;
        const baseEmission = cfg.basePlumeFlux * kindGain * sizeGain * tempEscalation;

        // Inverse-square-style spatial attenuation with aperture coupling boost
        const effectiveRadius = Math.max(18, plume.radius * 2.2);
        const normDist = dist / effectiveRadius;
        let falloff = 1 / (1 + normDist * normDist);

        if (plume.beingScanned) {
          lockedCount += 1;
          falloff *= player.boosting ? cfg.boostApertureGain : cfg.apertureGain;
        }

        const contrib = baseEmission * falloff;
        totalFlux += contrib;

        if (plume.beingScanned && contrib > strongestScore) {
          strongestScore = contrib;
          strongestPlume = plume;
        }

        // Homing prioritizes nearby and urgent plumes outside the reticle
        if (!plume.beingScanned) {
          const priority = (1 + urgency * 2.8) / (1 + dist * 0.0022);
          if (priority > homingScore) {
            homingScore = priority;
            homingPlume = plume;
          }
        }
      }

      // Slight ambient cavern background radiation floor + subtle sensor noise
      const cavernGlow = cfg.ambientFloorFlux * (1 + Math.sin(state.elapsed * 1.7) * 0.08);
      const boostLeak = player.boosting && player.overheatTimer <= 0 ? 18 : 0;
      const noise = (Math.random() - 0.5) * cfg.noiseAmplitude;

      this.rawFlux = Math.max(0, totalFlux + cavernGlow + boostLeak + noise);

      // First-order thermal time-constant response: absorber warms/cools smoothly
      const tau = Math.max(0.02, cfg.timeConstant);
      const alpha = 1 - Math.exp(-dt / tau);
      this.flux += (this.rawFlux - this.flux) * alpha;
      if (this.flux < 0) this.flux = 0;

      // Peak hold with gentle decay
      if (this.flux >= this.peakFlux) {
        this.peakFlux = this.flux;
        this.peakHoldTimer = cfg.peakHoldSeconds;
      } else if (this.peakHoldTimer > 0) {
        this.peakHoldTimer = Math.max(0, this.peakHoldTimer - dt);
      } else {
        this.peakFlux = Math.max(this.flux, this.peakFlux - cfg.peakDecayRate * dt);
      }

      // Normalized signal & Stefan-Boltzmann-inspired brightness temperature (K)
      this.signalRatio = Math.max(0, Math.min(1, this.flux / cfg.maxFlux));
      this.temperatureK = Math.round(
        cfg.ambientTempK +
          (cfg.maxTempK - cfg.ambientTempK) * Math.pow(this.signalRatio, 0.42)
      );

      this.lockedPlume = strongestPlume;
      this.lockedCount = lockedCount;

      if (homingPlume) {
        this.bearingAngle = Math.atan2(homingPlume.y - player.y, homingPlume.x - player.x);
        this.bearingUrgency = Math.min(1, homingPlume.age / homingPlume.lifetime);
      } else {
        this.bearingAngle = null;
        this.bearingUrgency = 0;
      }

      // Sensor operational status
      if (player.overheatTimer > 0) {
        this.status = "OVERHEAT";
      } else if (
        strongestPlume &&
        strongestPlume.age / strongestPlume.lifetime > 0.72
      ) {
        this.status = "CRITICAL";
      } else if (lockedCount > 0) {
        this.status = "LOCKED";
      } else {
        this.status = "SEEKING";
      }

      // Sample strip-chart history at a steady rate independent of refresh rate
      this._sampleAccum += dt;
      if (this._sampleAccum >= cfg.sampleInterval) {
        this._sampleAccum -= cfg.sampleInterval;
        this.history.push(this.signalRatio);
        if (this.history.length > cfg.historyLength) {
          this.history.shift();
        }
      }

      void reticleR;
    }

    getSnapshot() {
      return {
        flux: this.flux,
        peakFlux: this.peakFlux,
        temperatureK: this.temperatureK,
        signalRatio: this.signalRatio,
        lockedPlume: this.lockedPlume,
        lockedCount: this.lockedCount,
        bearingAngle: this.bearingAngle,
        bearingUrgency: this.bearingUrgency,
        status: this.status,
      };
    }

    /**
     * Draws active infrared coupling beams from the reticle to scanned plumes.
     */
    drawScanBeams(ctx, state) {
      if (state.mode !== "PLAYING") return;
      const player = state.player;
      const boosting = player.boosting && player.overheatTimer <= 0;

      ctx.save();
      for (const plume of state.plumes) {
        if (!plume.beingScanned) continue;

        const urgency = Math.min(1, plume.age / plume.lifetime);
        const beamColor =
          urgency > 0.72
            ? "rgba(255, 59, 92, 0.72)"
            : boosting
              ? "rgba(255, 179, 71, 0.78)"
              : "rgba(74, 222, 222, 0.65)";

        // Outer soft thermal lock glow
        ctx.strokeStyle = beamColor;
        ctx.lineWidth = boosting ? 4 : 2.5;
        ctx.globalAlpha = 0.25 + Math.sin(state.elapsed * 16) * 0.08;
        ctx.beginPath();
        ctx.moveTo(player.x, player.y);
        ctx.lineTo(plume.x, plume.y);
        ctx.stroke();

        // Crisp animated dashed sampling line
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = boosting ? 1.8 : 1.3;
        ctx.setLineDash([7, 5]);
        ctx.lineDashOffset = -state.elapsed * (boosting ? 68 : 34);
        ctx.beginPath();
        ctx.moveTo(player.x, player.y);
        ctx.lineTo(plume.x, plume.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    /**
     * Draws the reticle's thermal homing tick and live Kelvin readout when locked.
     */
    drawReticleTelemetry(ctx, state, reticleRadius) {
      if (state.mode !== "PLAYING") return;
      const player = state.player;

      ctx.save();

      // Subtle thermal homing arc pointing toward the highest-priority unscanned plume
      if (this.bearingAngle !== null) {
        const arcColor =
          this.bearingUrgency > 0.72
            ? "#ff3b5c"
            : this.bearingUrgency > 0.45
              ? "#ffb347"
              : "rgba(255, 146, 72, 0.78)";
        ctx.strokeStyle = arcColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(
          player.x,
          player.y,
          reticleRadius + 11,
          this.bearingAngle - 0.28,
          this.bearingAngle + 0.28
        );
        ctx.stroke();
      }

      // Live compact temperature tag floating beside the reticle when detecting strong heat
      if (this.lockedCount > 0 || this.signalRatio > 0.35) {
        const tag = `${this.temperatureK} K`;
        const tx = player.x + reticleRadius + 14;
        const ty = player.y - reticleRadius * 0.45;
        const alignRight = tx + 58 > this.config.panelAnchor.canvasWidth;
        const drawX = alignRight ? player.x - reticleRadius - 14 : tx;

        ctx.font = "700 11px ui-monospace, Consolas, monospace";
        ctx.textAlign = alignRight ? "right" : "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle =
          this.status === "OVERHEAT" || this.status === "CRITICAL"
            ? "#ff5e78"
            : this.status === "LOCKED"
              ? "#7cf5f5"
              : "#ffb347";
        ctx.fillText(tag, drawX, ty);
      }

      ctx.restore();
    }

    /**
     * Draws the on-canvas radiant bolometer instrument panel & scrolling waveform.
     */
    drawPanel(ctx, state) {
      if (state.mode === "MENU") return;

      const x = 16;
      const y = state.panelY || this.config.panelAnchor.y;
      const w = 224;
      const h = 98;

      ctx.save();

      // Translucent obsidian instrument backing
      ctx.fillStyle = "rgba(14, 9, 13, 0.8)";
      ctx.strokeStyle =
        this.status === "OVERHEAT" || this.status === "CRITICAL"
          ? "rgba(255, 59, 92, 0.68)"
          : this.status === "LOCKED"
            ? "rgba(74, 222, 222, 0.52)"
            : "rgba(255, 132, 68, 0.32)";
      ctx.lineWidth = 1.25;

      this._roundRect(ctx, x, y, w, h, 10);
      ctx.fill();
      ctx.stroke();

      // Header row: sensor label + live status badge
      ctx.font = "700 9.5px ui-monospace, Consolas, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = "rgba(220, 198, 188, 0.8)";
      ctx.fillText("RADIANT BOLOMETER", x + 10, y + 8);

      const statusColor =
        this.status === "OVERHEAT" || this.status === "CRITICAL"
          ? "#ff4c6a"
          : this.status === "LOCKED"
            ? "#4adede"
            : "#ffb347";
      ctx.textAlign = "right";
      ctx.fillStyle = statusColor;
      ctx.fillText(this.status, x + w - 10, y + 8);

      // Numeric telemetry row: Kelvin & Flux (mW/cm^2)
      ctx.textAlign = "left";
      ctx.font = "700 15px ui-monospace, Consolas, monospace";
      ctx.fillStyle = "#fff3e8";
      ctx.fillText(`${this.temperatureK} K`, x + 10, y + 23);

      ctx.textAlign = "right";
      ctx.font = "600 11.5px ui-monospace, Consolas, monospace";
      ctx.fillStyle = "rgba(255, 190, 120, 0.92)";
      ctx.fillText(`${Math.round(this.flux)} mW/cm²`, x + w - 10, y + 26);

      // Oscilloscope strip-chart plot box
      const gx = x + 10;
      const gy = y + 46;
      const gw = w - 20;
      const gh = 42;

      ctx.fillStyle = "rgba(7, 4, 8, 0.85)";
      ctx.fillRect(gx, gy, gw, gh);

      // Subtle reference grid lines inside waveform scope
      ctx.strokeStyle = "rgba(255, 132, 72, 0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i <= 2; i++) {
        const ly = gy + (gh * i) / 3;
        ctx.moveTo(gx, ly);
        ctx.lineTo(gx + gw, ly);
      }
      ctx.stroke();

      // Peak hold dashed reference line
      const peakRatio = Math.max(0, Math.min(1, this.peakFlux / this.config.maxFlux));
      if (peakRatio > 0.04) {
        const py = gy + gh - peakRatio * (gh - 4) - 2;
        ctx.strokeStyle = "rgba(255, 179, 71, 0.42)";
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(gx, py);
        ctx.lineTo(gx + gw, py);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Live scrolling waveform trace
      const hist = this.history;
      if (hist.length > 1) {
        const strokeGrad = ctx.createLinearGradient(gx, gy + gh, gx, gy);
        strokeGrad.addColorStop(0, "#4adede");
        strokeGrad.addColorStop(0.55, "#ffb347");
        strokeGrad.addColorStop(1, "#ff3b5c");

        ctx.beginPath();
        for (let i = 0; i < hist.length; i++) {
          const px = gx + (i / (hist.length - 1)) * gw;
          const py = gy + gh - hist[i] * (gh - 5) - 2;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }

        ctx.strokeStyle = strokeGrad;
        ctx.lineWidth = 2;
        ctx.lineJoin = "round";
        ctx.stroke();

        // Soft area fill under waveform
        ctx.lineTo(gx + gw, gy + gh);
        ctx.lineTo(gx, gy + gh);
        ctx.closePath();
        const fillGrad = ctx.createLinearGradient(gx, gy, gx, gy + gh);
        fillGrad.addColorStop(0, "rgba(255, 128, 52, 0.28)");
        fillGrad.addColorStop(1, "rgba(74, 222, 222, 0.03)");
        ctx.fillStyle = fillGrad;
        ctx.fill();
      }

      // Scope border
      ctx.strokeStyle = "rgba(255, 152, 82, 0.2)";
      ctx.lineWidth = 1;
      ctx.strokeRect(gx, gy, gw, gh);

      ctx.restore();
    }

    _roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }
  }

  ns.RadiantBolometer = RadiantBolometer;
})(window);
