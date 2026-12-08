#!/usr/bin/env python3
"""Copy/slice only the supplied assets the arcade actually uses into client/assets/.
Usage: python3 tools/prepare_assets.py <dir-with-unzipped-packs> <dir-with-uploaded-pngs> <out-assets-dir>
Nothing here invents art: it copies, crops, trims and circle-masks the supplied files."""
import sys, os, glob, shutil
from PIL import Image, ImageDraw
SRC, UP, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
def g(pattern):
    r = glob.glob(os.path.join(SRC, pattern), recursive=True)
    assert r, pattern
    return r[0]
def cp(src, dst):
    dst = os.path.join(OUT, dst); os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy(src, dst)
def trim(im):
    bb = im.getchannel('A').point(lambda a: 255 if a > 12 else 0).getbbox()
    return im.crop(bb) if bb else im
def sheet(frames, dst, size=None):
    ims = [Image.open(f).convert('RGBA') for f in frames]
    if size: ims = [i.resize(size) for i in ims]
    w, h = ims[0].size
    s = Image.new('RGBA', (w * len(ims), h), (0, 0, 0, 0))
    for i, im in enumerate(ims): s.paste(im, (i * w, 0))
    dst = os.path.join(OUT, dst); os.makedirs(os.path.dirname(dst), exist_ok=True); s.save(dst, optimize=True)

# ---------- common: lobby, dice, leaderboard ----------
L = g('NEUROCADE_QR_Host_Lobby/*/assets/arcade-lobby.jpg'); cp(L, 'common/arcade-lobby.jpg')
cp(g('NEUROCADE_QR_Host_Lobby/*/assets/dice-art.jpg'), 'common/dice-art.jpg')
cp(g('NEUROCADE_Dice_Machine_Landing_Page/*/assets/arcade-background.jpg'), 'common/arcade-background.jpg')
cp(g('NEUROCADE_QR_Host_Lobby/*/styles.css'), 'common/lobby-original.css')
LB = g('NEUROCADE_Shared_Leaderboard_Asset_Pack/*/manifest.json'); LB = os.path.dirname(LB)
cp(LB + '/images/backgrounds/leaderboard_stage.png', 'common/leaderboard_stage.png')
for f in glob.glob(LB + '/images/badges/*.svg') + glob.glob(LB + '/images/icons/*.svg') + glob.glob(LB + '/images/ui/*.svg'):
    cp(f, 'common/svg/' + os.path.basename(f))
for f in glob.glob(LB + '/audio/sfx/*.wav'): cp(f, 'common/audio/' + os.path.basename(f))
for n in ['confetti', 'rank_up', 'trophy_glow', 'score_pop', 'transition_ring']:
    cp(LB + f'/vfx/sprite_sheets/{n}_8frame_sheet.png', f'common/vfx/{n}.png')

# ---------- game 1: number catcher ----------
G1 = os.path.dirname(os.path.dirname(g('NEUROCADE_Game01*/*/images/backgrounds/notebook_arena_1600x900.png')))
cp(G1 + '/backgrounds/notebook_arena_1600x900.png', 'number-catcher/bg.png')
for n in ['idle_01', 'idle_02', 'idle_03', 'idle_04', 'run_01', 'run_02', 'run_03', 'run_04']:
    cp(f'{G1}/sprites/pencil_{n}.png', f'number-catcher/pencil_{n}.png')
for v in ['correct', 'wrong', 'combo', 'gameover']:
    sheet([f'{G1}/vfx/{v}/frame_0{i}.png' for i in range(1, 9)], f'number-catcher/vfx_{v}.png')
for f in glob.glob(os.path.dirname(G1) + '/audio/sfx/*.wav'): cp(f, 'number-catcher/audio/' + os.path.basename(f))

# ---------- game 2: math whack ----------
G2 = g('NEUROCADE_Game02*/*/assets/images/sprites/mole_normal.png'); G2 = os.path.dirname(os.path.dirname(os.path.dirname(G2)))
cp(G2 + '/images/backgrounds/math_whack_garden_bg_1600x900.png', 'math-whack/bg.png')
for n in ['normal', 'golden', 'bomb', 'scientist', 'decoy']: cp(f'{G2}/images/sprites/mole_{n}.png', f'math-whack/mole_{n}.png')
cp(G2 + '/images/sprites/mole_pop_spritesheet.png', 'math-whack/mole_pop.png')
cp(G2 + '/images/sprites/mole_hit_spritesheet.png', 'math-whack/mole_hit.png')
for n in ['correct_hit', 'wrong_hit', 'gold_bonus', 'scientist_bonus', 'mole_dust']: cp(f'{G2}/vfx/spritesheets/{n}_spritesheet.png', f'math-whack/vfx_{n}.png')
for n in ['heart_full', 'heart_empty', 'timer_icon', 'combo_badge']: cp(f'{G2}/images/ui/{n}.png', f'math-whack/{n}.png')
for f in glob.glob(G2 + '/audio/sfx/*.wav'): cp(f, 'math-whack/audio/' + os.path.basename(f))

# ---------- game 3: element shooter ----------
G3 = os.path.dirname(g('NEUROCADE_Game03*/*/asset_manifest.json')) + '/assets'
cp(G3 + '/backgrounds/space_background.png', 'element-shooter/bg.png')
cp(G3 + '/sprites/player/player_ship_thrust_4f.png', 'element-shooter/player_thrust.png')
for n in ['enemies/element_comet_blue_blank_label', 'enemies/element_comet_gold_blank_label', 'enemies/element_comet_red_blank_label',
          'enemies/enemy_drone_red', 'enemies/enemy_drone_violet', 'enemies/enemy_drone_teal', 'enemies/boss_atomic_core',
          'projectiles/player_laser_blue', 'projectiles/enemy_pulse_red', 'powerups/powerup_proton_burst', 'powerups/powerup_electron_shield',
          'powerups/powerup_neutron_field', 'powerups/powerup_atomic_overload', 'ui/heart_full', 'ui/heart_empty']:
    cp(f'{G3}/sprites/{n}.png' if not n.startswith('ui') else f'{G3}/{n}.png', 'element-shooter/' + os.path.basename(n) + '.png')
for f in glob.glob(G3 + '/effects/spritesheets/*.png'): cp(f, 'element-shooter/' + os.path.basename(f).replace('vfx_', 'vfx_'))

# ---------- game 4: dino discovery (only the chibi sheet is a real sprite sheet) ----------
ch = Image.open(UP + '/Chibi_Dinosaur_Animation_Sprite_Sheet-1.png').convert('RGBA')
cw, chh = ch.width / 4, ch.height / 3
os.makedirs(OUT + '/dino-discovery', exist_ok=True)
for i in range(12):
    r, c = divmod(i, 4)
    cell = ch.crop((int(c * cw), int(r * chh), int((c + 1) * cw), int((r + 1) * chh)))
    cell = trim(cell)
    cell.save(f'{OUT}/dino-discovery/dino_{i:02d}.png', optimize=True)
# vitamin icons: circle-masked crops from the nutrient poster (the only place those icons exist)
poster = Image.open(UP + '/Dino_Discovery_Nutrient_Rush_Asset_Pack-3.png').convert('RGBA')
centers = {'A': (1400, 78), 'B': (1499, 78), 'C': (1597, 78), 'D': (1400, 173), 'E': (1499, 173)}
for k, (cx, cy) in centers.items():
    R = 41
    crop = poster.crop((cx - R, cy - R, cx + R, cy + R))
    mask = Image.new('L', crop.size, 0); ImageDraw.Draw(mask).ellipse((1, 1, 2 * R - 1, 2 * R - 1), fill=255)
    crop.putalpha(mask); crop.save(f'{OUT}/dino-discovery/vit_{k}.png')

# ---------- game 5: dont press it ----------
G5 = os.path.dirname(g('NEUROCADE_Game05*/*/docs/ASSET_MANIFEST.md')) ; G5 = os.path.dirname(G5)
for c in ['red', 'blue', 'green', 'yellow']:
    for st in ['idle', 'pressed', 'glow']:
        im = Image.open(f'{G5}/images/button_{c}_{st}.png').convert('RGBA').resize((256, 256), Image.LANCZOS)
        os.makedirs(OUT + '/dont-press-it', exist_ok=True); im.save(f'{OUT}/dont-press-it/button_{c}_{st}.png', optimize=True)
for n in ['background_dark_panel', 'instruction_panel', 'title_banner', 'score_badge', 'heart_full_0', 'heart_empty_3']:
    cp(f'{G5}/images/{n}.png', f'dont-press-it/{n}.png')
for n, k in [('confirm_pulse', 8), ('error_glitch', 8), ('sequence_flash', 6), ('text_glitch', 6)]:
    sheet([f'{G5}/vfx/{n}_{i:02d}.png' for i in range(k)], f'dont-press-it/vfx_{n}.png', (256, 256))

# ---------- game 6: reaction trap (crop atlas regions, trim) ----------
at = Image.open(g('NEUROCADE_Game6*/*/assets/images/reaction-trap-sprite-atlas.png')).convert('RGBA')
regions = {'car_cyan': (35, 45, 430, 245), 'car_magenta': (445, 40, 480, 250), 'target_robot': (950, 35, 350, 300), 'traffic_signal': (1320, 35, 180, 330),
           'stopwatch': (35, 300, 290, 360), 'start_gantry': (370, 330, 600, 300), 'fx_flame': (970, 390, 300, 220), 'fx_smoke': (1240, 400, 260, 220),
           'fx_speed_streak': (0, 680, 460, 240), 'fx_success_burst': (480, 630, 340, 320), 'fx_false_start_burst': (850, 650, 300, 300),
           'medal_gold': (1150, 680, 180, 250), 'star_gold': (1330, 680, 190, 230)}
os.makedirs(OUT + '/reaction-trap', exist_ok=True)
for k, (x, y, w, h) in regions.items(): trim(at.crop((x, y, x + w, y + h))).save(f'{OUT}/reaction-trap/{k}.png', optimize=True)
print('assets ready')
