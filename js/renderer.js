(function (global) {
  "use strict";

  const ns = (global.MagmaGame = global.MagmaGame || {});

  /**
   * Canvas 2D renderer for the volcanic thermal map, plumes, particles, and reticle.
   */
  class Renderer {
    constructor(canvas, config) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.config = config;
      this.width = config.canvas.width;
      this.height = config.canvas.height;
    }

    render(state) {
      const ctx = this.ctx;
      ctx.save();

      // Subtle camera shake on eruption
      if (state.shakeTime > 0) {
        const mag = state.shakeStrength * (state.shakeTime / 0.35);
        const sx = (Math.random() - 0.5) * mag * 2;
        const sy = (Math.random() - 0.5) * mag * 2;
        ctx.translate(sx, sy);
      }

      this._drawBackground(ctx, state.elapsed);
      this._drawPlumes(ctx, state.plumes, state.elapsed);
      this._drawParticles(ctx, state.particles);
      this._drawFloatingTexts(ctx, state.floatingTexts);
      this._drawReticle(ctx, state);

      ctx.restore();
    }

    _drawBackground(ctx, elapsed) {
      const w = this.width;
      const h = this.height;

      const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.55, 60, w * 0.5, h * 0.5, w * 0.7);
      bgGrad.addColorStop(0, "#241313");
      bgGrad.addColorStop(0.55, "#150c10");
      bgGrad.addColorStop(1, "#0b070a");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle instrument grid
      ctx.strokeStyle = "rgba(255, 132, 72, 0.065)";
      ctx.lineWidth = 1;
      const step = 48;
      ctx.beginPath();
      for (let x = step; x < w; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = step; y < h; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      // Faint topographic contour rings pulsing gently
      ctx.save();
      ctx.strokeStyle = "rgba(255, 106, 43, 0.09)";
      ctx.lineWidth = 1.5;
      for (let i = 1; i <= 3; i++) {
        const rx = i * 165 + Math.sin(elapsed * 0.6 + i) * 6;
        const ry = i * 95 + Math.cos(elapsed * 0.5 + i) * 4;
        ctx.beginPath();
        ctx.ellipse(w * 0.5, h * 0.52, rx, ry, 0.12 * (i - 2), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawPlumes(ctx, plumes, elapsed) {
      for (const p of plumes) {
        const urgency = Math.min(1, p.age / p.lifetime);
        const pulse = Math.sin(elapsed * (3 + urgency * 9) + p.pulsePhase) * 3.5;
        const r = p.radius + pulse;

        // Ambient thermal glow
        const glow = ctx.createRadialGradient(p.x, p.y, r * 0.15, p.x, p.y, r * 1.9);
        glow.addColorStop(0, `hsla(${p.hue}, 100%, 62%, ${0.72 + urgency * 0.25})`);
        glow.addColorStop(0.45, `hsla(${p.hue}, 96%, 46%, ${0.32 + urgency * 0.2})`);
        glow.addColorStop(1, `hsla(${p.hue}, 96%, 35%, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 1.9, 0, Math.PI * 2);
        ctx.fill();

        // Core magma pool
        ctx.fillStyle = `hsl(${p.hue + 14}, 100%, ${58 + urgency * 18}%)`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 0.52, 0, Math.PI * 2);
        ctx.fill();

        // Lifetime / danger ring
        ctx.strokeStyle = urgency > 0.72 ? "#ff3b5c" : `hsla(${p.hue + 16}, 100%, 72%, 0.65)`;
        ctx.lineWidth = urgency > 0.72 ? 3.5 : 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 0.92, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - urgency));
        ctx.stroke();

        // Scan progress ring
        if (p.scanProgress > 0) {
          ctx.strokeStyle = p.beingScanned ? "#4adede" : "rgba(74, 222, 222, 0.55)";
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * 1.15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.scanProgress);
          ctx.stroke();
        }
      }
    }

    _drawParticles(ctx, particles) {
      for (const pt of particles) {
        const alpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = `hsla(${pt.hue}, 100%, 66%, ${alpha})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * alpha, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawFloatingTexts(ctx, texts) {
      ctx.save();
      ctx.font = "700 16px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      for (const ft of texts) {
        const alpha = Math.max(0, ft.life / ft.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.restore();
    }

    _drawReticle(ctx, state) {
      if (state.mode !== "PLAYING") return;

      const x = state.player.x;
      const y = state.player.y;
      const boosting = state.player.boosting;
      const overheated = state.player.overheatTimer > 0;
      const r =
        this.config.player.reticleRadius +
        (boosting ? this.config.player.boostRadiusBonus : 0);

      ctx.save();
      const strokeColor = overheated
        ? "rgba(255, 59, 92, 0.9)"
        : boosting
          ? "#ffb347"
          : "#4adede";

      // Soft aperture fill
      ctx.fillStyle = overheated
        ? "rgba(255, 59, 92, 0.08)"
        : boosting
          ? "rgba(255, 179, 71, 0.1)"
          : "rgba(74, 222, 222, 0.07)";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      // Outer ring
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = boosting ? 2.8 : 2;
      ctx.setLineDash(overheated ? [6, 5] : []);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Crosshairs
      const tickIn = r * 0.42;
      const tickOut = r + 7;
      ctx.beginPath();
      ctx.moveTo(x - tickOut, y);
      ctx.lineTo(x - tickIn, y);
      ctx.moveTo(x + tickIn, y);
      ctx.lineTo(x + tickOut, y);
      ctx.moveTo(x, y - tickOut);
      ctx.lineTo(x, y - tickIn);
      ctx.moveTo(x, y + tickIn);
      ctx.lineTo(x, y + tickOut);
      ctx.stroke();

      // Center dot
      ctx.fillStyle = strokeColor;
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  ns.Renderer = Renderer;
})(window);
