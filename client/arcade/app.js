/* NEUROCADE host (laptop). Screens 1-7 driven by the server's session state; the laptop renders, the phone is only a controller. */
(function () {
  const A = window.Arcade, NC = window.NC, EV = NC.EV, GM = A.GameManager;
  const $ = id => document.getElementById(id);
  const socket = io({ reconnectionDelay: 400, reconnectionDelayMax: 3000 });
  const KEY_ART = { "number-catcher": "number-catcher/pencil_idle_01.png", "math-whack": "math-whack/mole_golden.png", "element-shooter": "element-shooter/element_comet_blue_blank_label.png", "dino-discovery": "dino-discovery/dino_00.png", "dont-press-it": "dont-press-it/button_green_glow.png", "reaction-trap": "reaction-trap/car_cyan.png" };
  const CTRL_CHIPS = { lr: ["◀ LEFT", "RIGHT ▶"], holes: ["TAP THE HOLE"], lrs: ["◀ LEFT", "RIGHT ▶", "🔥 SHOOT"], js: ["⬆ JUMP", "⬇ SLIDE"], colors: ["COLOUR BUTTONS"], tap: ["BIG TAP BUTTON"] };
  const MSGS = ["Think you can beat that?", "Almost had it. Give it another shot!", "Your next run could make the leaderboard.", "The arcade isn't finished with you yet.", "Pass the phone — can your friend top that?"];
  const S = { powered: false, cfg: { timeScale: 1, testHooks: false }, sessionId: null, hostToken: null, state: "IDLE", pub: null, result: null, board: null, introKey: null, countKey: null, startKey: null, overKey: null,
    submitting: false, loading: null, loaded: null, tabTimer: 0, introTimer: 0, rtts: [], tabIdx: 0, kicked: false };
  window.__nc = { S };

  // ---------- screens ----------
  const SCREENS = ["s-qr", "s-dice", "s-intro", "s-play", "s-over", "s-board", "s-reset"];
  const BG = { "s-qr": ["arcade-lobby.jpg", .5, .84], "s-dice": ["arcade-background.jpg", .4, .8], "s-over": ["leaderboard_stage.png", .72, .72], "s-board": ["leaderboard_stage.png", .7, .7] };
  function show(id) {
    for (const s of SCREENS) $(s).classList.toggle("on", s === id); S.screen = id; const f = $("frame"), b = BG[id];     // backgrounds live on the full window, content stays in the 16:9 safe area
    f.style.backgroundColor = id === "s-play" ? "#000" : "#05081c";
    f.style.backgroundImage = b ? `linear-gradient(rgba(5,8,28,${b[1]}),rgba(5,8,28,${b[2]})),url(assets/common/${b[0]})` : id === "s-play" ? "none" : "radial-gradient(circle at 50% 30%,#1d3760,#050818 70%)";
  }
  const clickSnd = () => A.Audio.play("common/click", { vol: 0.6 });
  function setNet(ok, txt) { const n = $("net"); n.textContent = "● " + txt; n.className = ok ? "ok" : "bad"; }

  // ---------- boot ----------
  fetch("/config.json").then(r => r.json()).then(c => { S.cfg = c; }).catch(() => {});
  $("powerBtn").onclick = async () => {
    A.Audio.unlock(); $("power").classList.remove("on"); S.powered = true;
    A.Audio.load({ "common/click": "common/audio/ui_click.wav", "common/reveal": "common/audio/podium_reveal.wav", "common/saved": "common/audio/result_saved.wav", "common/confetti": "common/audio/confetti_pop.wav",
      "common/best": "common/audio/new_personal_best.wav", "common/rank": "common/audio/rank_up.wav", "common/tab": "common/audio/tab_switch.wav", "common/victory": "common/audio/victory.wav", "common/trans": "common/audio/screen_transition.wav" });
    clickSnd(); if (socket.connected) ensureSession();
  };
  $("mute").onclick = () => { A.Audio.setMuted(!A.Audio.muted); $("mute").textContent = A.Audio.muted ? "🔇" : "🔊"; };
  const rb = document.createElement("button"); rb.id = "resetBtn"; rb.textContent = "↻"; rb.title = "Facilitator: cancel and start a fresh QR"; $("hudbar").prepend(rb);
  rb.onclick = () => { if (!rb.dataset.armed) { rb.dataset.armed = "1"; rb.textContent = "SURE?"; setTimeout(() => { delete rb.dataset.armed; rb.textContent = "↻"; }, 2500); return; } delete rb.dataset.armed; rb.textContent = "↻"; socket.emit(EV.HOST_RESET, {}, () => {}); };
  GM.attach($("game"));

  socket.on("connect", () => { setNet(true, "online"); if (S.powered) ensureSession(); });
  socket.on("disconnect", () => setNet(false, "reconnecting…"));
  function ensureSession() {
    const saved = (() => { try { return JSON.parse(sessionStorage.getItem("nc_host") || "null"); } catch (e) { return null; } })();
    if (saved && saved.sessionId) socket.emit(EV.HOST_REJOIN, saved, r => { if (r && r.ok) { S.sessionId = saved.sessionId; S.hostToken = saved.hostToken; applyQr(saved); } else newSession(); });
    else newSession();
  }
  function newSession() {
    socket.emit(EV.HOST_CREATE, {}, r => {
      if (!r || !r.ok) { setTimeout(newSession, 1500); return; }
      S.sessionId = r.sessionId; S.hostToken = r.hostToken; S.kicked = false; S.submitting = false; S.result = null; S.board = null;
      const keep = { sessionId: r.sessionId, hostToken: r.hostToken, code: r.code, controllerUrl: r.controllerUrl, qr: r.qr }; sessionStorage.setItem("nc_host", JSON.stringify(keep)); applyQr(keep);
    });
  }
  function applyQr(r) {
    $("roomCode").textContent = r.code; $("urlText").textContent = r.controllerUrl; const im = $("qrImg");
    if (r.qr) { im.src = r.qr; im.style.display = "block"; $("qrHolder").style.display = "none"; } else { im.style.display = "none"; $("qrHolder").style.display = "block"; $("qrHolder").textContent = "Open: " + r.controllerUrl; }
    $("waitTitle").textContent = "WAITING FOR PLAYER"; $("waitSub").textContent = "Your name appears here when your phone connects.";
  }

  // ---------- session state ----------
  socket.on(EV.STATE, pub => {
    const prev = S.state; S.state = pub.state; S.pub = pub; if (!S.powered) return;
    $("who").textContent = pub.nickname || ""; $("diceWho").textContent = pub.nickname ? "PLAYER · " + pub.nickname : "";
    switch (pub.state) {
      case "WAITING_FOR_CONNECTION": case "QR_GENERATED": if (S.screen !== "s-qr") { teardownGame(); show("s-qr"); } break;   // screen-based (not prev-state based): a reset from the idle QR screen must still leave the reset animation
      case "PLAYER_CONNECTED": case "DICE_READY": if (S.screen !== "s-dice" || prev === "WAITING_FOR_CONNECTION") diceIdle(); break;
      case "GAME_INTRO": startIntro(pub); break;
      case "COUNTDOWN": startCountdown(pub); break;
      case "PLAYING": startPlay(pub); break;
      case "REWARD_CONFIRMATION": case "LEADERBOARD": showBoard(); break;
    }
    if (GM.current) { if (pub.paused) { GM.pause(); $("pause").classList.remove("hide"); } else if (GM.current.paused) { GM.resume(); $("pause").classList.add("hide"); } }
  });
  socket.on(EV.CTRL_STATUS, st => {
    if (S.screen === "s-qr" && st.connected) { $("waitTitle").textContent = "PLAYER CONNECTED"; $("waitSub").textContent = st.nickname || ""; A.Audio.play("common/rank"); }
    if (S.state === "PLAYING" && !st.connected) { $("pause").classList.remove("hide"); let n = 30; $("pauseT").textContent = n; clearInterval(S.pauseTimer); S.pauseTimer = setInterval(() => { n--; $("pauseT").textContent = Math.max(0, n); if (n <= 0 || !$("pause").offsetParent) clearInterval(S.pauseTimer); }, 1000); }
    if (st.connected) { clearInterval(S.pauseTimer); $("pause").classList.add("hide"); const gm = GM.current; if (gm && gm.controllerLayout && ["COUNTDOWN", "PLAYING"].includes(S.state)) socket.emit(EV.HOST_UI, gm.controllerLayout(), () => {}); }   // re-sync a reconnected phone
  });
  socket.on(EV.KICK, ({ reason }) => teardown(reason));
  socket.on(EV.PONG, p => { const rtt = performance.now() - p.t; if (rtt >= 0 && rtt < 3000) { S.rtts.push(rtt); if (S.rtts.length > 7) S.rtts.shift(); const s = S.rtts.slice().sort((a, b) => a - b); A.netHalfRtt = s[Math.floor(s.length / 2)] / 2; } });
  setInterval(() => { if (S.pub && S.pub.controllerConnected) socket.emit(EV.HOST_PING, { t: performance.now() }); }, 2500);
  socket.on(EV.INPUT, i => { if (S.state === "PLAYING") GM.input(i); });

  // ---------- screen 2: dice (3D cube; the server already decided the face, the cube just lands on it) ----------
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  $("cube").innerHTML = [1, 2, 3, 4, 5, 6].map(n => `<div class="cface f${n}">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(c => `<i class="${PIPS[n].includes(c) ? "p" : ""}"></i>`).join("")}</div>`).join("");
  const LAND = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };      // cube rotation that brings face N to the front
  function spinCube(face, ms) {
    const c = $("cube"); c.classList.remove("idle"); c.style.animation = "none"; c.style.transition = "none"; c.style.transform = `rotateX(${-30 + Math.random() * 60}deg) rotateY(${Math.random() * 360}deg)`; void c.offsetWidth;
    const [rx, ry] = LAND[face] || LAND[1]; c.style.transition = `transform ${ms}ms cubic-bezier(.1,.72,.14,1)`; c.style.transform = `rotateX(${rx + 1080}deg) rotateY(${ry + 1800}deg)`;
  }
  function idleCube() { const c = $("cube"); c.style.transition = "none"; c.style.transform = ""; c.style.animation = ""; c.classList.add("idle"); }
  function confetti(id = "dicefx", ox = 800, oy = 420, n = 150) {
    const cv = $(id), c = cv.getContext("2d"), cols = ["#35e0a1", "#ffd65a", "#21d4fd", "#ff6b9a", "#fff"]; const ps = Array.from({ length: n }, () => { const a = Math.random() * 6.283, v = 300 + Math.random() * 900; return { x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 500, r: 5 + Math.random() * 9, c: cols[Math.floor(Math.random() * 5)], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12 }; });
    let last = performance.now(), t = 0; (function f(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt; c.clearRect(0, 0, 1600, 900); for (const p of ps) { p.vy += 1500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.globalAlpha = Math.max(0, 1 - t / 2.2); c.fillStyle = p.c; c.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); c.restore(); } if (t < 2.2) requestAnimationFrame(f); else c.clearRect(0, 0, 1600, 900); })(last);
  }
  function diceIdle() {
    show("s-dice"); $("diceTitle").innerHTML = "TAP <em>ROLL</em> ON YOUR PHONE"; $("diceTile").classList.remove("final", "flash"); idleCube();
    $("tIcon").textContent = "🎲"; $("tName").textContent = "???"; $("tSub").textContent = "YOUR GAME IS WAITING"; renderFaces(-1);
  }
  function renderFaces(hot) { $("faceRow").innerHTML = NC.GAMES.map((g, i) => `<div class="face ${i === hot ? "hot" : ""}"><span>${g.icon}</span><b>${g.dice}</b></div>`).join(""); }
  socket.on(EV.DICE_RESULT, ({ gameId, face, spinMs }) => {
    show("s-dice"); $("diceTitle").innerHTML = "ROLLING…"; $("diceTile").classList.remove("final"); spinCube(face, spinMs);
    const target = NC.GAMES.findIndex(g => g.id === gameId), N = 26; const delays = Array.from({ length: N }, (_, k) => 45 * Math.exp(k * Math.log(430 / 45) / (N - 1)));
    const scale = spinMs / delays.reduce((a, b) => a + b, 0); let idx = ((target - (N - 1)) % 6 + 6) % 6, k = 0;     // the server already chose `target`; this only reveals it
    (function step() {
      const g = NC.GAMES[idx]; $("tIcon").textContent = g.icon; $("tName").textContent = g.name.toUpperCase(); $("tSub").textContent = g.category; renderFaces(idx); A.Audio.play("dice", { cooldown: 0 });
      const t = $("diceTile"); t.classList.remove("flash"); void t.offsetWidth; t.classList.add("flash");
      if (k === N - 1) return reveal(g); const d = delays[k] * scale; k++; idx = (idx + 1) % 6; setTimeout(step, d);
    })();
  });
  function reveal(g) {
    $("diceTitle").innerHTML = `YOU GOT <em>${g.dice}</em>!`; $("diceTile").classList.add("final"); $("tSub").textContent = g.subtitle.toUpperCase(); confetti();
    A.Audio.play("common/reveal"); A.Audio.play("reveal"); A.Audio.play("common/confetti"); setTimeout(() => socket.emit(EV.HOST_DICE_DONE, {}, () => {}), 1700);
  }

  // ---------- screen 3: intro (+ game load) ----------
  function startIntro(pub) {
    const key = pub.sessionId + ":" + pub.game; if (S.introKey === key) return; S.introKey = key; const g = NC.GAME_BY_ID[pub.game]; show("s-intro");
    $("iCat").textContent = g.category; $("iTitle").textContent = g.name.toUpperCase(); $("iSub").textContent = g.subtitle.toUpperCase(); $("iRules").textContent = g.intro; $("iArt").src = "assets/" + KEY_ART[g.id];
    $("iControls").innerHTML = CTRL_CHIPS[g.controls].map(c => `<span>${c}</span>`).join(""); $("iBar").style.width = "6%"; $("iHint").textContent = "Loading game…";
    A.Audio.play("common/trans"); const t0 = performance.now(); let bar = 6; const bt = setInterval(() => { bar = Math.min(bar + 3, S.loaded === key ? 100 : 90); $("iBar").style.width = bar + "%"; }, 120);
    GM.unload(); S.loaded = null;
    const ctxBase = { W: 1600, H: 900, session: { nickname: pub.nickname }, timeScale: S.cfg.timeScale || 1, controllerUi: layout => socket.emit(EV.HOST_UI, layout, () => {}) };
    GM.load(g.id, ctxBase).then(() => { S.loaded = key; $("iHint").textContent = "Ready! Look at your phone."; const wait = Math.max(300, (S.cfg.testHooks ? 1200 : 4800) - (performance.now() - t0)); setTimeout(() => { clearInterval(bt); $("iBar").style.width = "100%"; socket.emit(EV.HOST_INTRO_DONE, {}, () => {}); }, wait); })
      .catch(e => { console.error(e); clearInterval(bt); $("iHint").textContent = "Could not load this game. Resetting…"; setTimeout(() => socket.emit(EV.HOST_RESET, {}, () => {}), 2500); });
  }

  // ---------- screen 4: countdown + play ----------
  function startCountdown(pub) {
    const key = pub.sessionId + ":cd"; if (S.countKey === key || !GM.current) return; S.countKey = key; show("s-play"); $("pause").classList.add("hide");
    const gm = GM.current; if (gm.controllerLayout) socket.emit(EV.HOST_UI, gm.controllerLayout(), () => {}); gm.render(GM.g);
    const el = $("count"); el.classList.remove("hide"); let n = 3;
    (function tick() { if (n > 0) { el.textContent = n; el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); A.Audio.play("tick"); n--; setTimeout(tick, S.cfg.testHooks ? 250 : 900); } else { el.textContent = "GO!"; A.Audio.play("go"); setTimeout(() => { el.classList.add("hide"); socket.emit(EV.HOST_COUNTDOWN_DONE, {}, () => {}); }, 550); } })();
  }
  function startPlay(pub) {
    const key = pub.sessionId + ":play"; if (S.startKey === key || !GM.current) return; S.startKey = key; show("s-play"); $("count").classList.add("hide"); GM.start();
  }
  setInterval(() => {   // game-over watcher: stop input, let the end animation play, then submit exactly once
    const gm = GM.current; if (!gm || S.state !== "PLAYING" || !gm.ended || S.submitting) return; S.submitting = true; const payload = gm.getResult();
    setTimeout(() => socket.emit(EV.HOST_RESULT, payload, r => { if (r && !r.ok) { console.error("result rejected", r); setTimeout(() => socket.emit(EV.HOST_RESET, {}, () => {}), 1000); } }), 1500);
  }, 100);

  // ---------- screen 5: game over ----------
  socket.on(EV.RESULT, res => {
    S.result = res; const key = res.id; if (S.overKey === key) return; S.overKey = key; teardownGame(); show("s-over"); clearTimeout(S.overTimer);
    const win = res.reward && res.reward.eligible; $("goTitle").textContent = "GAME OVER"; $("goTitle").style.color = win ? "#ffd65a" : "#ff6b6b"; $("goName").textContent = res.playerName;
    countUp($("goScore"), res.score); $("goMetrics").innerHTML = (res.metrics || []).map(m => `<div class="metric"><small>${m.label}</small><b>${m.value}</b></div>`).join("");
    const badges = []; if (res.personalBest) badges.push('<span class="badge">★ NEW PERSONAL BEST</span>'); badges.push(`<span class="badge g">${res.gameIcon} RANK #${res.rank}</span>`); if (win) badges.push(`<span class="badge">🎁 ${res.reward.label.toUpperCase()}</span>`);
    $("goBadges").innerHTML = badges.join(""); $("goMsg").textContent = MSGS[Math.floor(Math.random() * MSGS.length)];
    A.Audio.play("common/saved"); A.Audio.play(win ? "victory" : "gameover"); if (res.personalBest) setTimeout(() => A.Audio.play("common/best"), 600);
    if (win || res.personalBest) confetti("overfx", 800, 330, 170); S.overTimer = setTimeout(() => socket.emit(EV.HOST_LEADERBOARD_SEEN, {}, () => {}), S.cfg.testHooks ? 2500 : 6500);
  });
  function countUp(el, to) { const t0 = performance.now(), D = 1200; (function f(t) { const p = Math.min(1, (t - t0) / D); el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(f); })(t0); }
  const sheets = {};
  function fx(canvas, name, fw) {
    const c = canvas.getContext("2d"); const go = im => { const frames = Math.floor(im.width / fw); let t0 = performance.now(); (function f(t) { const i = Math.floor((t - t0) / 90); c.clearRect(0, 0, canvas.width, canvas.height); if (i < frames * 2) { const sz = Math.min(canvas.width, canvas.height); c.drawImage(im, (i % frames) * fw, 0, fw, im.height, (canvas.width - sz) / 2, (canvas.height - sz) / 2, sz, sz); requestAnimationFrame(f); } })(t0); };
    if (sheets[name]) return go(sheets[name]); const im = new Image(); im.onload = () => { sheets[name] = im; go(im); }; im.src = `assets/common/vfx/${name}.png`;
  }

  // ---------- screen 6: leaderboard + rewards ----------
  socket.on(EV.BOARD, b => { S.board = b; if (S.screen === "s-board") renderBoard(); });
  function showBoard() {
    if (S.screen !== "s-board") { show("s-board"); A.Audio.play("common/trans"); S.tabIdx = 0; clearInterval(S.tabTimer); S.tabTimer = setInterval(() => { S.tabIdx = (S.tabIdx + 1) % 3; A.Audio.play("common/tab", { vol: 0.5 }); renderBoard(); }, 6000); }
    const r = S.result, rw = r && r.reward; if (rw) {
      $("rTier").textContent = rw.label.toUpperCase() + (rw.eligible ? " 🎉" : ""); $("rPrize").textContent = rw.prize; $("rPct").textContent = `${rw.percentOfTarget}% of the target score`;
      const btn = $("rBtn"); btn.classList.remove("hide"); if (S.state === "REWARD_CONFIRMATION") { btn.textContent = "✔ REWARD GIVEN · NEXT PLAYER"; btn.onclick = confirmReward; $("rAuto").textContent = "Facilitator: confirm (or press Enter) after handing over the prize."; }
      else { btn.textContent = "NEXT PLAYER ▶"; btn.onclick = () => socket.emit(EV.HOST_RESET, {}, () => {}); $("rAuto").textContent = "Next player starts automatically…"; }
    }
    renderBoard();
  }
  function confirmReward() { socket.emit(EV.HOST_REWARD_CONFIRM, {}, () => {}); $("rBtn").classList.add("hide"); }
  document.addEventListener("keydown", e => { if (e.key === "Enter" && S.state === "REWARD_CONFIRMATION") confirmReward(); });
  function renderBoard() {
    const b = S.board, r = S.result; if (!b) return; const gid = b.youGameId || (r && r.gameId); const g = NC.GAME_BY_ID[gid];
    const tabs = [`${g ? g.icon + " " + g.name.toUpperCase() : "GAME"}`, "THIS SESSION", "OVERALL CHAMPIONS"]; $("bTabs").innerHTML = tabs.map((t, i) => `<div class="tab ${i === S.tabIdx ? "on" : ""}">${t}</div>`).join("");
    let rows = []; if (S.tabIdx === 0) rows = b.byGame[gid] || []; else if (S.tabIdx === 1) rows = (b.session || []).map((x, i) => Object.assign({ rank: i + 1 }, x)); else rows = b.overall || [];
    const me = x => r && x.playerName === r.playerName && x.score === r.score && x.gameId === r.gameId;
    const val = x => S.tabIdx === 2 ? `${x.normalizedPoints} pts` : S.tabIdx === 1 ? `${x.gameIcon} ${x.score}` : x.score;
    const sub = S.tabIdx === 2 ? "Overall uses normalised points (best game per player), never raw scores across games." : S.tabIdx === 1 ? "Everything played in this session" : `Top scores for ${g ? g.name : ""}`;
    const ghost = n => Array.from({ length: Math.max(0, 8 - Math.min(rows.length, 8)) }, (_, i) => `<div class="brow ghost"><span class="rk">#${rows.length + i + 1}</span><span class="nm">— open spot —</span><span class="sc"></span></div>`).join("");
    $("bList").innerHTML = `<div class="bhead">${tabs[S.tabIdx]}</div>` + (rows.length ? rows.slice(0, 8).map(x => `<div class="brow ${me(x) ? "me" : ""}"><span class="rk">${x.rank <= 3 ? ["🥇", "🥈", "🥉"][x.rank - 1] : "#" + x.rank}</span><span class="nm">${esc(x.playerName)}${S.tabIdx === 2 ? " · " + x.gameIcon : ""}</span><span class="sc">${val(x)}</span></div>`).join("") + ghost() : Array.from({ length: 8 }, (_, i) => `<div class="brow ghost"><span class="rk">#${i + 1}</span><span class="nm">— open spot —</span><span class="sc"></span></div>`).join("")) + `<small style="color:#9fb3d9;font-size:1.4em;display:block;margin-top:.6em">${sub}</small>`;
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- screen 7: reset ----------
  function teardownGame() { clearInterval(S.pauseTimer); $("pause").classList.add("hide"); GM.unload(); }
  function teardown(reason) {
    if (S.kicked) return; S.kicked = true; teardownGame(); clearInterval(S.tabTimer); clearTimeout(S.overTimer); S.introKey = S.countKey = S.startKey = S.overKey = null; S.result = null; S.board = null; S.submitting = false; S.rtts = []; A.netHalfRtt = 0;
    sessionStorage.removeItem("nc_host"); show("s-reset"); A.Audio.play("common/trans");
    $("resetMsg").textContent = { "next-player": "Thanks for playing! Getting the next QR ready…", "controller-lost": "Controller disconnected. Starting fresh…", expired: "Session timed out. Starting fresh…", timeout: "Game timed out. Starting fresh…" }[reason] || "Resetting the arcade…";
    fx($("ring"), "transition_ring", 256); setTimeout(() => { if (socket.connected) newSession(); }, 1800);
  }
  socket.on("connect_error", () => setNet(false, "no connection"));
})();
