(function (global) {
  "use strict";

  const ns = (global.MagmaGame = global.MagmaGame || {});

  /**
   * Deterministic PRNG (Mulberry32) so the cave silhouettes stay consistent.
   */
  function createRng(seed) {
    let a = seed >>> 0;
    return function next() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Layered procedural volcanic cave background.
   * Heavy static rock strata, basalt texture, arches, and stalactites are baked
   * onto an offscreen canvas once; magma glow, lava ripples, smoke wisps, and
   * drifting embers animate cleanly on top each frame.
   */
  class VolcanicCaveBackground {
    constructor(width, height) {
      this.width = width;
      this.height = height;
      this.rng = createRng(10022026);

      this.fissures = this._buildFissures();
      this.crustIslands = this._buildCrustIslands();
      this.embers = this._buildEmbers(46);
      this.smokeWisps = this._buildSmokeWisps(9);

      this.staticCanvas = document.createElement("canvas");
      this.staticCanvas.width = width;
      this.staticCanvas.height = height;
      this._bakeStaticLayers();
    }

    _buildFissures() {
      const w = this.width;
      const h = this.height;
      const specs = [
        { x: 0.08, y: 0.86, angle: -0.45, len: 210, width: 2.8, branches: 2 },
        { x: 0.24, y: 0.92, angle: -1.05, len: 185, width: 3.1, branches: 2 },
        { x: 0.43, y: 0.94, angle: -1.42, len: 155, width: 2.6, branches: 1 },
        { x: 0.61, y: 0.93, angle: -1.78, len: 165, width: 2.8, branches: 2 },
        { x: 0.78, y: 0.91, angle: -2.25, len: 195, width: 3.2, branches: 2 },
        { x: 0.93, y: 0.85, angle: -2.65, len: 190, width: 2.5, branches: 1 },
      ];

      const paths = [];
      for (const spec of specs) {
        let cx = spec.x * w;
        let cy = spec.y * h;
        let ang = spec.angle;
        const pts = [{ x: cx, y: cy }];
        const segs = 7;
        const segLen = spec.len / segs;

        for (let i = 0; i < segs; i++) {
          ang += (this.rng() - 0.5) * 0.55;
          cx += Math.cos(ang) * segLen;
          cy += Math.sin(ang) * segLen;
          pts.push({ x: cx, y: cy });

          if (i >= 2 && i < segs - 1 && paths.length < 18 && this.rng() < 0.42 * spec.branches) {
            const bPts = [{ x: cx, y: cy }];
            let bx = cx;
            let by = cy;
            let bAng = ang + (this.rng() < 0.5 ? -0.65 : 0.65);
            for (let b = 0; b < 3; b++) {
              bAng += (this.rng() - 0.5) * 0.4;
              bx += Math.cos(bAng) * (segLen * 0.78);
              by += Math.sin(bAng) * (segLen * 0.78);
              bPts.push({ x: bx, y: by });
            }
            paths.push({ points: bPts, width: spec.width * 0.52, phase: this.rng() * Math.PI * 2 });
          }
        }

        paths.push({ points: pts, width: spec.width, phase: this.rng() * Math.PI * 2 });
      }
      return paths;
    }

    _buildCrustIslands() {
      const islands = [];
      for (let i = 0; i < 11; i++) {
        islands.push({
          x: this.rng() * this.width,
          y: this.height - 16 - this.rng() * 34,
          rx: 18 + this.rng() * 44,
          ry: 4 + this.rng() * 7,
          speed: 4 + this.rng() * 9,
          phase: this.rng() * Math.PI * 2,
        });
      }
      return islands;
    }

    _buildEmbers(count) {
      const list = [];
      for (let i = 0; i < count; i++) {
        list.push(this._makeEmber(this.rng() * this.height));
      }
      return list;
    }

    _makeEmber(startY = this.height + 10) {
      return {
        x: this.rng() * this.width,
        y: startY,
        vy: 18 + this.rng() * 38,
        drift: 10 + this.rng() * 24,
        freq: 0.7 + this.rng() * 1.4,
        phase: this.rng() * Math.PI * 2,
        size: 1.1 + this.rng() * 2.4,
        hue: 12 + this.rng() * 34,
        alpha: 0.35 + this.rng() * 0.6,
      };
    }

    _buildSmokeWisps(count) {
      const wisps = [];
      for (let i = 0; i < count; i++) {
        wisps.push({
          x: this.rng() * this.width,
          y: this.height * (0.34 + this.rng() * 0.56),
          rx: 95 + this.rng() * 130,
          ry: 28 + this.rng() * 44,
          speed: 6 + this.rng() * 12,
          alpha: 0.035 + this.rng() * 0.045,
          phase: this.rng() * Math.PI * 2,
        });
      }
      return wisps;
    }

    _bakeStaticLayers() {
      const ctx = this.staticCanvas.getContext("2d");
      const w = this.width;
      const h = this.height;

      // 1. Deep cavern base gradient (cool obsidian ceiling -> glowing molten floor)
      const base = ctx.createLinearGradient(0, 0, 0, h);
      base.addColorStop(0, "#0b070a");
      base.addColorStop(0.28, "#170c11");
      base.addColorStop(0.62, "#241111");
      base.addColorStop(0.86, "#3b150e");
      base.addColorStop(1, "#6b1f0d");
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);

      // Warm radial cavern bounce light from the central magma chamber
      const chamberGlow = ctx.createRadialGradient(w * 0.5, h * 0.94, 40, w * 0.5, h * 0.72, w * 0.68);
      chamberGlow.addColorStop(0, "rgba(255, 118, 36, 0.34)");
      chamberGlow.addColorStop(0.42, "rgba(186, 48, 22, 0.18)");
      chamberGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = chamberGlow;
      ctx.fillRect(0, 0, w, h);

      // 2. Distant cavern wall ridge silhouettes (atmospheric parallax feel)
      this._drawRidgeLayer(ctx, 0.56, 26, "#1b0e12", "rgba(255, 108, 46, 0.09)");
      this._drawRidgeLayer(ctx, 0.70, 22, "#160a0d", "rgba(255, 124, 52, 0.13)");

      // 3. Distant volcanic basalt columns / arches framing the chamber
      this._drawRockPillars(ctx);

      // 4. Subtle rocky strata bands & basalt grain
      this._drawStrataAndTexture(ctx);

      // 5. Recessed fissure trenches baked dark behind the glowing magma veins
      for (const f of this.fissures) {
        this._strokePolyline(ctx, f.points, "#0d0607", f.width * 3.1);
      }

      // 6. Subtle instrument scan grid & contour rings so HUD feels embedded in the cave
      this._drawThermalOverlay(ctx);

      // 7. Outer framing cave ceiling, side walls, stalactites, and stalagmites
      this._drawCaveShell(ctx);
      this._drawStalactites(ctx);
      this._drawStalagmites(ctx);

      // 8. Soft corner vignette to keep central play area crisp
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.25, w * 0.5, h * 0.5, w * 0.68);
      vig.addColorStop(0, "rgba(0, 0, 0, 0)");
      vig.addColorStop(1, "rgba(6, 3, 5, 0.55)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    _drawRidgeLayer(ctx, baseYRatio, amp, fill, rimStroke) {
      const w = this.width;
      const h = this.height;
      const steps = 26;
      const pts = [];

      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = t * w;
        // Dip lower in the middle to frame a wide central caldera opening
        const valley = Math.sin(t * Math.PI) * 56;
        const jagged = (this.rng() - 0.5) * amp + Math.sin(t * Math.PI * 5) * 14;
        const y = h * baseYRatio + valley + jagged;
        pts.push({ x, y });
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();

      // Subtle rim highlight along top silhouette
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        if (i === 0) ctx.moveTo(pts[i].x, pts[i].y);
        else ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.strokeStyle = rimStroke;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    _drawRockPillars(ctx) {
      const w = this.width;
      const h = this.height;
      const pillars = [
        { x: w * 0.14, topW: 26, botW: 56, skew: 10 },
        { x: w * 0.86, topW: 28, botW: 60, skew: -12 },
        { x: w * 0.27, topW: 16, botW: 34, skew: -6, far: true },
        { x: w * 0.74, topW: 18, botW: 38, skew: 8, far: true },
      ];

      for (const p of pillars) {
        const steps = 10;
        const left = [];
        const right = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const y = t * h;
          const pinch = Math.sin(t * Math.PI) * -0.22 + 1;
          const halfW = (p.topW * (1 - t) + p.botW * t) * pinch;
          const sway = Math.sin(t * Math.PI * 2.2) * p.skew;
          left.push({ x: p.x + sway - halfW + (this.rng() - 0.5) * 8, y });
          right.push({ x: p.x + sway + halfW + (this.rng() - 0.5) * 8, y });
        }

        ctx.beginPath();
        ctx.moveTo(left[0].x, left[0].y);
        for (let i = 1; i < left.length; i++) ctx.lineTo(left[i].x, left[i].y);
        for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
        ctx.closePath();

        const grad = ctx.createLinearGradient(0, 0, 0, h);
        if (p.far) {
          grad.addColorStop(0, "rgba(18, 10, 14, 0.52)");
          grad.addColorStop(1, "rgba(38, 14, 10, 0.52)");
        } else {
          grad.addColorStop(0, "rgba(13, 7, 10, 0.78)");
          grad.addColorStop(0.75, "rgba(26, 12, 11, 0.82)");
          grad.addColorStop(1, "rgba(52, 18, 10, 0.86)");
        }
        ctx.fillStyle = grad;
        ctx.fill();

        // Warm rim light facing the center of the cavern
        const innerEdge = p.x < w * 0.5 ? right : left;
        this._strokePolyline(ctx, innerEdge, p.far ? "rgba(255, 112, 42, 0.14)" : "rgba(255, 124, 48, 0.24)", 2);
      }
    }

    _drawStrataAndTexture(ctx) {
      const w = this.width;
      const h = this.height;

      // Subtle diagonal volcanic strata lines
      ctx.save();
      ctx.strokeStyle = "rgba(255, 138, 82, 0.035)";
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 12; i++) {
        const y0 = 40 + i * 44;
        ctx.beginPath();
        ctx.moveTo(0, y0);
        for (let x = 0; x <= w; x += 80) {
          const wave = Math.sin(x * 0.006 + i * 0.9) * 14 + (this.rng() - 0.5) * 6;
          ctx.lineTo(x, y0 + wave);
        }
        ctx.stroke();
      }

      // Basalt speckles / volcanic grain
      for (let i = 0; i < 900; i++) {
        const x = this.rng() * w;
        const y = this.rng() * h;
        const s = 0.8 + this.rng() * 1.9;
        const isWarm = this.rng() > 0.72;
        ctx.fillStyle = isWarm
          ? `rgba(255, 126, 62, ${0.025 + this.rng() * 0.045})`
          : `rgba(8, 4, 6, ${0.14 + this.rng() * 0.18})`;
        ctx.fillRect(x, y, s, s);
      }
      ctx.restore();
    }

    _drawThermalOverlay(ctx) {
      const w = this.width;
      const h = this.height;

      ctx.save();
      ctx.strokeStyle = "rgba(255, 138, 84, 0.045)";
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

      // Faint bolometer calibration rings
      ctx.strokeStyle = "rgba(255, 132, 68, 0.06)";
      ctx.lineWidth = 1.25;
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath();
        ctx.ellipse(w * 0.5, h * 0.5, i * 160, i * 92, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawCaveShell(ctx) {
      const w = this.width;
      const h = this.height;

      // Top jagged ceiling silhouette
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(w, 0);
      const topSteps = 32;
      const topRim = [];
      for (let i = topSteps; i >= 0; i--) {
        const t = i / topSteps;
        const x = t * w;
        const arch = Math.pow(Math.abs(t - 0.5) * 2, 2.2) * 58;
        const y = 16 + arch + (this.rng() - 0.5) * 16;
        topRim.push({ x, y });
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const ceilGrad = ctx.createLinearGradient(0, 0, 0, 95);
      ceilGrad.addColorStop(0, "#070406");
      ceilGrad.addColorStop(1, "#160a0d");
      ctx.fillStyle = ceilGrad;
      ctx.fill();
      this._strokePolyline(ctx, topRim, "rgba(255, 108, 42, 0.22)", 2);

      // Left cavern wall
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const leftRim = [];
      for (let i = 0; i <= 18; i++) {
        const t = i / 18;
        const y = t * h;
        const taper = Math.pow(Math.abs(t - 0.52) * 2, 1.8) * 34;
        const x = 14 + taper + (this.rng() - 0.5) * 18;
        leftRim.push({ x, y });
        ctx.lineTo(x, y);
      }
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fillStyle = "#0b0608";
      ctx.fill();
      this._strokePolyline(ctx, leftRim, "rgba(255, 102, 38, 0.24)", 2);

      // Right cavern wall
      ctx.beginPath();
      ctx.moveTo(w, 0);
      const rightRim = [];
      for (let i = 0; i <= 18; i++) {
        const t = i / 18;
        const y = t * h;
        const taper = Math.pow(Math.abs(t - 0.52) * 2, 1.8) * 34;
        const x = w - (14 + taper + (this.rng() - 0.5) * 18);
        rightRim.push({ x, y });
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = "#0b0608";
      ctx.fill();
      this._strokePolyline(ctx, rightRim, "rgba(255, 102, 38, 0.24)", 2);
    }

    _drawStalactites(ctx) {
      const w = this.width;
      const count = 24;
      for (let i = 0; i < count; i++) {
        const t = (i + this.rng() * 0.6) / count;
        const cx = t * w;
        const edgeBoost = Math.pow(Math.abs(t - 0.5) * 2, 1.6);
        const baseW = 12 + this.rng() * 24;
        const len = 22 + this.rng() * 44 + edgeBoost * 42;
        const tipX = cx + (this.rng() - 0.5) * 8;

        const grad = ctx.createLinearGradient(cx, 0, cx, len);
        grad.addColorStop(0, "#090507");
        grad.addColorStop(0.75, "#190b0e");
        grad.addColorStop(1, "#3b1710");

        ctx.beginPath();
        ctx.moveTo(cx - baseW * 0.5, 0);
        ctx.lineTo(cx - baseW * 0.24, len * 0.45);
        ctx.lineTo(tipX, len);
        ctx.lineTo(cx + baseW * 0.22, len * 0.5);
        ctx.lineTo(cx + baseW * 0.5, 0);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();

        // Warm underside highlight reflecting the magma below
        ctx.strokeStyle = "rgba(255, 128, 52, 0.22)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx - baseW * 0.18, len * 0.62);
        ctx.lineTo(tipX, len);
        ctx.lineTo(cx + baseW * 0.18, len * 0.62);
        ctx.stroke();
      }
    }

    _drawStalagmites(ctx) {
      const w = this.width;
      const h = this.height;
      const clusters = [
        0.04, 0.08, 0.13, 0.19, 0.81, 0.87, 0.92, 0.96,
      ];

      for (const t of clusters) {
        const cx = t * w + (this.rng() - 0.5) * 18;
        const baseW = 18 + this.rng() * 34;
        const height = 28 + this.rng() * 68;
        const tipX = cx + (this.rng() - 0.5) * 10;

        ctx.beginPath();
        ctx.moveTo(cx - baseW * 0.5, h);
        ctx.lineTo(cx - baseW * 0.24, h - height * 0.52);
        ctx.lineTo(tipX, h - height);
        ctx.lineTo(cx + baseW * 0.25, h - height * 0.48);
        ctx.lineTo(cx + baseW * 0.5, h);
        ctx.closePath();

        const grad = ctx.createLinearGradient(cx, h - height, cx, h);
        grad.addColorStop(0, "#29100c");
        grad.addColorStop(0.55, "#15090b");
        grad.addColorStop(1, "#090406");
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.strokeStyle = "rgba(255, 118, 44, 0.26)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx - baseW * 0.24, h - height * 0.52);
        ctx.lineTo(tipX, h - height);
        ctx.lineTo(cx + baseW * 0.25, h - height * 0.48);
        ctx.stroke();
      }
    }

    _strokePolyline(ctx, points, color, width) {
      if (points.length < 2) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }

    draw(ctx, elapsed, dt) {
      // Static cave architecture (fast single blit)
      ctx.drawImage(this.staticCanvas, 0, 0);

      // Animated glowing magma fissures
      this._drawLavaFissures(ctx, elapsed);

      // Subtle rising heat/smoke wisps
      this._drawSmokeWisps(ctx, elapsed, dt);

      // Molten magma river along the bottom cavern rim
      this._drawMagmaRiver(ctx, elapsed, dt);

      // Drifting volcanic embers
      this._drawEmbers(ctx, elapsed, dt);
    }

    _drawLavaFissures(ctx, elapsed) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const f of this.fissures) {
        const pulse = 0.55 + Math.sin(elapsed * 1.9 + f.phase) * 0.3;

        // Soft outer heat bleed
        ctx.strokeStyle = `rgba(255, 92, 22, ${0.18 + pulse * 0.18})`;
        ctx.lineWidth = f.width * 3.8;
        ctx.beginPath();
        ctx.moveTo(f.points[0].x, f.points[0].y);
        for (let i = 1; i < f.points.length; i++) ctx.lineTo(f.points[i].x, f.points[i].y);
        ctx.stroke();

        // Bright molten core
        ctx.strokeStyle = `rgba(255, 194, 72, ${0.38 + pulse * 0.35})`;
        ctx.lineWidth = f.width * 0.9;
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawSmokeWisps(ctx, elapsed, dt) {
      ctx.save();
      for (const wisp of this.smokeWisps) {
        wisp.x += wisp.speed * dt;
        if (wisp.x - wisp.rx > this.width) {
          wisp.x = -wisp.rx;
        }
        const bob = Math.sin(elapsed * 0.45 + wisp.phase) * 10;
        const grad = ctx.createRadialGradient(wisp.x, wisp.y + bob, 6, wisp.x, wisp.y + bob, wisp.rx);
        grad.addColorStop(0, `rgba(255, 118, 52, ${wisp.alpha})`);
        grad.addColorStop(0.55, `rgba(92, 34, 24, ${wisp.alpha * 0.55})`);
        grad.addColorStop(1, "rgba(0, 0, 0, 0)");

        ctx.save();
        ctx.translate(wisp.x, wisp.y + bob);
        ctx.scale(1, wisp.ry / wisp.rx);
        ctx.translate(-wisp.x, -(wisp.y + bob));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(wisp.x, wisp.y + bob, wisp.rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    _drawMagmaRiver(ctx, elapsed, dt) {
      const w = this.width;
      const h = this.height;
      const baseLine = h - 26;

      // Glowing heat mist right above the lava surface
      const mist = ctx.createLinearGradient(0, baseLine - 55, 0, h);
      mist.addColorStop(0, "rgba(255, 92, 22, 0)");
      mist.addColorStop(1, `rgba(255, 112, 28, ${0.26 + Math.sin(elapsed * 1.4) * 0.05})`);
      ctx.fillStyle = mist;
      ctx.fillRect(0, baseLine - 55, w, h - (baseLine - 55));

      // Undulating lava body
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 24) {
        const y =
          baseLine +
          Math.sin(x * 0.015 + elapsed * 1.2) * 4.5 +
          Math.cos(x * 0.032 - elapsed * 0.9) * 2.5;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();

      const lavaGrad = ctx.createLinearGradient(0, baseLine - 6, 0, h);
      lavaGrad.addColorStop(0, "#ffd25a");
      lavaGrad.addColorStop(0.28, "#ff6e1f");
      lavaGrad.addColorStop(0.7, "#b82210");
      lavaGrad.addColorStop(1, "#5c0c09");
      ctx.fillStyle = lavaGrad;
      ctx.fill();

      // Cooling dark basalt crust slabs drifting lazily on the lava
      ctx.fillStyle = "rgba(32, 10, 10, 0.72)";
      for (const isl of this.crustIslands) {
        isl.x += isl.speed * dt;
        if (isl.x - isl.rx > w) isl.x = -isl.rx;
        const bob = Math.sin(elapsed * 1.1 + isl.phase) * 2.2;
        ctx.beginPath();
        ctx.ellipse(isl.x, isl.y + bob, isl.rx, isl.ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawEmbers(ctx, elapsed, dt) {
      ctx.save();
      for (let i = 0; i < this.embers.length; i++) {
        const e = this.embers[i];
        e.y -= e.vy * dt;
        const x = e.x + Math.sin(elapsed * e.freq + e.phase) * e.drift;

        if (e.y < -12) {
          this.embers[i] = this._makeEmber(this.height + 8);
          continue;
        }

        const heightFade = Math.min(1, e.y / 110);
        const flicker = 0.75 + Math.sin(elapsed * 6 + e.phase) * 0.25;
        ctx.fillStyle = `hsla(${e.hue}, 100%, 66%, ${e.alpha * heightFade * flicker})`;
        ctx.beginPath();
        ctx.arc(x, e.y, e.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  ns.VolcanicCaveBackground = VolcanicCaveBackground;
})(window);
