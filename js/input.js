(function (global) {
  "use strict";

  const ns = (global.MagmaGame = global.MagmaGame || {});

  /**
   * Unified keyboard, mouse, and touch input handler.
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

      this.onPauseToggle = null;
      this.onMuteToggle = null;
      this.onRestart = null;
      this.onAction = null;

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

    _bindEvents() {
      global.addEventListener("keydown", (e) => {
        const code = e.code;
        if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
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
          }
        }

        this.keys.add(code);
        if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"].includes(code)) {
          this.pointerActive = false;
        }
      });

      global.addEventListener("keyup", (e) => {
        this.keys.delete(e.code);
      });

      global.addEventListener("blur", () => {
        this.keys.clear();
        this.pointerDown = false;
      });

      this.canvas.addEventListener("pointermove", (e) => {
        const pos = this._toCanvasCoords(e.clientX, e.clientY);
        this.pointerX = pos.x;
        this.pointerY = pos.y;
        this.pointerActive = true;
      });

      this.canvas.addEventListener("pointerdown", (e) => {
        const pos = this._toCanvasCoords(e.clientX, e.clientY);
        this.pointerX = pos.x;
        this.pointerY = pos.y;
        this.pointerActive = true;
        this.pointerDown = true;
        if (this.onAction) this.onAction();
      });

      global.addEventListener("pointerup", () => {
        this.pointerDown = false;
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
      return this.pointerDown || this.keys.has("Space") || this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
    }
  }

  ns.InputHandler = InputHandler;
})(window);
