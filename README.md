# NEUROCADE — unified school arcade

One laptop = the arcade screen. One phone = the wireless controller (no app install).
Six mini-games, one flow, one leaderboard, configurable rewards.

```
SCAN QR → CONNECT PHONE → ROLL DICE → GAME REVEALED → INTRO → COUNTDOWN → PLAY → GAME OVER → LEADERBOARD → REWARD → NEXT PLAYER
```

## Run it (local)
Needs Node.js 18+.
```bash
npm install
npm start            # http://localhost:3000
```
1. Open `http://localhost:3000` on the laptop (full-screen, F11). Click **POWER ON** once (browsers need one click before they allow sound).
2. Scan the QR with a phone on the **same Wi-Fi**. (If the QR shows a `localhost` link it can't work; the server swaps in your laptop's LAN address automatically when you open the page via `localhost`.)
3. Enter a nickname on the phone, tap **ROLL THE DICE**, play.

If the phone can't connect: same Wi-Fi? firewall allows Node on private networks? router "client isolation" off?

## Deploy online (Render / Railway)
1. Push this folder to GitHub (the repo root must contain `package.json`, `server/`, `client/`, `shared/`).
2. Render → New Web Service → build `npm install`, start `npm start` (or use `render.yaml`).
3. **Do not set `PUBLIC_URL`** (or delete it if you set one earlier). The QR link follows the domain the laptop page is opened on. A wrong `PUBLIC_URL` is what caused the earlier "Not Found" on the phone.
4. Open the public URL on the laptop, click POWER ON, scan with a phone **on mobile data** to prove it works.
- One instance only (sessions live in memory). Free Render services sleep after ~15 min idle: open the page a minute before the event.
- Render's free disk is wiped on every restart/deploy → leaderboard resets. For a persistent board attach a disk and set `DATA_DIR` to its mount path.

## Environment variables
| Variable | Default | Purpose |
|---|---|---|
| `PORT` | 3000 | HTTP port (Render sets it) |
| `PUBLIC_URL` | *(empty)* | Force the base URL inside the QR. Normally leave empty |
| `DATA_DIR` | `./database` | Where `leaderboard.json` is stored |
| `REWARDS_FILE` | `server/config/rewards.json` | Alternative reward config |
| `DICE_FILE` | `server/config/dice.json` | Alternative dice-odds file |
| `TIMING_JSON` | *(empty)* | JSON overrides for server timers, e.g. `{"autoReset":20000,"controllerGrace":45000}` |
| `ALLOW_TEST_HOOKS` | *(unset)* | **Tests only.** Enables `TIME_SCALE` + `FORCE_GAME_SEQUENCE`. Never set in production |

## Rewards (one config file)
`server/config/rewards.json`: per-game **target score**, tiers by **% of target**, prize text, and whether the facilitator must confirm.
Score calculation and reward eligibility are separate: games only report a score; the server decides the tier. Defaults: ≥100% Champion, ≥70% Near-win (both need confirmation), otherwise Participation (auto next player).
Use fixed, school-approved prizes only; no money or betting. Targets are illustrative: **playtest and adjust them.**
At the reward screen the facilitator clicks **REWARD GIVEN · NEXT PLAYER** or presses **Enter**. The small **↻** button (bottom right of the laptop) cancels everything and shows a fresh QR (click twice to confirm).

## Games and phone controls
| Dice | Game | Phone |
|---|---|---|
| 1 | Number Catcher (multiplication) | ◀ ▶ |
| 2 | Math Whack | 6 hole buttons (3×2, same layout as the holes) |
| 3 | Element Shooter (chemistry) | ◀ ▶ 🔥 |
| 4 | Dino Discovery (nutrient runner) | ⬆ JUMP ⬇ SLIDE |
| 5 | Don't Press It! | 2–4 colour buttons, changing per stage |
| 6 | Reaction Trap | one big TAP button |

The dice result is chosen **by the server** (crypto RNG). Odds come from `server/config/dice.json` (relative weights; default 22/22/22/16/9/9 so the three fun games come up most and the two tricky ones least; set all to 1 for a fair dice). The laptop's 3D cube only lands on the already-chosen face.

## Project layout
```
server/   index.js (HTTP + Socket.IO)  core.js (sessions, state machine, dice, scoring, rewards, leaderboard)  store.js  url.js  config/rewards.json
shared/   constants.js (states, legal transitions, games, event names; used by server AND browser)
client/   index.html (laptop)  controller.html (phone)  arcade/ (managers.js shared systems, app.js screens)  games/<id>/game.js  controller/  css/  assets/
database/ leaderboard.json (created at runtime)
tests/    core.test.js (unit)  e2e.py + e2e_default_rewards.py (real-browser)  shims/ (offline test stand-ins)
docs/     INTEGRATION_AUDIT.md  TESTING_REPORT.md  FILES.md
tools/    prepare_assets.py (how supplied packs were sliced into client/assets)
```
Shared systems (`client/arcade/managers.js`): Assets, Audio (polyphony cap, per-sound cooldown, synth fallback), VFX (sprite sheets, particles, floating text, flash, shake), Health, Score/combo, Timer, Difficulty, `ArcadeGame` base class, `GameManager` (lazy-loads one game, one loop, unloads and releases its assets/audio).

## Tests
```bash
npm test                      # 24 unit tests, no browser needed
```
Browser tests (Playwright for Python + Chromium) drive a real laptop page and a phone-sized page. See `docs/TESTING_REPORT.md`.

## Known limits (read before event day)
See `docs/TESTING_REPORT.md` → "Not verified / limitations". Short version: test once on the real laptop, real phone and real network; game balance and reward targets need playtesting.
