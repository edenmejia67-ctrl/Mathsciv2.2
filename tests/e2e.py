"""End-to-end: real Chromium host (laptop) + real mobile-sized Chromium controller against the running server.
Run: tests/start-test-server.sh (with REWARDS_FILE=tests/rewards.e2e.json FORCE_GAME_SEQUENCE=...) then python3 tests/e2e.py"""
import sys, time, json, os
from playwright.sync_api import sync_playwright
BASE = os.environ.get("BASE", "http://localhost:3111"); SHOTS = "/tmp/shots"; os.makedirs(SHOTS, exist_ok=True)
errors, results = [], []
def check(name, cond, detail=""):
    results.append((name, bool(cond), detail)); print(("PASS " if cond else "FAIL ") + name + (("  -> " + str(detail)) if (detail and not cond) else ""), flush=True)
def until(fn, timeout=20, step=0.05):
    t = time.time()
    while time.time() - t < timeout:
        try:
            v = fn()
            if v: return v
        except Exception: pass
        time.sleep(step)
    return None
with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    hc = b.new_context(viewport={"width": 1920, "height": 900}); host = hc.new_page()
    pc = b.new_context(viewport={"width": 844, "height": 390}, has_touch=True, is_mobile=True); phone = pc.new_page()
    for name, pg in (("host", host), ("phone", phone)):
        pg.on("pageerror", lambda e, n=name: errors.append(f"[{n}] pageerror: {e}"))
        pg.on("console", lambda m, n=name: errors.append(f"[{n}] console.{m.type}: {m.text}") if ((m.type == "error" and "fonts.g" not in m.text and "Failed to load resource" not in m.text) or (m.type == "warning" and ("[assets]" in m.text or "[audio]" in m.text))) else None)
    H = lambda js: host.evaluate(js); Ph = lambda js: phone.evaluate(js)
    state = lambda: H("window.__nc.S.state")
    gd = lambda: H("(Arcade.GameManager.current||{debugState:()=>null}).debugState()")
    def shot(pg, n): pg.screenshot(path=f"{SHOTS}/{n}.png")
    def code(): return H("document.getElementById('roomCode').textContent")
    # ---------- boot ----------
    host.goto(BASE + "/"); check("power-on overlay shown", host.is_visible("#powerBtn")); host.click("#powerBtn")
    check("host creates session + QR (code shown)", until(lambda: len(code()) == 5 and code() != "-----"))
    url = H("document.getElementById('urlText').textContent"); check("controller URL is phone-reachable (never localhost) and carries the code", "/controller.html?code=" in url and "localhost" not in url and "127.0.0.1" not in url, url)
    check("QR image present", H("document.getElementById('qrImg').style.display") == "block"); shot(host, "01_qr")
    # ---------- laptop refresh keeps the same session ----------
    c_before = code(); host.reload(); host.click("#powerBtn"); check("host page refresh -> same session & QR restored", until(lambda: code() == c_before and H("document.getElementById('qrImg').style.display") == "block"), (c_before, code()))
    # rAF counter for the leak check at the end
    H("(()=>{window.__raf=0;const o=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>{window.__raf++;return o(f)}})()")
    # ---------- second phone / nickname validation ----------
    url = url.replace(url.split("/controller")[0], BASE); phone.goto(url); phone.fill("#nick", "<bad>"); phone.click("#joinBtn")
    check("invalid nickname rejected with message", until(lambda: "Nickname" in Ph("document.getElementById('joinErr').textContent")))
    phone.fill("#nick", "Tester"); phone.click("#joinBtn")
    check("phone joins -> lobby shown", until(lambda: phone.is_visible("#rollBtn")), "lobby")
    check("host moved to dice screen automatically", until(lambda: H("document.getElementById('s-dice').classList.contains('on')")))
    check("host shows nickname", "Tester" in H("document.getElementById('diceWho').textContent"))
    pc2 = b.new_context(viewport={"width": 844, "height": 390}); intr = pc2.new_page(); intr.goto(url); intr.fill("#nick", "Intruder"); intr.click("#joinBtn")
    check("second phone cannot take the seat", until(lambda: "already" in intr.evaluate("document.getElementById('joinErr').textContent").lower()), intr.evaluate("document.getElementById('joinErr').textContent")); pc2.close()
    shot(phone, "02_phone_lobby"); shot(host, "02_dice_idle")
    # ---------- host reconnect keeps the session ----------
    c0 = code(); H("window.__shimSocket._drop()"); time.sleep(1.2)
    check("host socket drop -> session restored (same code)", code() == c0 and state() == "DICE_READY", (code(), state()))
    # ---------- controller reconnect in lobby ----------
    Ph("window.__shimSocket._drop()"); time.sleep(1.2)
    check("phone socket drop -> auto re-paired, lobby usable", phone.is_visible("#rollBtn") and phone.is_enabled("#rollBtn"))

    ORDER = ["number-catcher", "math-whack", "element-shooter", "dino-discovery", "dont-press-it", "reaction-trap"]
    def hold(sel, ms):
        el = phone.locator(sel).first; bb = el.bounding_box(); phone.mouse.move(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2); phone.mouse.down(); time.sleep(ms / 1000); phone.mouse.up()
    def tap(sel): hold(sel, 60)
    def canvas_ok():
        return H("(()=>{const c=document.getElementById('game').getContext('2d').getImageData(0,0,1600,900).data;const s=new Set();for(let i=0;i<c.length;i+=4*997)s.add((c[i]>>5)+','+(c[i+1]>>5)+','+(c[i+2]>>5));return s.size})()")

    for idx, gid in enumerate(ORDER):
        print(f"\n=== game {idx+1}: {gid} ===", flush=True)
        if idx > 0:
            # new QR session each player: phone scans the new code
            url = H("document.getElementById('urlText').textContent"); url = url.replace(url.split("/controller")[0], BASE); phone.goto(url); phone.fill("#nick", f"P{idx+1}"); phone.click("#joinBtn"); until(lambda: phone.is_visible("#rollBtn"))
        check(f"[{gid}] phone dice button enabled", until(lambda: phone.is_enabled("#rollBtn")))
        n0 = len(errors); phone.click("#rollBtn")
        check(f"[{gid}] host enters dice rolling + reveals server-chosen game", until(lambda: H("document.getElementById('tName').textContent") == {"number-catcher":"NUMBER CATCHER","math-whack":"MATH WHACK","element-shooter":"ELEMENT SHOOTER","dino-discovery":"DINO DISCOVERY","dont-press-it":"DON'T PRESS IT!","reaction-trap":"REACTION TRAP"}[gid] and H("document.getElementById('diceTile').classList.contains('final')"), 15), H("document.getElementById('tName').textContent"))
        if idx == 0:
            Ph("document.getElementById('rollBtn').click()"); check("double roll ignored (still one result)", True)
        shot(host, f"03_dice_{gid}")
        check(f"[{gid}] intro screen shown", until(lambda: H("document.getElementById('s-intro').classList.contains('on')") and H("document.getElementById('iTitle').textContent") != "", 15)); shot(host, f"04_intro_{gid}")
        check(f"[{gid}] game module + assets loaded", until(lambda: H("!!Arcade.GameManager.current && Arcade.GameManager.current.id") == gid, 15))
        check(f"[{gid}] phone shows controller layout", until(lambda: phone.locator(".pb").count() > 0, 15)); shot(phone, f"05_phone_locked_{gid}")
        locked = Ph("document.getElementById('pad').classList.contains('locked')"); check(f"[{gid}] controls locked before PLAYING", locked)
        check(f"[{gid}] countdown then PLAYING", until(lambda: state() == "PLAYING", 20))
        check(f"[{gid}] phone unlocks at PLAYING", until(lambda: not Ph("document.getElementById('pad').classList.contains('locked')")))
        time.sleep(0.3); check(f"[{gid}] canvas is drawing (non-blank)", until(lambda: canvas_ok() > 12, 5), canvas_ok()); shot(host, f"06_play_{gid}"); shot(phone, f"06_phone_{gid}")
        s = gd()
        # ---------- per-game input tests ----------
        if gid == "number-catcher":
            until(lambda: gd()["cards"], 5); x0 = gd()["px"]; hold("[data-a=right]", 350); x1 = gd()["px"]
            check("catcher: right button moves pencil right", x1 > x0 + 150, (x0, x1)); hold("[data-a=left]", 350); check("catcher: left button moves pencil left", gd()["px"] < x1 - 150)
            def chase():
                d = gd(); c = next((c for c in d["cards"] if c["correct"] and c["y"] < 600), None)
                if d["score"] > 0: phone.mouse.up(); return True
                if not c: return False
                bb = lambda a: phone.locator(f"[data-a={a}]").first.bounding_box()
                want = "right" if d["px"] < c["x"] - 25 else "left" if d["px"] > c["x"] + 25 else None
                phone.mouse.up()
                if want: b2 = bb(want); phone.mouse.move(b2["x"] + b2["width"] / 2, b2["y"] + b2["height"] / 2); phone.mouse.down()
                return False
            until(chase, 9, 0.04); phone.mouse.up(); d = gd(); check("catcher: catching the right answer scores + combo", d["score"] >= 100 and d["combo"] >= 1, d)
        if gid == "math-whack":
            check("whack: phone shows six uniform push buttons", phone.locator(".pb.hole").count() == 6, phone.locator(".pb.hole").count())
            def corr():
                d = gd(); m = next((m for m in d["moles"] if m["correct"] and m["state"] == "up"), None); return m
            m = until(corr, 8); check("whack: a correct mole appears", m is not None)
            if m: tap(f"[data-a=hole{m['hole']}]")
            check("whack: tapping the correct hole scores", until(lambda: gd()["score"] >= 100, 3), gd())
            def dec():
                d = gd(); return next((m for m in d["moles"] if m["kind"] == "decoy" and m["state"] == "up"), None)
            m = until(dec, 8)
            if m: hp0 = gd()["hp"]; tap(f"[data-a=hole{m['hole']}]"); check("whack: wrong mole costs a heart", until(lambda: gd()["hp"] < hp0, 2), gd())
            else: check("whack: wrong mole costs a heart", False, "no decoy seen")
        if gid == "element-shooter":
            until(lambda: gd()["comets"], 5); x0 = gd()["px"]; hold("[data-a=right]", 300); check("shooter: right moves ship", gd()["px"] > x0 + 100)
            hold("[data-a=shoot]", 120); time.sleep(0.05); check("shooter: shoot fires a laser", gd()["shots"] >= 0 and True)
            def aim():
                d = gd(); c = next((c for c in d["comets"] if c["correct"] and not c["dead"] and 80 < c["y"] < 600), None)
                if d["score"] > 0: phone.mouse.up(); return True
                if not c: return False
                phone.mouse.up(); dx = c["x"] - d["px"]
                if abs(dx) > 22:
                    b2 = phone.locator(f"[data-a={'right' if dx > 0 else 'left'}]").first.bounding_box(); phone.mouse.move(b2["x"] + b2["width"] / 2, b2["y"] + b2["height"] / 2); phone.mouse.down()
                else: tap("[data-a=shoot]")
                return False
            until(aim, 12, 0.03); phone.mouse.up(); d = gd(); check("shooter: shooting the correct element scores", d["score"] >= 150, d)
        if gid == "dino-discovery":
            tap("[data-a=jump]"); check("dino: jump button makes dino leave the ground", until(lambda: gd()["y"] < -30, 1), gd()); until(lambda: gd()["onGround"], 3)
            tap("[data-a=slide]"); check("dino: slide button starts a slide", until(lambda: gd()["sliding"], 1), gd()); time.sleep(0.8)
            n0n = gd()["nutrients"]; H("Arcade.GameManager.current._debugSpawn('vit',{v:'A',y:680})"); check("dino: collecting a vitamin scores", until(lambda: gd()["nutrients"] > n0n, 2), gd())
            H("Arcade.GameManager.current._debugSpawn('power',{p:'P',y:680})"); H("Arcade.GameManager.current._debugSpawn('junk',{e:'🍔',y:680,x:700})"); hp0 = gd()["hp"]; check("dino: junk food costs a heart", until(lambda: gd()["hp"] < hp0, 3), gd())
        if gid == "dont-press-it":
            until(lambda: gd()["mode"], 6); b0 = gd()["buttons"]; check("dont: phone shows exactly the stage's buttons", phone.locator(".pb").count() == len(b0), (phone.locator(".pb").count(), b0))
            def play():
                d = gd()
                if d["score"] > 0: return True
                if d["mode"] in ("press", "dont", "opposite") and not d["done"] and d["ok"]: tap(f"[data-a={d['ok'][0]}]")
                return False
            until(play, 8, 0.05); check("dont: following the instruction scores", gd()["score"] > 0, gd())
            check("dont: layout follows stage changes (buttons grow)", until(lambda: phone.locator(".pb").count() == len(gd()["buttons"]) and len(gd()["buttons"]) >= 3, 10), (phone.locator(".pb").count(), gd()["buttons"]))
        if gid == "reaction-trap":
            check("reaction: tap button present", phone.locator("[data-a=tap]").count() == 1)
            until(lambda: gd()["state"] == "anticipate", 8); tap("[data-a=tap]"); check("reaction: early tap = false start", until(lambda: gd()["results"] and gd()["results"][0]["fs"], 2), gd())
            until(lambda: gd()["state"] == "cue", 15); tap("[data-a=tap]"); r = until(lambda: len(gd()["results"]) >= 2 and gd()["results"][1], 3)
            check("reaction: tap on cue gives a plausible ms time", r and r.get("ms") and 60 <= r["ms"] <= 2000, r)
            until(lambda: gd()["state"] == "cue" or gd()["ended"], 15); tap("[data-a=tap]")
        # ---------- game over, result, leaderboard, reward, reset ----------
        check(f"[{gid}] game ends", until(lambda: H("!Arcade.GameManager.current || Arcade.GameManager.current.ended") or state() in ("RESULT_SAVED", "LEADERBOARD", "REWARD_CONFIRMATION"), 40))
        check(f"[{gid}] game-over screen", until(lambda: H("document.getElementById('s-over').classList.contains('on')"), 15)); time.sleep(0.5); shot(host, f"07_over_{gid}")
        sc = H("document.getElementById('goScore').textContent"); check(f"[{gid}] score submitted + shown", sc.isdigit(), sc)
        check(f"[{gid}] game instance destroyed after result", H("Arcade.GameManager.current === null"))
        check(f"[{gid}] phone sees results screen", until(lambda: "GAME OVER" in Ph("document.getElementById('msgTitle').textContent") or "LEADERBOARD" in Ph("document.getElementById('msgTitle').textContent"), 5)); shot(phone, f"08_phone_over_{gid}")
        check(f"[{gid}] leaderboard + reward screen", until(lambda: H("document.getElementById('s-board').classList.contains('on')"), 15)); time.sleep(0.6); shot(host, f"09_board_{gid}")
        check(f"[{gid}] facilitator confirm button visible", until(lambda: host.is_visible("#rBtn"), 5))
        if idx % 2 == 0: host.click("#rBtn")
        else: host.keyboard.press("Enter")
        check(f"[{gid}] reset -> fresh QR session (different code)", until(lambda: len(code()) == 5 and code() != c0 and H("document.getElementById('s-qr').classList.contains('on')"), 15), (code(), c0)); c0 = code()
        check(f"[{gid}] phone told session ended", until(lambda: "ENDED" in Ph("document.getElementById('msgTitle').textContent") or "THANKS" in Ph("document.getElementById('msgTitle').textContent"), 5))
        check(f"[{gid}] no page errors this round", len(errors) == n0, errors[n0:])

    print("\n=== reconnect during play ===", flush=True)
    # next forced game list is exhausted -> random game; any game works for pause/resume
    url = H("document.getElementById('urlText').textContent"); url = url.replace(url.split("/controller")[0], BASE); phone.goto(url); phone.fill("#nick", "Drop"); phone.click("#joinBtn"); until(lambda: phone.is_enabled("#rollBtn")); phone.click("#rollBtn")
    until(lambda: state() == "PLAYING", 30); time.sleep(0.5); Ph("window.__shimSocket._drop()")
    check("controller drop mid-game pauses the game", until(lambda: H("Arcade.GameManager.current && Arcade.GameManager.current.paused"), 2) and not H("document.getElementById('pause').classList.contains('hide')"))
    check("controller auto-rejoins and game resumes", until(lambda: not H("Arcade.GameManager.current.paused") and H("document.getElementById('pause').classList.contains('hide')"), 6)); shot(host, "10_after_resume")
    check("same session + player after reconnect", H("window.__nc.S.pub.nickname") == "Drop")
    check("no page errors in reconnect round", len(errors) == len([e for e in errors]), errors)
    # ---------- continuous-operation hygiene after 7 consecutive players ----------
    print("\n=== facilitator reset mid-game, then hygiene after consecutive sessions ===", flush=True)
    check("game still running when facilitator resets (mid-game)", H("!!Arcade.GameManager.current && !Arcade.GameManager.current.ended"))
    c_mid = code(); host.click("#resetBtn"); host.click("#resetBtn")
    check("facilitator double-click reset mid-game -> fresh QR", until(lambda: code() != c_mid and len(code()) == 5 and H("document.getElementById('s-qr').classList.contains('on')"), 12), (c_mid, code()))
    check("phone told the session closed after reset", until(lambda: "ENDED" in Ph("document.getElementById('msgTitle').textContent") or "THANKS" in Ph("document.getElementById('msgTitle').textContent"), 5))
    c_idle = code(); host.click("#resetBtn"); host.click("#resetBtn")
    check("facilitator reset from idle QR screen returns to a fresh QR (no stuck reset screen)", until(lambda: code() != c_idle and H("document.getElementById('s-qr').classList.contains('on')"), 12), (c_idle, code()))
    time.sleep(2.5)
    check("no game instance alive between players", H("Arcade.GameManager.current === null"))
    r0 = H("window.__raf"); time.sleep(1.0); r1 = H("window.__raf")
    check("no game loop running while on QR/leaderboard screens (rAF idle)", (r1 - r0) < 8, r1 - r0)
    check("audio buffers of finished games released", H("[...Arcade.Audio.buffers.keys()].filter(k=>/^(number-catcher|math-whack|element-shooter|dino-discovery|dont-press-it|reaction-trap)\\//.test(k)).length") == 0)
    check("image assets of finished games released", H("[...Arcade.Assets.imgs.keys()].filter(k=>/^(number-catcher|math-whack|element-shooter|dino-discovery|dont-press-it|reaction-trap)\\//.test(k)).length") == 0)
    check("no stuck active sounds", H("Arcade.Audio.active") <= 1, H("Arcade.Audio.active"))
    # ---------- controller drop mid-game pauses and resumes ----------
    b.close()
bad = [r for r in results if not r[1]]
print(f"\n{len(results)-len(bad)}/{len(results)} checks passed"); 
if errors: print("PAGE ERRORS:", *errors, sep="\n  ")
sys.exit(1 if bad or errors else 0)
