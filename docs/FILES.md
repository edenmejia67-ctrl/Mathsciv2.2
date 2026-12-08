# Files: new / reused / modified

**New (written for this integration):** everything under `server/`, `shared/`, `client/arcade/`, `client/games/*/game.js`, `client/controller/`, `client/css/`, `client/index.html`, `client/controller.html`, `tests/`, `tools/prepare_assets.py`, `docs/`, `README.md`, `render.yaml`, `package.json`, `.gitignore`.

**Reused from the prototype (ideas/logic, rewritten):** Socket.IO transport and QR approach (`server.js`), game mechanics sketches (`host.js`), controller button idea (`controller.js`), dice mapping (README).

**Reused supplied assets (copied or sliced, not redrawn)** – see `tools/prepare_assets.py`:
`client/assets/common/` lobby/dice/arcade backgrounds, leaderboard stage, 13 SVGs, 5 VFX sheets, 9 WAVs ·
`number-catcher/` bg, 8 pencil sprites, 4 VFX sheets, 9 WAVs (8 used) ·
`math-whack/` bg, 5 moles, pop/hit sheets, 5 VFX sheets, 4 UI icons, 12 WAVs (11 used) ·
`element-shooter/` bg, ship, 3 comets, 3 drones, laser, 4 power-ups, 9 VFX sheets, 2 hearts ·
`dino-discovery/` 12 dino frames, 5 vitamin icons ·
`dont-press-it/` 12 button images, 6 UI images, 4 VFX sheets ·
`reaction-trap/` 13 atlas crops.

**Shipped but not used by the code:** boss sprite, enemy pulse sprite, laser-trail VFX, Math Whack timer/combo icons and `ui_tap.wav`, `pencil_scratch.wav`.

**Not copied (still in your zips):** extra backgrounds/VFX, landing-page HTML, lobby HTML/CSS, the three other dino posters.

**Superseded:** the previous repo layout (`server.js`, `public/*`) – delete those from the repo when you push this version.
