(function (global) {
  "use strict";

  const ns = (global.MagmaGame = global.MagmaGame || {});

  /**
   * Picks a plume archetype using configured probability weights.
   */
  function pickPlumeKind(kinds) {
    const total = kinds.reduce((sum, k) => sum + k.weight, 0);
    let roll = Math.random() * total;
    for (const kind of kinds) {
      roll -= kind.weight;
      if (roll <= 0) return kind;
    }
    return kinds[0];
  }

  /**
   * Creates a thermal magma plume entity.
   */
  function createPlume(x, y, lifetime, config) {
    const kind = pickPlumeKind(config.plume.kinds);
    const radius =
      config.plume.minRadius + Math.random() * (config.plume.maxRadius - config.plume.minRadius);

    return {
      x,
      y,
      radius,
      kind: kind.name,
      hue: kind.hue,
      scanMultiplier: kind.scanMultiplier,
      scoreMultiplier: kind.scoreMultiplier,
      age: 0,
      lifetime: lifetime * (kind.name === "surge" ? 0.85 : 1),
      scanProgress: 0, // 0..1
      beingScanned: false,
      detected: false,
      detectPulseTimer: 0,
      thermalTier: "WARM", // "WARM" | "HOT" | "CRITICAL"
      estimatedTempK: 560,
      pulsePhase: Math.random() * Math.PI * 2,
    };
  }

  /**
   * Creates a burst particle for captures and eruptions.
   */
  function createParticle(x, y, hue, speedMin, speedMax, sizeMin, sizeMax, life) {
    const angle = Math.random() * Math.PI * 2;
    const speed = speedMin + Math.random() * (speedMax - speedMin);
    return {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: sizeMin + Math.random() * (sizeMax - sizeMin),
      hue,
      life,
      maxLife: life,
    };
  }

  /**
   * Creates a floating score/telemetry callout.
   */
  function createFloatingText(x, y, text, color, options = {}) {
    const life = options.life || 0.9;
    return {
      x,
      y,
      vy: options.vy !== undefined ? options.vy : -42,
      text,
      color,
      fontSize: options.fontSize || 16,
      life,
      maxLife: life,
    };
  }

  ns.Entities = {
    createPlume,
    createParticle,
    createFloatingText,
  };
})(window);
