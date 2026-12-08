# Testing report

Run in an **offline sandbox** (no npm registry access). What that means is stated honestly below.

## What ran and passed
| Suite | Result | What it covers |
|---|---|---|
| `npm test` → `tests/core.test.js` (real server logic, no mocks of the logic itself) | **24 / 24** | full state walk; illegal transitions; dice before connect / double roll; input only while PLAYING from the owning phone with whitelisted actions; rate limit; duplicate / foreign / garbage score submission; foreign session control; nickname validation; reconnect token + seat hijack; controller drop → pause → resume / grace expiry; host reconnect; fallback timers; TTL sweep; **fair dice when weights are equal (χ² on 6000 rolls)**; `dice.json` valid, fun games weighted above tricky ones, draws follow the configured weights (χ² on 20000 rolls); dice result = broadcast result; reward tiers + normalisation from config; ranking, personal best, ties, overall = normalised only; auto-reset vs facilitator confirm; reset leaves no residue; JSON persistence + corrupt-file recovery; QR base-URL rules (Render / LAN / PUBLIC_URL) |
| `tests/e2e.py` (Chromium: 1920×900 laptop page + 844×390 touch phone page, real WebSocket traffic) | **160 / 160** | boot + QR; page refresh keeps session; bad nickname; 2nd phone refused; host & phone socket drops; **all six games played in sequence on one never-refreshed laptop page**: dice reveal matches server choice, intro + lazy load, countdown, controls locked → unlocked, canvas non-blank, **each game's real phone buttons change real game state** (move, hole tap, shoot, jump/slide, colour buttons, tap-on-cue), scoring, heart loss, game over → exactly one result → leaderboard → reward confirm (button and Enter) → fresh QR; Don't-Press-It layout follows stage (2→3→4 buttons); controller drop mid-game pauses, auto-rejoins, resumes; facilitator ↻ reset mid-game and from idle; after 8 consecutive players: no running game loop, game assets/audio buffers released, no stuck sounds; **zero page errors and zero asset/audio load warnings** |
| `tests/e2e_default_rewards.py` | 4 / 4 | default reward config: score 0 → Participation → no confirmation needed → auto-advance to the next QR; leaderboard row written to disk |

Real bugs found by these tests and fixed: reward tier rounding (69.95 % promoted to 70 %); host stuck on the "NEXT PLAYER" screen when reset from the idle QR screen; the original "Not Found" QR problem (QR link now follows the page's own domain).

## Not verified / limitations
1. **Real `socket.io`, `qrcode` and `npm install` never ran here.** The browser/E2E tests used a tiny test-only stand-in (`tests/shims/`, built on `ws`) that implements just the Socket.IO calls the server uses, and a placeholder QR image. The code uses only basic, long-stable APIs (`on`, `emit` + ack, `to(id).emit`, `handshake.headers`), but **the first thing to do is `npm install && npm start` and scan the real QR once.** To run the browser tests against the real stack, replace `window.__shimSocket._drop()` in `tests/e2e.py` with `window.<yourSocket>.io.engine.close()` (the drop simulation is the only shim-specific line) and start the server normally with `ALLOW_TEST_HOOKS=1 FORCE_GAME_SEQUENCE=… TIME_SCALE=0.25`.
2. **No real phone, real Wi-Fi, Safari/Firefox or Windows run.** Touch was emulated in Chromium. iOS Safari multi-touch (hold ◀ while tapping 🔥) is untested.
3. **Sound was not heard.** Tests confirm audio contexts run, all WAV files decode (no warnings) and sounds don't stack, but nobody listened. Games 3–6, dice and menus use code-synthesised placeholders (the packs shipped no audio files).
4. **Game balance is untuned.** Targets in `rewards.json`, scoring and difficulty curves are first guesses; tests played a few seconds with time compressed (`TIME_SCALE=0.25`), never a full 60 s human run.
5. **Reaction Trap timing** removes an *estimated* half round-trip (ping measured every 2.5 s). Expect roughly ±20–40 ms uncertainty over Wi-Fi/mobile data; not calibrated against hardware.
6. **Trust model**: the laptop reports its own score (range-checked only).
7. **Persistence**: JSON file; ephemeral on Render free unless a disk + `DATA_DIR` is used. Single server instance only.
8. Soak length: 8 consecutive sessions, not hours. Google Fonts load from the internet (system fonts are the fallback offline).
9. Visuals reviewed from screenshots only; sizing assumes a 16:9 laptop browser (letterboxed otherwise).
