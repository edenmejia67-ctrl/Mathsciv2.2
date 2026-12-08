/* Game 2 - Math Whack: Molecule Mayhem. Phone sends hole0..hole5; laptop validates hits and scoring. */
(function () {
  const A = window.Arcade, { clamp, rand, randInt, pick, shuffle } = A;
  const P = "math-whack";
  // hole centres measured on the supplied 1600x900 garden background (2 rows x 3)
  const HOLES = [[330, 436], [800, 436], [1266, 436], [324, 638], [800, 638], [1270, 638]];
  const SIZE = 330;
  class MathWhack extends A.ArcadeGame {
    static get meta() {
      const im = { bg: `${P}/bg.png`, pop: `${P}/mole_pop.png`, hit: `${P}/mole_hit.png`, golden: `${P}/mole_golden.png`, bomb: `${P}/mole_bomb.png`, scientist: `${P}/mole_scientist.png`, decoy: `${P}/mole_decoy.png`,
        heart_full: `${P}/heart_full.png`, heart_empty: `${P}/heart_empty.png`, vfx_correct: `${P}/vfx_correct_hit.png`, vfx_wrong: `${P}/vfx_wrong_hit.png`, vfx_gold: `${P}/vfx_gold_bonus.png`, vfx_sci: `${P}/vfx_scientist_bonus.png`, vfx_dust: `${P}/vfx_mole_dust.png` };
      const a = n => `${P}/audio/${n}.wav`;
      return { assets: im, audio: { [P + "/pop"]: a("mole_pop"), [P + "/correct"]: a("correct_hit"), [P + "/wrong"]: a("wrong_hit"), [P + "/gold"]: a("gold_bonus"), [P + "/sci"]: a("scientist_bonus"), [P + "/bomb"]: a("bomb_warning"),
        [P + "/empty"]: a("empty_hole"), [P + "/combo"]: a("combo_riser"), [P + "/start"]: a("game_start"), [P + "/over"]: a("game_over"), [P + "/retreat"]: a("mole_retreat") } };
    }
    init() {
      const D = 60 * (this.ctx.timeScale || 1); this.health = new A.HealthManager(3, 600); this.score = new A.ScoreManager(); this.timer = new A.TimerManager(D); this.diff = new A.Difficulty(D, 5);
      this.moles = []; this.q = null; this.roundDelay = 0.5; this.round = null; this.flashHole = -1; this.stats = { whacks: 0, empty: 0 };
      this.t = 0; this.clouds = Array.from({ length: 4 }, (_, i) => ({ x: i * 440 + rand(0, 200), y: rand(18, 90), s: rand(0.8, 1.4), v: rand(8, 20) }));
      this.flies = Array.from({ length: 6 }, () => ({ x: rand(100, 1500), y: rand(260, 820), ph: rand(0, 6), sp: rand(0.5, 1.2), c: pick(["#ff6b9a", "#ffd65a", "#7dd3fc", "#c084fc", "#ff9f43"]) }));
      this.pollen = Array.from({ length: 36 }, () => ({ x: rand(0, 1600), y: rand(160, 900), v: rand(8, 28), r: rand(1, 3) })); this.tufts = Array.from({ length: 62 }, (_, i) => ({ x: i * 26 + rand(-6, 6), h: rand(40, 90), c: pick(["#2f9e44", "#3fb950", "#237a38"]), ph: rand(0, 6) }));
      this.EMPTY_HOLE_COSTS_HEART = false;      // pack README says "-1 heart"; booth default is gentler (combo reset + small penalty). Flip to true for the original rule.
    }
    start() { super.start(); this.timer.start(); this.snd("start", "reveal"); }
    question() {
      const L = this.diff.level(this.timer.elapsed); let a, b, ans, text;
      if (L === 1) { a = randInt(3, 15); b = randInt(2, 9); if (Math.random() < 0.5) { ans = a + b; text = `${a} + ${b}`; } else { ans = a + b; text = `${ans} − ${b}`; ans = a; } }
      else if (L === 2) { a = randInt(2, 6); b = randInt(2, 6); ans = a * b; text = `${a} × ${b}`; }
      else if (L === 3) { a = randInt(3, 9); b = randInt(3, 9); ans = a * b; text = `${a} × ${b}`; }
      else if (L === 4) { b = randInt(2, 9); ans = randInt(3, 12); a = ans * b; text = `${a} ÷ ${b}`; }
      else { if (Math.random() < 0.5) { a = randInt(6, 12); b = randInt(6, 12); ans = a * b; text = `${a} × ${b}`; } else { a = randInt(20, 60); b = randInt(11, 39); ans = a + b; text = `${a} + ${b}`; } }
      return { text: text + " = ?", ans };
    }
    wrongValues(ans, n) { const s = new Set(); const c = shuffle([ans + 1, ans - 1, ans + 2, ans - 2, ans + 10, ans - 10, ans + 3, ans - 3, ans + 5, ans - 5, ans * 2]); for (const v of c) { if (v > 0 && v !== ans) s.add(v); if (s.size >= n) break; } return [...s]; }
    spawnRound() {
      const L = this.diff.level(this.timer.elapsed); this.q = this.question(); const holes = shuffle([0, 1, 2, 3, 4, 5]); const count = Math.min(6, 2 + Math.ceil(L / 1.5));
      const up = this.diff.ramp(this.timer.elapsed, 3.2, 1.7); const r = Math.random();
      const kind = r < 0.1 && L >= 2 ? "golden" : r < 0.18 && L >= 2 ? "scientist" : "normal"; const wrongN = count - 1 - (L >= 2 ? 1 : 0);
      const list = [{ hole: holes[0], kind, v: this.q.ans, correct: true }];
      this.wrongValues(this.q.ans, wrongN).forEach((v, i) => list.push({ hole: holes[1 + i], kind: "decoy", v, correct: false }));
      if (L >= 2 && list.length < 6) list.push({ hole: holes[list.length], kind: "bomb", v: null, correct: false });
      this.moles = list.map((m, i) => Object.assign(m, { t: -i * 0.12, up, state: "rise", st: 0, whacked: false })); this.round = { done: false, correctGone: false };
      this.snd("pop", "dice", { vol: 0.5 });
    }
    handleInput({ action, pressed }) {
      if (!pressed || !/^hole[0-5]$/.test(action) || this.ended) return; const h = +action[4]; this.stats.whacks++; this.flashHole = h; this.flashT = 0.12;
      const m = this.moles.find(x => x.hole === h && (x.state === "rise" || x.state === "up") && x.t >= 0.15);
      if (!m) { this.stats.empty++; this.score.miss(40); this.vfx.text("EMPTY!", HOLES[h][0], HOLES[h][1] - 140, "#ffd65a", 36); this.snd("empty", "buzz"); if (this.EMPTY_HOLE_COSTS_HEART && this.health.damage(1)) this.vfx.shake(8, 0.2); return; }
      const [x, y] = HOLES[h]; m.state = "hit"; m.st = 0; m.whacked = true; this.vfx.sheet(this.img("vfx_dust"), { fw: 128, x, y: y - 20, w: 220, h: 220, fps: 14 });
      if (m.kind === "bomb") { this.score.miss(100); if (this.health.damage(1)) { this.vfx.shake(18, 0.4); this.vfx.flash("#ff5a1f", 0.35, 0.25); this.vfx.text("BOOM! -1 ♥", x, y - 160, "#ff6b6b", 44); } this.vfx.sheet(this.img("vfx_wrong"), { fw: 128, x, y: y - 80, w: 300, h: 300, fps: 14 }); this.snd("bomb", "explode"); this.retreatAll(); }
      else if (m.correct) {
        let base = 100, fx = "vfx_correct", snd = "correct";
        if (m.kind === "golden") { base = 300; fx = "vfx_gold"; snd = "gold"; } if (m.kind === "scientist") { base = 200; fx = "vfx_sci"; snd = "sci"; this.health.heal(1); }
        const pts = this.score.hit(base); this.vfx.sheet(this.img(fx), { fw: 128, x, y: y - 90, w: 300, h: 300, fps: 14 }); this.vfx.text("+" + pts, x, y - 170, "#35e0a1", 52); this.snd(snd, "correct");
        if (this.score.combo > 0 && this.score.combo % 3 === 0) this.snd("combo", "combo"); this.retreatAll(true);
      } else { this.score.miss(0); if (this.health.damage(1)) { this.vfx.shake(12, 0.3); this.vfx.flash("#ff2d55", 0.22, 0.2); } this.vfx.sheet(this.img("vfx_wrong"), { fw: 128, x, y: y - 90, w: 280, h: 280, fps: 14 }); this.vfx.text("NOT THAT ONE!", x, y - 170, "#ff6b6b", 38); this.snd("wrong", "wrong"); }
    }
    retreatAll(thenNext) { for (const m of this.moles) if (!m.whacked && m.state !== "retreat") { m.state = "retreat"; m.st = 0; } if (thenNext) this.round.done = true; else this.round.bombed = true; }
    update(dt) {
      this.t += dt; for (const c of this.clouds) { c.x += c.v * dt; if (c.x > 1800) c.x = -300; } for (const p of this.pollen) { p.y -= p.v * dt; if (p.y < 120) { p.y = 900; p.x = rand(0, 1600); } }
      if (this.ended) return; this.health.update(dt); this.timer.update(dt); if (this.flashT > 0) this.flashT -= dt;
      if (!this.moles.length) { this.roundDelay -= dt; if (this.roundDelay <= 0) this.spawnRound(); }
      for (const m of this.moles) {
        m.t += dt; if (m.t < 0) continue;
        if (m.state === "rise") { m.st += dt; if (m.st > 0.4) { m.state = "up"; m.st = 0; } }
        else if (m.state === "up") { m.st += dt; if (m.st > m.up) { m.state = "retreat"; m.st = 0; if (m.correct && !this.round.done) { this.round.correctMissed = true; this.score.miss(50); this.vfx.text("TOO SLOW!", HOLES[m.hole][0], HOLES[m.hole][1] - 150, "#ffd65a", 38); this.snd("retreat", "whoosh", { vol: 0.5 }); } } }
        else if (m.state === "hit") { m.st += dt; if (m.st > 0.45) m.state = "gone"; }
        else if (m.state === "retreat") { m.st += dt; if (m.st > 0.3) m.state = "gone"; }
      }
      if (this.moles.length && this.moles.every(m => m.state === "gone")) { this.moles = []; this.roundDelay = this.diff.ramp(this.timer.elapsed, 0.6, 0.3); this.round = null; }
      if (this.health.dead) { this.finish("hearts"); } else if (this.timer.expired) this.finish("time");
    }
    finish(r) { if (this.ended) return; this.end(r); this.snd("over", "gameover"); this.vfx.flash("#000", 0.4, 0.5); }
    render(g) {
      const bg = this.img("bg"); if (bg) g.drawImage(bg, 0, 0, this.W, this.H);
      g.fillStyle = "#fff"; for (const c of this.clouds) { g.globalAlpha = 0.6; g.beginPath(); g.ellipse(c.x, c.y, 90 * c.s, 26 * c.s, 0, 0, 6.283); g.ellipse(c.x + 60 * c.s, c.y - 12 * c.s, 62 * c.s, 28 * c.s, 0, 0, 6.283); g.ellipse(c.x - 56 * c.s, c.y - 6 * c.s, 56 * c.s, 22 * c.s, 0, 0, 6.283); g.fill(); } g.globalAlpha = 1;
      // question panel
      A.rrect(g, this.W / 2 - 300, 28, 600, 112, 24); g.fillStyle = "rgba(10,20,50,.82)"; g.fill(); g.lineWidth = 5; g.strokeStyle = "#ffd65a"; g.stroke();
      A.text(g, this.q ? this.q.text : "GET READY…", this.W / 2, 108, this.q ? 70 : 54, "#fff");
      HOLES.forEach(([x, y], i) => { if (i === this.flashHole && this.flashT > 0) { g.globalAlpha = 0.5; g.fillStyle = "#fff"; g.beginPath(); g.ellipse(x, y, 150, 55, 0, 0, 6.283); g.fill(); g.globalAlpha = 1; } });
      for (const m of this.moles) {
        if (m.t < 0 || m.state === "gone") continue; const [x, y] = HOLES[m.hole]; const half = SIZE / 2; const base = y + 18;
        g.save(); g.beginPath(); g.rect(x - 260, 0, 520, base); g.clip();
        let im, sx = 0, rise = 1;
        if (m.kind === "normal" || m.kind === "decoy") {
          if (m.state === "hit") { im = this.img("hit"); sx = Math.min(5, Math.floor(m.st / 0.45 * 6)) * 256; }
          else { im = this.img("pop"); const p = m.state === "rise" ? m.st / 0.4 : m.state === "retreat" ? 1 - m.st / 0.3 : 1; sx = clamp(Math.floor(p * 5.999), 0, 5) * 256; }
          if (m.kind === "decoy") { /* decoys use the standard mole art with a wrong number */ }
          if (im) g.drawImage(im, sx, 0, 256, 256, x - half, base - SIZE, SIZE, SIZE);
        } else {
          im = this.img(m.kind); rise = m.state === "rise" ? m.st / 0.4 : m.state === "retreat" ? 1 - m.st / 0.3 : m.state === "hit" ? 1 - m.st / 0.45 * 0.5 : 1; rise = clamp(rise, 0, 1);
          if (im) { g.globalAlpha = m.state === "hit" ? 1 - m.st / 0.45 : 1; g.drawImage(im, x - half, base - SIZE * rise, SIZE, SIZE); g.globalAlpha = 1; }
        }
        g.restore();
        const showNum = m.v != null && (m.state === "up" || (m.state === "rise" && m.st > 0.28) || m.state === "hit");
        if (showNum) { const gold = m.kind === "golden"; const ny = base - SIZE * 0.28; A.text(g, String(m.v), x, ny, m.v > 99 ? 58 : 70, gold ? "#fff3a0" : "#ffffff", "center", "#0b2a1c"); }
        if (m.kind === "bomb" && m.state === "up") A.text(g, "💣", x, base - SIZE * 0.3, 70, "#fff", "center", null);
      }
      // foreground life: swaying grass, tufts on every hole rim, butterflies, drifting pollen
      for (const [hx, hy] of HOLES) for (const d of [-1, 1]) for (let k = 0; k < 4; k++) { const bx = hx + d * (138 + k * 9), sw = Math.sin(this.t * 2 + k + hx) * 5; g.fillStyle = k % 2 ? "#2f9e44" : "#3fb950"; g.beginPath(); g.moveTo(bx - 5, hy + 26); g.quadraticCurveTo(bx + sw, hy - 6 - k * 4, bx + sw * 1.6, hy - 22 - k * 6); g.quadraticCurveTo(bx + sw, hy + 4, bx + 5, hy + 26); g.fill(); }
      for (const tf of this.tufts) { const sw = Math.sin(this.t * 1.8 + tf.ph) * 9; g.fillStyle = tf.c; g.beginPath(); g.moveTo(tf.x - 12, 906); g.quadraticCurveTo(tf.x + sw, 906 - tf.h * 0.6, tf.x + sw * 1.8, 906 - tf.h); g.quadraticCurveTo(tf.x + sw * 0.6, 906 - tf.h * 0.5, tf.x + 12, 906); g.fill(); }
      g.fillStyle = "#fff8c4"; for (const p of this.pollen) { g.globalAlpha = 0.5; g.beginPath(); g.arc(p.x + Math.sin(this.t + p.y * 0.01) * 12, p.y, p.r, 0, 6.283); g.fill(); } g.globalAlpha = 1;
      for (const f of this.flies) { const fx = f.x + Math.sin(this.t * f.sp + f.ph) * 140, fy = f.y + Math.cos(this.t * f.sp * 1.3 + f.ph) * 40, fl = Math.abs(Math.sin(this.t * 9 + f.ph)); g.save(); g.translate(fx, fy); g.fillStyle = f.c; g.beginPath(); g.ellipse(-9 * fl - 2, 0, 11 * fl + 2, 8, -0.4, 0, 6.283); g.ellipse(9 * fl + 2, 0, 11 * fl + 2, 8, 0.4, 0, 6.283); g.fill(); g.fillStyle = "#3b2a1a"; g.fillRect(-1.5, -7, 3, 14); g.restore(); }
      this.health.render(g, this.img("heart_full"), this.img("heart_empty"), 40, 28, 64, 8); A.hud(g, this.W, { score: this.score.score, time: this.timer.left, mult: this.score.multiplier, combo: this.score.combo });
    }
    getResult() { return { score: this.score.score, durationMs: Math.round(this.timer.elapsed * 1000), highestCombo: this.score.bestCombo, metrics: [{ label: "Accuracy", value: this.score.accuracy + "%" }, { label: "Correct whacks", value: String(this.score.correct) }, { label: "Best combo", value: String(this.score.bestCombo) }] }; }
    debugState() { return { score: this.score.score, hp: this.health.hp, combo: this.score.combo, q: this.q && this.q.text, ans: this.q && this.q.ans, moles: this.moles.map(m => ({ hole: m.hole, kind: m.kind, v: m.v, correct: m.correct, state: m.state })), ended: this.ended, reason: this.endReason }; }
  }
  A.games[P] = MathWhack;
})();
