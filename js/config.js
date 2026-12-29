(function (global) {
  "use strict";

  const ns = (global.MagmaGame = global.MagmaGame || {});

  /**
   * Central configuration for balancing, layout, and rendering.
   * Modify values here without touching core game logic.
   */
  ns.CONFIG = {
    canvas: {
      width: 960,
      height: 580,
      padding: 64,
    },
    player: {
      reticleRadius: 34,
      boostRadiusBonus: 8,
      moveSpeed: 490, // max speed (pixels per second) for keyboard movement
      accel: 3600, // keyboard acceleration (px/s^2)
      friction: 14, // damping factor when releasing keys
      pointerSmoothing: 26, // exponential follow responsiveness for mouse/touch
      dashSpeed: 1140, // pixels per second during quick dash
      dashDuration: 0.14, // seconds
      dashCooldown: 0.9, // seconds before next dash
      bounds: {
        left: 44,
        right: 916,
        top: 54,
        bottom: 534, // stays above the molten lava river
      },
      baseScanRate: 0.62, // progress per second on a plume
      boostScanMultiplier: 1.95,
      heatBuildRate: 46, // per second while boosting
      heatCoolRate: 28, // per second when not boosting
      overheatLockTime: 1.6, // seconds locked out if heat hits 100
    },
    game: {
      maxShields: 3,
      readingsPerLevel: 6,
      baseSpawnInterval: 2.1,
      minSpawnInterval: 0.78,
      spawnSpeedupPerLevel: 0.14,
      maxActivePlumes: 7,
      basePlumeLifetime: 7.5,
      minPlumeLifetime: 3.8,
      lifetimeReductionPerLevel: 0.35,
      baseScorePerReading: 100,
      comboWindowSeconds: 4.0,
      maxCombo: 8,
      storageKey: "magma_bolometer_best_v1",
    },
    plume: {
      minRadius: 24,
      maxRadius: 46,
      kinds: [
        { name: "fumarole", weight: 0.65, scanMultiplier: 1.0, scoreMultiplier: 1.0, hue: 24 },
        { name: "surge", weight: 0.25, scanMultiplier: 0.8, scoreMultiplier: 1.6, hue: 8 },
        { name: "crystal", weight: 0.1, scanMultiplier: 1.15, scoreMultiplier: 2.2, hue: 178 },
      ],
    },
    maxDeltaTime: 0.05, // clamp to prevent huge jumps after tab switches
  };
})(window);
