"use strict";
// Magma Bolometer - turn-based aim-driven strategy. See docs/PLAN.md.

const COLS = 24, ROWS = 16, TS = 40;
const WALL = 0, FLOOR = 1, LAVA = 2;
const CONE_HALF = Math.PI / 6;       // 30 deg half angle => 60 deg cone
const CONE_RANGE = 6.5;
const SCAN_RANGE = 9;
const LOCK_ANGLE = 5 * Math.PI / 180;
const SPOT_STEP = 40 * Math.PI / 180;
const VENT_OPEN = 4, VENT_CYCLE = 7;
const AP_PER_TURN = 2;

const cv = document.getElementById("c");
const ctx = cv.getContext("2d");
const $ = id => document.getElementById(id);

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); };

let G = null;          // game state
let best = +(localStorage.getItem("mb_best") || 0);
let mouse = { x: 480, y: 320 };

// ---------- sound (synthesised, no files) ----------
let AC = null, master = null, muted = localStorage.getItem("mb_muted") === "1";
function audio() {
  if (!AC) {
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      master = AC.createGain(); master.gain.value = muted ? 0 : 1; master.connect(AC.destination);
      // low volcanic rumble
      const o = AC.createOscillator(), o2 = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain(), lfo = AC.createOscillator(), lg = AC.createGain();
      o.type = "sawtooth"; o.frequency.value = 42; o2.type = "triangle"; o2.frequency.value = 63;
      f.type = "lowpass"; f.frequency.value = 160; g.gain.value = 0.07;
      lfo.frequency.value = 0.15; lg.gain.value = 0.03; lfo.connect(lg).connect(g.gain);
      o.connect(f); o2.connect(f); f.connect(g).connect(master);
      o.start(); o2.start(); lfo.start();
    } catch (e) { AC = null; }
  }
  if (AC && AC.state === "suspended") AC.resume();
}
function tone(freq, dur, type = "sine", vol = 0.15, slideTo = 0, delay = 0) {
  if (!AC || muted) return;
  const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur);
}
function setMuted(m) {
  muted = m; localStorage.setItem("mb_muted", m ? "1" : "0");
  if (master) master.gain.value = m ? 0 : 1;
  $("bMute").textContent = m ? "🔇 Sound off" : "🔊 Sound on";
}

// ---------- particles (embers and bursts) ----------
const parts = [];
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 7, s = 40 + Math.random() * 140;
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.8 + Math.random() * 0.6, max: 1.4, color, size: 2 + Math.random() * 3 });
  }
}

// ---------- level generation ----------
function genLevel(n, seed) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const rnd = mulberry32(seed + attempt * 7919);
    let g = [];
    for (let y = 0; y < ROWS; y++) {
      g.push([]);
      for (let x = 0; x < COLS; x++) {
        const edge = x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1;
        g[y].push(edge || rnd() < 0.42 ? WALL : FLOOR);
      }
    }
    for (let it = 0; it < 4; it++) {
      const ng = g.map(r => r.slice());
      for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) {
        let w = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (g[y + dy][x + dx] === WALL) w++;
        ng[y][x] = w >= 5 ? WALL : FLOOR;
      }
      g = ng;
    }
    // largest connected region
    const reg = Array.from({ length: ROWS }, () => Array(COLS).fill(-1));
    let bestId = -1, bestSize = 0, id = 0;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (g[y][x] !== FLOOR || reg[y][x] !== -1) continue;
      let size = 0; const st = [[x, y]]; reg[y][x] = id;
      while (st.length) {
        const [cx, cy] = st.pop(); size++;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (g[ny][nx] === FLOOR && reg[ny][nx] === -1) { reg[ny][nx] = id; st.push([nx, ny]); }
        }
      }
      if (size > bestSize) { bestSize = size; bestId = id; }
      id++;
    }
    if (bestSize < 130) continue;
    const cells = [];
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (reg[y][x] === bestId) cells.push([x, y]); else g[y][x] = WALL;
    }
    const pick = () => cells[Math.floor(rnd() * cells.length)];
    const player = pick();
    // BFS distance from player
    const dist = Array.from({ length: ROWS }, () => Array(COLS).fill(-1));
    dist[player[1]][player[0]] = 0; const q = [player];
    while (q.length) {
      const [cx, cy] = q.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (g[ny][nx] === FLOOR && dist[ny][nx] === -1) { dist[ny][nx] = dist[cy][cx] + 1; q.push([nx, ny]); }
      }
    }
    const nSrc = Math.min(2 + n, 6), nVent = 3 + n, nLava = 3 + n;
    const used = [player];
    const far = (p, d) => used.every(u => Math.hypot(u[0] - p[0], u[1] - p[1]) >= d);
    const sources = [];
    let tries = 0;
    while (sources.length < nSrc && tries++ < 800) {
      const p = pick();
      if (dist[p[1]][p[0]] >= 7 && far(p, 4)) { sources.push({ x: p[0], y: p[1], mapped: false, heat: 0.85 + rnd() * 0.15 }); used.push(p); }
    }
    if (sources.length < nSrc) continue;
    const vents = []; tries = 0;
    while (vents.length < nVent && tries++ < 800) {
      const p = pick();
      if (far(p, 3)) { vents.push({ x: p[0], y: p[1], phase: Math.floor(rnd() * VENT_CYCLE), seen: true, seenOpen: false }); used.push(p); }
    }
    tries = 0; let lava = 0;
    while (lava < nLava && tries++ < 800) {
      const p = pick();
      if (g[p[1]][p[0]] === FLOOR && far(p, 3)) { g[p[1]][p[0]] = LAVA; lava++; used.push(p); }
    }
    // ensure player's region still connected enough to reach sources via walkable (no lava) tiles
    const seen = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    const st = [player]; seen[player[1]][player[0]] = true; let reach = 1;
    while (st.length) {
      const [cx, cy] = st.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (g[ny][nx] === FLOOR && !seen[ny][nx]) { seen[ny][nx] = true; reach++; st.push([nx, ny]); }
      }
    }
    if (reach < 100) continue;
    return { grid: g, player: { x: player[0], y: player[1] }, sources, vents, level: n };
  }
  throw new Error("level gen failed");
}

// ---------- game state ----------
function newGame(level, keepScore, showIntro) {
  const lv = genLevel(level, level * 1013 + 17);
  G = {
    ...lv,
    turn: 1, maxTurns: 24 + 4 * level,
    ap: AP_PER_TURN, hull: 3,
    score: keepScore || 0, levelStartScore: keepScore || 0,
    spot: Math.random() * Math.PI * 2, spotShown: 0,
    explored: Array.from({ length: ROWS }, () => Array(COLS).fill(false)),
    scans: [],            // {ox,oy,ang,len,reading,locked,age}
    state: showIntro ? "intro" : "play",   // intro | play | won | lost
    flash: 0, shake: 0, pulses: [], endReason: "", lastReading: null,
  };
  G.spotShown = G.spot;
  say(level === 1
    ? (matchMedia("(pointer: coarse)").matches
        ? "You are the blue dot. Drag on the map to aim, then press Scan to look for heat."
        : "You are the blue dot. Move your mouse into the dark and click to send out a heat scan.")
    : `Chamber ${level}: ${G.sources.length} heat sources are hidden here. Good luck!`);
  updateVisibility();
  hud();
}

const vOpen = (v, turn) => ((turn + v.phase) % VENT_CYCLE) < VENT_OPEN;
const ventAt = (x, y) => G.vents.find(v => v.x === x && v.y === y);
function solidTile(x, y) {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return true;
  if (G.grid[y][x] === WALL) return true;
  const v = ventAt(x, y);
  return !!(v && !vOpen(v, G.turn));
}
function walkable(x, y) {
  return x >= 0 && y >= 0 && x < COLS && y < ROWS && G.grid[y][x] === FLOOR && !solidTile(x, y);
}
// line of sight from (x0,y0) to (x1,y1) in tile-center coords; target tile itself not tested
function los(x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.ceil(d / 0.1);
  for (let i = 1; i < steps; i++) {
    const t = i / steps, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    const tx = Math.floor(x), ty = Math.floor(y);
    if (tx === Math.floor(x1) && ty === Math.floor(y1)) return true;
    if (tx === Math.floor(x0) && ty === Math.floor(y0)) continue;
    if (solidTile(tx, ty)) return false;
  }
  return true;
}
const pc = () => [G.player.x + 0.5, G.player.y + 0.5];

function inCone(x, y) {   // tile (x,y) lit by spotlight now
  const [px, py] = pc();
  const cx = x + 0.5, cy = y + 0.5, d = Math.hypot(cx - px, cy - py);
  if (d > CONE_RANGE) return false;
  if (d < 1.2) return true;
  if (angDiff(Math.atan2(cy - py, cx - px), G.spotShown) > CONE_HALF) return false;
  return los(px, py, cx, cy);
}
let litCache = null;
function updateVisibility() {
  const lit = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (inCone(x, y)) { lit[y][x] = true; G.explored[y][x] = true; }
  }
  for (const v of G.vents) if (lit[v.y][v.x]) { v.seen = true; v.seenOpen = vOpen(v, G.turn); }
  litCache = lit;
}

// ---------- sensor ----------
// reading in 0..1 for bearing ang from player; also tells which source is locked
function senseAt(ang) {
  const [px, py] = pc();
  let reading = 0, lock = null;
  const emit = (e, heat, isSource) => {
    const ex = e.x + 0.5, ey = e.y + 0.5, d = Math.hypot(ex - px, ey - py);
    if (d > SCAN_RANGE || d < 0.01) return;
    if (!los(px, py, ex, ey)) return;
    const da = angDiff(Math.atan2(ey - py, ex - px), ang);
    const k = Math.exp(-Math.pow(da / (12 * Math.PI / 180), 2));
    const r = heat * k * (1 - d / (SCAN_RANGE + 2));
    if (r > reading) reading = r;
    if (isSource && !e.mapped && da <= LOCK_ANGLE) lock = e;
  };
  for (const s of G.sources) emit(s, s.heat, true);
  for (const v of G.vents) if (vOpen(v, G.turn)) emit(v, 0.75, false);
  return { reading: Math.min(1, reading * 1.35), lock };
}
function rayLen(ang) {
  const [px, py] = pc();
  for (let d = 0.2; d <= SCAN_RANGE; d += 0.1) {
    if (solidTile(Math.floor(px + Math.cos(ang) * d), Math.floor(py + Math.sin(ang) * d))) return d;
  }
  return SCAN_RANGE;
}
function aimAngle() {
  const [px, py] = pc();
  return Math.atan2(mouse.y / TS - py, mouse.x / TS - px);
}

// ---------- actions ----------
function say(t) { $("msg").textContent = t; }
function spend() { G.ap--; if (G.ap <= 0) endTurn(); }

function tryMove(dx, dy) {
  if (G.state !== "play" || G.ap <= 0) return;
  const nx = G.player.x + dx, ny = G.player.y + dy;
  if (!walkable(nx, ny)) {
    say(solidTile(nx, ny) ? "Solid rock in the way." : "That's lava - the probe would melt!");
    tone(90, 0.12, "square", 0.08);
    return;
  }
  G.player.x = nx; G.player.y = ny;
  tone(180, 0.08, "triangle", 0.07, 140);
  spend(); updateVisibility(); hud();
}

function scan() {
  if (G.state !== "play" || G.ap <= 0) return;
  const ang = aimAngle();
  const { reading, lock } = senseAt(ang);
  const [px, py] = pc();
  const prev = G.lastReading;
  G.scans.push({ ox: px, oy: py, ang, len: rayLen(ang), reading, locked: !!lock, turn: G.turn });
  if (G.scans.length > 14) G.scans.shift();
  G.pulses.push({ x: px, y: py, ang, t: 0 });
  G.lastReading = reading;
  tone(300 + reading * 600, 0.4, "sine", 0.14, 160);
  if (lock) {
    lock.mapped = true;
    G.score += 100;
    G.flash = 1;
    burst((lock.x + 0.5) * TS, (lock.y + 0.5) * TS, "#5dff8f", 30);
    [523, 659, 784].forEach((f, i) => tone(f, 0.35, "triangle", 0.16, 0, i * 0.09));
    const left = G.sources.filter(s => !s.mapped).length;
    say(left ? `Found one! ${left} more to find.` : "You found them all!");
    if (!left) { win(); hud(); return; }
  } else {
    let m;
    if (reading > 0.55) m = "Very hot! Something is almost straight ahead. It may be a glowing vent (decoys!), so check before you trust it.";
    else if (reading > 0.15) m = "Warm. A heat source is off to one side - nudge your aim and scan again.";
    else m = "Cold. Nothing that way. Try another direction, or move somewhere new.";
    if (prev != null && reading > 0.15) m += reading > prev + 0.05 ? " Getting warmer!" : reading < prev - 0.05 ? " Getting colder." : "";
    say(m);
  }
  spend(); hud();
}

function endTurn() {
  if (G.state !== "play") return;
  // burn check uses vent state at end of this turn
  let burn = false;
  for (const v of G.vents) {
    if (vOpen(v, G.turn) && Math.abs(v.x - G.player.x) + Math.abs(v.y - G.player.y) <= 1) burn = true;
  }
  if (burn) {
    G.hull--; G.flash = -1; G.shake = 14;
    say("Ouch! A glowing vent scorched the probe. Stay away from them.");
    tone(110, 0.5, "sawtooth", 0.2, 40);
    burst(G.player.x * TS + 20, G.player.y * TS + 20, "#ff7a2a", 25);
  } else tone(120, 0.25, "sine", 0.06, 90);
  G.turn++;
  G.ap = AP_PER_TURN;
  G.spot += SPOT_STEP;
  // a probe standing in a newly-crusted vent would be entombed: nudge isn't needed since crusted tile is solid only for movement
  if (G.hull <= 0) { lose("The probe overheated."); }
  else if (G.turn > G.maxTurns) { lose("The probe ran out of time."); }
  updateVisibility(); hud();
}

function win() {
  G.state = "won";
  G.score += (G.maxTurns - G.turn) * 10 + G.hull * 50;
  saveBest();
  say(`Chamber cleared! Score ${G.score}.`);
  [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, "triangle", 0.16, 0, i * 0.14));
}
function lose(why) {
  G.state = "lost"; G.endReason = why; saveBest();
  say(why);
  tone(200, 0.9, "sawtooth", 0.18, 50);
}
function nextOrRetry() {
  if (G.state === "won") newGame(G.level + 1, G.score);
  else if (G.state === "lost") newGame(G.level, G.levelStartScore);
}
function dismissIntro() { if (G.state === "intro") { G.state = "play"; tone(330, 0.3, "triangle", 0.1, 440); } }
function saveBest() { if (G.score > best) { best = G.score; localStorage.setItem("mb_best", best); } }

function hud() {
  const m = G.sources.filter(s => s.mapped).length;
  $("hLevel").textContent = G.level;
  $("hMapped").textContent = `${m} of ${G.sources.length}`;
  $("hTurn").textContent = Math.max(0, G.maxTurns - G.turn + 1);
  $("hAp").textContent = "●".repeat(G.ap) + "○".repeat(AP_PER_TURN - G.ap);
  $("hHull").textContent = "♥".repeat(Math.max(0, G.hull)) + "♡".repeat(3 - Math.max(0, G.hull));
  const r = G.lastReading;
  $("hSig").textContent = r == null ? "--" : r < 0.15 ? "Cold" : r < 0.55 ? "Warm" : "HOT";
  $("hScore").textContent = G.score;
  $("hBest").textContent = best;
}

// ---------- overlays (HTML, so text wraps on small screens) ----------
const isTouch = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
if (isTouch) document.body.classList.add("touch");
let overlayKey = "";
function syncOverlay() {
  const key = G.state + "|" + G.level + "|" + G.endReason + "|" + G.score;
  if (key === overlayKey) return;
  overlayKey = key;
  const o = $("overlay");
  if (G.state === "play") { o.style.display = "none"; o.innerHTML = ""; return; }
  const found = G.sources.filter(s => s.mapped).length;
  let html, action;
  if (G.state === "intro") {
    const aimTxt = isTouch ? "Drag on the map to aim, then press <b>📡 Scan</b> to send out a heat scan."
                           : "Move the mouse to aim, then <b>click</b> to send out a heat scan.";
    const moveTxt = isTouch ? "Use the arrow pad to move." : "Move with arrow keys or WASD.";
    html = `<div class="card"><h2>MAGMA BOLOMETER</h2>
      <p>Deep inside a volcano, old heat sensors are buried in the rock. Your little probe only sees a narrow beam of light. Find them all in the dark!</p>
      <ul>
        <li><span>🔦</span><div>Your light sweeps around by itself. Only what it touches is revealed.</div></li>
        <li><span>📡</span><div>${aimTxt}</div></li>
        <li><span>🔥</span><div>Hot reading = close to a sensor. Line up your aim exactly to find it.</div></li>
        <li><span>👟</span><div>${moveTxt} Every turn you get 2 actions, then time moves on.</div></li>
        <li><span>⚠️</span><div>Glowing vents are decoys and burn you. Rock-covered vents block your scans.</div></li>
      </ul><button id="oBtn">${G.level === 1 && G.turn === 1 && G.ap === 2 ? "Start exploring ▶" : "Back to game ▶"}</button></div>`;
    action = dismissIntro;
  } else if (G.state === "won") {
    html = `<div class="card"><h2 class="win">Chamber Cleared!</h2>
      <p>You found all ${G.sources.length} heat sensors.</p>
      <p>Score: <b>${G.score}</b> &nbsp;·&nbsp; Best: <b>${Math.max(best, G.score)}</b></p>
      <p style="opacity:.7">The next chamber has more sensors and more vents.</p>
      <button id="oBtn">Next Chamber ▶</button></div>`;
    action = nextOrRetry;
  } else {
    html = `<div class="card"><h2 class="lose">Probe Lost</h2>
      <p>${G.endReason}</p><p>You found ${found} of ${G.sources.length} heat sensors.</p>
      <button id="oBtn">Try Again ↻</button></div>`;
    action = nextOrRetry;
  }
  o.innerHTML = html; o.style.display = "flex";
  $("oBtn").onclick = () => { audio(); action(); };
}

// ---------- rendering ----------
let t0 = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - t0) / 1000); t0 = now;
  // animate spotlight toward target
  let d = G.spot - G.spotShown;
  if (Math.abs(d) > 0.001) { G.spotShown += d * Math.min(1, dt * 8); updateVisibility(); }
  G.flash *= 0.92;
  G.shake *= 0.88;
  for (const p of G.pulses) p.t += dt * 1.6;
  G.pulses = G.pulses.filter(p => p.t < 1);
  // drifting embers
  if (parts.length < 70 && Math.random() < 0.5) {
    parts.push({ x: Math.random() * 960, y: 650, vx: (Math.random() - 0.5) * 20, vy: -(20 + Math.random() * 40), life: 6 + Math.random() * 5, max: 10, color: "#ff8a3d", size: 1 + Math.random() * 2, ember: true });
  }
  for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; if (!p.ember) { p.vx *= 0.96; p.vy *= 0.96; } }
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0 || parts[i].y < -10) parts.splice(i, 1);
  draw(now / 1000);
  syncOverlay();
  requestAnimationFrame(frame);
}

function draw(t) {
  ctx.save();
  if (G.shake > 0.5) ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
  ctx.fillStyle = "#050202"; ctx.fillRect(-20, -20, 1000, 680);
  const lit = litCache;
  const [px, py] = pc();
  // tiles
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const isLit = lit[y][x], exp = G.explored[y][x];
    if (!exp) continue;
    const tile = G.grid[y][x];
    let base;
    if (tile === WALL) base = "#2a1a14";
    else if (tile === LAVA) base = "#8a2a08";
    else base = "#3b2a22";
    ctx.globalAlpha = isLit ? 1 : 0.32;
    ctx.fillStyle = base; ctx.fillRect(x * TS, y * TS, TS, TS);
    if (tile === WALL) { ctx.fillStyle = "#1c110d"; ctx.fillRect(x * TS + 3, y * TS + 3, TS - 6, TS - 6); }
    if (tile === LAVA) {
      ctx.fillStyle = `rgba(255,${140 + 60 * Math.sin(t * 3 + x + y)},40,.55)`;
      ctx.fillRect(x * TS + 4, y * TS + 4, TS - 8, TS - 8);
    }
    ctx.globalAlpha = 1;
    if (tile === LAVA) {   // lava glows through the dark
      const lg = ctx.createRadialGradient(x * TS + 20, y * TS + 20, 4, x * TS + 20, y * TS + 20, 70);
      lg.addColorStop(0, "rgba(255,110,30,.35)"); lg.addColorStop(1, "rgba(255,80,0,0)");
      ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = lg; ctx.fillRect(x * TS - 50, y * TS - 50, 140, 140);
      ctx.globalCompositeOperation = "source-over";
    }
  }
  // vents
  for (const v of G.vents) {
    if (!G.explored[v.y][v.x]) continue;
    const open = lit[v.y][v.x] ? vOpen(v, G.turn) : v.seenOpen;
    const x = v.x * TS, y = v.y * TS;
    ctx.globalAlpha = lit[v.y][v.x] ? 1 : 0.5;
    if (open) {
      ctx.fillStyle = `rgba(255,${100 + 50 * Math.sin(t * 6 + v.x)},20,.9)`;
      ctx.beginPath(); ctx.arc(x + 20, y + 20, 13, 0, 7); ctx.fill();
    } else {
      ctx.fillStyle = "#15100e"; ctx.fillRect(x + 5, y + 5, 30, 30);
      ctx.strokeStyle = "#5a3a2a"; ctx.beginPath();
      ctx.moveTo(x + 8, y + 8); ctx.lineTo(x + 32, y + 32); ctx.moveTo(x + 32, y + 8); ctx.lineTo(x + 8, y + 32); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (lit[v.y][v.x]) {
      const rem = open ? VENT_OPEN - ((G.turn + v.phase) % VENT_CYCLE) : VENT_CYCLE - ((G.turn + v.phase) % VENT_CYCLE);
      ctx.fillStyle = "#fff"; ctx.font = "11px sans-serif"; ctx.textAlign = "center";
      ctx.fillText(rem, x + 20, y + 24);
    }
  }
  // sources
  for (const s of G.sources) {
    const x = s.x * TS + 20, y = s.y * TS + 20;
    if (s.mapped) {
      ctx.strokeStyle = "#5dff8f"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 14, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.lineTo(x - 1, y + 6); ctx.lineTo(x + 7, y - 6); ctx.stroke();
      ctx.lineWidth = 1;
    } else if (lit[s.y][s.x]) {
      ctx.fillStyle = "#ffd24a";
      ctx.beginPath(); ctx.moveTo(x, y - 11); ctx.lineTo(x + 11, y); ctx.lineTo(x, y + 11); ctx.lineTo(x - 11, y); ctx.fill();
      ctx.fillStyle = "#000"; ctx.font = "bold 12px sans-serif"; ctx.textAlign = "center"; ctx.fillText("?", x, y + 4);
    }
  }
  // past scans
  for (const s of G.scans) {
    const age = G.turn - s.turn;
    const a = Math.max(0.12, 0.7 - age * 0.12);
    ctx.strokeStyle = s.locked ? `rgba(93,255,143,${a})` : `rgba(255,${Math.round(220 - s.reading * 170)},60,${a})`;
    ctx.lineWidth = 1 + s.reading * 3;
    ctx.beginPath(); ctx.moveTo(s.ox * TS, s.oy * TS);
    ctx.lineTo((s.ox + Math.cos(s.ang) * s.len) * TS, (s.oy + Math.sin(s.ang) * s.len) * TS); ctx.stroke();
    ctx.fillStyle = `rgba(255,235,200,${a + 0.2})`; ctx.font = "11px sans-serif"; ctx.textAlign = "center";
    ctx.fillText(Math.round(s.reading * 100) + "%", (s.ox + Math.cos(s.ang) * Math.min(s.len, 3.5)) * TS, (s.oy + Math.sin(s.ang) * Math.min(s.len, 3.5)) * TS - 4);
    ctx.lineWidth = 1;
  }
  // spotlight glow
  const grad = ctx.createRadialGradient(px * TS, py * TS, 10, px * TS, py * TS, CONE_RANGE * TS);
  grad.addColorStop(0, "rgba(255,230,170,.22)"); grad.addColorStop(1, "rgba(255,200,120,0)");
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.moveTo(px * TS, py * TS);
  ctx.arc(px * TS, py * TS, CONE_RANGE * TS, G.spotShown - CONE_HALF, G.spotShown + CONE_HALF);
  ctx.closePath(); ctx.fill();
  // aim line
  const a = aimAngle();
  ctx.strokeStyle = "rgba(120,220,255,.65)"; ctx.setLineDash([5, 5]);
  ctx.beginPath(); ctx.moveTo(px * TS, py * TS);
  const L = rayLen(a);
  ctx.lineTo((px + Math.cos(a) * L) * TS, (py + Math.sin(a) * L) * TS); ctx.stroke(); ctx.setLineDash([]);
  // player
  ctx.fillStyle = "#7fd8ff"; ctx.beginPath(); ctx.arc(px * TS, py * TS, 9, 0, 7); ctx.fill();
  ctx.strokeStyle = "#fff"; ctx.beginPath(); ctx.moveTo(px * TS, py * TS);
  ctx.lineTo(px * TS + Math.cos(a) * 16, py * TS + Math.sin(a) * 16); ctx.stroke();
  // scan pulses: expanding sonar-like arc along the aim direction
  for (const p of G.pulses) {
    ctx.strokeStyle = `rgba(140,230,255,${0.8 * (1 - p.t)})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x * TS, p.y * TS, p.t * SCAN_RANGE * TS, p.ang - 0.25, p.ang + 0.25); ctx.stroke();
    ctx.lineWidth = 1;
  }
  // embers and bursts
  ctx.globalCompositeOperation = "lighter";
  for (const p of parts) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / (p.ember ? 2 : 0.6))) * (p.ember ? 0.6 : 1);
    ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.size, p.size);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  // vignette
  const vg = ctx.createRadialGradient(480, 320, 250, 480, 320, 640);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.65)");
  ctx.fillStyle = vg; ctx.fillRect(0, 0, 960, 640);
  // flash
  if (Math.abs(G.flash) > 0.02) {
    ctx.fillStyle = G.flash > 0 ? `rgba(93,255,143,${G.flash * 0.25})` : `rgba(255,60,20,${-G.flash * 0.35})`;
    ctx.fillRect(0, 0, 960, 640);
  }
  ctx.restore();
}

// ---------- input ----------
function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * 960 / r.width, y: (e.clientY - r.top) * 640 / r.height };
}
cv.addEventListener("mousemove", e => { mouse = canvasPos(e); });
// touch: dragging on the map aims; the Scan button fires
const touchAim = e => { if (e.pointerType !== "mouse") { mouse = canvasPos(e); audio(); } };
cv.addEventListener("pointerdown", touchAim);
cv.addEventListener("pointermove", e => { if (e.pointerType !== "mouse" && e.buttons) touchAim(e); });
cv.addEventListener("click", e => {
  if (e.pointerType && e.pointerType !== "mouse") return;
  mouse = canvasPos(e); audio();
  if (G.state === "play") scan();
});
document.querySelectorAll("#dpad button").forEach(b => b.addEventListener("click", () => {
  audio(); const [dx, dy] = b.dataset.d.split(",").map(Number); tryMove(dx, dy);
}));
$("bScan").addEventListener("click", () => { audio(); scan(); });
$("bEnd2").addEventListener("click", () => { audio(); endTurn(); });
addEventListener("keydown", e => {
  audio();
  const k = e.key.toLowerCase();
  if (k === "m") { setMuted(!muted); return; }
  if (G.state === "intro") { if (k !== "f5") { dismissIntro(); e.preventDefault(); } return; }
  if (G.state === "won" || G.state === "lost") {
    if (k === "enter" || k === " " || k === "n" || k === "r") { nextOrRetry(); e.preventDefault(); }
    return;
  }
  if (k === "h") { G.state = "intro"; }
  else if (k === "arrowup" || k === "w") tryMove(0, -1);
  else if (k === "arrowdown" || k === "s") tryMove(0, 1);
  else if (k === "arrowleft" || k === "a") tryMove(-1, 0);
  else if (k === "arrowright" || k === "d") tryMove(1, 0);
  else if (k === " ") endTurn();
  else if (k === "r") newGame(G.level, G.levelStartScore);
  else return;
  e.preventDefault();
});
$("bEnd").onclick = () => { audio(); endTurn(); };
$("bRestart").onclick = () => newGame(G.level, G.levelStartScore);
$("bHelp").onclick = () => { audio(); if (G.state === "play") G.state = "intro"; };
$("bMute").onclick = () => { audio(); setMuted(!muted); };

setMuted(muted);
newGame(1, 0, true);
requestAnimationFrame(frame);
window.__game = { get G() { return G; }, senseAt, scan, endTurn, tryMove, newGame, setMouse: (x, y) => { mouse = { x, y }; } };
