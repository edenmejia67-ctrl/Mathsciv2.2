"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), os = require("os"), path = require("path");
const { ArcadeCore } = require("../server/core");
const { Store } = require("../server/store");
const NC = require("../shared/constants");
const rewards = require("../server/config/rewards.json");

function make(opts = {}) {
  const log = []; const store = opts.store || new Store(null);
  const core = new ArcadeCore(Object.assign({ store, rewards, emit: (to, ev, p) => log.push({ to, ev, p }), timing: { diceFallback: 30, introFallback: 30, countdownFallback: 30, controllerGrace: 50, hostGrace: 80, autoReset: 40, resultFallback: 30 } }, opts));
  return { core, log, store };
}
function toPlaying(core, host = "H", ctl = "C", nick = "Ada", game) {
  const r = core.hostCreate(host); assert.ok(r.ok);
  const j = core.controllerJoin(ctl, { code: r.code, nickname: nick }); assert.ok(j.ok, JSON.stringify(j));
  const d = core.controllerDice(ctl); assert.ok(d.ok);
  assert.ok(core.hostDiceDone(host).ok); assert.ok(core.hostIntroDone(host).ok); assert.ok(core.hostCountdownDone(host).ok);
  return { r, j, d, s: core.sessions.get(r.sessionId) };
}
const wait = ms => new Promise(r => setTimeout(r, ms));

test("full happy path walks every state in order", () => {
  const { core } = make({ forcedSequence: ["math-whack"] });
  const seen = [];
  const r = core.hostCreate("H"); seen.push(core.sessions.get(r.sessionId).state);
  core.controllerJoin("C", { code: r.code, nickname: "Ada" }); const s = core.sessions.get(r.sessionId); seen.push(s.state);
  core.controllerDice("C"); seen.push(s.state);
  core.hostDiceDone("H"); seen.push(s.state);
  core.hostIntroDone("H"); seen.push(s.state);
  core.hostCountdownDone("H"); seen.push(s.state);
  const res = core.hostResult("H", { score: 1800, durationMs: 60000, metrics: [{ label: "Accuracy", value: "90%" }] }); seen.push(s.state);
  assert.ok(res.ok); assert.equal(res.result.gameId, "math-whack");
  core.hostLeaderboardSeen("H"); seen.push(s.state);
  assert.deepEqual(seen, ["WAITING_FOR_CONNECTION", "DICE_READY", "DICE_ROLLING", "GAME_INTRO", "COUNTDOWN", "PLAYING", "RESULT_SAVED", "REWARD_CONFIRMATION"]);
  assert.ok(core.hostRewardConfirm("H").ok);
  assert.equal(core.sessions.size, 0, "session destroyed after reward confirmation");
  assert.equal(core.byCode.size, 0);
});

test("cannot roll dice before a phone is connected, or before DICE_READY", () => {
  const { core } = make();
  const r = core.hostCreate("H");
  assert.equal(core.controllerDice("nobody").ok, false);
  core.controllerJoin("C", { code: r.code, nickname: "Bo" });
  assert.ok(core.controllerDice("C").ok);
  const again = core.controllerDice("C"); assert.equal(again.ok, false, "double roll blocked"); assert.equal(again.code, "BAD_STATE");
});

test("gameplay input is only relayed in PLAYING, from the owning controller, with whitelisted actions", () => {
  const { core, log } = make({ forcedSequence: ["number-catcher"] });
  const r = core.hostCreate("H"); core.controllerJoin("C", { code: r.code, nickname: "Cy" });
  assert.equal(core.controllerInput("C", { action: "left", pressed: true }), false, "not playing yet");
  core.controllerDice("C"); core.hostDiceDone("H"); core.hostIntroDone("H"); core.hostCountdownDone("H");
  assert.equal(core.controllerInput("C", { action: "left", pressed: true }), true);
  assert.equal(core.controllerInput("C", { action: "shoot", pressed: true }), false, "shoot is not a Number Catcher action");
  assert.equal(core.controllerInput("C", { action: "__proto__", pressed: true }), false);
  assert.equal(core.controllerInput("EVIL", { action: "left", pressed: true }), false, "other socket");
  assert.equal(log.filter(l => l.ev === NC.EV.INPUT).length, 1);
});

test("input is rate limited", () => {
  const { core } = make({ forcedSequence: ["reaction-trap"] }); toPlaying(core);
  let ok = 0; for (let i = 0; i < 200; i++) if (core.controllerInput("C", { action: "tap", pressed: true })) ok++;
  assert.ok(ok <= 80, "got " + ok);
});

test("input blocked during leaderboard / after game over", () => {
  const { core } = make({ forcedSequence: ["number-catcher"] }); toPlaying(core);
  core.hostResult("H", { score: 100, durationMs: 1000 });
  assert.equal(core.controllerInput("C", { action: "left", pressed: true }), false);
});

test("scores cannot be submitted twice, from a non-host, out of state, or with garbage", () => {
  const { core } = make({ forcedSequence: ["number-catcher", "number-catcher"] }); toPlaying(core);
  assert.equal(core.hostResult("C", { score: 5, durationMs: 1 }).ok, false, "controller cannot submit");
  assert.equal(core.hostResult("H", { score: -5, durationMs: 1 }).ok, false);
  assert.equal(core.hostResult("H", { score: "abc", durationMs: 1 }).ok, false);
  assert.equal(core.hostResult("H", { score: 1e9, durationMs: 1 }).ok, false);
  assert.ok(core.hostResult("H", { score: 500, durationMs: 1000 }).ok);
  const dup = core.hostResult("H", { score: 900, durationMs: 1000 }); assert.equal(dup.ok, false);
  assert.equal(core.store.all().length, 1);
});

test("cannot control another player's session", () => {
  const { core } = make({ forcedSequence: ["math-whack"] });
  const a = core.hostCreate("H1"), b = core.hostCreate("H2");
  core.controllerJoin("C1", { code: a.code, nickname: "A" }); core.controllerJoin("C2", { code: b.code, nickname: "B" });
  assert.equal(core.controllerJoin("C3", { code: a.code, nickname: "Thief" }).ok, false, "second phone rejected");
  assert.equal(core.hostDiceDone("H2").ok, false, "host2 cannot advance dice (not rolling)");
  core.controllerDice("C1");
  assert.equal(core.sessions.get(b.sessionId).state, "DICE_READY", "session B untouched");
  assert.equal(core.hostReset("C1").ok, false, "controller cannot reset");
});

test("nickname validation", () => {
  const { core } = make(); const r = core.hostCreate("H");
  for (const bad of ["", "   ", "<script>", "x".repeat(40), "a/b"]) assert.equal(core.controllerJoin("C", { code: r.code, nickname: bad }).ok, false, bad);
  assert.ok(core.controllerJoin("C", { code: r.code, nickname: "Zoë 7" }).ok);
});

test("wrong / lowercase code handling", () => {
  const { core } = make(); const r = core.hostCreate("H");
  assert.equal(core.controllerJoin("C", { code: "ZZZZZ", nickname: "A" }).code, "NO_SESSION");
  assert.ok(core.controllerJoin("C", { code: r.code.toLowerCase(), nickname: "A" }).ok);
});

test("controller can reconnect with its token; stranger cannot take the seat", () => {
  const { core } = make({ forcedSequence: ["dino-discovery"] });
  const r = core.hostCreate("H"); const j = core.controllerJoin("C", { code: r.code, nickname: "Re" });
  core.disconnect("C");
  assert.equal(core.controllerJoin("X", { code: r.code, nickname: "Stranger" }).ok, false);
  const back = core.controllerJoin("C2", { code: r.code, controllerToken: j.controllerToken });
  assert.ok(back.ok); assert.equal(back.nickname, "Re");
  assert.ok(core.controllerDice("C2").ok);
});

test("controller drop during PLAYING pauses, reconnect resumes, grace expiry closes", async () => {
  const { core, log } = make({ forcedSequence: ["number-catcher", "number-catcher"] });
  const { s, j, r } = toPlaying(core);
  core.disconnect("C"); assert.equal(s.paused, true);
  assert.equal(core.controllerInput("C", { action: "left", pressed: true }), false);
  assert.ok(core.controllerJoin("C9", { code: r.code, controllerToken: j.controllerToken }).ok);
  assert.equal(s.paused, false);
  core.disconnect("C9"); await wait(90);
  assert.equal(core.sessions.size, 0, "closed after grace");
  assert.ok(log.some(l => l.ev === NC.EV.KICK && l.p.reason === "controller-lost"));
});

test("host reconnect restores session; host grace expiry cleans up", async () => {
  const { core } = make();
  const r = core.hostCreate("H"); core.controllerJoin("C", { code: r.code, nickname: "Hh" });
  core.disconnect("H");
  assert.ok(core.hostRejoin("H2", { sessionId: r.sessionId, hostToken: r.hostToken }).ok);
  assert.equal(core.hostRejoin("H3", { sessionId: r.sessionId, hostToken: "bad" }).ok, false);
  core.disconnect("H2"); await wait(120); assert.equal(core.sessions.size, 0);
});

test("fallback timers keep a stuck host from freezing the booth", async () => {
  const { core } = make({ forcedSequence: ["reaction-trap"] });
  const r = core.hostCreate("H"); core.controllerJoin("C", { code: r.code, nickname: "T" }); core.controllerDice("C");
  await wait(150); assert.equal(core.sessions.get(r.sessionId).state, "PLAYING");
});

test("session TTL sweep", () => {
  let t = 0; const { core } = make({ now: () => t }); core.hostCreate("H"); t = core.timing.sessionTtl + 1; core.sweep(); assert.equal(core.sessions.size, 0);
});

test("dice: all six games equally likely (chi-square, 6000 rolls) and rolling is server side", () => {
  const { core } = make(); const counts = {}; for (const g of NC.GAMES) counts[g.id] = 0;
  for (let i = 0; i < 6000; i++) { counts[core._pickGame().id]++; }
  const exp = 1000; const chi = Object.values(counts).reduce((a, c) => a + (c - exp) ** 2 / exp, 0);
  assert.ok(chi < 20.5, `chi2=${chi.toFixed(2)} counts=${JSON.stringify(counts)}`);   // df=5, p=0.001
});

test("dice result broadcast matches the stored game (animation only reveals it)", () => {
  const { core, log } = make(); const r = core.hostCreate("H"); core.controllerJoin("C", { code: r.code, nickname: "D" });
  core.controllerDice("C"); const s = core.sessions.get(r.sessionId); const ev = log.find(l => l.ev === NC.EV.DICE_RESULT);
  assert.equal(ev.p.gameId, s.game); assert.equal(ev.p.face, NC.GAME_BY_ID[s.game].dice);
});

test("weights are configurable", () => {
  const { core } = make({ weights: { "reaction-trap": 1000000 } });
  let n = 0; for (let i = 0; i < 200; i++) if (core._pickGame().id === "reaction-trap") n++; assert.ok(n > 190);
});

test("normalisation, reward tiers and thresholds come from config only", () => {
  const { core } = make();
  assert.equal(core.evaluateReward("number-catcher", 2000).tier, "champion");
  assert.equal(core.evaluateReward("number-catcher", 1400).tier, "near-win");
  assert.equal(core.evaluateReward("number-catcher", 1399).tier, "participation");
  assert.equal(core.evaluateReward("number-catcher", 0).eligible, false);
  assert.equal(core.normalize("number-catcher", 2000), Math.round(1 / 1.5 * 1000));
  assert.equal(core.normalize("number-catcher", 99999), 1000, "capped");
  const custom = make({ rewards: Object.assign({}, rewards, { targets: Object.assign({}, rewards.targets, { "number-catcher": 100 }) }) });
  assert.equal(custom.core.evaluateReward("number-catcher", 100).tier, "champion");
});

test("leaderboard: per-game ranking, personal best, ties, overall uses normalised points only", () => {
  const { core, store } = make();
  const play = (id, nick, score, game) => { const c = make({ store, forcedSequence: [game] }).core; toPlaying(c, "H" + id, "C" + id, nick); return c.hostResult("H" + id, { score, durationMs: 5000 }).result; };
  const a = play(1, "Ann", 1000, "number-catcher"), b = play(2, "Ben", 1500, "number-catcher"), c = play(3, "Ann", 1200, "number-catcher");
  assert.equal(a.rank, 1); assert.equal(b.rank, 1); assert.equal(c.rank, 2);
  assert.equal(a.personalBest, true); assert.equal(c.personalBest, true);
  const d = play(4, "Ann", 500, "number-catcher"); assert.equal(d.personalBest, false);
  const e = play(5, "Ann", 2200, "reaction-trap");
  const s = core.sessions.size; const board = core.boardFor({ id: "x", game: "reaction-trap", result: e });
  assert.equal(board.byGame["number-catcher"][0].playerName, "Ben");
  assert.equal(board.byGame["reaction-trap"].length, 1);
  assert.ok(board.overall.every((r, i, arr) => i === 0 || arr[i - 1].normalizedPoints >= r.normalizedPoints));
  assert.equal(new Set(board.overall.map(r => r.playerName.toLowerCase())).size, board.overall.length, "one row per player");
});

test("non-eligible result auto-resets for the next player; eligible waits for facilitator", async () => {
  const lo = make({ forcedSequence: ["number-catcher"] }); toPlaying(lo.core); lo.core.hostResult("H", { score: 10, durationMs: 1 });
  await wait(150); assert.equal(lo.core.sessions.size, 0, "participation tier auto closes");
  const hi = make({ forcedSequence: ["number-catcher"] }); toPlaying(hi.core); hi.core.hostResult("H", { score: 2500, durationMs: 1 });
  await wait(150); assert.equal([...hi.core.sessions.values()][0].state, "REWARD_CONFIRMATION");
  assert.ok(hi.core.hostRewardConfirm("H").ok); assert.equal(hi.core.hostRewardConfirm("H").ok, false);
});

test("reset leaves no residue: new session gets a fresh code and no leaked nickname", () => {
  const { core } = make({ forcedSequence: ["number-catcher"] });
  const a = toPlaying(core, "H", "C", "Secret"); core.hostReset("H");
  assert.equal(core.controllerJoin("C", { code: a.r.code, nickname: "x" }).code, "NO_SESSION");
  const b = core.hostCreate("H"); assert.notEqual(b.sessionId, a.r.sessionId);
  assert.equal(core.sessions.get(b.sessionId).nickname, null);
});

test("persistence: leaderboard survives restart, atomic write leaves no temp file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nc-")); const store = new Store(dir);
  const { core } = make({ store, forcedSequence: ["math-whack"] }); toPlaying(core); core.hostResult("H", { score: 777, durationMs: 1 });
  const again = new Store(dir); assert.equal(again.all().length, 1); assert.equal(again.all()[0].score, 777);
  assert.ok(!fs.existsSync(path.join(dir, "leaderboard.json.tmp")));
  fs.writeFileSync(path.join(dir, "leaderboard.json"), "{broken"); assert.equal(new Store(dir).all().length, 0, "corrupt file does not crash");
});

test("QR base URL: PUBLIC_URL wins, https proxies follow their own domain, localhost falls back to the LAN address", () => {
  const { buildBaseUrl } = require("../server/url"); const lan = "192.168.1.20", port = 3000;
  assert.equal(buildBaseUrl({ publicUrl: "https://a.onrender.com/", headers: { host: "x" }, lan, port }), "https://a.onrender.com");
  assert.equal(buildBaseUrl({ headers: { host: "mathsciv1-1.onrender.com", "x-forwarded-proto": "https" }, lan, port }), "https://mathsciv1-1.onrender.com");
  assert.equal(buildBaseUrl({ headers: { host: "internal:10000", "x-forwarded-proto": "https", "x-forwarded-host": "pub.example.com" }, lan, port }), "https://pub.example.com");
  assert.equal(buildBaseUrl({ headers: { host: "localhost:3000" }, lan, port }), "http://192.168.1.20:3000");
  assert.equal(buildBaseUrl({ headers: { host: "127.0.0.1:3000" }, lan, port }), "http://192.168.1.20:3000");
  assert.equal(buildBaseUrl({ headers: { host: "192.168.1.20:3000" }, lan, port }), "http://192.168.1.20:3000");
});

test("dice.json: valid weights, fun games favoured over the tricky ones, real draws follow the weights (chi-square)", () => {
  const w = require("../server/config/dice.json").weights; const ids = NC.GAMES.map(g => g.id);
  assert.deepEqual(Object.keys(w).sort(), ids.slice().sort()); assert.ok(ids.every(id => w[id] > 0));
  assert.ok(Math.min(w["number-catcher"], w["math-whack"], w["element-shooter"]) > Math.max(w["dont-press-it"], w["reaction-trap"]), "fun games weighted above tricky games");
  const { core } = make({ weights: w }); const N = 20000, c = {}; ids.forEach(i => c[i] = 0); for (let i = 0; i < N; i++) c[core._pickGame().id]++;
  const tot = ids.reduce((a, i) => a + w[i], 0); const chi = ids.reduce((a, i) => { const e = N * w[i] / tot; return a + (c[i] - e) ** 2 / e; }, 0);
  assert.ok(chi < 20.5, `chi2=${chi.toFixed(1)} ${JSON.stringify(c)}`);
});
