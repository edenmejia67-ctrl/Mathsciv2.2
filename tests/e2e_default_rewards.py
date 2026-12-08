"""Default reward config: a low score is 'participation' (no prize) -> board auto-advances to the next player without facilitator input."""
import time, os, sys
from playwright.sync_api import sync_playwright
BASE = os.environ.get("BASE", "http://localhost:3111"); ok = True
def until(fn, t=30):
    s = time.time()
    while time.time() - s < t:
        try:
            if fn(): return True
        except Exception: pass
        time.sleep(0.1)
    return False
with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"]); host = b.new_context(viewport={"width": 1600, "height": 900}).new_page(); phone = b.new_context(viewport={"width": 844, "height": 390}, has_touch=True, is_mobile=True).new_page(); H = host.evaluate
    host.goto(BASE); host.click("#powerBtn"); until(lambda: len(H("document.getElementById('roomCode').textContent")) == 5 and H("document.getElementById('roomCode').textContent") != "-----")
    c0 = H("document.getElementById('roomCode').textContent"); url = BASE + "/controller" + H("document.getElementById('urlText').textContent").split("/controller")[1]
    phone.goto(url); phone.fill("#nick", "Lowscore"); phone.click("#joinBtn"); until(lambda: phone.is_enabled("#rollBtn")); phone.click("#rollBtn")
    r = until(lambda: H("document.getElementById('s-board').classList.contains('on')"), 60); print(("PASS" if r else "FAIL"), "board reached with no taps (score 0)"); ok &= r
    prize = H("document.getElementById('rTier').textContent"); r = "PARTICIPATION" in prize; print(("PASS" if r else "FAIL"), "tier is participation:", prize); ok &= r
    r = "NEXT PLAYER" in H("document.getElementById('rBtn').textContent") and "automatically" in H("document.getElementById('rAuto').textContent"); print(("PASS" if r else "FAIL"), "no facilitator confirm needed"); ok &= r
    r = until(lambda: H("document.getElementById('roomCode').textContent") != c0 and H("document.getElementById('s-qr').classList.contains('on')"), 20); print(("PASS" if r else "FAIL"), "auto-advanced to a fresh QR for the next player"); ok &= r
    b.close()
sys.exit(0 if ok else 1)
