(function (global) {
  "use strict";

  const ns = (global.MagmaGame = global.MagmaGame || {});

  /**
   * Heat detection and risk-reward scoring module.
   * Classifies magma plume thermal tiers, handles proximity first-detection
   * sonar pings, core-precision lock evaluation, and capture score breakdowns.
   */
  class HeatScoringSystem {
    constructor(config) {
      this.config = config.scoring;
      this.gameConfig = config.game;
      this.playerConfig = config.player;
      this.bolometerConfig = config.bolometer;
    }

    /**
     * Classifies a plume's thermal tier and estimated brightness temperature (K).
     */
    classifyPlume(plume) {
      const sCfg = this.config;
      const urgency = Math.min(1, plume.age / plume.lifetime);
      const tier =
        urgency >= sCfg.criticalThreshold
          ? "CRITICAL"
          : urgency >= sCfg.hotThreshold
            ? "HOT"
            : "WARM";

      const kindTempBoost =
        plume.kind === "surge" ? 130 : plume.kind === "crystal" ? 80 : 0;
      const estimatedTempK = Math.round(
        this.bolometerConfig.ambientTempK +
          220 +
          kindTempBoost +
          urgency * 760
      );

      return { urgency, tier, estimatedTempK };
    }

    /**
     * Checks whether the reticle has come within proximity to detect a plume.
     */
    isInDetectionRange(plume, player) {
      const dist = Math.hypot(plume.x - player.x, plume.y - player.y);
      const radius =
        this.playerConfig.reticleRadius * this.config.detectionRangeMultiplier +
        plume.radius;
      return { inRange: dist <= radius, dist };
    }

    /**
     * Checks whether the reticle center is locked tightly on a plume's core.
     */
    getPrecisionLevel(plume, player) {
      const dist = Math.hypot(plume.x - player.x, plume.y - player.y);
      if (dist <= plume.radius * this.config.perfectRadiusRatio) {
        return { level: "PERFECT", multiplier: this.config.perfectBonus, dist };
      }
      if (dist <= plume.radius * this.config.goodRadiusRatio) {
        return { level: "GOOD", multiplier: this.config.goodBonus, dist };
      }
      return { level: "STANDARD", multiplier: 0, dist };
    }

    /**
     * Awards a small immediate bonus when discovering an undetected heat anomaly.
     */
    computeDetectionPoints(combo) {
      const mult = Math.min(combo, 4);
      return Math.round(this.config.detectionPoints * mult);
    }

    /**
     * Computes full capture score breakdown including risk, precision, spotlight,
     * boost, and instantaneous brightness temperature bonuses.
     */
    computeCaptureScore({ plume, player, sensor, combo }) {
      const sCfg = this.config;
      const { tier } = this.classifyPlume(plume);
      const precision = this.getPrecisionLevel(plume, player);

      const base = this.gameConfig.baseScorePerReading * plume.scoreMultiplier;
      let bonusFactor = 1.0;
      const tags = [];

      if (tier === "CRITICAL") {
        bonusFactor += sCfg.criticalBonus;
        tags.push("CLUTCH");
      } else if (tier === "HOT") {
        bonusFactor += sCfg.hotBonus;
        tags.push("HOT");
      }

      if (precision.level === "PERFECT") {
        bonusFactor += precision.multiplier;
        tags.push("PERFECT");
      } else if (precision.level === "GOOD") {
        bonusFactor += precision.multiplier;
      }

      if (plume.illuminated) {
        bonusFactor += sCfg.spotlightBonus;
        tags.push("LIT");
      }

      if (player.boosting) {
        bonusFactor += sCfg.boostBonus;
      }

      // Bonus for high measured radiant temperature (K) at moment of capture
      const tempSpan = Math.max(
        1,
        this.bolometerConfig.maxTempK - this.bolometerConfig.ambientTempK
      );
      const tempRatio = sensor
        ? Math.max(0, Math.min(1, (sensor.temperatureK - this.bolometerConfig.ambientTempK) / tempSpan))
        : 0;
      const tempBonus = tempRatio * sCfg.maxTempFlatBonus;

      const total = Math.round((base * bonusFactor + tempBonus) * combo);

      return {
        total,
        tier,
        isPerfect: precision.level === "PERFECT",
        isClutch: tier === "CRITICAL",
        tags,
      };
    }
  }

  ns.HeatScoringSystem = HeatScoringSystem;
})(window);
