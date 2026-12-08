/* Game 1 - Number Catcher: Multiplication Rush. Laptop renders everything; phone only sends left/right held states. */
(function () {
  const A = window.Arcade, { clamp, rand, randInt, pick, shuffle } = A;
  const P = "number-catcher";
  const COLS = [210, 500, 800, 1100, 1390];
  class NumberCatcher extends A.ArcadeGame {
    static get meta() {
      const im = {}; ["idle_01", "idle_02", "idle_03", "idle_04", "run_01", "run_02", "run_03", "run_04"].forEach(n => im["pencil_" + n] = `${P}/pencil_${n}.png`);
      Object.assign(im, { bg: `${P}/bg.png`, vfx_correct: `${P}/vfx_correct.png`, vfx_wrong: `${P}/vfx_wrong.png`, vfx_combo: `${P}/vfx_combo.png`, vfx_gameover: `${P}/vfx_gameover.png` });
      const a = n => `${P}/audio/${n}.wav`;
      return { assets: im, audio: { [P + "/correct"]: a("correct_catch_ink_pop"), [P + "/wrong"]: a("wrong_catch_paper_crumple"), [P + "/combo"]: a("combo_rising_chime"),
        [P + "/spawn"]: a("answer_card_spawn"), [P + "/heart"]: a("lost_heart_dull_impact"), [P + "/over"]: a("game_over_paper_tear"), [P + "/start"]: a("round_start_fanfare"), [P + "/tick"]: a("countdown_tick") } };
    }
    init() {
      this.health = new A.HealthManager(3, 700); this.score = new A.ScoreManager(); const D = 60 * (this.ctx.timeScale || 1); this.timer = new A.TimerManager(D); this.diff = new A.Difficulty(D, 5);
      this.px = 800; this.dir = 0; this.held = { left: false, right: false }; this.cards = []; this.wave = null; this.waveDelay = 0.4; this.q = null; this.animT = 0; this.moving = false;
      this.stats = { waves: 0, missed: 0 }; this.reachable = true;
    }
    start() { super.start(); this.timer.start(); this.snd("start", "reveal"); }
    handleInput({ action, pressed }) { if (action === "left" || action === "right") this.held[action] = !!pressed; }
    // ---- question generation
    makeQuestion() {
      const lvl = this.diff.level(this.timer.elapsed);
      const [lo, hi] = [[2, 5], [2, 7], [2, 9], [3, 12], [6, 12]][lvl - 1];
      const a = randInt(lo, hi), b = randInt(2, Math.max(5, hi)); const ans = a * b; const wrong = new Set();
      const cands = [ans + a, ans - a, ans + b, ans - b, ans + 10, ans - 10, (a + 1) * b, (a - 1) * b, a * (b + 1), a * (b - 1), a + b, ans + 2, ans - 2, ans + 1];
      shuffle(cands); for (const c of cands) { if (c > 0 && c !== ans) wrong.add(c); if (wrong.size >= (lvl >= 3 ? 3 : 2)) break; }
      return { text: `${a} × ${b} = ?`, ans, options: [ans, ...wrong] };
    }
    spawnWave() {
      this.q = this.makeQuestion(); const n = this.q.options.length; const cols = shuffle(COLS.slice()).slice(0, n).sort((x, y) => x - y);
      const nums = shuffle(this.q.options.slice()); const speed = this.diff.ramp(this.timer.elapsed, 190, 400);
      this.cards = nums.map((v, i) => ({ v, x: cols[i], y: -90, vy: speed * rand(0.92, 1.08), rot: rand(-0.12, 0.12), correct: v === this.q.ans, gone: false, alpha: 1 }));
      this.wave = { resolved: false }; this.stats.waves++; this.snd("spawn", "tick", { vol: 0.5 });
    }
    finishWave(correctCaught) { this.wave.resolved = true; this.waveDelay = 0.7; for (const c of this.cards) c.gone = true; }
    update(dt) {
      if (this.ended) { this.vfx.update(0); return; }
      this.health.update(dt); this.timer.update(dt); this.animT += dt;
      const vx = (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0); this.moving = vx !== 0; this.px = clamp(this.px + vx * 980 * dt, 110, 1490);
      if (!this.wave) { this.waveDelay -= dt; if (this.waveDelay <= 0) this.spawnWave(); }
      for (const c of this.cards) {
        if (c.gone) { c.alpha = Math.max(0, c.alpha - dt * 3); continue; }
        c.y += c.vy * dt;
        if (c.y > 640 && c.y < 760 && Math.abs(c.x - this.px) < 105 && this.wave && !this.wave.resolved) {
          c.gone = true;
          if (c.correct) {
            const pts = this.score.hit(100); this.vfx.sheet(this.img("vfx_correct"), { fw: 256, x: c.x, y: 640, w: 300, h: 300, fps: 20 }); this.vfx.text("+" + pts, c.x, 600, "#35e0a1"); this.snd("correct", "correct");
            if (this.score.combo > 0 && this.score.combo % 3 === 0) { this.vfx.sheet(this.img("vfx_combo"), { fw: 256, x: this.px, y: 520, w: 340, h: 340, fps: 15 }); this.snd("combo", "combo"); }
          } else { this.penalty("WRONG!", c.x); this.vfx.sheet(this.img("vfx_wrong"), { fw: 256, x: c.x, y: 640, w: 300, h: 300, fps: 18 }); }
          this.finishWave(c.correct);
        }
      }
      if (this.wave && !this.wave.resolved && this.cards.every(c => c.y > 930)) {   // everything fell off-screen
        const missed = this.cards.find(c => c.correct); if (missed) { this.stats.missed++; this.penalty("MISSED IT!", missed.x); } this.finishWave(false);
      }
      if (this.wave && this.wave.resolved && this.cards.every(c => c.alpha <= 0 || c.y > 930)) { this.cards = []; this.wave = null; }
      if (this.health.dead) this.finish("hearts"); else if (this.timer.expired) this.finish("time");
    }
    penalty(msg, x) {
      this.score.miss(0); if (this.health.damage(1)) { this.snd("heart", "hit"); this.vfx.shake(14, 0.3); this.vfx.flash("#ff2d55", 0.25, 0.2); this.vfx.text(msg, x, 560, "#ff6b6b", 48); }
    }
    finish(reason) { if (this.ended) return; this.end(reason); this.vfx.sheet(this.img("vfx_gameover"), { fw: 256, x: this.W / 2, y: this.H / 2, w: 640, h: 640, fps: 12 }); this.snd("over", "gameover"); }
    render(g) {
      const bg = this.img("bg"); if (bg) g.drawImage(bg, 0, 0, this.W, this.H); else { g.fillStyle = "#f5efd8"; g.fillRect(0, 0, this.W, this.H); }
      // question card
      if (this.q) { g.save(); g.translate(this.W / 2, 175); g.rotate(-0.012); A.rrect(g, -330, -80, 660, 160, 18); g.fillStyle = "rgba(255,252,240,.96)"; g.fill(); g.lineWidth = 6; g.strokeStyle = "#2b4a8b"; g.stroke(); A.text(g, this.q.text, 0, 38, 92, "#16213d", "center", null); g.restore(); }
      else A.text(g, "GET READY…", this.W / 2, 190, 70, "#16213d", "center", null);
      // cards
      for (const c of this.cards) {
        if (c.alpha <= 0) continue; g.save(); g.globalAlpha = c.alpha; g.translate(c.x, c.y); g.rotate(c.rot + Math.sin(this.animT * 2 + c.x) * 0.03);
        A.rrect(g, -78, -58, 156, 116, 12); g.fillStyle = "#fffdf4"; g.fill(); g.lineWidth = 5; g.strokeStyle = "#2f5aa8"; g.stroke();
        g.fillStyle = "#e66"; g.fillRect(-62, -58, 4, 116); g.strokeStyle = "#9ec3ff"; g.lineWidth = 2; for (let i = -30; i < 50; i += 26) { g.beginPath(); g.moveTo(-54, i); g.lineTo(70, i); g.stroke(); }
        A.text(g, String(c.v), 6, 26, c.v > 99 ? 62 : 74, "#14213d", "center", "#fffdf4"); g.restore();
      }
      // pencil
      const frames = this.moving ? ["run_01", "run_02", "run_03", "run_04"] : ["idle_01", "idle_02", "idle_03", "idle_04"]; const fi = Math.floor(this.animT / (this.moving ? 0.1 : 0.25)) % 4;
      const pe = this.img("pencil_" + frames[fi]); const blink = this.health.invuln > 0 && Math.floor(performance.now() / 80) % 2;
      if (pe && !blink) { g.save(); g.translate(this.px, 0); if (this.held.left && !this.held.right) g.scale(-1, 1); g.drawImage(pe, -110, 560, 220, 330); g.restore(); }
      else if (!pe) { g.fillStyle = "#f4b400"; g.fillRect(this.px - 25, 640, 50, 220); }
      // hud
      this.health.render(g, null, null, 40, 84, 60, 10);   // below the 'NUMBER CATCHER' header printed on the notebook art A.hud(g, this.W, { score: this.score.score, time: this.timer.left, mult: this.score.multiplier, combo: this.score.combo });
    }
    getResult() { return { score: this.score.score, durationMs: Math.round(this.timer.elapsed * 1000), highestCombo: this.score.bestCombo,
      metrics: [{ label: "Accuracy", value: this.score.accuracy + "%" }, { label: "Correct catches", value: String(this.score.correct) }, { label: "Best combo", value: String(this.score.bestCombo) }] }; }
    debugState() { return { score: this.score.score, hp: this.health.hp, combo: this.score.combo, px: Math.round(this.px), q: this.q && this.q.text, cards: this.cards.map(c => ({ v: c.v, x: Math.round(c.x), y: Math.round(c.y), correct: c.correct })), ended: this.ended, reason: this.endReason, timeLeft: Math.round(this.timer.left) }; }
  }
  A.games[P] = NumberCatcher;
})();
