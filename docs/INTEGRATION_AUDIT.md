# Integration audit & assessment

## A. What was supplied (inventory)
| Item | Contents | Used how |
|---|---|---|
| Earlier prototype (`host.js`, `controller.js`, `server.js`, html/css) | Express + Socket.IO + qrcode; six *simplified* canvas mini-games; one phone per session; no dice, no nickname, no leaderboard | Mechanics and Socket.IO choice kept; rewritten into the new architecture (it was the only game source code supplied) |
| Game 1 Number Catcher pack | notebook background, pencil idle/run sprites, 4 VFX sets (8 frames), 9 WAV SFX, docs | sprites, bg, VFX (re-packed as sheets), 8 of 9 WAVs |
| Game 2 Math Whack pack | garden bg, 5 mole sprites, pop/hit sheets, 5 VFX sheets, UI hearts, 12 WAV SFX | all but `ui_tap.wav` |
| Game 3 Element Shooter pack | space bg, ship thrust sheet, comets, drones, laser, 4 power-up icons, 10 VFX sheets, hearts. **No audio files (source links only)** | all except boss sprite, enemy pulse, some VFX |
| Game 4 Dino Discovery | **4 flattened PNG posters, no zip, no audio**. Only `Chibi_Dinosaur_Animation_Sprite_Sheet-1.png` is a true sprite sheet | 12 dino frames sliced from it; vitamin A–E icons circle-cropped from poster 3 |
| Game 5 Don't Press It | 4 colour buttons × idle/pressed/glow, panels, hearts, 4 VFX sequences. **No audio files** | buttons, bg (2×2 layout follows the glows painted in it), hearts, VFX |
| Game 6 Reaction Trap | one sprite atlas (cars, gantry, traffic light, target robot, FX, medal), docs. **No audio files** | 13 regions cropped and trimmed |
| Dice machine landing page, QR host lobby (×2 identical zips) | art + static HTML | `arcade-lobby.jpg`, `dice-art.jpg`, `arcade-background.jpg` reused; their HTML/CSS redone as live screens |
| Shared leaderboard pack | stage bg, SVGs, 5 VFX sheets, 9 WAV SFX, data-contract docs | bg, VFX, 9 WAVs; ranking rules followed (per-game ranks; overall = normalised points) |
| `NEUROCADE_Master…prompt` | the specification | followed, deviations below |

## B. Missing / replaced (nothing was faked as supplied art)
* **Audio for games 3, 4, 5, 6, dice, menus**: not in the packs. Replaced by small **WebAudio synth sounds written in code** (`Audio.synth`). Drop WAVs into `client/assets/<game>/audio/` and list them in that game's `meta.audio` under keys like `element-shooter/correct`; they take priority automatically.
* **Dino**: no separate obstacle/background/power-up sprites exist. Rocks, branch, parallax hills, power-up badges are drawn in code; junk food uses emoji. Supplied art is chibi-cartoon, not pixel art, so "pixel-art look" from the spec was not applied.
* **Number Catcher answer cards**: supplied cards have the number baked in (12, 35, …), so cards are drawn in code in the same notebook style.
* **Reaction Trap** scenario names: F9 launch, traffic light, target lock, drag strip (the "drag" trial is the fake-out trial).

## C. Conflicts found and the smallest change taken
| Conflict | Resolution |
|---|---|
| Prototype: phone could start games, laptop dropdown chose the game | Server state machine; dice chosen server-side; no dropdown |
| Prototype `host:game` accepted any state | Replaced by validated transitions (`shared/constants.js`) |
| Express dependency only served static files | Removed; Node `http` static handler (fewer dependencies) |
| Spec wants SQLite-like "database" | Plain JSON file with atomic writes (no native build on Render); `DATA_DIR` for persistence |
| Math Whack README: empty-hole tap costs a heart | Default softened to combo reset + 40 pts (booth friendliness). `EMPTY_HOLE_COSTS_HEART` in `client/games/math-whack/game.js` restores the original |
| Phone landscape | Browsers cannot force it; portrait shows a "rotate" overlay in-game; a lock is attempted where supported |

## D. Architecture
Server (`server/core.js`) owns sessions, the legal-transition table, dice, input relay rules, score submission, ranking, rewards, expiry. Laptop owns rendering and game logic, then submits **one** result. Phone sends only whitelisted input actions, relayed solely while `PLAYING`.
Trust model: the laptop is trusted to report its own score (server range-checks and rate-limits but cannot re-simulate a game). Fine for a supervised booth, not for an open internet contest.

States and legal transitions: see `shared/constants.js` (`TRANSITIONS`). Timers fall back automatically if the laptop animation stalls (dice 7 s, intro 12 s, countdown 6 s, result 15 s).

## E. Game rule summary (all values tunable in each `game.js`)
1. **Number Catcher** – question stays on screen; 3–4 falling cards; correct +100×combo, wrong catch or missed answer −1 heart; 5 difficulty levels by time; 60 s or 0 hearts.
2. **Math Whack** – 6 holes; normal/decoy/golden(+300)/scientist(+200, heals)/bomb; wrong mole or bomb −1 heart; ops grow from +/− to ×, ÷.
3. **Element Shooter** – 5 prompt types (symbol, atomic number, name, element class, metal/non-metal), exactly one correct comet; wrong shot −1 heart; streak of 3 drops one of 4 power-ups; drones from level 3.
4. **Dino Discovery** – jump/slide; rock/branch/junk damage; vitamins +25; arcade power-ups Ca shield, K tough 5 s, Carb speed+2× score 5 s, Protein +1 heart, Fe double-jump 8 s (game effects, not nutrition claims).
5. **Don't Press It!** – press / don't press / opposite / remember sequence / mid-round instruction swap / fake countdown; buttons grow 2→3→4 by stage; Stroop-coloured text from level 3.
6. **Reaction Trap** – 3 trials, every wait randomised, amber fake-out on the last trial, false start = 0, time measured from the first rendered cue frame minus estimated half network round-trip.

## F. Changes after the first live run (user feedback)
Dice odds weighted (`dice.json`); 3D dice cube; all screens full-bleed (no black side bars, QR screen no longer overflows); phone buttons are 3D push buttons, Math Whack's six are one uniform colour; Element Shooter prompt shrinks/wraps to always fit; Don't-Press-It sequence playback darkens every button except the one that lights and plays a different note per colour; Reaction Trap has a night-track scene with grandstands plus three re-coloured rival cars (hue-shifted copies of the two supplied cars) on a staggered grid; Math Whack garden and Dino backdrop gained animated detail drawn in code over the supplied art.
