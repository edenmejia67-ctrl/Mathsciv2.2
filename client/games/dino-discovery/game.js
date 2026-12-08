/* Game 4 - Dino Discovery: Nutrient Rush. Phone: jump / slide. Sprites are the supplied chibi sheet, sliced by tools/prepare_assets.py. */
(function () {
  const A = window.Arcade, { clamp, rand, randInt, pick } = A;
  const P = "dino-discovery";
  const GROUND = 760, DX = 270;
  // Arcade power-ups (NOT literal nutrition claims): symbol, colour, effect
  const POWER = {
    Ca: { color: "#e5e7eb", ring: "#60a5fa", label: "CALCIUM SHIELD", desc: "blocks next hit" },
    K: { color: "#fde047", ring: "#f59e0b", label: "POTASSIUM POWER", desc: "tough: ignore hits 5s" },
    C: { color: "#fb923c", ring: "#ea580c", label: "CARB BOOST", desc: "speed + double score 5s" },
    P: { color: "#f472b6", ring: "#db2777", label: "PROTEIN REPAIR", desc: "+1 heart" },
    Fe: { color: "#a8a29e", ring: "#57534e", label: "IRON STAMINA", desc: "double jump 8s" }
  };
  class Dino extends A.ArcadeGame {
    static get meta() {
      const im = {}; for (let i = 0; i < 12; i++) im["d" + i] = `${P}/dino_${String(i).padStart(2, "0")}.png`; ["A", "B", "C", "D", "E"].forEach(k => im["vit" + k] = `${P}/vit_${k}.png`);
      return { assets: im, audio: {} };    // no audio shipped for this game -> synth fallbacks
    }
    init() {
      const D = 60 * (this.ctx.timeScale || 1); this.health = new A.HealthManager(3, 1100); this.score = new A.ScoreManager(); this.timer = new A.TimerManager(D); this.diff = new A.Difficulty(D, 5);
      this.y = 0; this.vy = 0; this.onGround = true; this.jumps = 0; this.slide = 0; this.items = []; this.spawnX = 0; this.dist = 0; this.t = 0; this.fx = { shield: 0, tough: 0, boost: 0, stamina: 0 }; this.hurt = 0;
      this.stats = { nutrients: 0, junkHit: 0, obstacles: 0, powers: 0 }; this.clouds = Array.from({ length: 6 }, (_, i) => ({ x: i * 300, y: rand(80, 280), s: rand(0.7, 1.4) }));
      this.speed = 420; this.nextGap = 700; this.input = { jump: false };
    }
    start() { super.start(); this.timer.start(); this.snd("start", "reveal"); }
    handleInput({ action, pressed }) {
      if (action === "jump" && pressed) { if (this.onGround) { this.vy = -1050; this.onGround = false; this.jumps = 1; this.slide = 0; this.snd("jump", "jump"); } else if (this.fx.stamina > 0 && this.jumps < 2) { this.vy = -980; this.jumps = 2; this.vfx.burst(DX, GROUND + this.y - 40, "#a8a29e", 8); this.snd("jump", "jump"); } }
      if (action === "slide" && pressed) { if (this.onGround) { this.slide = 0.7; this.snd("slide", "slide"); } else this.vy = Math.max(this.vy, 900); }   // slide in air = fast fall
    }
    get boxes() { const sliding = this.slide > 0; return sliding ? { x: DX - 70, y: GROUND + this.y - 62, w: 150, h: 62 } : { x: DX - 38, y: GROUND + this.y - 170, w: 80, h: 165 }; }
    spawn() {
      const lvl = this.diff.level(this.timer.elapsed); const x = 1750; const r = Math.random();
      if (r < 0.34) this.items.push({ kind: "rock", x, w: 90, h: 80, y: GROUND - 80 });
      else if (r < 0.52 && lvl >= 2) this.items.push({ kind: "branch", x, w: 170, h: 70, y: GROUND - 235 });
      else if (r < 0.64 && lvl >= 2) { this.items.push({ kind: "junk", x, w: 70, h: 70, y: GROUND - 90, e: pick(["🍔", "🥤", "🍕", "🍩"]) }); }
      else if (r < 0.72 && lvl >= 3) this.items.push({ kind: "rock", x, w: 90, h: 80, y: GROUND - 80 }, { kind: "rock", x: x + 120, w: 90, h: 80, y: GROUND - 80 });
      else if (r < 0.9) { const n = randInt(2, 4), hy = Math.random() < 0.5 ? GROUND - 120 : GROUND - 300; for (let i = 0; i < n; i++) this.items.push({ kind: "vit", x: x + i * 90, w: 70, h: 70, y: hy - (i === 1 ? 30 : 0), v: pick(["A", "B", "C", "D", "E"]) }); }
      else this.items.push({ kind: "power", x, w: 84, h: 84, y: GROUND - pick([150, 260]), p: pick(Object.keys(POWER)) });
    }
    update(dt) {
      if (this.ended) return; this.t += dt; this.health.update(dt); this.timer.update(dt); if (this.hurt > 0) this.hurt -= dt;
      for (const k of Object.keys(this.fx)) if (this.fx[k] > 0) this.fx[k] -= dt;
      this.speed = this.diff.ramp(this.timer.elapsed, 430, 880) * (this.fx.boost > 0 ? 1.35 : 1); this.dist += this.speed * dt; this.score.bonus(0);
      this.runScore = (this.runScore || 0) + this.speed * dt / 45 * (this.fx.boost > 0 ? 2 : 1); if (this.runScore >= 1) { const n = Math.floor(this.runScore); this.runScore -= n; this.score.bonus(n); }
      if (this.slide > 0) this.slide -= dt;
      if (!this.onGround) { this.vy += 2900 * dt; this.y += this.vy * dt; if (this.y >= 0) { this.y = 0; this.vy = 0; this.onGround = true; this.jumps = 0; this.vfx.burst(DX, GROUND - 8, "#cfd8dc", 6, 120); } }
      this.nextGap -= this.speed * dt; if (this.nextGap <= 0) { this.spawn(); this.nextGap = rand(520, 900) * (1.15 - this.diff.t(this.timer.elapsed) * 0.35); }
      const bx = this.boxes;
      for (const it of this.items) {
        it.x -= this.speed * dt; if (it.done) continue;
        const hit = bx.x < it.x + it.w - 8 && bx.x + bx.w > it.x + 8 && bx.y < it.y + it.h - 8 && bx.y + bx.h > it.y + 8;
        if (!hit) { if (it.kind === "rock" || it.kind === "branch") { if (!it.passed && it.x + it.w < bx.x) { it.passed = true; this.stats.obstacles++; } } continue; }
        if (it.kind === "vit") { it.done = true; this.stats.nutrients++; const pts = this.score.hit(25); this.vfx.text("+" + pts, it.x, it.y - 30, "#ffd65a", 34); this.vfx.burst(it.x, it.y, "#ffd65a", 8); this.snd("collect", "collect"); }
        else if (it.kind === "power") { it.done = true; this.stats.powers++; this.applyPower(it.p, it.x, it.y); }
        else { it.done = true; this.damage(it); }
      }
      this.items = this.items.filter(i => !i.done && i.x > -250);
      for (const c of this.clouds) { c.x -= (40 + c.s * 10) * dt; if (c.x < -200) c.x = 1800; }
      if (this.health.dead) this.finish("hearts"); else if (this.timer.expired) this.finish("time");
    }
    applyPower(p, x, y) {
      this.snd("powerup", "powerup"); this.vfx.text(POWER[p].label, 800, 300, POWER[p].ring === "#57534e" ? "#d6d3d1" : POWER[p].color, 50); this.vfx.flash(POWER[p].color, 0.18, 0.25); this.vfx.burst(DX, GROUND - 100, POWER[p].color, 18);
      if (p === "Ca") this.health.shield = 1; if (p === "K") { this.fx.tough = 5; } if (p === "C") this.fx.boost = 5; if (p === "P") { if (!this.health.heal(1)) this.score.bonus(150); } if (p === "Fe") this.fx.stamina = 8;
    }
    damage(it) {
      if (it.kind === "junk") this.stats.junkHit++;
      if (this.fx.tough > 0) { this.vfx.text("TOUGH!", DX, GROUND - 220, "#fde047", 40); return; }
      const lost = this.health.damage(1); this.score.miss(it.kind === "junk" ? 50 : 0);
      if (lost) { this.hurt = 0.6; this.vfx.shake(14, 0.3); this.vfx.flash("#ff2d55", 0.25, 0.2); this.snd("hit", "hit"); this.vfx.text(it.kind === "junk" ? "JUNK FOOD!" : "OUCH!", DX, GROUND - 230, "#ff6b6b", 44); }
      else if (this.health.shield === 0 && !this.health.dead) { this.vfx.text("BLOCKED!", DX, GROUND - 230, "#60a5fa", 44); this.snd("powerup", "powerup", { vol: 0.5 }); }
    }
    finish(r) { if (this.ended) return; this.end(r); this.snd("over", "gameover"); this.vfx.flash("#000", 0.4, 0.5); }
    dinoFrame() {
      if (this.ended && this.endReason === "hearts") return 10; if (this.hurt > 0) return 10; if (this.ended) return 9;
      if (!this.onGround) return this.vy < 0 ? 4 : 5; if (this.slide > 0) return 7; if (this.fx.boost > 0) return Math.floor(this.t * 14) % 2 ? 11 : 2; return Math.floor(this.t * 11) % 4;
    }
    render(g) {
      const W = this.W, H = this.H, T = this.diff.t(this.timer.elapsed);
      this.backdrop(g, W, H, T);
      g.fillStyle = "#6b4a2b"; g.fillRect(0, GROUND, W, H - GROUND); g.fillStyle = "#58c24a"; g.fillRect(0, GROUND - 4, W, 26); g.fillStyle = "#3f9a37"; const off3 = this.dist % 60; for (let x = -off3; x < W; x += 60) g.fillRect(x, GROUND + 18, 30, 8);
      for (const it of this.items) this.drawItem(g, it);
      // dino
      const im = this.img("d" + this.dinoFrame()); const blink = this.health.invuln > 0 && !this.hurt && Math.floor(performance.now() / 70) % 2;
      if (im && !blink) { const h = this.slide > 0 ? 130 : 200, w = im.width / im.height * h; g.save(); g.translate(DX, GROUND + this.y + 6); g.drawImage(im, -w * 0.5, -h, w, h); g.restore(); }
      if (this.health.shield > 0 || this.fx.tough > 0) { g.strokeStyle = this.fx.tough > 0 ? "#fde047" : "#60a5fa"; g.lineWidth = 6; g.globalAlpha = 0.6 + Math.sin(this.t * 8) * 0.2; g.beginPath(); g.ellipse(DX, GROUND + this.y - 90, 100, 120, 0, 0, 6.283); g.stroke(); g.globalAlpha = 1; }
      // active power-up chips
      let cy = 150; for (const [k, label] of [["boost", "CARB BOOST"], ["tough", "POTASSIUM"], ["stamina", "IRON DOUBLE-JUMP"]]) if (this.fx[k] > 0) { A.text(g, `${label} ${Math.ceil(this.fx[k])}s`, 40, cy, 24, "#fff", "left"); cy += 32; }
      this.health.render(g, null, null, 40, 28, 62, 10); A.hud(g, W, { score: this.score.score, time: this.timer.left, mult: this.score.multiplier, combo: this.score.combo });
    }
    backdrop(g, W, H, T) {
      const dusk = T > 0.8, d = this.dist, tt = this.t;
      const sky = g.createLinearGradient(0, 0, 0, GROUND); sky.addColorStop(0, dusk ? "#5b3a8c" : "#4fb4ff"); sky.addColorStop(0.6, dusk ? "#f59e6c" : "#bfe9ff"); sky.addColorStop(1, dusk ? "#ffd6a5" : "#e8f8ff"); g.fillStyle = sky; g.fillRect(0, 0, W, H);
      const sx = 1320, sy = dusk ? 300 : 150, glow = g.createRadialGradient(sx, sy, 10, sx, sy, 260); glow.addColorStop(0, dusk ? "rgba(255,150,80,.9)" : "rgba(255,244,170,.95)"); glow.addColorStop(1, "rgba(255,244,170,0)"); g.fillStyle = glow; g.fillRect(sx - 260, sy - 260, 520, 520); g.fillStyle = dusk ? "#ff8a4c" : "#fff7b0"; g.beginPath(); g.arc(sx, sy, 52, 0, 6.283); g.fill();
      g.fillStyle = "rgba(255,255,255,.92)"; for (const c of this.clouds) { g.beginPath(); g.ellipse(c.x, c.y, 80 * c.s, 30 * c.s, 0, 0, 6.283); g.ellipse(c.x + 50 * c.s, c.y - 14 * c.s, 60 * c.s, 30 * c.s, 0, 0, 6.283); g.fill(); }
      // pterodactyls gliding across the sky
      for (let i = 0; i < 3; i++) { const px = ((i * 700 - tt * (40 + i * 12)) % 2000 + 2000) % 2000 - 200, py = 150 + i * 60 + Math.sin(tt * 1.5 + i) * 18, fl = Math.sin(tt * 6 + i) * 14; g.strokeStyle = dusk ? "#2b1b4a" : "#33405c"; g.lineWidth = 5; g.lineCap = "round"; g.beginPath(); g.moveTo(px - 36, py - fl); g.quadraticCurveTo(px - 14, py - 12 + fl, px, py); g.quadraticCurveTo(px + 14, py - 12 + fl, px + 36, py - fl); g.stroke(); }
      // far mountains with snow caps (slow parallax)
      const mo = (d * 0.04) % 1400; for (let i = -1; i < 3; i++) { const x0 = i * 1400 - mo, pk = [[0, 0], [170, -300], [300, -170], [470, -370], [640, -190], [820, -310], [1010, -150], [1200, -280], [1400, 0]]; g.fillStyle = dusk ? "#6d5aa8" : "#9db6e4"; g.beginPath(); g.moveTo(x0, GROUND); for (const [px, py] of pk) g.lineTo(x0 + px, GROUND + py); g.lineTo(x0 + 1400, GROUND); g.fill(); g.fillStyle = "rgba(255,255,255,.9)"; for (const [px, py] of [[170, -300], [470, -370], [820, -310], [1200, -280]]) { g.beginPath(); g.moveTo(x0 + px, GROUND + py); g.lineTo(x0 + px - 38, GROUND + py + 62); g.lineTo(x0 + px + 38, GROUND + py + 62); g.fill(); } }
      // volcano with smoke
      const vo = (d * 0.07) % 2600; for (let i = -1; i < 2; i++) { const vx = i * 2600 + 900 - vo; g.fillStyle = dusk ? "#4a2f66" : "#7b6a8a"; g.beginPath(); g.moveTo(vx - 330, GROUND); g.lineTo(vx - 60, GROUND - 330); g.lineTo(vx + 60, GROUND - 330); g.lineTo(vx + 330, GROUND); g.fill(); g.fillStyle = "#ff6a2b"; g.beginPath(); g.ellipse(vx, GROUND - 330, 62, 14, 0, 0, 6.283); g.fill(); for (let k = 0; k < 5; k++) { const ph = (tt * 0.3 + k / 5) % 1; g.fillStyle = `rgba(90,80,100,${0.55 * (1 - ph)})`; g.beginPath(); g.arc(vx + Math.sin(ph * 5 + k) * 30 + ph * 60, GROUND - 340 - ph * 220, 28 + ph * 50, 0, 6.283); g.fill(); } }
      // mid hills
      const off = (d * 0.15) % 600; g.fillStyle = dusk ? "#5aa57e" : "#7fd1a1"; for (let i = -1; i < 4; i++) { g.beginPath(); g.ellipse(i * 600 - off + 300, GROUND, 360, 190, 0, Math.PI, 0); g.fill(); }
      // giant ribcage fossil + palms (medium parallax)
      const fo = (d * 0.25) % 1900; for (let i = -1; i < 2; i++) { const fx = i * 1900 + 700 - fo; g.strokeStyle = dusk ? "#e8d9c2" : "#f3ead6"; g.lineWidth = 9; g.lineCap = "round"; for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(fx + k * 38, GROUND - 6); g.quadraticCurveTo(fx + k * 38 - 22 + k * 3, GROUND - 190 + Math.abs(k - 2) * 26, fx + 96 + k * 12, GROUND - 210 + Math.abs(k - 2) * 34); g.stroke(); } g.beginPath(); g.moveTo(fx - 10, GROUND - 4); g.lineTo(fx + 220, GROUND - 4); g.stroke(); }
      const po = (d * 0.3) % 420; for (let i = -1; i < 6; i++) { const px = i * 420 - po + ((i * 53) % 90), ph = 150 + ((i * 37) % 3) * 40; g.strokeStyle = "#6b4a2b"; g.lineWidth = 12; g.beginPath(); g.moveTo(px, GROUND); g.quadraticCurveTo(px + 14, GROUND - ph / 2, px + 6, GROUND - ph); g.stroke(); g.fillStyle = dusk ? "#2f7d4a" : "#2e9d54"; for (let k = 0; k < 6; k++) { const a = -2.6 + k * 0.52, sw = Math.sin(tt * 1.4 + i + k) * 0.06; g.beginPath(); g.ellipse(px + 6 + Math.cos(a + sw) * 40, GROUND - ph + Math.sin(a + sw) * 30, 46, 11, a + sw, 0, 6.283); g.fill(); } }
      const off2 = (d * 0.4) % 420; g.fillStyle = "#4cae6f"; for (let i = -1; i < 5; i++) { g.beginPath(); g.ellipse(i * 420 - off2 + 210, GROUND, 230, 110, 0, Math.PI, 0); g.fill(); }
      // near ferns and flowers
      const no = (d * 0.7) % 300; for (let i = -1; i < 7; i++) { const fx = i * 300 - no + ((i * 71) % 120); g.fillStyle = "#2f8f3f"; for (let k = -2; k <= 2; k++) { g.beginPath(); g.ellipse(fx + k * 16, GROUND - 22, 8, 34 - Math.abs(k) * 5, k * 0.35, 0, 6.283); g.fill(); } if (i % 2) { g.fillStyle = ["#ff6b9a", "#ffd65a", "#c084fc"][i % 3]; g.beginPath(); g.arc(fx + 40, GROUND - 14, 8, 0, 6.283); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(fx + 40, GROUND - 14, 3, 0, 6.283); g.fill(); } }
    }
    drawItem(g, it) {
      if (it.kind === "rock") { g.fillStyle = "#8a8f98"; g.beginPath(); g.moveTo(it.x, it.y + it.h); g.lineTo(it.x + 12, it.y + 22); g.lineTo(it.x + 40, it.y); g.lineTo(it.x + 74, it.y + 14); g.lineTo(it.x + it.w, it.y + it.h); g.closePath(); g.fill(); g.lineWidth = 5; g.strokeStyle = "#3d4048"; g.stroke(); g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(it.x + 26, it.y + 12, 18, 8); }
      else if (it.kind === "branch") { g.strokeStyle = "#5b3a1e"; g.lineWidth = 16; g.lineCap = "round"; g.beginPath(); g.moveTo(it.x - 20, it.y + 8); g.lineTo(it.x + it.w + 20, it.y + 8); g.stroke(); g.fillStyle = "#2e8b3a"; for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(it.x + 10 + i * 44, it.y + 34, 22, 34, 0, 0, 6.283); g.fill(); } A.text(g, "SLIDE!", it.x + it.w / 2, it.y - 14, 24, "#fff", "center"); }
      else if (it.kind === "junk") { A.text(g, it.e, it.x + 35, it.y + 56, 64, "#fff", "center", null); g.strokeStyle = "#ff3b5c"; g.lineWidth = 5; g.beginPath(); g.arc(it.x + 35, it.y + 35, 44, 0, 6.283); g.stroke(); }
      else if (it.kind === "vit") { const im = this.img("vit" + it.v); if (im) g.drawImage(im, it.x - 5, it.y - 5, 80, 80); }
      else if (it.kind === "power") { const p = POWER[it.p]; g.save(); g.translate(it.x + 42, it.y + 42 + Math.sin(this.t * 5) * 6); g.fillStyle = p.color; g.strokeStyle = p.ring; g.lineWidth = 8; g.beginPath(); g.arc(0, 0, 42, 0, 6.283); g.fill(); g.stroke(); A.text(g, it.p, 0, 14, it.p.length > 1 ? 36 : 44, "#1f2937", "center", "#ffffff"); g.restore(); }
    }
    getResult() { return { score: this.score.score, durationMs: Math.round(this.timer.elapsed * 1000), highestCombo: this.score.bestCombo, metrics: [{ label: "Nutrients", value: String(this.stats.nutrients) }, { label: "Obstacles cleared", value: String(this.stats.obstacles) }, { label: "Power-ups", value: String(this.stats.powers) }, { label: "Junk hit", value: String(this.stats.junkHit) }] }; }
    debugState() { return { score: this.score.score, hp: this.health.hp, y: Math.round(this.y), onGround: this.onGround, sliding: this.slide > 0, speed: Math.round(this.speed), items: this.items.length, nutrients: this.stats.nutrients, fx: this.fx, ended: this.ended, reason: this.endReason }; }
    // test hook: place an item right in front of the dino
    _debugSpawn(kind, extra) { this.items.push(Object.assign({ kind, x: DX + 140, w: 80, h: 80, y: GROUND - 80 }, extra || {})); }
  }
  A.games[P] = Dino;
})();
