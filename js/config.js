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
    bolometer: {
      ambientTempK: 340, // baseline subterranean cavern temperature (K)
      maxTempK: 1480, // peak erupting magma brightness temperature (K)
      ambientFloorFlux: 14, // subtle background radiation (mW/cm^2)
      basePlumeFlux: 115, // baseline emission per plume before distance falloff
      maxFlux: 420, // full-scale reading for oscilloscope & temperature curve
      apertureGain: 1.55, // gain when a plume sits inside the reticle aperture
      boostApertureGain: 2.15, // additional gain while boost-scanning
      timeConstant: 0.12, // thermal absorber response time (seconds)
      noiseAmplitude: 3.5, // tiny realistic instrument jitter (mW/cm^2)
      peakHoldSeconds: 1.4,
      peakDecayRate: 85,
      historyLength: 64,
      sampleInterval: 0.033, // ~30 Hz strip-chart sampling
      panelAnchor: {
        y: 466,
        canvasWidth: 960,
      },
    },
    spotlights: {
      scanBoostMultiplier: 1.25, // faster scan speed when a plume is lit by a spotlight
      sources: [
        {
          x: 190,
          y: 22,
          mode: "sweep",
          minAngle: 0.72,
          maxAngle: 1.72,
          speed: 0.42,
          phase: 0.4,
          halfSpread: 0.16,
          length: 690,
          hue: 32,
          sat: 96,
          alpha: 0.16,
        },
        {
          x: 770,
          y: 22,
          mode: "sweep",
          minAngle: 1.42,
          maxAngle: 2.42,
          speed: 0.38,
          phase: 2.6,
          halfSpread: 0.16,
          length: 690,
          hue: 184,
          sat: 86,
          alpha: 0.14,
        },
        {
          x: 480,
          y: 16,
          mode: "sweep",
          minAngle: 1.08,
          maxAngle: 2.06,
          speed: 0.27,
          phase: 1.2,
          halfSpread: 0.19,
          length: 650,
          hue: 44,
          sat: 90,
          alpha: 0.1,
        },
      ],
    },
    scoring: {
      detectionRangeMultiplier: 2.35, // proximity multiplier for first heat detection ping
      detectionPoints: 25, // immediate points awarded on first detection of a plume
      hotThreshold: 0.45, // urgency ratio for HOT tier
      criticalThreshold: 0.72, // urgency ratio for CRITICAL ("CLUTCH") tier
      hotBonus: 0.25, // +25% bonus capturing a HOT plume
      criticalBonus: 0.75, // +75% bonus saving a CRITICAL plume
      perfectRadiusRatio: 0.55, // reticle center distance ratio for PERFECT lock
      goodRadiusRatio: 1.0, // reticle center distance ratio for GOOD lock
      perfectBonus: 0.5, // +50% bonus for dead-center PERFECT lock
      goodBonus: 0.2, // +20% bonus for GOOD lock
      spotlightBonus: 0.25, // +25% bonus when illuminated by a spotlight
      boostBonus: 0.15, // +15% bonus while boost-scanning
      maxTempFlatBonus: 45, // up to +45 base points scaling with live Kelvin reading
      coreDripInterval: 0.25, // seconds between precision lock score ticks
      coreDripPoints: 5, // tiny score tick while holding dead-center on a plume
    },
    maxDeltaTime: 0.05, // clamp to prevent huge jumps after tab switches
  };
})(window);
