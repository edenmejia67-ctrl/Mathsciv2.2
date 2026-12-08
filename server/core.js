"use strict";
/* ArcadeCore: transport-agnostic session + state machine + dice + scoring + rewards + leaderboard.
   server/index.js wires it to Socket.IO. Tests drive it directly. */
const crypto = require("crypto");
const NC = require("../shared/constants");
const { STATES, TRANSITIONS, GAMES, GAME_BY_ID, EV } = NC;

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const NICK_RE = /^[\p{L}\p{N} _.\-!]{1,14}$/u;
const SAFE_ACTION = /^[a-z0-9]{1,12}$/;

class ArcadeCore {
  /**
   * @param {object} o
   * @param {object} o.store      has add(rec) / all()
   * @param {object} o.rewards    parsed server/config/rewards.json
   * @param {function} o.emit     (target, event, payload) -> void; target is a socket id
   * @param {object} [o.timing]   ms overrides: diceFallback, introFallback, countdownFallback, controllerGrace, hostGrace, sessionTtl, autoReset
   * @param {string[]} [o.forcedSequence] test-only: game ids to return from the dice, in order
   * @param {object} [o.weights]  game id -> weight (default equal)
   */
  constructor(o) {
    this.store = o.store; this.rewards = o.rewards; this._emit = o.emit;
    this.timing = Object.assign({ diceFallback: 7000, introFallback: 12000, countdownFallback: 6000, controllerGrace: 30000,
      hostGrace: 10 * 60 * 1000, sessionTtl: 60 * 60 * 1000, autoReset: 25000, resultFallback: 15000 }, o.timing || {});
    this.forced = (o.forcedSequence || []).slice();
    this.weights = o.weights || {};
    this.now = o.now || (() => Date.now());
    this.sessions = new Map();     // sessionId -> session
    this.bySocket = new Map();     // socketId -> sessionId
    this.byCode = new Map();       // code -> sessionId
    this.rate = new Map();         // socketId -> {t,n}
  }

  // ---------- helpers ----------
  _id(n) { return crypto.randomBytes(n).toString("hex"); }
  _code() {
    for (;;) {
      let c = ""; for (let i = 0; i < 5; i++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
      if (!this.byCode.has(c)) return c;
    }
  }
  emit(sid, ev, p) { if (sid) this._emit(sid, ev, p); }
  _pub(s) {
    return { sessionId: s.id, code: s.code, state: s.state, nickname: s.nickname, controllerConnected: !!s.controllerSocket,
      game: s.game, paused: s.paused, rewardEligible: s.rewardEligible, result: s.result || null };
  }
  _broadcast(s) {
    const pub = this._pub(s);
    this.emit(s.hostSocket, EV.STATE, pub); this.emit(s.controllerSocket, EV.STATE, pub);
  }
  _clearTimers(s) { for (const k of Object.keys(s.timers)) { clearTimeout(s.timers[k]); delete s.timers[k]; } }
  _timer(s, name, ms, fn) { clearTimeout(s.timers[name]); s.timers[name] = setTimeout(() => { delete s.timers[name]; fn(); }, ms); if (s.timers[name].unref) s.timers[name].unref(); }

  /** Validated transition. Returns true or throws an Error with .code. */
  _go(s, to) {
    if (!TRANSITIONS[s.state].includes(to)) { const e = new Error(`illegal transition ${s.state} -> ${to}`); e.code = "BAD_STATE"; throw e; }
    s.state = to; s.stateAt = this.now();
    return true;
  }
  _bySocket(sock, role) {
    const sid = this.bySocket.get(sock); const s = sid && this.sessions.get(sid);
    if (!s) { const e = new Error("no session"); e.code = "NO_SESSION"; throw e; }
    if (role === "host" && s.hostSocket !== sock) { const e = new Error("not host"); e.code = "FORBIDDEN"; throw e; }
    if (role === "controller" && s.controllerSocket !== sock) { const e = new Error("not controller"); e.code = "FORBIDDEN"; throw e; }
    return s;
  }
  _safe(fn) { try { return Object.assign({ ok: true }, fn()); } catch (e) { return { ok: false, code: e.code || "ERROR", message: e.message }; } }

  // ---------- host ----------
  hostCreate(hostSocket) {
    return this._safe(() => {
      const old = this.bySocket.get(hostSocket); if (old && this.sessions.has(old)) this._close(this.sessions.get(old), "replaced");
      const s = { id: this._id(8), code: this._code(), token: this._id(12), controllerToken: null, hostSocket, controllerSocket: null,
        nickname: null, state: "IDLE", stateAt: this.now(), createdAt: this.now(), game: null, paused: false, timers: {}, submitted: false,
        result: null, rewardEligible: false, rewardConfirmed: false, diceBusy: false, lastSeen: this.now(), board: null };
      this.sessions.set(s.id, s); this.bySocket.set(hostSocket, s.id); this.byCode.set(s.code, s.id);
      this._go(s, "QR_GENERATED"); this._go(s, "WAITING_FOR_CONNECTION");
      this._timer(s, "ttl", this.timing.sessionTtl, () => this._close(s, "expired"));
      this._broadcast(s);
      return { sessionId: s.id, code: s.code, hostToken: s.token, state: s.state };
    });
  }
  hostRejoin(hostSocket, { sessionId, hostToken }) {
    return this._safe(() => {
      const s = this.sessions.get(sessionId);
      if (!s || s.token !== hostToken) { const e = new Error("session not found"); e.code = "NO_SESSION"; throw e; }
      clearTimeout(s.timers.hostGrace); delete s.timers.hostGrace;
      this.bySocket.delete(s.hostSocket); s.hostSocket = hostSocket; this.bySocket.set(hostSocket, s.id);
      this._broadcast(s); this.emit(hostSocket, EV.CTRL_STATUS, { connected: !!s.controllerSocket, nickname: s.nickname });
      if (s.board) this.emit(hostSocket, EV.BOARD, s.board);
      return { session: this._pub(s) };
    });
  }

  // ---------- controller ----------
  controllerJoin(sock, { code, nickname, controllerToken }) {
    return this._safe(() => {
      const sid = this.byCode.get(String(code || "").toUpperCase().trim());
      const s = sid && this.sessions.get(sid);
      if (!s) { const e = new Error("Code not found. Ask the facilitator for a new QR code."); e.code = "NO_SESSION"; throw e; }
      const reconnect = controllerToken && controllerToken === s.controllerToken;
      if (s.controllerSocket && s.controllerSocket !== sock && !reconnect) { const e = new Error("A controller is already connected to this game."); e.code = "TAKEN"; throw e; }
      if (s.controllerToken && !reconnect) { const e = new Error("This game already has a player."); e.code = "TAKEN"; throw e; }
      let nick = s.nickname;
      if (!reconnect) {
        nick = String(nickname || "").trim().replace(/\s+/g, " ");
        if (!NICK_RE.test(nick)) { const e = new Error("Nickname: 1–14 letters, numbers or spaces."); e.code = "BAD_NICK"; throw e; }
      }
      if (s.controllerSocket && s.controllerSocket !== sock) this.bySocket.delete(s.controllerSocket);
      clearTimeout(s.timers.ctrlGrace); delete s.timers.ctrlGrace;
      s.controllerSocket = sock; this.bySocket.set(sock, s.id);
      if (!reconnect) { s.nickname = nick; s.controllerToken = this._id(12); }
      if (s.state === "WAITING_FOR_CONNECTION") { this._go(s, "PLAYER_CONNECTED"); this._go(s, "DICE_READY"); }
      this.emit(s.hostSocket, EV.CTRL_STATUS, { connected: true, nickname: s.nickname });
      if (s.paused) { s.paused = false; }
      this._broadcast(s);
      return { sessionId: s.id, controllerToken: s.controllerToken, nickname: s.nickname, session: this._pub(s) };
    });
  }

  controllerDice(sock) {
    return this._safe(() => {
      const s = this._bySocket(sock, "controller");
      if (s.state !== "DICE_READY" || s.diceBusy) { const e = new Error("dice not available"); e.code = "BAD_STATE"; throw e; }
      s.diceBusy = true;
      this._go(s, "DICE_ROLLING");
      const game = this._pickGame(); s.game = game.id;      // the animation only shows this pre-decided result
      this._broadcast(s);
      const payload = { gameId: game.id, face: game.dice, spinMs: 4200 };
      this.emit(s.hostSocket, EV.DICE_RESULT, payload); this.emit(s.controllerSocket, EV.DICE_RESULT, payload);
      this._timer(s, "dice", this.timing.diceFallback, () => this._diceDone(s));
      return { face: game.dice };
    });
  }
  _pickGame() {
    if (this.forced.length) return GAME_BY_ID[this.forced.shift()];
    const w = GAMES.map(g => this.weights[g.id] == null ? 1 : this.weights[g.id]); const tot = w.reduce((a, b) => a + b, 0);
    let r = crypto.randomInt(1_000_000) / 1_000_000 * tot;
    for (let i = 0; i < GAMES.length; i++) { r -= w[i]; if (r < 0) return GAMES[i]; }
    return GAMES[GAMES.length - 1];
  }
  _diceDone(s) {
    if (s.state !== "DICE_ROLLING") return false;
    this._go(s, "GAME_SELECTED"); this._go(s, "GAME_INTRO"); s.diceBusy = false;
    this._broadcast(s);
    this._timer(s, "intro", this.timing.introFallback, () => this._introDone(s));
    return true;
  }
  _introDone(s) {
    if (s.state !== "GAME_INTRO") return false;
    this._go(s, "COUNTDOWN"); this._broadcast(s);
    this.emit(s.controllerSocket, EV.UI, { game: s.game, layout: null });
    this._timer(s, "countdown", this.timing.countdownFallback, () => this._countdownDone(s));
    return true;
  }
  _countdownDone(s) {
    if (s.state !== "COUNTDOWN") return false;
    this._go(s, "PLAYING"); s.playStart = this.now(); this._broadcast(s);
    // safety net: a game can never run forever
    this._timer(s, "play", 5 * 60 * 1000, () => { if (s.state === "PLAYING") this._close(s, "timeout"); });
    return true;
  }
  hostDiceDone(sock) { return this._safe(() => { const s = this._bySocket(sock, "host"); clearTimeout(s.timers.dice); if (!this._diceDone(s)) this._bad(); return {}; }); }
  hostIntroDone(sock) { return this._safe(() => { const s = this._bySocket(sock, "host"); clearTimeout(s.timers.intro); if (!this._introDone(s)) this._bad(); return {}; }); }
  hostCountdownDone(sock) { return this._safe(() => { const s = this._bySocket(sock, "host"); clearTimeout(s.timers.countdown); if (!this._countdownDone(s)) this._bad(); return {}; }); }
  _bad() { const e = new Error("not allowed in this state"); e.code = "BAD_STATE"; throw e; }

  hostUi(sock, layout) {
    return this._safe(() => {
      const s = this._bySocket(sock, "host");
      if (!["COUNTDOWN", "PLAYING"].includes(s.state)) this._bad();
      const clean = Array.isArray(layout && layout.buttons) ? layout.buttons.filter(b => typeof b === "string" && /^[a-z]{3,8}$/.test(b)).slice(0, 4) : null;
      this.emit(s.controllerSocket, EV.UI, { game: s.game, layout: clean ? { buttons: clean } : null, hint: String((layout && layout.hint) || "").slice(0, 40) });
      return {};
    });
  }

  /** Controller -> host gameplay input. Only valid while PLAYING and not paused. */
  controllerInput(sock, input) {
    const s = (() => { const sid = this.bySocket.get(sock); return sid && this.sessions.get(sid); })();
    if (!s || s.controllerSocket !== sock || s.state !== "PLAYING" || s.paused) return false;
    const t = this.now(); const r = this.rate.get(sock) || { t, n: 0 };
    if (t - r.t > 1000) { r.t = t; r.n = 0; } if (++r.n > 80) { this.rate.set(sock, r); return false; } this.rate.set(sock, r);
    const g = GAME_BY_ID[s.game]; const a = input && input.action;
    if (!g || typeof a !== "string" || !SAFE_ACTION.test(a) || !g.actions.includes(a)) return false;
    this.emit(s.hostSocket, EV.INPUT, { action: a, pressed: !!input.pressed, t });
    return true;
  }

  // ---------- result / score ----------
  hostResult(sock, payload) {
    return this._safe(() => {
      const s = this._bySocket(sock, "host");
      if (s.state !== "PLAYING") this._bad();
      if (s.submitted) { const e = new Error("result already submitted"); e.code = "DUPLICATE"; throw e; }
      const g = GAME_BY_ID[s.game];
      const score = Math.floor(Number(payload && payload.score));
      const durationMs = Math.floor(Number(payload && payload.durationMs));
      if (!Number.isFinite(score) || score < 0 || score > 100000) { const e = new Error("invalid score"); e.code = "BAD_SCORE"; throw e; }
      if (!Number.isFinite(durationMs) || durationMs < 0 || durationMs > 10 * 60 * 1000) { const e = new Error("invalid duration"); e.code = "BAD_SCORE"; throw e; }
      s.submitted = true; this._go(s, "GAME_OVER");
      clearTimeout(s.timers.play);
      const metrics = Array.isArray(payload.metrics) ? payload.metrics.slice(0, 6).map(m => ({ label: String(m.label).slice(0, 24), value: String(m.value).slice(0, 24) })) : [];
      const normalizedPoints = this.normalize(g.id, score);
      const rec = { id: this._id(6), sessionId: s.id, playerName: s.nickname, gameId: g.id, gameName: g.name, gameIcon: g.icon, score,
        normalizedPoints, highestCombo: Math.floor(Number(payload.highestCombo)) || 0, durationMs, metrics, completedAt: new Date(this.now()).toISOString() };
      const prior = this.store.all().filter(r => r.gameId === g.id && r.playerName.toLowerCase() === s.nickname.toLowerCase());
      rec.personalBest = prior.every(r => r.score < score);
      this.store.add(rec);
      rec.rank = this.rankOf(rec);
      const reward = this.evaluateReward(g.id, score);
      s.result = Object.assign({}, rec, { reward }); s.rewardEligible = reward.needsConfirmation;
      this._go(s, "RESULT_SAVED");
      s.board = this.boardFor(s);
      this._broadcast(s);
      this.emit(s.hostSocket, EV.RESULT, s.result); this.emit(s.controllerSocket, EV.RESULT, s.result); this.emit(s.hostSocket, EV.BOARD, s.board);
      this._timer(s, "result", this.timing.resultFallback, () => this._leaderboard(s));
      return { result: s.result };
    });
  }
  hostLeaderboardSeen(sock) { return this._safe(() => { const s = this._bySocket(sock, "host"); clearTimeout(s.timers.result); if (!this._leaderboard(s)) this._bad(); return {}; }); }
  _leaderboard(s) {
    if (s.state !== "RESULT_SAVED") return false;
    this._go(s, "LEADERBOARD"); this._broadcast(s);
    if (s.rewardEligible) { this._go(s, "REWARD_CONFIRMATION"); this._broadcast(s); }
    else this._timer(s, "autoReset", this.timing.autoReset, () => this._close(s, "next-player"));
    return true;
  }
  hostRewardConfirm(sock) {
    return this._safe(() => {
      const s = this._bySocket(sock, "host");
      if (s.state !== "REWARD_CONFIRMATION" || s.rewardConfirmed) this._bad();
      s.rewardConfirmed = true; this._close(s, "next-player"); return {};
    });
  }
  hostReset(sock) { return this._safe(() => { const s = this._bySocket(sock, "host"); this._close(s, "reset"); return {}; }); }

  // ---------- scoring / rewards / leaderboard ----------
  normalize(gameId, score) {
    const target = this.rewards.targets[gameId] || 1;
    const cap = (this.rewards.normalizedCapPercent || 150) / 100, max = this.rewards.normalizedPointsMax || 1000;
    return Math.round(Math.min(score / target, cap) / cap * max);
  }
  evaluateReward(gameId, score) {
    const pct = score / (this.rewards.targets[gameId] || 1) * 100;      // exact: 69.95% must not round up into a higher tier
    const tiers = [...this.rewards.tiers].sort((a, b) => b.minPercentOfTarget - a.minPercentOfTarget);
    const t = tiers.find(x => pct >= x.minPercentOfTarget) || tiers[tiers.length - 1];
    return { tier: t.id, label: t.label, prize: t.prize, eligible: !!t.needsConfirmation, needsConfirmation: !!t.needsConfirmation, percentOfTarget: Math.floor(pct) };
  }
  rankOf(rec) { return 1 + this.store.all().filter(r => r.gameId === rec.gameId && (r.score > rec.score || (r.score === rec.score && r.completedAt < rec.completedAt))).length; }
  boardFor(s) {
    const all = this.store.all(); const rows = r => ({ playerName: r.playerName, score: r.score, gameId: r.gameId, gameName: r.gameName, gameIcon: r.gameIcon, normalizedPoints: r.normalizedPoints, completedAt: r.completedAt });
    const byGame = {};
    for (const g of GAMES) byGame[g.id] = all.filter(r => r.gameId === g.id).sort((a, b) => b.score - a.score || (a.completedAt < b.completedAt ? -1 : 1)).slice(0, 10).map((r, i) => Object.assign(rows(r), { rank: i + 1 }));
    // overall: best normalizedPoints per player (never raw scores across games)
    const best = new Map();
    for (const r of all) { const k = r.playerName.toLowerCase(); if (!best.has(k) || r.normalizedPoints > best.get(k).normalizedPoints) best.set(k, r); }
    const overall = [...best.values()].sort((a, b) => b.normalizedPoints - a.normalizedPoints).slice(0, 10).map((r, i) => Object.assign(rows(r), { rank: i + 1 }));
    const session = all.filter(r => r.sessionId === s.id).map(rows);
    return { byGame, overall, session, youGameId: s.game, youId: s.result && s.result.id };
  }

  // ---------- lifecycle ----------
  _close(s, reason) {
    if (!this.sessions.has(s.id)) return;
    if (s.state !== "RESETTING") { try { this._go(s, "RESETTING"); } catch (_) { s.state = "RESETTING"; } }
    this._clearTimers(s);
    this.emit(s.hostSocket, EV.KICK, { reason }); this.emit(s.controllerSocket, EV.KICK, { reason });
    this.sessions.delete(s.id); this.byCode.delete(s.code);
    for (const k of [s.hostSocket, s.controllerSocket]) if (k && this.bySocket.get(k) === s.id) { this.bySocket.delete(k); this.rate.delete(k); }
  }
  disconnect(sock) {
    const sid = this.bySocket.get(sock); const s = sid && this.sessions.get(sid); this.rate.delete(sock);
    if (!s) return;
    if (s.controllerSocket === sock) {
      s.controllerSocket = null; this.bySocket.delete(sock);
      this.emit(s.hostSocket, EV.CTRL_STATUS, { connected: false, nickname: s.nickname });
      if (s.state === "PLAYING") { s.paused = true; this._broadcast(s); }
      if (["DICE_READY", "PLAYER_CONNECTED"].includes(s.state)) { this._go(s, "WAITING_FOR_CONNECTION"); this._broadcast(s); }
      this._timer(s, "ctrlGrace", this.timing.controllerGrace, () => {
        if (!s.controllerSocket) { if (s.state === "WAITING_FOR_CONNECTION" && !s.controllerToken) return; this._close(s, "controller-lost"); }
      });
    } else if (s.hostSocket === sock) {
      this.bySocket.delete(sock); s.hostSocket = null;
      this._timer(s, "hostGrace", this.timing.hostGrace, () => this._close(s, "host-lost"));
    }
  }
  sweep() { const t = this.now(); for (const s of [...this.sessions.values()]) if (t - s.createdAt > this.timing.sessionTtl) this._close(s, "expired"); }
}
module.exports = { ArcadeCore, NICK_RE };
