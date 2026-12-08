/* Game 3 - Element Shooter: Cosmic Chemistry. Phone: left / right / shoot (held). */
(function () {
  const A = window.Arcade, { clamp, rand, randInt, pick, shuffle } = A;
  const P = "element-shooter";
  // [symbol, name, atomic number, class]
  const EL = [["H", "Hydrogen", 1, "nonmetal"], ["He", "Helium", 2, "noble"], ["Li", "Lithium", 3, "alkali"], ["Be", "Beryllium", 4, "alkaline"], ["B", "Boron", 5, "metalloid"], ["C", "Carbon", 6, "nonmetal"],
    ["N", "Nitrogen", 7, "nonmetal"], ["O", "Oxygen", 8, "nonmetal"], ["F", "Fluorine", 9, "halogen"], ["Ne", "Neon", 10, "noble"], ["Na", "Sodium", 11, "alkali"], ["Mg", "Magnesium", 12, "alkaline"],
    ["Al", "Aluminium", 13, "post"], ["Si", "Silicon", 14, "metalloid"], ["P", "Phosphorus", 15, "nonmetal"], ["S", "Sulfur", 16, "nonmetal"], ["Cl", "Chlorine", 17, "halogen"], ["Ar", "Argon", 18, "noble"],
    ["K", "Potassium", 19, "alkali"], ["Ca", "Calcium", 20, "alkaline"], ["Fe", "Iron", 26, "transition"], ["Cu", "Copper", 29, "transition"], ["Zn", "Zinc", 30, "transition"], ["Ag", "Silver", 47, "transition"], ["Au", "Gold", 79, "transition"]]
    .map(([sym, name, z, cls]) => ({ sym, name, z, cls, metal: ["alkali", "alkaline", "post", "transition"].includes(cls) }));
  const CLASS_NAME = { noble: "NOBLE GAS", alkali: "ALKALI METAL", halogen: "HALOGEN", alkaline: "ALKALINE EARTH METAL", metalloid: "METALLOID" };
  const PU = ["proton_burst", "electron_shield", "neutron_field", "atomic_overload"];

  function makePrompt(level) {
    const kind = pick([1, 2, 3, 4, 5].filter(k => k <= level).concat([level, level]));
    const n = level === 1 ? 3 : 4; const others = (pred, c) => shuffle(EL.filter(e => pred(e) && e !== c));
    if (kind === 1) { const c = pick(EL); const o = others(() => true, c).slice(0, n - 1); return { text: `SHOOT THE SYMBOL FOR ${c.name.toUpperCase()}`, correct: c.sym, labels: shuffle([c.sym, ...o.map(e => e.sym)]) }; }
    if (kind === 2) { const c = pick(EL.filter(e => e.z <= 30)); const o = others(e => e.z !== c.z, c).slice(0, n - 1); return { text: `WHICH ELEMENT HAS ATOMIC NUMBER ${c.z}?`, correct: c.sym, labels: shuffle([c.sym, ...o.map(e => e.sym)]) }; }
    if (kind === 3) { const c = pick(EL); const o = others(() => true, c).slice(0, n - 1); return { text: `SHOOT THE NAME FOR SYMBOL "${c.sym}"`, correct: c.name, labels: shuffle([c.name, ...o.map(e => e.name)]), small: true }; }
    if (kind === 4) { const cls = pick(Object.keys(CLASS_NAME)); const c = pick(EL.filter(e => e.cls === cls)); const o = others(e => e.cls !== cls, c).slice(0, n - 1); return { text: `SHOOT THE ${CLASS_NAME[cls]}`, correct: c.sym, labels: shuffle([c.sym, ...o.map(e => e.sym)]) }; }
    const wantMetal = Math.random() < 0.5; const c = pick(EL.filter(e => e.metal === wantMetal)); const o = others(e => e.metal !== wantMetal, c).slice(0, n - 1);
    return { text: wantMetal ? "SHOOT THE METAL" : "SHOOT THE NON-METAL (NOT A METAL)", correct: c.sym, labels: shuffle([c.sym, ...o.map(e => e.sym)]) };
  }
  A.ElementData = EL;   // exposed for tests

  class ElementShooter extends A.ArcadeGame {
    static get meta() {
      const im = { bg: `${P}/bg.png`, thrust: `${P}/player_thrust.png`, comet0: `${P}/element_comet_blue_blank_label.png`, comet1: `${P}/element_comet_gold_blank_label.png`, comet2: `${P}/element_comet_red_blank_label.png`,
        drone0: `${P}/enemy_drone_red.png`, drone1: `${P}/enemy_drone_violet.png`, drone2: `${P}/enemy_drone_teal.png`, laser: `${P}/player_laser_blue.png`, heart_full: `${P}/heart_full.png`, heart_empty: `${P}/heart_empty.png`,
        vfx_correct: `${P}/vfx_correct_hit_8f.png`, vfx_wrong: `${P}/vfx_wrong_hit_8f.png`, vfx_damage: `${P}/vfx_ship_damage_6f.png`, vfx_shield: `${P}/vfx_electron_shield_8f.png`, vfx_neutron: `${P}/vfx_neutron_field_8f.png`,
        vfx_atomic: `${P}/vfx_atomic_overload_6f.png`, vfx_proton: `${P}/vfx_proton_burst_6f.png`, vfx_boss: `${P}/vfx_boss_warning_4f.png` };
      PU.forEach(p => im["pu_" + p] = `${P}/powerup_${p}.png`);
      return { assets: im, audio: {} };   // pack ships no audio files (only source links) -> synth fallbacks are used
    }
    init() {
      const D = 60 * (this.ctx.timeScale || 1); this.health = new A.HealthManager(3, 900); this.score = new A.ScoreManager(); this.timer = new A.TimerManager(D); this.diff = new A.Difficulty(D, 5);
      this.px = 800; this.held = { left: false, right: false, shoot: false }; this.cool = 0; this.shots = []; this.comets = []; this.drones = []; this.caps = []; this.prompt = null; this.round = null; this.roundDelay = 0.6;
      this.pw = { proton: 0, neutron: 0 }; this.streak = 0; this.t = 0; this.droneT = 5; this.stats = { fired: 0, drones: 0 }; this.stars = Array.from({ length: 70 }, () => ({ x: rand(0, 1600), y: rand(0, 900), s: rand(20, 90), r: rand(1, 2.6) }));
      this.warned = false;
    }
    start() { super.start(); this.timer.start(); this.snd("start", "reveal"); }
    handleInput({ action, pressed }) { if (action in this.held) this.held[action] = !!pressed; }
    spawnRound() {
      const lvl = this.diff.level(this.timer.elapsed); this.prompt = makePrompt(lvl); const n = this.prompt.labels.length; const slot = 1400 / n; const speed = this.diff.ramp(this.timer.elapsed, 80, 175);
      this.comets = this.prompt.labels.map((l, i) => ({ label: l, x: 100 + slot * i + slot / 2 + rand(-slot * 0.18, slot * 0.18), y: -80 - rand(0, 220), vy: speed * rand(0.9, 1.1), spr: randInt(0, 2), correct: l === this.prompt.correct, small: this.prompt.small, rot: rand(0, 6) }));
      this.round = { over: false };
      if (lvl === 5 && !this.warned) { this.warned = true; this.vfx.sheet(this.img("vfx_boss"), { fw: 96, x: 800, y: 300, w: 300, h: 300, fps: 6, loop: true, life: 1.5 }); this.vfx.text("FINAL WAVE!", 800, 420, "#ff6b6b", 64); this.snd("buzz", "buzz"); }
    }
    fire() {
      const xs = this.pw.proton > 0 ? [-34, 0, 34] : [0]; for (const dx of xs) this.shots.push({ x: this.px + dx, y: 735 });
      this.cool = this.pw.proton > 0 ? 0.2 : 0.26; this.stats.fired++; this.snd("shoot", "shoot", { vol: 0.5 });
    }
    hitComet(c, shot) {
      c.dead = true; const slow = this.pw.neutron > 0;
      if (c.correct) { const pts = this.score.hit(150); this.vfx.sheet(this.img("vfx_correct"), { fw: 96, x: c.x, y: c.y, w: 240, h: 240, fps: 18 }); this.vfx.text("+" + pts, c.x, c.y - 60, "#35e0a1", 52); this.snd("correct", "correct"); this.streak++; if (this.score.combo > 0 && this.score.combo % 3 === 0) this.snd("combo", "combo");
        if (this.streak % 3 === 0) this.caps.push({ x: rand(200, 1400), y: -60, kind: pick(PU) }); this.round.over = true; for (const o of this.comets) if (o !== c) o.dead2 = true; }
      else { this.score.miss(0); this.streak = 0; this.vfx.sheet(this.img("vfx_wrong"), { fw: 96, x: c.x, y: c.y, w: 240, h: 240, fps: 18 }); this.snd("wrong", "wrong"); if (this.health.damage(1)) { this.vfx.shake(12, 0.3); this.vfx.flash("#ff2d55", 0.22, 0.2); this.vfx.text("WRONG ELEMENT!", c.x, c.y - 70, "#ff6b6b", 40); } }
    }
    usePower(kind, x, y) {
      this.snd("powerup", "powerup"); this.vfx.text(kind.replace("_", " ").toUpperCase(), x, y - 40, "#7dd3fc", 36);
      if (kind === "proton_burst") { this.pw.proton = 8; this.vfx.sheet(this.img("vfx_proton"), { fw: 96, x: this.px, y: 730, w: 260, h: 260, fps: 14 }); }
      if (kind === "electron_shield") { this.health.shield = 1; }
      if (kind === "neutron_field") { this.pw.neutron = 8; this.vfx.sheet(this.img("vfx_neutron"), { fw: 96, x: 800, y: 450, w: 700, h: 700, fps: 10, alpha: 0.5 }); }
      if (kind === "atomic_overload") { this.vfx.sheet(this.img("vfx_atomic"), { fw: 96, x: 800, y: 450, w: 900, h: 900, fps: 10 }); this.vfx.flash("#fff", 0.5, 0.3); this.snd("explode", "explode"); let n = 0; for (const c of this.comets) if (!c.correct && !c.dead) { c.dead = true; n++; this.vfx.burst(c.x, c.y, "#7dd3fc", 12); } for (const d of this.drones) d.dead = true; this.score.bonus(100); }
    }
    update(dt) {
      if (this.ended) return; this.t += dt; this.health.update(dt); this.timer.update(dt); this.cool -= dt; if (this.pw.proton > 0) this.pw.proton -= dt; if (this.pw.neutron > 0) this.pw.neutron -= dt;
      this.px = clamp(this.px + ((this.held.right ? 1 : 0) - (this.held.left ? 1 : 0)) * 760 * dt, 80, 1520);
      if (this.held.shoot && this.cool <= 0) this.fire();
      for (const s of this.stars) { s.y += s.s * dt; if (s.y > 900) { s.y = -4; s.x = rand(0, 1600); } }
      if (!this.round) { this.roundDelay -= dt; if (this.roundDelay <= 0) this.spawnRound(); }
      const slow = this.pw.neutron > 0 ? 0.45 : 1;
      for (const s of this.shots) s.y -= 1150 * dt; this.shots = this.shots.filter(s => s.y > -80 && !s.dead);
      for (const c of this.comets) { c.y += c.vy * slow * dt; c.rot += dt * 0.6; if (c.dead2 && !c.dead) { c.dead = true; this.vfx.burst(c.x, c.y, "#9fb3d9", 8); } }
      for (const s of this.shots) { for (const c of this.comets) if (!c.dead && Math.abs(s.x - c.x) < 62 && Math.abs(s.y - c.y) < 70) { s.dead = true; this.hitComet(c, s); break; }
        for (const d of this.drones) if (!d.dead && Math.abs(s.x - d.x) < 60 && Math.abs(s.y - d.y) < 60) { s.dead = true; d.dead = true; this.stats.drones++; this.score.bonus(30); this.vfx.burst(d.x, d.y, "#ff9f43", 14); this.snd("explode", "explode", { vol: 0.5 }); }
        for (const p of this.caps) if (!p.dead && Math.abs(s.x - p.x) < 55 && Math.abs(s.y - p.y) < 55) { s.dead = true; p.dead = true; this.usePower(p.kind, p.x, p.y); } }
      if (this.round && !this.round.over) {
        const lostCorrect = this.comets.find(c => c.correct && !c.dead && c.y > 840);
        if (lostCorrect) { lostCorrect.dead = true; this.score.miss(25); this.streak = 0; this.vfx.text("MISSED!", lostCorrect.x, 780, "#ffd65a", 44); this.snd("buzz", "buzz", { vol: 0.5 }); this.round.over = true; for (const o of this.comets) o.dead2 = true; }
      }
      this.comets = this.comets.filter(c => !(c.dead && !c.fx) || false).filter(c => c.y < 960 || c.dead === false);
      if (this.round && this.round.over && this.comets.every(c => c.dead || c.y > 940)) { this.comets = []; this.round = null; this.roundDelay = 0.45; }
      if (this.round && !this.round.over && this.comets.length && this.comets.every(c => c.dead)) { this.comets = []; this.round = null; this.roundDelay = 0.45; }
      // drones from level 3
      const lvl = this.diff.level(this.timer.elapsed);
      if (lvl >= 3) { this.droneT -= dt; if (this.droneT <= 0) { this.droneT = this.diff.ramp(this.timer.elapsed, 6, 3.5); this.drones.push({ x: rand(150, 1450), y: -60, ph: rand(0, 6), spr: randInt(0, 2), dead: false }); } }
      for (const d of this.drones) { d.y += 210 * slow * dt; d.x += Math.sin(this.t * 2 + d.ph) * 140 * dt; if (!d.dead && Math.abs(d.x - this.px) < 75 && Math.abs(d.y - 770) < 70) { d.dead = true; if (this.health.damage(1)) { this.vfx.sheet(this.img("vfx_damage"), { fw: 96, x: this.px, y: 770, w: 240, h: 240, fps: 14 }); this.vfx.shake(14, 0.3); this.vfx.flash("#ff2d55", 0.25, 0.2); this.snd("hit", "hit"); } } }
      this.drones = this.drones.filter(d => !d.dead && d.y < 980);
      for (const p of this.caps) { p.y += 130 * dt; if (!p.dead && Math.abs(p.x - this.px) < 85 && Math.abs(p.y - 770) < 70) { p.dead = true; this.usePower(p.kind, p.x, p.y); } } this.caps = this.caps.filter(p => !p.dead && p.y < 980);
      if (this.health.dead) this.finish("hearts"); else if (this.timer.expired) this.finish("time");
    }
    finish(r) { if (this.ended) return; this.end(r); this.snd("over", "gameover"); this.vfx.sheet(this.img("vfx_damage"), { fw: 96, x: this.px, y: 770, w: 360, h: 360, fps: 10 }); this.vfx.flash("#000", 0.4, 0.5); }
    render(g) {
      const bg = this.img("bg"); if (bg) g.drawImage(bg, 0, 0, this.W, this.H); else { g.fillStyle = "#050818"; g.fillRect(0, 0, this.W, this.H); }
      g.fillStyle = "#cfe8ff"; for (const s of this.stars) { g.globalAlpha = 0.35 + s.r / 5; g.fillRect(s.x, s.y, s.r, s.r); } g.globalAlpha = 1;
      // prompt panel
      A.rrect(g, 330, 26, 940, 104, 22); g.fillStyle = "rgba(5,12,40,.86)"; g.fill(); g.lineWidth = 4; g.strokeStyle = "#7dd3fc"; g.stroke();
      const t = this.prompt ? this.prompt.text : "GET READY…"; let ps = A.fit(g, t, 860, 46);
      if (ps >= 34 || t.indexOf(" ") < 0) A.text(g, t, 800, 96, ps, "#ffffff", "center", null);
      else { const w = t.split(" "); let acc = 0, cut = 0; for (let i = 0; i < w.length; i++) { acc += w[i].length + 1; if (acc >= t.length / 2) { cut = i; break; } } const l1 = w.slice(0, cut + 1).join(" "), l2 = w.slice(cut + 1).join(" "); ps = Math.min(A.fit(g, l1, 860, 40), A.fit(g, l2, 860, 40)); A.text(g, l1, 800, 78, ps, "#ffffff", "center", null); A.text(g, l2, 800, 78 + ps + 4, ps, "#ffffff", "center", null); }
      for (const c of this.comets) { if (c.dead) continue; const im = this.img("comet" + c.spr); g.save(); g.translate(c.x, c.y); if (im) g.drawImage(im, -90, -90, 180, 180); else { g.fillStyle = "#38bdf8"; g.beginPath(); g.arc(0, 0, 70, 0, 6.283); g.fill(); } A.text(g, c.label, 0, c.small ? 8 : 16, c.small ? (c.label.length > 8 ? 24 : 30) : (c.label.length > 1 ? 46 : 56), "#fff", "center", "#071029"); g.restore(); }
      for (const d of this.drones) { const im = this.img("drone" + d.spr); if (im) g.drawImage(im, d.x - 70, d.y - 70, 140, 140); }
      for (const p of this.caps) { const im = this.img("pu_" + p.kind); g.save(); g.translate(p.x, p.y); g.rotate(Math.sin(this.t * 4) * 0.15); if (im) g.drawImage(im, -48, -48, 96, 96); g.restore(); }
      for (const s of this.shots) { const im = this.img("laser"); if (im) g.drawImage(im, s.x - 15, s.y - 36, 30, 70); else { g.fillStyle = "#7dd3fc"; g.fillRect(s.x - 4, s.y - 30, 8, 60); } }
      const ship = this.img("thrust"); const blink = this.health.invuln > 0 && Math.floor(performance.now() / 80) % 2;
      if (ship && !blink) g.drawImage(ship, (Math.floor(this.t * 12) % 4) * 128, 0, 128, 128, this.px - 80, 690, 160, 160);
      if (this.health.shield > 0) { const sh = this.img("vfx_shield"); if (sh) g.drawImage(sh, (Math.floor(this.t * 12) % 8) * 96, 0, 96, 96, this.px - 110, 665, 220, 220); }
      if (this.pw.proton > 0) A.text(g, `PROTON BURST ${Math.ceil(this.pw.proton)}s`, 40, 160, 22, "#7dd3fc", "left"); if (this.pw.neutron > 0) A.text(g, `NEUTRON FIELD ${Math.ceil(this.pw.neutron)}s`, 40, 190, 22, "#a78bfa", "left");
      this.health.render(g, this.img("heart_full"), this.img("heart_empty"), 40, 28, 64, 8); A.hud(g, this.W, { score: this.score.score, time: this.timer.left, mult: this.score.multiplier, combo: this.score.combo });
    }
    getResult() { return { score: this.score.score, durationMs: Math.round(this.timer.elapsed * 1000), highestCombo: this.score.bestCombo, metrics: [{ label: "Correct hits", value: String(this.score.correct) }, { label: "Shots fired", value: String(this.stats.fired) }, { label: "Drones downed", value: String(this.stats.drones) }, { label: "Best combo", value: String(this.score.bestCombo) }] }; }
    debugState() { return { score: this.score.score, hp: this.health.hp, combo: this.score.combo, px: Math.round(this.px), prompt: this.prompt && this.prompt.text, correct: this.prompt && this.prompt.correct, comets: this.comets.map(c => ({ label: c.label, x: Math.round(c.x), y: Math.round(c.y), correct: c.correct, dead: !!c.dead })), shots: this.shots.length, ended: this.ended, reason: this.endReason }; }
  }
  A.games[P] = ElementShooter;
})();
