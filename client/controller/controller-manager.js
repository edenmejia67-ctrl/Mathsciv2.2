/* Controller manager: join, reconnect, dice button, per-game layouts, multi-touch input. */
(function () {
  const NC = window.NC, EV = NC.EV; const $ = id => document.getElementById(id);
  const socket = io({ reconnectionDelay: 300, reconnectionDelayMax: 2500 });
  const qs = new URLSearchParams(location.search); const urlCode = (qs.get("code") || "").toUpperCase();
  const store = { get() { try { return JSON.parse(sessionStorage.getItem("nc_ctrl") || "null"); } catch (e) { return null; } }, set(v) { try { sessionStorage.setItem("nc_ctrl", JSON.stringify(v)); } catch (e) {} }, clear() { try { sessionStorage.removeItem("nc_ctrl"); } catch (e) {} } };
  let me = store.get(); if (me && urlCode && me.code !== urlCode) { store.clear(); me = null; }
  const S = { state: null, game: null, layoutKey: "", held: new Set(), last: {}, joined: false, ui: null };
  window.__ctrl = { S };

  const view = id => { for (const v of document.querySelectorAll(".view")) v.classList.toggle("on", v.id === id); document.body.classList.toggle("pad-on", id === "pad"); document.body.classList.toggle("inpad", id === "pad"); };
  $("code").value = urlCode; if (urlCode) $("code").readOnly = true; if (me && me.nickname) $("nick").value = me.nickname;
  const setConn = (ok, t) => { const c = $("conn"); c.textContent = t; c.classList.toggle("off", !ok); };

  // ---------- join / reconnect ----------
  function join(nickname, code, token) {
    socket.emit(EV.CTRL_JOIN, { code, nickname, controllerToken: token }, r => {
      if (!r || !r.ok) { S.joined = false; if (token) { store.clear(); me = null; } view("join"); $("joinErr").textContent = (r && r.message) || "Could not connect"; $("joinBtn").disabled = false; return; }
      S.joined = true; me = { code: code.toUpperCase(), nickname: r.nickname, token: r.controllerToken }; store.set({ code: me.code, nickname: me.nickname, token: me.token });
      $("who").textContent = "PLAYER · " + r.nickname.toUpperCase(); apply(r.session);
      try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock("landscape").catch(() => {}); } catch (e) {}
    });
  }
  $("joinForm").addEventListener("submit", e => { e.preventDefault(); $("joinErr").textContent = ""; $("joinBtn").disabled = true; join($("nick").value, $("code").value, null); });
  socket.on("connect", () => { setConn(true, "● online"); if (me && me.token) join(me.nickname, me.code, me.token); });   // automatic re-pairing after a drop
  socket.on("disconnect", () => { setConn(false, "● reconnecting…"); releaseAll(false); });
  socket.on("connect_error", () => setConn(false, "● no connection"));

  // ---------- session state -> screen ----------
  socket.on(EV.STATE, apply);
  function apply(p) {
    if (!p) return; S.state = p.state; S.game = p.game; const g = p.game && NC.GAME_BY_ID[p.game];
    switch (p.state) {
      case "DICE_READY": case "PLAYER_CONNECTED": view("lobby"); $("lobbyTitle").textContent = "YOU'RE IN!"; $("lobbyText").textContent = "Tap to roll the dice and pick your game."; $("rollBtn").disabled = false; $("rollBtn").textContent = "🎲 ROLL THE DICE"; break;
      case "WAITING_FOR_CONNECTION": view("lobby"); $("rollBtn").disabled = true; $("lobbyText").textContent = "Reconnecting to the arcade…"; break;
      case "DICE_ROLLING": view("lobby"); $("rollBtn").disabled = true; $("rollBtn").textContent = "ROLLING…"; $("lobbyTitle").textContent = "WATCH THE LAPTOP!"; $("lobbyText").textContent = "The dice is deciding your game…"; break;
      case "GAME_SELECTED": case "GAME_INTRO": if (g) { showPad(g, null, true); $("padHint").textContent = `${g.icon} ${g.name.toUpperCase()} · read the rules on the laptop`; } break;
      case "COUNTDOWN": if (g) { showPad(g, S.ui, true); $("padHint").textContent = "GET READY…"; } break;
      case "PLAYING": if (g) { showPad(g, S.ui, false); $("padHint").textContent = g.name.toUpperCase(); if (navigator.vibrate) navigator.vibrate(30); } break;
      case "GAME_OVER": case "RESULT_SAVED": releaseAll(true); msg("GAME OVER", "Eyes on the laptop!", ""); break;
      case "LEADERBOARD": case "REWARD_CONFIRMATION": releaseAll(true); msg("LEADERBOARD", "Check the big screen. Thanks for playing!", S.score != null ? String(S.score) : ""); break;
    }
    $("pad").classList.toggle("locked", p.state !== "PLAYING" || !!p.paused);
  }
  socket.on(EV.RESULT, r => { S.score = r.score; if (["GAME_OVER", "RESULT_SAVED", "LEADERBOARD", "REWARD_CONFIRMATION"].includes(S.state)) msg("GAME OVER", `Rank #${r.rank}${r.personalBest ? " · NEW BEST!" : ""}`, String(r.score)); });
  socket.on(EV.KICK, ({ reason }) => { releaseAll(false); store.clear(); me = null; S.joined = false; S.score = null; view("msg"); $("msgTitle").textContent = reason === "next-player" ? "THANKS FOR PLAYING!" : "SESSION ENDED"; $("msgText").textContent = "To play again, scan the new QR code on the laptop."; $("msgScore").textContent = ""; });
  socket.on(EV.PING, p => socket.emit(EV.CTRL_PONG, p));
  socket.on(EV.UI, p => { S.ui = p && p.layout ? p.layout : null; if (S.state === "PLAYING" || S.state === "COUNTDOWN") { const g = NC.GAME_BY_ID[S.game]; if (g) showPad(g, S.ui, S.state !== "PLAYING"); } });
  function msg(t, p, s) { view("msg"); $("msgTitle").textContent = t; $("msgText").textContent = p; $("msgScore").textContent = s || ""; }

  // ---------- dice ----------
  $("rollBtn").addEventListener("click", () => { if (S.state !== "DICE_READY") return; $("rollBtn").disabled = true; if (navigator.vibrate) navigator.vibrate(20); socket.emit(EV.CTRL_DICE, {}, r => { if (r && !r.ok) { $("rollBtn").disabled = false; } }); });

  // ---------- pad ----------
  function showPad(g, dyn, locked) {
    const spec = window.ControllerLayouts.build(g.controls, dyn); const key = g.id + ":" + spec.buttons.map(b => b.a).join(","); view("pad"); $("pad").classList.toggle("locked", locked);
    if (S.layoutKey === key) return; releaseAll(true); S.layoutKey = key; const inner = $("padInner"); inner.className = spec.cls; inner.innerHTML = "";
    for (const b of spec.buttons) { const el = document.createElement("button"); el.className = "pb " + (b.c || ""); el.textContent = b.t; el.dataset.a = b.a; bind(el, b.a, spec.hold); inner.appendChild(el); }
  }
  function send(action, pressed) { socket.emit(EV.CTRL_INPUT, { action, pressed }); }
  function bind(el, action, hold) {
    const down = e => { e.preventDefault(); if (S.state !== "PLAYING") return; const now = performance.now(); if (!hold && now - (S.last[action] || 0) < 70) return; S.last[action] = now; try { el.setPointerCapture(e.pointerId); } catch (_) {} if (S.held.has(el)) return; S.held.add(el); el.classList.add("down"); if (navigator.vibrate) navigator.vibrate(10); send(action, true); };
    const up = e => { e.preventDefault(); if (!S.held.has(el)) return; S.held.delete(el); el.classList.remove("down"); send(action, false); };
    el.addEventListener("pointerdown", down); for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(ev, up); el.addEventListener("contextmenu", e => e.preventDefault());
  }
  function releaseAll(notify) { for (const el of [...S.held]) { el.classList.remove("down"); if (notify && socket.connected && S.state === "PLAYING") send(el.dataset.a, false); } S.held.clear(); if (!notify) S.layoutKey = ""; }
  window.addEventListener("blur", () => releaseAll(true)); document.addEventListener("visibilitychange", () => { if (document.hidden) releaseAll(true); }); window.addEventListener("pagehide", () => releaseAll(true));
  for (const ev of ["gesturestart", "dblclick"]) document.addEventListener(ev, e => e.preventDefault());
  document.addEventListener("touchmove", e => { if (!(e.target.tagName === "INPUT")) e.preventDefault(); }, { passive: false });
})();
