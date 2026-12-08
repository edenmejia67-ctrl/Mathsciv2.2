/* Game 6 - Reaction Trap: three trials, random cue timing, false-start detection. Cue time is stamped on the first rendered frame of the cue. */
(function () {
  const A = window.Arcade, { clamp, rand, pick, shuffle } = A;
  const P = "reaction-trap";
  const SCEN = {
    gantry: { title: "F9 LAUNCH", sub: "Five red lights… wait for them to go OUT, then launch!", car: "car_cyan" },
    traffic: { title: "GREEN LIGHT GO", sub: "Stay put on red. Floor it the moment it turns GREEN!", car: "car_magenta" },
    robot: { title: "TARGET LOCK", sub: "The target eye glows red. Fire when it turns GREEN!", car: null },
    drag: { title: "DRAG STRIP", sub: "Staging lights… launch when they all go out. Watch for fake-outs!", car: "car_cyan" }
  };
  const points = ms => Math.round(clamp(1000 * (1 - (ms - 150) / 600), 50, 1000));
  const grade = ms => ms < 200 ? "LIGHTNING!" : ms < 280 ? "GREAT!" : ms < 380 ? "SOLID" : "KEEP TRYING";
  class ReactionTrap extends A.ArcadeGame {
    static get meta() {
      const names = ["car_cyan", "car_magenta", "target_robot", "traffic_signal", "start_gantry", "fx_flame", "fx_smoke", "fx_speed_streak", "fx_success_burst", "fx_false_start_burst", "medal_gold", "star_gold", "stopwatch"]; const im = {}; names.forEach(n => im[n] = `${P}/${n}.png`);
      return { assets: im, audio: {} };    // pack ships SFX source links only -> synth fallbacks
    }
    init() {
      this.trials = shuffle(["gantry", "traffic", "robot", "drag"]).slice(0, 3); if (!this.trials.includes("drag")) this.trials[2] = "drag"; // last trial always carries the fake-out
      this.i = -1; this.total = 0; this.results = []; this.t = 0; this.tr = null; this.carX = 0; this.carV = 0; this.bestMs = null; this.falseStarts = 0; this.stage = "boot"; this.stageT = 0.6; this.timeScale = this.ctx.timeScale || 1;
      this.scene = this.buildScene(); const cy = this.img("car_cyan"), mg = this.img("car_magenta"); this.cars = { cyan: cy, magenta: mg, green: cy && A.tintHue(cy, -80), gold: cy && A.tintHue(cy, -150), purple: cy && A.tintHue(cy, 85), orange: mg && A.tintHue(mg, 75) }; this.rivals = []; this.flashes = [];
    }
    start() { super.start(); this.snd("start", "reveal"); }
    nextTrial() {
      this.i++; if (this.i >= 3) { this.finish("done"); return; }
      const kind = this.trials[this.i]; const decoy = kind === "drag" || this.i === 2;
      this.tr = { kind, lights: 0, cue: false, cueAt: 0, cuePending: false, decoyDone: false, decoyT: 0, decoyAt: decoy ? rand(0.35, 0.8) : -1, state: "intro", t: 0, ms: null, pts: 0, falseStart: false, amber: 0 };
      // randomised anticipation: every duration is drawn fresh, nothing is a fixed timer
      this.tr.lightGaps = Array.from({ length: 5 }, () => rand(0.45, 1.1)); this.tr.hold = rand(0.5, 3.2); this.tr.redFor = rand(1.2, 4.2);
      this.carX = 0; this.carV = 0; this.stage = "intro"; this.stageT = 1.5;
      const pool = shuffle(["green", "gold", "purple", "orange"]); this.rivals = [0, 1, 2].map((lane, k) => ({ lane, car: pool[k], x: 0, v: 0, clock: 0, delay: rand(0.17, 0.36) + k * 0.03, go: false }));
    }
    handleInput({ action, pressed }) {
      if (!pressed || action !== "tap" || this.ended || !this.tr) return; const tr = this.tr; this.snd("click", "click", { vol: 0.4 });
      if (tr.state === "anticipate") { tr.state = "result"; tr.t = 0; tr.falseStart = true; tr.pts = 0; this.falseStarts++; this.results.push({ ms: null, pts: 0, fs: true }); this.vfx.shake(14, 0.3); this.vfx.flash("#ff2d55", 0.3, 0.25); this.snd("glitch", "glitch"); this.snd("wrong", "wrong"); this.stageT = 2.2; }
      else if (tr.state === "cue" && tr.cueAt) {
        const half = clamp(A.netHalfRtt || 0, 0, 400); const ms = Math.max(60, Math.round(performance.now() - tr.cueAt - half));    // network half-RTT removed (estimated by app ping)
        tr.state = "result"; tr.t = 0; tr.ms = ms; tr.pts = points(ms); this.total += tr.pts; this.bestMs = this.bestMs == null ? ms : Math.min(this.bestMs, ms); this.results.push({ ms, pts: tr.pts, fs: false }); this.carV = 1; this.snd("victory", "correct"); this.vfx.flash("#35e0a1", 0.2, 0.25); this.stageT = 2.2;
      }
    }
    update(dt) {
      if (this.ended) return; this.t += dt; const tr = this.tr; this.stageT -= dt;
      if (this.stage === "boot") { if (this.stageT <= 0) this.nextTrial(); return; }
      if (!tr) return; tr.t += dt;
      if (tr.state === "cue" || tr.state === "result") for (const r of this.rivals) { r.clock += dt; if (!r.go && r.clock >= r.delay + (tr.falseStart ? 0.9 : 0)) r.go = true; if (r.go) { r.v += 1500 * dt; r.x += r.v * dt; } }
      if (tr.state === "intro") { if (this.stageT <= 0) { tr.state = "anticipate"; tr.t = 0; this.snd("engine", "engine", { vol: 0.5 }); } }
      else if (tr.state === "anticipate") {
        if (tr.kind === "gantry" || tr.kind === "drag") {
          let acc = 0, lit = 0; for (let k = 0; k < 5; k++) { acc += tr.lightGaps[k]; if (tr.t >= acc) lit = k + 1; } if (lit > tr.lights) { tr.lights = lit; this.snd("tick", "tick", { vol: 0.6 }); }
          const allOn = tr.lightGaps.reduce((a, b) => a + b, 0); if (tr.decoyAt >= 0 && tr.lights === 5 && !tr.decoyDone && tr.t - allOn > tr.decoyAt * Math.min(1, tr.hold)) { tr.decoyDone = true; tr.amber = 0.14; }
          if (tr.lights === 5 && tr.t >= allOn + tr.hold + (tr.decoyDone ? 0.5 : 0)) this.fireCue();
        } else {
          if (tr.decoyAt >= 0 && !tr.decoyDone && tr.t > tr.redFor * 0.55) { tr.decoyDone = true; tr.amber = 0.18; }
          if (tr.t >= tr.redFor) this.fireCue();
        }
        if (tr.amber > 0) tr.amber -= dt;
      } else if (tr.state === "cue") { tr.cueT = (tr.cueT || 0) + dt; if (tr.cueT > 6) { tr.state = "result"; tr.t = 0; tr.ms = null; tr.pts = 0; this.results.push({ ms: null, pts: 0, fs: false, slow: true }); this.stageT = 2; } }
      else if (tr.state === "result") { if (this.carV) { this.carX += (500 + this.carV * 900) * dt; this.carV += dt * 1.5; } if (this.stageT <= 0) { this.carV = 0; this.nextTrial(); } }
    }
    fireCue() { const tr = this.tr; tr.state = "cue"; tr.cue = true; tr.cuePending = true; tr.cueT = 0; this.snd("go", "go"); }
    finish(r) { if (this.ended) return; this.end(r); this.stage = "done"; this.snd(this.total > 1500 ? "victory" : "gameover", this.total > 1500 ? "victory" : "gameover"); }
    buildScene() {
      const c = document.createElement("canvas"); c.width = 1600; c.height = 900; const g = c.getContext("2d"); let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const sky = g.createLinearGradient(0, 0, 0, 640); sky.addColorStop(0, "#050a24"); sky.addColorStop(0.55, "#1a1352"); sky.addColorStop(1, "#4a1d6b"); g.fillStyle = sky; g.fillRect(0, 0, 1600, 900);
      g.fillStyle = "#fff"; for (let i = 0; i < 140; i++) { g.globalAlpha = 0.25 + R() * 0.6; g.fillRect(R() * 1600, R() * 380, 1 + R() * 2, 1 + R() * 2); } g.globalAlpha = 1;
      const moon = g.createRadialGradient(1400, 120, 10, 1400, 120, 160); moon.addColorStop(0, "rgba(255,246,214,.95)"); moon.addColorStop(0.2, "rgba(255,246,214,.55)"); moon.addColorStop(1, "rgba(255,246,214,0)"); g.fillStyle = moon; g.fillRect(1200, 0, 400, 320); g.fillStyle = "#fff6d6"; g.beginPath(); g.arc(1400, 120, 38, 0, 6.283); g.fill();
      for (const [col, base, hmin, hmax, win] of [["#171a52", 560, 60, 220, "#7dd3fc"], ["#0d1038", 600, 80, 300, "#ffd65a"]]) { let x = -20; while (x < 1620) { const w = 50 + R() * 90, h = hmin + R() * (hmax - hmin); g.fillStyle = col; g.fillRect(x, base - h, w, h); for (let wy = base - h + 12; wy < base - 8; wy += 18) for (let wx = x + 8; wx < x + w - 10; wx += 16) if (R() < 0.35) { g.fillStyle = win; g.globalAlpha = 0.5 + R() * 0.4; g.fillRect(wx, wy, 6, 8); g.globalAlpha = 1; } x += w + 4; } }
      // grandstands with crowd
      for (const [x0, dir] of [[0, 1], [1600, -1]]) { g.fillStyle = "#14123a"; g.beginPath(); g.moveTo(x0, 430); g.lineTo(x0 + dir * 400, 560); g.lineTo(x0 + dir * 400, 640); g.lineTo(x0, 640); g.closePath(); g.fill(); for (let i = 0; i < 260; i++) { const t = R(), x = x0 + dir * (20 + R() * 360), y = 450 + (x0 === 0 ? x : 1600 - x) * 0.3 + R() * 90; g.fillStyle = ["#ff6b9a", "#35e0a1", "#ffd65a", "#7dd3fc", "#fff"][Math.floor(R() * 5)]; g.globalAlpha = 0.8; g.beginPath(); g.arc(x, Math.min(y, 630), 4 + t * 2, 0, 6.283); g.fill(); } g.globalAlpha = 1; }
      // floodlight towers
      for (const x of [230, 1370]) { g.fillStyle = "#222a55"; g.fillRect(x - 5, 330, 10, 270); g.fillStyle = "#e8f2ff"; for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) g.fillRect(x - 34 + i * 24, 300 + j * 18, 20, 14); const lg = g.createRadialGradient(x, 320, 10, x, 320, 220); lg.addColorStop(0, "rgba(220,235,255,.55)"); lg.addColorStop(1, "rgba(220,235,255,0)"); g.fillStyle = lg; g.fillRect(x - 220, 100, 440, 440); }
      // barrier with sponsor panels
      g.fillStyle = "#0a0d28"; g.fillRect(0, 585, 1600, 36); const names = ["NEUROCADE", "MATH", "SCIENCE", "REACT!", "NEUROCADE", "FAST", "CHEMISTRY", "GO!"]; for (let i = 0; i < 8; i++) { g.fillStyle = ["#35e0a1", "#21d4fd", "#ffd65a", "#ff6b9a"][i % 4]; g.globalAlpha = 0.9; g.fillRect(i * 200 + 8, 590, 184, 26); g.globalAlpha = 1; A.text(g, names[i], i * 200 + 100, 611, 18, "#05081c", "center", null); }
      // track
      const tr = g.createLinearGradient(0, 621, 0, 900); tr.addColorStop(0, "#232a55"); tr.addColorStop(1, "#0b0f26"); g.fillStyle = tr; g.fillRect(0, 621, 1600, 279);
      for (let x = 0; x < 1600; x += 40) { g.fillStyle = (x / 40) % 2 ? "#e63946" : "#f1f5f9"; g.fillRect(x, 621, 40, 10); }
      g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 3; g.setLineDash([46, 34]); for (const y of [650, 715, 800]) { g.beginPath(); g.moveTo(0, y); g.lineTo(1600, y); g.stroke(); } g.setLineDash([]);
      for (let y = 625; y < 895; y += 22) { g.fillStyle = (Math.floor(y / 22) % 2) ? "#fff" : "#111"; g.fillRect(560, y, 22, 22); g.fillStyle = (Math.floor(y / 22) % 2) ? "#111" : "#fff"; g.fillRect(582, y, 22, 22); }   // start line
      return c;
    }
    render(g) {
      const W = this.W, H = this.H; g.drawImage(this.scene, 0, 0);
      if (Math.random() < 0.35) this.flashes.push({ x: Math.random() < 0.5 ? 20 + Math.random() * 340 : 1240 + Math.random() * 340, y: 470 + Math.random() * 140, t: 0 }); this.flashes = this.flashes.filter(f => (f.t += 0.016) < 0.12); g.fillStyle = "#fff"; for (const f of this.flashes) { g.globalAlpha = 1 - f.t / 0.12; g.beginPath(); g.arc(f.x, f.y, 6, 0, 6.283); g.fill(); } g.globalAlpha = 1;
      const tr = this.tr;
      A.text(g, `TRIAL ${Math.min(3, Math.max(1, this.i + 1))} / 3`, 40, 70, 34, "#9fb3d9", "left"); A.pill(g, W - 330, 24, 300, 70); A.text(g, "SCORE", W - 310, 52, 18, "#9fb3d9", "left", null, 700); A.text(g, String(this.total), W - 50, 78, 40, "#ffd65a", "right");
      if (!tr) { A.text(g, "GET READY…", W / 2, 420, 70); return; }
      const sc = SCEN[tr.kind]; A.text(g, sc.title, W / 2, 120, 54, "#35e0a1"); A.text(g, sc.sub, W / 2, 168, 26, "#cbd5e1", "center", null, 700);
      const gantry = tr.kind === "gantry" || tr.kind === "drag", OX = gantry ? 640 : 520, SX = gantry ? 1330 : 1180, SY = 400;
      const green = tr.state === "cue" || (tr.state === "result" && !tr.falseStart && tr.ms != null);
      if (gantry) {
        const im = this.img("start_gantry"), s = 1.3, gw = 573 * s, gh = 248 * s, gx = OX - gw / 2, gy = 215; if (im) g.drawImage(im, gx, gy, gw, gh);
        for (let k = 0; k < 5; k++) { const cx = gx + [126, 207, 287, 368, 449][k] * s, cy = gy + 78 * s, rr = 25 * s; g.fillStyle = "#0b0f1c"; g.beginPath(); g.arc(cx, cy, rr + 2, 0, 6.283); g.fill();
          const on = tr.state === "anticipate" && k < tr.lights; let col = on ? "#ff2a2a" : "#1a2036"; if (tr.amber > 0 && tr.state === "anticipate" && tr.lights === 5) col = "#ffb020"; g.fillStyle = col; g.beginPath(); g.arc(cx, cy, rr - 4, 0, 6.283); g.fill(); if (on || (tr.amber > 0 && tr.lights === 5)) { g.shadowColor = col; g.shadowBlur = 30; g.fill(); g.shadowBlur = 0; }
          if (tr.state === "cue") { g.fillStyle = "#35e0a1"; g.globalAlpha = 0.15 + 0.1 * Math.sin(this.t * 20); g.beginPath(); g.arc(cx, cy, rr - 4, 0, 6.283); g.fill(); g.globalAlpha = 1; } }
      } else if (tr.kind === "traffic") {
        const im = this.img("traffic_signal"), s = 1.45, gw = 137 * s, gh = 292 * s, gx = OX - gw / 2, gy = 190; if (im) g.drawImage(im, gx, gy, gw, gh);
        [[67, 61, "#ff2a2a"], [65, 146, "#ffb020"], [65, 232, "#2ee66f"]].forEach(([lx, ly, c], k) => { const cx = gx + lx * s, cy = gy + ly * s; g.fillStyle = "#0b0f1c"; g.beginPath(); g.arc(cx, cy, 30 * s, 0, 6.283); g.fill();
          const on = (k === 0 && (tr.state === "anticipate" || tr.state === "intro") && !(tr.amber > 0)) || (k === 1 && tr.amber > 0 && tr.state === "anticipate") || (k === 2 && green); g.fillStyle = on ? c : "#171c30"; g.beginPath(); g.arc(cx, cy, 26 * s, 0, 6.283); g.fill(); if (on) { g.shadowColor = c; g.shadowBlur = 36; g.fill(); g.shadowBlur = 0; } });
      } else if (tr.kind === "robot") {
        const im = this.img("target_robot"), s = 1.45, gw = 323 * s, gh = 285 * s, gx = OX - gw / 2, gy = 200; if (im) g.drawImage(im, gx, gy, gw, gh);
        const cx = gx + 162 * s, cy = gy + 122 * s; g.fillStyle = "#0b0f1c"; g.beginPath(); g.arc(cx, cy, 28 * s, 0, 6.283); g.fill(); const c = green ? "#35e0a1" : tr.amber > 0 ? "#ffb020" : "#ff2a2a"; g.fillStyle = c; g.shadowColor = c; g.shadowBlur = 40; g.beginPath(); g.arc(cx, cy, 22 * s, 0, 6.283); g.fill(); g.shadowBlur = 0;
      }
      // cars: 4 lanes (top two are smaller = further away). Player is lane 2; rivals race on their own random reaction.
      const LANES = [{ y: 668, s: 0.38 }, { y: 738, s: 0.5 }, { y: 820, s: 0.62 }, { y: 898, s: 0.78 }], BASE = [560, 400, 240, 90], pCar = this.cars[SCEN[tr.kind].car === "car_magenta" ? "magenta" : "cyan"], shake = tr.state === "anticipate" ? Math.sin(this.t * 70) * 1.4 : 0;
      const draw = (img, lane, x, extra) => { if (!img) return; const L = LANES[lane], w = img.width * L.s, h = img.height * L.s; g.fillStyle = "rgba(0,0,0,.4)"; g.beginPath(); g.ellipse(x + w / 2, L.y + 3, w * 0.48, 7 * L.s + 3, 0, 0, 6.283); g.fill(); g.drawImage(img, x, L.y - h + shake * (lane + 1) * 0.4, w, h); if (extra) extra(x, L, w, h); };
      for (const r of this.rivals) draw(this.cars[r.car], r.lane, BASE[r.lane] + r.x * (1 + 0.1 * r.lane), null);        // staggered starting grid; rivals launch on their own random reaction
      draw(pCar, 3, BASE[3] + this.carX, (x, L, w, h) => { if (this.carV) { const fi = this.img("fx_flame"); if (fi) g.drawImage(fi, x - 170, L.y - h * 0.4, 190, 110); const st = this.img("fx_speed_streak"); if (st) g.drawImage(st, x - 420, L.y - h * 0.25, 420, 80); } });
      if (tr.state === "cue") A.text(g, "GO!", SX, SY, 150, "#35e0a1");
      if (tr.state === "anticipate") A.text(g, "WAIT…", SX, SY, 90, "#ff6b6b");
      if (tr.state === "intro") A.text(g, "GET READY", SX, SY, 80, "#ffd65a");
      if (tr.state === "result") {
        if (tr.falseStart) { const fx = this.img("fx_false_start_burst"); if (fx) g.drawImage(fx, SX - 180, SY - 200, 360, 360); A.text(g, "FALSE START!", SX, SY - 20, 76, "#ff3b5c"); A.text(g, "0 pts", SX, SY + 60, 44, "#fff"); }
        else if (tr.ms == null) A.text(g, "TOO SLOW!", SX, SY, 90, "#ffd65a");
        else { const fx = this.img("fx_success_burst"); if (fx) g.drawImage(fx, SX - 200, SY - 240, 400, 400); A.text(g, tr.ms + " ms", SX, SY - 20, 104, "#35e0a1"); A.text(g, `${grade(tr.ms)}  +${tr.pts}`, SX, SY + 60, 42, "#ffd65a"); }
      }
      this.results.forEach((r, i) => { const x = 40 + i * 190; A.pill(g, x, 96, 175, 54, "rgba(10,14,40,.85)", r.fs ? "#ff3b5c" : "#35e0a1"); A.text(g, r.fs ? "FALSE" : r.ms == null ? "SLOW" : r.ms + "ms", x + 88, 134, 26, r.fs ? "#ff6b6b" : "#fff"); });
    }
    getResult() { const v = this.results.filter(r => r.ms != null); const avg = v.length ? Math.round(v.reduce((a, r) => a + r.ms, 0) / v.length) : 0; return { score: this.total, durationMs: Math.round((performance.now() - this.startedAt)), highestCombo: 0, metrics: [{ label: "Best reaction", value: this.bestMs != null ? this.bestMs + " ms" : "–" }, { label: "Average", value: v.length ? avg + " ms" : "–" }, { label: "False starts", value: String(this.falseStarts) }] }; }
    debugState() { const tr = this.tr; return { trial: this.i, kind: tr && tr.kind, state: tr && tr.state, lights: tr && tr.lights, results: this.results, total: this.total, ended: this.ended }; }
  }
  // cue timestamp is taken on the first frame the cue is actually drawn
  const origRender = ReactionTrap.prototype.render;
  ReactionTrap.prototype.render = function (g) { origRender.call(this, g); const tr = this.tr; if (tr && tr.cuePending) { tr.cuePending = false; tr.cueAt = performance.now(); } };
  A.games[P] = ReactionTrap;
})();
