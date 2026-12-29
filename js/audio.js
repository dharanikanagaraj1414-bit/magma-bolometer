(function (global) {
  "use strict";

  const ns = (global.MagmaGame = global.MagmaGame || {});

  /**
   * Minimal Web Audio synthesizer for UI and telemetry feedback.
   * Unlocked automatically on the first user gesture.
   */
  class AudioManager {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    unlock() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    playTone({ freq = 440, endFreq = null, duration = 0.12, type = "sine", gain = 0.08 }) {
      if (this.muted || !this.ctx) return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const vol = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      }

      vol.gain.setValueAtTime(0.0001, now);
      vol.gain.linearRampToValueAtTime(gain, now + 0.015);
      vol.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(vol);
      vol.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playStart() {
      this.playTone({ freq: 260, endFreq: 520, duration: 0.18, type: "triangle", gain: 0.09 });
    }

    playCapture(combo) {
      const pitchBoost = Math.min(combo - 1, 7) * 45;
      this.playTone({ freq: 420 + pitchBoost, endFreq: 760 + pitchBoost, duration: 0.14, type: "triangle", gain: 0.09 });
    }

    playErupt() {
      this.playTone({ freq: 145, endFreq: 48, duration: 0.34, type: "sawtooth", gain: 0.11 });
    }

    playOverheat() {
      this.playTone({ freq: 310, endFreq: 130, duration: 0.24, type: "square", gain: 0.05 });
    }

    playDash() {
      this.playTone({ freq: 240, endFreq: 680, duration: 0.1, type: "sine", gain: 0.07 });
    }

    playDetect() {
      this.playTone({ freq: 620, endFreq: 860, duration: 0.075, type: "sine", gain: 0.045 });
    }

    playGameOver() {
      this.playTone({ freq: 220, endFreq: 65, duration: 0.55, type: "sawtooth", gain: 0.1 });
    }
  }

  ns.AudioManager = AudioManager;
})(window);
