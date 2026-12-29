(function (global) {
  "use strict";

  const ns = (global.MagmaGame = global.MagmaGame || {});

  function normalizeAngle(angle) {
    let a = angle;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  /**
   * Rotating / sweeping volumetric spotlight system mounted in the volcanic cave.
   * Illuminates magma plumes that fall inside a beam cone (granting a scan boost)
   * and renders additive light shafts, dust-mote shimmer, and mounted housings.
   */
  class SpotlightSystem {
    constructor(config) {
      this.config = config.spotlights;
      this.lights = (this.config.sources || []).map((src) => ({
        ...src,
        angle:
          src.mode === "rotate"
            ? src.startAngle || 0
            : (src.minAngle + src.maxAngle) * 0.5,
      }));
    }

    reset() {
      for (const light of this.lights) {
        light.angle =
          light.mode === "rotate"
            ? light.startAngle || 0
            : (light.minAngle + light.maxAngle) * 0.5;
      }
    }

    update(dt, elapsed) {
      for (const light of this.lights) {
        if (light.mode === "rotate") {
          light.angle = normalizeAngle(light.angle + light.speed * dt);
        } else {
          const mid = (light.minAngle + light.maxAngle) * 0.5;
          const amp = (light.maxAngle - light.minAngle) * 0.5;
          light.angle = mid + Math.sin(elapsed * light.speed + (light.phase || 0)) * amp;
        }
      }
    }

    /**
     * Returns true if world coordinate (px, py) lies within any active light cone.
     */
    isPointLit(px, py) {
      for (const light of this.lights) {
        const dx = px - light.x;
        const dy = py - light.y;
        const dist = Math.hypot(dx, dy);
        if (dist > light.length) continue;

        const targetAngle = Math.atan2(dy, dx);
        const diff = Math.abs(normalizeAngle(targetAngle - light.angle));
        if (diff <= light.halfSpread) {
          return true;
        }
      }
      return false;
    }

    /**
     * Draws volumetric light cones behind entities using soft screen/lighter blending.
     */
    drawBeams(ctx, elapsed) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";

      for (const light of this.lights) {
        const endX = light.x + Math.cos(light.angle) * light.length;
        const endY = light.y + Math.sin(light.angle) * light.length;
        const leftAngle = light.angle - light.halfSpread;
        const rightAngle = light.angle + light.halfSpread;
        const lx = light.x + Math.cos(leftAngle) * light.length;
        const ly = light.y + Math.sin(leftAngle) * light.length;
        const rx = light.x + Math.cos(rightAngle) * light.length;
        const ry = light.y + Math.sin(rightAngle) * light.length;

        // Subtle atmospheric flicker
        const flicker = 0.92 + Math.sin(elapsed * 4.5 + (light.phase || 0) * 3) * 0.08;
        const alpha = light.alpha * flicker;

        const grad = ctx.createLinearGradient(light.x, light.y, endX, endY);
        grad.addColorStop(0, `hsla(${light.hue}, ${light.sat}%, 78%, ${alpha * 1.45})`);
        grad.addColorStop(0.35, `hsla(${light.hue}, ${light.sat}%, 64%, ${alpha * 0.72})`);
        grad.addColorStop(0.78, `hsla(${light.hue}, ${light.sat}%, 52%, ${alpha * 0.22})`);
        grad.addColorStop(1, `hsla(${light.hue}, ${light.sat}%, 48%, 0)`);

        ctx.beginPath();
        ctx.moveTo(light.x, light.y);
        ctx.lineTo(lx, ly);
        ctx.arc(light.x, light.y, light.length, leftAngle, rightAngle);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();

        // Bright core shaft down the center of the cone
        const innerSpread = light.halfSpread * 0.42;
        const ilAngle = light.angle - innerSpread;
        const irAngle = light.angle + innerSpread;
        const coreGrad = ctx.createLinearGradient(light.x, light.y, endX, endY);
        coreGrad.addColorStop(0, `hsla(${light.hue}, 100%, 88%, ${alpha * 1.1})`);
        coreGrad.addColorStop(0.55, `hsla(${light.hue}, 95%, 74%, ${alpha * 0.28})`);
        coreGrad.addColorStop(1, `hsla(${light.hue}, 90%, 60%, 0)`);

        ctx.beginPath();
        ctx.moveTo(light.x, light.y);
        ctx.arc(light.x, light.y, light.length * 0.92, ilAngle, irAngle);
        ctx.closePath();
        ctx.fillStyle = coreGrad;
        ctx.fill();

        // Crisp subtle cone edge rays
        ctx.strokeStyle = `hsla(${light.hue}, ${light.sat}%, 80%, ${alpha * 0.32})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(light.x, light.y);
        ctx.lineTo(lx, ly);
        ctx.moveTo(light.x, light.y);
        ctx.lineTo(rx, ry);
        ctx.stroke();

        // Subtle illuminated dust motes drifting inside the beam
        for (let m = 0; m < 4; m++) {
          const frac = ((elapsed * 0.08 + m * 0.27 + (light.phase || 0)) % 0.85) + 0.1;
          const sway = Math.sin(elapsed * 1.9 + m * 2.4 + (light.phase || 0)) * light.halfSpread * 0.55;
          const ang = light.angle + sway;
          const mx = light.x + Math.cos(ang) * light.length * frac;
          const my = light.y + Math.sin(ang) * light.length * frac;
          const mAlpha = (1 - frac) * 0.45 * flicker;
          ctx.fillStyle = `hsla(${light.hue}, 100%, 90%, ${mAlpha})`;
          ctx.beginPath();
          ctx.arc(mx, my, 1.4 + (m % 2) * 0.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    /**
     * Draws the mounted mechanical spotlight housings & glowing lenses along the cave ceiling.
     */
    drawFixtures(ctx) {
      ctx.save();
      for (const light of this.lights) {
        ctx.save();
        ctx.translate(light.x, light.y);

        // Ceiling anchor strut
        ctx.fillStyle = "#120a0d";
        ctx.fillRect(-6, -18, 12, 18);

        // Rotating lamp head
        ctx.rotate(light.angle);
        ctx.fillStyle = "#1d1417";
        ctx.strokeStyle = "rgba(255, 162, 102, 0.35)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-8, -7);
        ctx.lineTo(10, -10);
        ctx.lineTo(12, 10);
        ctx.lineTo(-8, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing lens face
        ctx.fillStyle = `hsl(${light.hue}, 100%, 80%)`;
        ctx.shadowColor = `hsla(${light.hue}, 100%, 66%, 0.9)`;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.ellipse(11, 0, 2.8, 8.2, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
      ctx.restore();
    }
  }

  ns.SpotlightSystem = SpotlightSystem;
})(window);
