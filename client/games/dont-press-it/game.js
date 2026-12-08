/* Game 5 - Don't Press It!: deceptive instructions. Phone shows only the colour buttons the current stage uses. */
(function () {
  const A = window.Arcade, { clamp, rand, randInt, pick, shuffle } = A;
  const P = "dont-press-it";
  const COLORS = ["red", "blue", "green", "yellow"], HEX = { red: "#ff5a5a", blue: "#4d9bff", green: "#3ddc97", yellow: "#ffd23f" }, OPP = { red: "green", green: "red", blue: "yellow", yellow: "blue" };
  class DontPressIt extends A.ArcadeGame {
    static get meta() {
      const im = { bg: `${P}/background_dark_panel.png`, panel: `${P}/instruction_panel.png`, banner: `${P}/title_banner.png`, heart_full: `${P}/heart_full_0.png`, heart_empty: `${P}/heart_empty_3.png`,
        vfx_ok: `${P}/vfx_confirm_pulse.png`, vfx_err: `${P}/vfx_error_glitch.png`, vfx_seq: `${P}/vfx_sequence_flash.png`, vfx_text: `${P}/vfx_text_glitch.png` };
      for (const c of COLORS) for (const s of ["idle", "pressed", "glow"]) im[`b_${c}_${s}`] = `${P}/button_${c}_${s}.png`;
      return { assets: im, audio: {} };    // pack ships SFX source links only -> synth fallbacks
    }
    init() {
      const D = 45 * (this.ctx.timeScale || 1); this.health = new A.HealthManager(3, 500); this.score = new A.ScoreManager(); this.timer = new A.TimerManager(D); this.diff = new A.Difficulty(D, 5);
      this.round = null; this.gap = 0.8; this.pressedAt = {}; this.t = 0; this.buttons = ["red", "blue"]; this.lastLayoutKey = ""; this.stats = { rounds: 0, trapsAvoided: 0, sumMs: 0, timeouts: 0 };
    }
    controllerLayout() { return { buttons: this.buttons.slice(), hint: "" }; }
    start() { super.start(); this.timer.start(); this.snd("start", "reveal"); this.sendLayout(); }
    levelButtons() { const L = this.diff.level(this.timer.elapsed); return L === 1 ? ["red", "blue"] : L === 2 ? ["red", "blue", "green"] : COLORS.slice(); }
    sendLayout() { const b = this.levelButtons(); const k = b.join(); if (k !== this.lastLayoutKey) { this.lastLayoutKey = k; this.buttons = b; if (this.ctx.controllerUi) this.ctx.controllerUi({ buttons: b }); } }
    limit() { return this.diff.ramp(this.timer.elapsed, 3.6, 1.9); }
    newRound() {
      this.sendLayout(); const L = this.diff.level(this.timer.elapsed), b = this.buttons; const modes = ["press", "press", "dont"]; if (L >= 2) modes.push("sequence"); if (L >= 3) modes.push("overload", "fake", "dont"); if (L >= 3 && b.length === 4) modes.push("opposite");
      const mode = pick(modes); const c = pick(b); const r = { mode, t: 0, limit: this.limit(), phase: "go", done: false, stroop: L >= 3 && Math.random() < 0.6 ? pick(b.filter(x => x !== c).concat([c])) : c, color: c };
      if (mode === "press") { r.text = `PRESS ${c.toUpperCase()}`; r.ok = new Set([c]); }
      if (mode === "dont") { r.text = `DON'T PRESS ${c.toUpperCase()}`; r.ok = new Set(b.filter(x => x !== c)); r.trap = true; }
      if (mode === "opposite") { r.text = `PRESS THE OPPOSITE OF ${c.toUpperCase()}`; r.ok = new Set([OPP[c]]); r.trap = true; r.note = "red↔green  blue↔yellow"; }
      if (mode === "sequence") { const n = L >= 4 ? 4 : 3; r.seq = Array.from({ length: n }, () => pick(b)); r.idx = 0; r.phase = "show"; r.showT = 0; r.text = "WATCH THE ORDER…"; r.limit = 5 + n; r.ok = new Set(); }
      if (mode === "overload") { const c2 = pick(b.filter(x => x !== c)); r.first = c; r.second = c2; r.swapAt = rand(0.9, 1.4); r.phase = "first"; r.text = `PRESS ${c.toUpperCase()}`; r.ok = new Set([c2]); r.stroop = c; r.limit = this.limit() + r.swapAt; r.trap = true; }
      if (mode === "fake") { r.phase = "wait"; r.waitT = rand(1.2, 2.4); r.fake = Math.random() < 0.55; r.fakeT = rand(0.8, 1.3); r.text = `WAIT FOR "NOW!" THEN PRESS ${c.toUpperCase()}`; r.ok = new Set([c]); r.limit = 99; r.trap = true; r.after = 0; r.afterLimit = this.limit(); }
      this.round = r; this.stats.rounds++;
    }
    resolve(ok, why, x = 800, y = 400) {
      const r = this.round; if (!r || r.done) return; r.done = true; this.gap = 0.65;
      if (ok) { const bonus = Math.round(clamp(1 - (r.mode === "fake" ? r.after / r.afterLimit : r.t / r.limit), 0, 1) * 50); const pts = this.score.hit(100 + bonus); this.stats.sumMs += r.t * 1000; if (r.trap) this.stats.trapsAvoided++; this.vfx.sheet(this.img("vfx_ok"), { fw: 256, x: 800, y: 540, w: 800, h: 800, fps: 20 }); this.vfx.text("+" + pts, 800, 300, "#3ddc97", 56); this.snd("correct", "correct"); if (this.score.combo > 0 && this.score.combo % 3 === 0) this.snd("combo", "combo"); }
      else { this.score.miss(50); if (why === "timeout") this.stats.timeouts++; if (this.health.damage(1)) { this.vfx.sheet(this.img("vfx_err"), { fw: 256, x: 800, y: 540, w: 800, h: 800, fps: 20 }); this.vfx.shake(14, 0.3); this.vfx.flash("#ff2d55", 0.22, 0.2); this.snd("glitch", "glitch"); this.vfx.text(why === "timeout" ? "TOO SLOW!" : why === "early" ? "TOO EARLY!" : "TRICKED!", 800, 300, "#ff6b6b", 56); } }
    }
    handleInput({ action, pressed }) {
      if (!pressed || this.ended || !COLORS.includes(action)) return; this.pressedAt[action] = 0.18; const r = this.round; if (!r || r.done || !this.buttons.includes(action)) return; this.snd("click", "click", { vol: 0.5 });
      if (r.mode === "sequence") { if (r.phase === "show") return this.resolve(false, "early"); if (action === r.seq[r.idx]) { r.idx++; this.vfx.sheet(this.img("vfx_seq"), { fw: 256, x: 800, y: 450, w: 300, h: 300, fps: 20 }); if (r.idx >= r.seq.length) this.resolve(true); } else this.resolve(false, "wrong"); return; }
      if (r.mode === "overload" && r.phase === "first") return this.resolve(false, "early");
      if (r.mode === "fake" && r.phase !== "now") return this.resolve(false, "early");
      this.resolve(r.ok.has(action), "wrong");
    }
    update(dt) {
      if (this.ended) return; this.t += dt; this.health.update(dt); this.timer.update(dt); for (const k of Object.keys(this.pressedAt)) if (this.pressedAt[k] > 0) this.pressedAt[k] -= dt;
      if (!this.round) { this.gap -= dt; if (this.gap <= 0) this.newRound(); }
      else if (this.round.done) { this.gap -= dt; if (this.gap <= 0) this.round = null; }
      else {
        const r = this.round; r.t += dt;
        if (r.mode === "sequence") { if (r.phase === "show") { const before = Math.floor(r.showT / 0.75); r.showT += dt; const now = Math.floor(r.showT / 0.75); if (now !== before || r.showT === dt) { const c2 = r.seq[Math.min(now, r.seq.length - 1)]; if (now < r.seq.length) this.snd("note_" + c2, "tick"); } if (r.showT > r.seq.length * 0.75 + 0.3) { r.phase = "input"; r.text = "NOW REPEAT IT!"; r.t = 0; this.vfx.sheet(this.img("vfx_text"), { fw: 256, x: 800, y: 125, w: 560, h: 200, fps: 18 }); } } else if (r.t > r.limit) this.resolve(false, "timeout"); }
        else if (r.mode === "overload") { if (r.phase === "first" && r.t > r.swapAt) { r.phase = "second"; r.text = `PRESS ${r.second.toUpperCase()}`; r.stroop = pick(this.buttons); r.t = 0; r.limit = this.limit(); this.vfx.sheet(this.img("vfx_text"), { fw: 256, x: 800, y: 125, w: 560, h: 200, fps: 18 }); this.snd("glitch", "glitch", { vol: 0.5 }); } else if (r.phase === "second" && r.t > r.limit) this.resolve(false, "timeout"); }
        else if (r.mode === "fake") {
          if (r.phase === "wait" && r.t > r.waitT) { r.t = 0; r.phase = r.fake ? "fake" : "now"; if (r.phase === "now") this.snd("go", "go"); else this.snd("tick", "tick"); }
          else if (r.phase === "fake" && r.t > r.fakeT) { r.t = 0; r.phase = "now"; this.snd("go", "go"); }
          else if (r.phase === "now") { r.after = r.t; if (r.after > r.afterLimit) this.resolve(false, "timeout"); }
        } else if (r.t > r.limit) this.resolve(false, "timeout");
      }
      if (this.health.dead) this.finish("hearts"); else if (this.timer.expired) this.finish("time");
    }
    finish(r) { if (this.ended) return; this.end(r); this.snd("over", "gameover"); this.vfx.flash("#000", 0.4, 0.5); }
    render(g) {
      const bg = this.img("bg"); if (bg) g.drawImage(bg, 0, 0, this.W, this.H); else { g.fillStyle = "#0b1024"; g.fillRect(0, 0, this.W, this.H); }
      const r = this.round; let text = "GET READY…", col = "#ffffff";    // the supplied background already contains the instruction panel (x425-1175, y50-200)
      if (r) { text = r.text; if (r.stroop && r.mode !== "sequence") col = HEX[r.stroop]; if (r.mode === "fake" && r.phase === "now") { text = "NOW!"; col = "#3ddc97"; } else if (r.mode === "fake" && r.phase === "fake") { text = "NOW?"; col = "#ffb347"; } else if (r.mode === "fake") col = "#ffffff"; }
      const size = A.fit(g, text, 690, text.length <= 14 ? 74 : 58); A.text(g, text, 800, 142 + size * 0.12, size, col);
      if (r && r.note) A.text(g, r.note, 800, 236, 22, "#9fb3d9", "center", null, 700);
      if (r && !r.done && r.mode !== "sequence" && !(r.mode === "fake" && r.phase !== "now")) { const f = clamp(1 - (r.mode === "fake" ? r.after / r.afterLimit : r.t / r.limit), 0, 1); g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(560, 182, 480, 10); g.fillStyle = f < 0.3 ? "#ff6b6b" : "#3ddc97"; g.fillRect(560, 182, 480 * f, 10); }
      const POS = { red: [375, 440], blue: [1225, 440], green: [375, 720], yellow: [1225, 720] }, size2 = 250;     // 2x2 grid matching the glows painted in the background
      const showing = r && r.mode === "sequence" && r.phase === "show"; let lit = null;
      if (showing) { const idx = Math.floor(r.showT / 0.75), within = r.showT - idx * 0.75; if (idx < r.seq.length && within < 0.55) lit = r.seq[idx]; }
      for (const c of COLORS) {
        const [x, y] = POS[c], active = this.buttons.includes(c); let st = "idle"; if (this.pressedAt[c] > 0) st = "pressed"; else if (lit === c) st = "glow";
        const dark = showing && lit !== c, big = lit === c ? 1.16 : 1, sz = size2 * big;
        g.globalAlpha = active ? (dark ? 0.28 : 1) : 0.16; const im = this.img(`b_${c}_${st}`);
        if (lit === c) { g.save(); g.shadowColor = HEX[c]; g.shadowBlur = 70; g.strokeStyle = "#fff"; g.lineWidth = 10; g.beginPath(); g.arc(x, y, sz / 2 - 14, 0, 6.283); g.stroke(); g.restore(); }
        if (im) g.drawImage(im, x - sz / 2, y - sz / 2, sz, sz); else { g.fillStyle = HEX[c]; g.beginPath(); g.arc(x, y, sz / 2 - 10, 0, 6.283); g.fill(); }
        if (dark) { g.globalAlpha = 0.55; g.fillStyle = "#05081c"; g.beginPath(); g.arc(x, y, size2 / 2 - 8, 0, 6.283); g.fill(); }
        g.globalAlpha = active ? (dark ? 0.5 : 1) : 0.16; A.text(g, c.toUpperCase(), x, y + size2 / 2 + 6, 26, HEX[c]); g.globalAlpha = 1;
      }
      if (showing) { A.text(g, `WATCH CAREFULLY · STEP ${Math.min(r.seq.length, Math.floor(r.showT / 0.75) + 1)} OF ${r.seq.length}`, 800, 236, 24, "#ffd65a", "center", null, 700); }
      if (r && r.mode === "sequence" && r.phase === "input") { for (let i = 0; i < r.seq.length; i++) { g.fillStyle = i < r.idx ? "#3ddc97" : "rgba(255,255,255,.25)"; g.beginPath(); g.arc(800 - (r.seq.length - 1) * 30 + i * 60, 250, 14, 0, 6.283); g.fill(); } }
      this.health.render(g, this.img("heart_full"), this.img("heart_empty"), 40, 28, 64, 8); A.hud(g, this.W, { score: this.score.score, time: this.timer.left, mult: this.score.multiplier, combo: this.score.combo });
    }
    getResult() { const avg = this.stats.rounds ? Math.round(this.stats.sumMs / Math.max(1, this.score.correct)) : 0; return { score: this.score.score, durationMs: Math.round(this.timer.elapsed * 1000), highestCombo: this.score.bestCombo, metrics: [{ label: "Accuracy", value: this.score.accuracy + "%" }, { label: "Traps avoided", value: String(this.stats.trapsAvoided) }, { label: "Avg answer", value: this.score.correct ? avg + " ms" : "–" }, { label: "Best combo", value: String(this.score.bestCombo) }] }; }
    debugState() { const r = this.round; return { score: this.score.score, hp: this.health.hp, combo: this.score.combo, buttons: this.buttons, mode: r && r.mode, phase: r && r.phase, ok: r && r.ok ? [...r.ok] : null, seq: r && r.seq, idx: r && r.idx, text: r && r.text, done: r && r.done, ended: this.ended, reason: this.endReason }; }
  }
  A.games[P] = DontPressIt;
})();
