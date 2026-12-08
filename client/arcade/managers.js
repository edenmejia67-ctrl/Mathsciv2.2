/* Shared arcade systems: assets, audio, vfx, health, score, timer, difficulty, game base class, game manager.
   Plain global scripts (no bundler). Everything hangs off window.Arcade. */
(function () {
  const A = (window.Arcade = window.Arcade || { games: {}, scripts: {} });
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  A.clamp = clamp; A.rand = (a, b) => a + Math.random() * (b - a); A.randInt = (a, b) => Math.floor(A.rand(a, b + 1));
  A.pick = arr => arr[Math.floor(Math.random() * arr.length)]; A.shuffle = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };


  /* ---------------- drawing helpers ---------------- */
  A.FONT = "Orbitron, 'Arial Black', Arial, sans-serif";
  A.text = (g, str, x, y, size, color = "#fff", align = "center", stroke = "#000", weight = 900) => {
    g.font = `${weight} ${size}px ${A.FONT}`; g.textAlign = align; g.textBaseline = "alphabetic";
    if (stroke) { g.lineWidth = Math.max(4, size / 7); g.strokeStyle = stroke; g.lineJoin = "round"; g.strokeText(str, x, y); }
    g.fillStyle = color; g.fillText(str, x, y);
  };
  A.rrect = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  A.drawHeart = (g, x, y, size, filled) => {
    const s = size / 2; g.save(); g.translate(x + s, y + s * 1.05); g.beginPath();
    g.moveTo(0, s * 0.85); g.bezierCurveTo(-s * 1.3, -s * 0.1, -s * 0.7, -s * 1.0, 0, -s * 0.35); g.bezierCurveTo(s * 0.7, -s * 1.0, s * 1.3, -s * 0.1, 0, s * 0.85); g.closePath();
    g.fillStyle = filled ? "#ff3b5c" : "#3a3f55"; g.fill(); g.lineWidth = 4; g.strokeStyle = filled ? "#7a0f26" : "#1b1e2d"; g.stroke(); g.restore();
  };
  A.fit = (g, str, maxW, size, weight = 900) => { g.font = `${weight} ${size}px ${A.FONT}`; while (size > 18 && g.measureText(str).width > maxW) { size -= 2; g.font = `${weight} ${size}px ${A.FONT}`; } return size; };
  A.pill = (g, x, y, w, h, fill = "rgba(10,14,40,.72)", stroke = "#35e0a1") => { A.rrect(g, x, y, w, h, h / 2.4); g.fillStyle = fill; g.fill(); g.lineWidth = 3; g.strokeStyle = stroke; g.stroke(); };
  /** Shared top HUD: score (right), time (center), combo badge. Hearts are drawn by each game. */
  A.hud = (g, W, o) => {
    A.pill(g, W - 330, 24, 300, 70); A.text(g, "SCORE", W - 310, 52, 18, "#9fb3d9", "left", null, 700); A.text(g, String(o.score), W - 50, 78, 40, "#ffd65a", "right");
    if (o.time != null) { A.pill(g, W - 330, 104, 150, 58); A.text(g, String(Math.max(0, Math.ceil(o.time))), W - 255, 148, 38, o.time <= 10 ? "#ff6b6b" : "#fff"); }
    if (o.mult > 1) { A.text(g, `x${o.mult} COMBO ${o.combo}`, W - 100, 146, 24, "#35e0a1", "center"); }
  };

  /** Re-colour a sprite by rotating the hue of its saturated pixels (used for extra rival cars). Returns a canvas. */
  A.tintHue = (img, deg) => {
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d"); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height), a = d.data;
    const h2 = (p, q, t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    for (let i = 0; i < a.length; i += 4) {
      if (a[i + 3] < 8) continue; const r = a[i] / 255, g = a[i + 1] / 255, b = a[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, dd = mx - mn; if (dd < 0.12) continue;
      const s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn); let h = mx === r ? (g - b) / dd + (g < b ? 6 : 0) : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4; h = ((h * 60 + deg) % 360 + 360) % 360 / 360;
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; a[i] = h2(p, q, h + 1 / 3) * 255; a[i + 1] = h2(p, q, h) * 255; a[i + 2] = h2(p, q, h - 1 / 3) * 255;
    }
    x.putImageData(d, 0, 0); return c;
  };

  /* ---------------- Assets ---------------- */
  const Assets = (A.Assets = {
    imgs: new Map(), failed: new Set(),
    load(base, map) {
      return Promise.all(Object.entries(map).map(([k, f]) => new Promise(res => {
        const key = base + "/" + k; if (this.imgs.has(key)) return res();
        const im = new Image(); im.onload = () => { this.imgs.set(key, im); res(); };
        im.onerror = () => { this.failed.add(key); console.warn("[assets] failed", key, f); res(); };
        im.src = "assets/" + f;
      })));
    },
    get(key) { return this.imgs.get(key) || null; },
    drop(prefix) { for (const k of [...this.imgs.keys()]) if (k.startsWith(prefix + "/")) this.imgs.delete(k); }
  });

  /* ---------------- Audio ---------------- */
  const Audio = (A.Audio = {
    ctx: null, master: null, buffers: new Map(), active: 0, last: new Map(), muted: false, volume: 0.7, MAX: 8,
    unlock() {
      if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; this.ctx = new C(); this.master = this.ctx.createGain(); this.master.gain.value = this.volume; this.master.connect(this.ctx.destination); }
      if (this.ctx.state === "suspended") this.ctx.resume();
    },
    setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : this.volume; },
    async load(map) {   // name -> file under assets/
      this.unlock(); if (!this.ctx) return;
      await Promise.all(Object.entries(map).map(async ([k, f]) => {
        if (this.buffers.has(k)) return;
        try { const r = await fetch("assets/" + f); const b = await this.ctx.decodeAudioData(await r.arrayBuffer()); this.buffers.set(k, b); }
        catch (e) { console.warn("[audio] could not load", f); }
      }));
    },
    unload(prefix) { for (const k of [...this.buffers.keys()]) if (k.startsWith(prefix)) this.buffers.delete(k); },
    /** play(name): uses a loaded WAV if one exists under that name, otherwise the synth fallback. Per-sound cooldown + polyphony cap. */
    play(name, o = {}) {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      const now = performance.now(), cd = o.cooldown == null ? 40 : o.cooldown;
      if (now - (this.last.get(name) || -1e9) < cd) return; this.last.set(name, now);
      if (this.active >= this.MAX && !o.force) return;
      const buf = this.buffers.get(name);
      if (buf) { const s = this.ctx.createBufferSource(); s.buffer = buf; const g = this.ctx.createGain(); g.gain.value = o.vol == null ? 0.8 : o.vol; s.connect(g).connect(this.master); this.active++; s.onended = () => this.active--; s.start(); return; }
      this.synth(name, o.vol == null ? 1 : o.vol);
    },
    _tone(freq, dur, type = "square", vol = 0.2, slideTo = null, delay = 0) {
      const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t); if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(this.master); this.active++; o.onended = () => this.active--; o.start(t); o.stop(t + dur + 0.02);
    },
    _noise(dur, vol = 0.2, hp = 800) {
      const c = this.ctx, n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const s = c.createBufferSource(); s.buffer = b; const f = c.createBiquadFilter(); f.type = "highpass"; f.frequency.value = hp; const g = c.createGain(); g.gain.value = vol;
      s.connect(f).connect(g).connect(this.master); this.active++; s.onended = () => this.active--; s.start();
    },
    // Synth fallbacks: used where the supplied packs ship no audio files (games 3-6, dice, menus).
    synth(name, v) {
      const T = (...a) => this._tone(...a);
      switch (name) {
        case "click": T(900, 0.05, "square", 0.12 * v); break;
        case "correct": T(660, 0.09, "square", 0.16 * v); T(990, 0.14, "square", 0.16 * v, null, 0.08); break;
        case "wrong": case "buzz": T(180, 0.22, "sawtooth", 0.2 * v, 90); break;
        case "hit": this._noise(0.12, 0.25 * v, 300); T(120, 0.12, "square", 0.15 * v, 50); break;
        case "jump": T(300, 0.18, "square", 0.14 * v, 700); break;
        case "slide": this._noise(0.22, 0.1 * v, 1500); break;
        case "shoot": T(1400, 0.12, "square", 0.1 * v, 300); break;
        case "explode": this._noise(0.35, 0.3 * v, 120); T(90, 0.3, "sawtooth", 0.15 * v, 30); break;
        case "collect": T(880, 0.07, "triangle", 0.18 * v); T(1320, 0.1, "triangle", 0.18 * v, null, 0.06); break;
        case "powerup": [440, 554, 659, 880].forEach((f, i) => T(f, 0.12, "square", 0.14 * v, null, i * 0.07)); break;
        case "combo": T(520, 0.08, "triangle", 0.16 * v, 1040); break;
        case "tick": T(1000, 0.06, "square", 0.12 * v); break;
        case "go": T(1500, 0.35, "square", 0.2 * v); break;
        case "glitch": this._noise(0.18, 0.18 * v, 2000); T(240, 0.15, "sawtooth", 0.1 * v, 900); break;
        case "whoosh": this._noise(0.3, 0.12 * v, 600); break;
        case "dice": T(200 + Math.random() * 300, 0.04, "square", 0.1 * v); break;
        case "reveal": [392, 523, 659, 784].forEach((f, i) => T(f, 0.2, "triangle", 0.18 * v, null, i * 0.09)); break;
        case "gameover": [440, 349, 262, 196].forEach((f, i) => T(f, 0.28, "sawtooth", 0.16 * v, null, i * 0.18)); break;
        case "victory": [523, 659, 784, 1046, 784, 1046].forEach((f, i) => T(f, 0.16, "square", 0.14 * v, null, i * 0.1)); break;
        case "note_red": T(330, 0.32, "triangle", 0.26 * v); break;
        case "note_blue": T(392, 0.32, "triangle", 0.26 * v); break;
        case "note_green": T(494, 0.32, "triangle", 0.26 * v); break;
        case "note_yellow": T(587, 0.32, "triangle", 0.26 * v); break;
        case "engine": T(70, 0.5, "sawtooth", 0.1 * v, 220); break;
        default: T(600, 0.05, "square", 0.08 * v);
      }
    }
  });

  /* ---------------- VFX ---------------- */
  A.VFX = class VFX {
    constructor() { this.fx = []; this.parts = []; this.texts = []; this.flashes = []; this.shakeMag = 0; this.shakeT = 0; this.shakeDur = 0; }
    /** sprite-sheet animation. o: {fw,fh,fps,x,y,w,h,loop,life} frames = img.width / fw */
    sheet(img, o) { if (!img) return; this.fx.push({ img, fw: o.fw, fh: o.fh || img.height, frames: Math.floor(img.width / o.fw), fps: o.fps || 14, x: o.x, y: o.y, w: o.w || o.fw, h: o.h || o.fh || img.height, t: 0, loop: !!o.loop, life: o.life || 0, alpha: o.alpha == null ? 1 : o.alpha }); }
    burst(x, y, color = "#ffd65a", n = 14, speed = 260) { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.6); this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: 0.5 + Math.random() * 0.4, t: 0, c: color, r: 3 + Math.random() * 4 }); } }
    text(str, x, y, color = "#fff", size = 44) { this.texts.push({ str, x, y, color, size, t: 0, life: 0.9 }); }
    flash(color = "#fff", alpha = 0.35, dur = 0.18) { this.flashes.push({ color, alpha, dur, t: 0 }); }
    shake(mag = 10, dur = 0.25) { this.shakeMag = Math.max(this.shakeMag, mag); this.shakeDur = dur; this.shakeT = dur; }
    clear() { this.fx.length = this.parts.length = this.texts.length = this.flashes.length = 0; this.shakeMag = this.shakeT = 0; }
    update(dt) {
      for (const f of this.fx) f.t += dt; this.fx = this.fx.filter(f => f.loop ? (!f.life || f.t < f.life) : f.t * f.fps < f.frames);
      for (const p of this.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; } this.parts = this.parts.filter(p => p.t < p.life);
      for (const t of this.texts) { t.t += dt; t.y -= 60 * dt; } this.texts = this.texts.filter(t => t.t < t.life);
      for (const f of this.flashes) f.t += dt; this.flashes = this.flashes.filter(f => f.t < f.dur);
      if (this.shakeT > 0) { this.shakeT -= dt; if (this.shakeT <= 0) this.shakeMag = 0; }
    }
    begin(g) { g.save(); if (this.shakeT > 0) { const m = this.shakeMag * (this.shakeT / this.shakeDur); g.translate((Math.random() - 0.5) * m * 2, (Math.random() - 0.5) * m * 2); } }
    end(g) { g.restore(); }
    render(g, W, H) {
      for (const f of this.fx) { const i = f.loop ? Math.floor(f.t * f.fps) % f.frames : Math.min(f.frames - 1, Math.floor(f.t * f.fps)); g.globalAlpha = f.alpha; g.drawImage(f.img, i * f.fw, 0, f.fw, f.fh, f.x - f.w / 2, f.y - f.h / 2, f.w, f.h); g.globalAlpha = 1; }
      for (const p of this.parts) { g.globalAlpha = 1 - p.t / p.life; g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill(); } g.globalAlpha = 1;
      g.textAlign = "center"; for (const t of this.texts) { g.globalAlpha = 1 - t.t / t.life; g.font = `900 ${t.size}px Orbitron, Arial`; g.lineWidth = 6; g.strokeStyle = "#000"; g.strokeText(t.str, t.x, t.y); g.fillStyle = t.color; g.fillText(t.str, t.x, t.y); } g.globalAlpha = 1;
      for (const f of this.flashes) { g.globalAlpha = f.alpha * (1 - f.t / f.dur); g.fillStyle = f.color; g.fillRect(0, 0, W, H); } g.globalAlpha = 1;
    }
  };

  /* ---------------- Health / Score / Timer / Difficulty ---------------- */
  A.HealthManager = class {
    constructor(max = 3, invulnMs = 900) { this.max = max; this.hp = max; this.invuln = 0; this.invulnMs = invulnMs; this.shield = 0; this.onChange = null; }
    update(dt) { if (this.invuln > 0) this.invuln -= dt * 1000; }
    get dead() { return this.hp <= 0; }
    damage(n = 1, force = false) {
      if (this.dead || (!force && this.invuln > 0)) return false;
      if (this.shield > 0 && !force) { this.shield = 0; this.invuln = 400; return false; }
      this.hp = Math.max(0, this.hp - n); this.invuln = this.invulnMs; if (this.onChange) this.onChange(this.hp, -n); return true;
    }
    heal(n = 1) { const b = this.hp; this.hp = Math.min(this.max, this.hp + n); if (this.hp !== b && this.onChange) this.onChange(this.hp, n); return this.hp !== b; }
    render(g, full, empty, x, y, size = 56, gap = 6) { for (let i = 0; i < this.max; i++) { const im = i < this.hp ? full : empty; const pulse = this.invuln > 0 && i === this.hp ? 1 + Math.sin(performance.now() / 40) * 0.1 : 1; if (im) g.drawImage(im, x + i * (size + gap), y, size * pulse, size * pulse); else A.drawHeart(g, x + i * (size + gap), y, size * pulse, i < this.hp); } if (this.shield > 0) A.text(g, "SHIELD", x, y + size + 26, 20, "#7dd3fc", "left"); }
  };
  A.ScoreManager = class {
    constructor() { this.score = 0; this.combo = 0; this.bestCombo = 0; this.correct = 0; this.wrong = 0; this.steps = [[0, 1], [3, 2], [6, 3], [10, 4]]; }
    get multiplier() { let m = 1; for (const [c, v] of this.steps) if (this.combo >= c) m = v; return m; }
    hit(base) { this.combo++; this.correct++; this.bestCombo = Math.max(this.bestCombo, this.combo); const pts = Math.round(base * this.multiplier); this.score += pts; return pts; }
    bonus(n) { this.score += n; return n; }
    miss(penalty = 0) { this.combo = 0; this.wrong++; this.score = Math.max(0, this.score - penalty); }
    get accuracy() { const t = this.correct + this.wrong; return t ? Math.round(this.correct / t * 100) : 0; }
  };
  A.TimerManager = class {
    constructor(seconds) { this.total = seconds; this.left = seconds; this.running = false; this.elapsed = 0; }
    start() { this.running = true; } pause() { this.running = false; } resume() { this.running = true; }
    update(dt) { if (!this.running) return; this.elapsed += dt; if (this.total) this.left = Math.max(0, this.left - dt); }
    get expired() { return this.total > 0 && this.left <= 0; }
  };
  A.Difficulty = class {   // linear ramp 0..1 across the game, plus discrete level
    constructor(totalSec, levels = 5) { this.total = totalSec; this.levels = levels; }
    t(elapsed) { return clamp(elapsed / this.total, 0, 1); }
    level(elapsed) { return Math.min(this.levels, 1 + Math.floor(this.t(elapsed) * this.levels)); }
    ramp(elapsed, a, b) { return a + (b - a) * this.t(elapsed); }
  };

  /* ---------------- Game base class ---------------- */
  A.ArcadeGame = class ArcadeGame {
    /** ctx = { W, H, assets, audio, session:{nickname}, timeScale, controllerUi(layout) , notify(msg) } */
    constructor(ctx) { this.ctx = ctx; this.W = ctx.W; this.H = ctx.H; this.vfx = new A.VFX(); this.audio = A.Audio; this.running = false; this.paused = false; this.ended = false; this.endReason = null; this.startedAt = 0; }
    static get meta() { return { assets: {}, audio: {} }; }
    img(name) { return A.Assets.get(this.id + "/" + name); }
    /** play a game-local sound (assets/<game>/audio) if the pack shipped one, else the synth fallback `alt`. */
    snd(name, alt, o) { const k = this.id + "/" + name; A.Audio.play(A.Audio.buffers.has(k) ? k : (alt || name), o); }
    init() {} start() { this.running = true; this.startedAt = performance.now(); }
    update(dt) {} render(g) {} handleInput(input) {}
    pause() { this.paused = true; } resume() { this.paused = false; }
    end(reason = "over") { if (this.ended) return; this.ended = true; this.running = false; this.endReason = reason; }
    getResult() { return { score: 0, durationMs: Math.round(performance.now() - this.startedAt), metrics: [], highestCombo: 0 }; }
    debugState() { return {}; }
    destroy() { this.running = false; this.vfx.clear(); }
  };

  /* ---------------- Game manager (one active game, one rAF loop) ---------------- */
  A.GameManager = {
    current: null, raf: 0, last: 0, canvas: null, g: null,
    attach(canvas) { this.canvas = canvas; this.g = canvas.getContext("2d"); },
    loadScript(id) {
      if (A.scripts[id]) return A.scripts[id];
      return (A.scripts[id] = new Promise((res, rej) => { const s = document.createElement("script"); s.src = `games/${id}/game.js`; s.onload = res; s.onerror = () => rej(new Error("cannot load game " + id)); document.head.appendChild(s); }));
    },
    /** Load module + assets, construct, init. Resolves with the game instance (not started). */
    async load(id, ctxBase) {
      await this.loadScript(id);
      const Cls = A.games[id]; if (!Cls) throw new Error("game module did not register: " + id);
      const meta = Cls.meta;
      await Promise.all([A.Assets.load(id, meta.assets), A.Audio.load(meta.audio)]);
      const game = new Cls(Object.assign({}, ctxBase)); game.id = id; game.init(); this.current = game; return game;
    },
    start() { const gm = this.current; if (!gm) return; this.last = performance.now(); gm.start(); cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(t => this.loop(t)); },
    loop(t) {
      const gm = this.current; if (!gm) return;
      const dt = Math.min(0.05, (t - this.last) / 1000); this.last = t;
      if (!gm.paused) { gm.update(dt); gm.vfx.update(dt); }
      const g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); gm.vfx.begin(g); gm.render(g); gm.vfx.render(g, gm.W, gm.H); gm.vfx.end(g);
      if (!gm.paused && gm.paused !== undefined && gm.onLoopEnd) gm.onLoopEnd();
      this.raf = requestAnimationFrame(t2 => this.loop(t2));
    },
    pause() { if (this.current) this.current.pause(); }, resume() { if (this.current) { this.last = performance.now(); this.current.resume(); } },
    input(i) { if (this.current && this.current.running && !this.current.paused) this.current.handleInput(i); },
    /** Stop loop, destroy instance, release assets + audio buffers. */
    unload() {
      cancelAnimationFrame(this.raf); this.raf = 0; const gm = this.current; this.current = null;
      if (gm) { gm.destroy(); A.Assets.drop(gm.id); A.Audio.unload(gm.id + "/"); }
      if (this.g) this.g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  };
})();
