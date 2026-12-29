(function (global) {
  "use strict";

  const ns = (global.MagmaGame = global.MagmaGame || {});

  const MOVE_KEYS = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
  ]);

  const DASH_KEYS = new Set(["ShiftLeft", "ShiftRight"]);

  /**
   * Unified keyboard, mouse, and touch input handler.
   * Supports smooth mode switching between keyboard (WASD/Arrows) and pointer
   * without tiny mouse jitters hijacking keyboard control.
   */
  class InputHandler {
    constructor(canvas, worldWidth, worldHeight) {
      this.canvas = canvas;
      this.worldWidth = worldWidth;
      this.worldHeight = worldHeight;

      this.keys = new Set();
      this.pointerX = worldWidth * 0.5;
      this.pointerY = worldHeight * 0.5;
      this.pointerActive = false;
      this.pointerDown = false;
      this._lastPointerClientX = null;
      this._lastPointerClientY = null;

      this.onPauseToggle = null;
      this.onMuteToggle = null;
      this.onRestart = null;
      this.onAction = null;
      this.onDash = null;

      this._bindEvents();
    }

    _toCanvasCoords(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = rect.width ? this.worldWidth / rect.width : 1;
      const scaleY = rect.height ? this.worldHeight / rect.height : 1;
      return {
        x: Math.max(0, Math.min(this.worldWidth, (clientX - rect.left) * scaleX)),
        y: Math.max(0, Math.min(this.worldHeight, (clientY - rect.top) * scaleY)),
      };
    }

    clearTransient() {
      this.keys.clear();
      this.pointerDown = false;
    }

    _bindEvents() {
      global.addEventListener("keydown", (e) => {
        const code = e.code;
        if (MOVE_KEYS.has(code) || code === "Space") {
          e.preventDefault();
        }

        if (!e.repeat) {
          if ((code === "KeyP" || code === "Escape") && this.onPauseToggle) {
            this.onPauseToggle();
          } else if (code === "KeyM" && this.onMuteToggle) {
            this.onMuteToggle();
          } else if (code === "KeyR" && this.onRestart) {
            this.onRestart();
          } else if (code === "Space" && this.onAction) {
            this.onAction();
          } else if (DASH_KEYS.has(code) && this.onDash) {
            this.onDash();
          }
        }

        this.keys.add(code);
        if (MOVE_KEYS.has(code)) {
          this.pointerActive = false;
        }
      });

      global.addEventListener("keyup", (e) => {
        this.keys.delete(e.code);
      });

      global.addEventListener("blur", () => {
        this.clearTransient();
      });

      this.canvas.addEventListener("contextmenu", (e) => {
        e.preventDefault();
      });

      this.canvas.addEventListener("pointermove", (e) => {
        if (this._lastPointerClientX !== null) {
          const moved = Math.hypot(
            e.clientX - this._lastPointerClientX,
            e.clientY - this._lastPointerClientY
          );
          // Ignore tiny accidental cursor jitter while driving via keyboard
          if (!this.pointerActive && moved < 3.5) {
            return;
          }
        }
        this._lastPointerClientX = e.clientX;
        this._lastPointerClientY = e.clientY;

        const pos = this._toCanvasCoords(e.clientX, e.clientY);
        this.pointerX = pos.x;
        this.pointerY = pos.y;
        this.pointerActive = true;
      });

      this.canvas.addEventListener("pointerdown", (e) => {
        this._lastPointerClientX = e.clientX;
        this._lastPointerClientY = e.clientY;

        const pos = this._toCanvasCoords(e.clientX, e.clientY);
        this.pointerX = pos.x;
        this.pointerY = pos.y;
        this.pointerActive = true;

        if (e.button === 2) {
          if (this.onDash) this.onDash();
          return;
        }

        this.pointerDown = true;
        if (this.onAction) this.onAction();
      });

      global.addEventListener("pointerup", (e) => {
        if (e.button !== 2) {
          this.pointerDown = false;
        }
      });

      this.canvas.addEventListener("pointercancel", () => {
        this.pointerDown = false;
      });
    }

    getMoveVector() {
      let dx = 0;
      let dy = 0;
      if (this.keys.has("ArrowLeft") || this.keys.has("KeyA")) dx -= 1;
      if (this.keys.has("ArrowRight") || this.keys.has("KeyD")) dx += 1;
      if (this.keys.has("ArrowUp") || this.keys.has("KeyW")) dy -= 1;
      if (this.keys.has("ArrowDown") || this.keys.has("KeyS")) dy += 1;

      if (dx !== 0 && dy !== 0) {
        const inv = 1 / Math.SQRT2;
        dx *= inv;
        dy *= inv;
      }
      return { dx, dy };
    }

    isBoostHeld() {
      return this.pointerDown || this.keys.has("Space");
    }
  }

  ns.InputHandler = InputHandler;
})(window);
