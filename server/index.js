"use strict";
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { Server } = require("socket.io");
const QRCode = require("qrcode");
const NC = require("../shared/constants");
const { ArcadeCore } = require("./core");
const { Store } = require("./store");
const { EV } = NC;

const ROOT = path.join(__dirname, "..");
const PORT = Number(process.env.PORT || 3000);
const PUBLIC_URL = (process.env.PUBLIC_URL || "").replace(/\/$/, "");
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, "database");
const TEST_HOOKS = process.env.ALLOW_TEST_HOOKS === "1";            // never set in production
const rewards = JSON.parse(fs.readFileSync(process.env.REWARDS_FILE || path.join(__dirname, "config", "rewards.json"), "utf8"));
const dice = JSON.parse(fs.readFileSync(process.env.DICE_FILE || path.join(__dirname, "config", "dice.json"), "utf8"));
const timing = process.env.TIMING_JSON ? JSON.parse(process.env.TIMING_JSON) : {};
let weights = {}; try { if (process.env.DICE_WEIGHTS) weights = JSON.parse(process.env.DICE_WEIGHTS); } catch (e) { console.error("[config] DICE_WEIGHTS is not valid JSON, using equal odds"); }
const forced = TEST_HOOKS && process.env.FORCE_GAME_SEQUENCE ? process.env.FORCE_GAME_SEQUENCE.split(",") : [];
const TIME_SCALE = TEST_HOOKS ? Number(process.env.TIME_SCALE || 1) : 1;

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".gif": "image/gif", ".ico": "image/x-icon" };
function staticHandler(req, res) {
  const url = new URL(req.url, "http://x"); let p = decodeURIComponent(url.pathname);
  if (p === "/health") { res.writeHead(200, { "Content-Type": "text/plain" }); return res.end("ok"); }
  if (p === "/config.json") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    return res.end(JSON.stringify({ games: NC.GAMES, timeScale: TIME_SCALE, testHooks: TEST_HOOKS, rewardTiers: rewards.tiers.map(t => ({ id: t.id, label: t.label })) }));
  }
  if (p === "/") p = "/index.html";
  const base = p.startsWith("/shared/") ? ROOT : path.join(ROOT, "client");
  const file = path.normalize(path.join(base, p));
  const allowed = p.startsWith("/shared/") ? path.join(ROOT, "shared") : path.join(ROOT, "client");
  if (!file.startsWith(allowed + path.sep) && file !== allowed) { res.writeHead(403); return res.end("Forbidden"); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found"); }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Content-Length": st.size,
      "Cache-Control": p.startsWith("/assets/") ? "public, max-age=86400" : "no-cache" });
    fs.createReadStream(file).pipe(res);
  });
}

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) for (const n of list || []) if (n.family === "IPv4" && !n.internal) return n.address;
  return "localhost";
}

const server = http.createServer(staticHandler);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000, maxHttpBufferSize: 1e5 });
const core = new ArcadeCore({ store: new Store(DATA_DIR), rewards, timing, weights: dice.weights, weights, forcedSequence: forced, emit: (sid, ev, p) => io.to(sid).emit(ev, p) });
setInterval(() => core.sweep(), 60000).unref();

const { buildBaseUrl } = require("./url");
const baseUrl = socket => buildBaseUrl({ publicUrl: PUBLIC_URL, headers: socket.handshake.headers, lan: lanAddress(), port: PORT });

io.on("connection", socket => {
  const ack = (cb, v) => { if (typeof cb === "function") cb(v); };
  socket.on(EV.HOST_CREATE, async (_, cb) => {
    const r = core.hostCreate(socket.id); if (!r.ok) return ack(cb, r);
    const controllerUrl = `${baseUrl(socket)}/controller.html?code=${r.code}`;
    let qr = null; try { qr = await QRCode.toDataURL(controllerUrl, { margin: 1, width: 320, errorCorrectionLevel: "M" }); } catch (e) { console.error("[qr]", e.message); }
    ack(cb, Object.assign(r, { controllerUrl, qr }));
  });
  socket.on(EV.HOST_REJOIN, (p, cb) => ack(cb, core.hostRejoin(socket.id, p || {})));
  socket.on(EV.HOST_DICE_DONE, (_, cb) => ack(cb, core.hostDiceDone(socket.id)));
  socket.on(EV.HOST_INTRO_DONE, (_, cb) => ack(cb, core.hostIntroDone(socket.id)));
  socket.on(EV.HOST_COUNTDOWN_DONE, (_, cb) => ack(cb, core.hostCountdownDone(socket.id)));
  socket.on(EV.HOST_RESULT, (p, cb) => ack(cb, core.hostResult(socket.id, p || {})));
  socket.on(EV.HOST_LEADERBOARD_SEEN, (_, cb) => ack(cb, core.hostLeaderboardSeen(socket.id)));
  socket.on(EV.HOST_REWARD_CONFIRM, (_, cb) => ack(cb, core.hostRewardConfirm(socket.id)));
  socket.on(EV.HOST_RESET, (_, cb) => ack(cb, core.hostReset(socket.id)));
  socket.on(EV.HOST_UI, (p, cb) => ack(cb, core.hostUi(socket.id, p || {})));
  socket.on(EV.HOST_PING, p => { const s = core.sessions.get(core.bySocket.get(socket.id)); if (s && s.hostSocket === socket.id && s.controllerSocket) io.to(s.controllerSocket).emit(EV.PING, { t: Number(p && p.t) || 0 }); });
  socket.on(EV.CTRL_PONG, p => { const s = core.sessions.get(core.bySocket.get(socket.id)); if (s && s.controllerSocket === socket.id) io.to(s.hostSocket || "").emit(EV.PONG, { t: Number(p && p.t) || 0 }); });
  socket.on(EV.CTRL_JOIN, (p, cb) => ack(cb, core.controllerJoin(socket.id, p || {})));
  socket.on(EV.CTRL_DICE, (_, cb) => ack(cb, core.controllerDice(socket.id)));
  socket.on(EV.CTRL_INPUT, p => core.controllerInput(socket.id, p));
  socket.on("disconnect", () => core.disconnect(socket.id));
});

if (require.main === module) {
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`NEUROCADE listening on :${PORT}  (data: ${DATA_DIR})`);
    console.log(PUBLIC_URL ? `QR links use PUBLIC_URL=${PUBLIC_URL}` : "QR links follow the host page's own domain.");
  });
}
module.exports = { server, io, core };
