# Magma Bolometer

A modular HTML, CSS, and vanilla JavaScript game structure themed around tracking erupting volcanic thermal plumes with a bolometer sensor reticle.

## Folder Structure

```text
magma-bolometer/
├── index.html          # Semantic markup, canvas stage, HUD, and overlay screens
├── css/
│   └── style.css       # Responsive dark volcanic/instrument styling
├── js/
│   ├── config.js       # Tunable constants, balance values, and plume archetypes
│   ├── audio.js        # Optional Web Audio synthesizer feedback
│   ├── input.js        # Keyboard, mouse, and touch input handling
│   ├── entities.js     # Plume, particle, and floating-text factories
│   ├── bolometer.js    # Radiant bolometer sensor model, beams, and strip-chart UI
│   ├── scoring.js      # Heat detection tiers, ping bonuses, and capture scoring
│   ├── spotlight.js    # Rotating/sweeping cavern spotlight system
│   ├── background.js   # Procedural layered volcanic cave background
│   ├── renderer.js     # Canvas 2D drawing layer
│   ├── game.js         # State machine, game loop, scoring, and collision logic
│   └── main.js         # DOM bindings and startup entry point
└── assets/
    └── .gitkeep        # Reserved for future sprites, fonts, and audio
```

## How to Run

Open [index.html](index.html) directly in any modern browser — no build step or server is required (classic script tags work over both `file://` and HTTP).

## Controls

- **Mouse / Touch** or **WASD / Arrow Keys** — Move the bolometer reticle (smooth acceleration, friction, and pointer follow)
- **Shift / Right Click** — Quick directional dash with cooldown
- **Hold Click** or **Space** — Boost scan (faster lock-on, builds sensor heat)
- **P / Esc** — Pause or resume
- **M** — Toggle sound
- **R** — Restart

## Extending the Structure

- **Tune difficulty or scoring:** edit `js/config.js`
- **Add new plume types or power-ups:** update `CONFIG.plume.kinds` in `js/config.js` and `js/entities.js`
- **Change visuals:** edit `js/renderer.js` and `css/style.css`
- **Add sprites or sound files:** place them inside `assets/`
