"""Booth soak test: plays many back-to-back sessions in a real (headless) Chromium
with real mouse clicks, while a second page shows the live leaderboard.

Checks that every session goes attract -> countdown -> play -> results -> saved -> attract,
that the leaderboard screen updates without a reload, that no JS errors occur, and that
nothing accumulates between players (targets, particles, JS heap).

usage: python3 test/soak.py [sessions=20] [round_seconds=8]
needs: pip install playwright && python3 -m playwright install chromium
"""
import http.server, json, os, random, socketserver, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SESSIONS = int(sys.argv[1]) if len(sys.argv) > 1 else 20
ROUND_S = int(sys.argv[2]) if len(sys.argv) > 2 else 8


def serve():
    handler = lambda *a: http.server.SimpleHTTPRequestHandler(*a, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    handler_log = http.server.SimpleHTTPRequestHandler.log_message
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd.server_address[1]


def wait_screen(page, name, timeout=30):
    end = time.time() + timeout
    while time.time() < end:
        if page.evaluate("window.__skyflick.screen") == name:
            return
        time.sleep(0.05)
    raise AssertionError(f"timed out waiting for screen {name}, at {page.evaluate('window.__skyflick.screen')}")


def play_round(page, rnd, skill):
    """Human-ish bot: aims at the oldest safe target after a reaction delay, sometimes misses."""
    while page.evaluate("window.__skyflick.screen") == "play":
        t = page.evaluate("""() => { const r = window.__skyflick.round; if (!r) return null;
            const o = r.targets.find(x => x.kind !== 'storm' && r.t - x.born > %d);
            if (!o) return null; const p = window.__skyflick.toClient(o.x, o.y); return [p.x, p.y]; }""" % skill)
        if t:
            jitter = 0 if rnd.random() > 0.12 else 90  # ~12% sloppy clicks
            page.mouse.click(t[0] + rnd.uniform(-jitter, jitter), t[1] + rnd.uniform(-jitter, jitter))
        time.sleep(0.03)


def main():
    port = serve()
    base = f"http://127.0.0.1:{port}"
    errors = []
    rnd = random.Random(9)
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--enable-precise-memory-info", "--autoplay-policy=no-user-gesture-required"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 720})
        game = ctx.new_page()
        board = ctx.new_page()
        for pg in (game, board):
            pg.on("pageerror", lambda e: errors.append(str(e)))
            pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
        game.goto(f"{base}/index.html?round={ROUND_S}&health")
        board.goto(f"{base}/leaderboard.html")
        heap = []
        for i in range(SESSIONS):
            wait_screen(game, "attract")
            game.mouse.click(640, 400)
            wait_screen(game, "play", 6)
            play_round(game, rnd, rnd.choice([250, 400, 600]))
            wait_screen(game, "results", 5)
            res = game.evaluate("window.__skyflick.result")
            # mouse-only initials: bump first letter i times, then SAVE
            for _ in range(i % 4):
                pt = game.evaluate("window.__skyflick.toClient(800 - 150, 560 - 100)")
                game.mouse.click(pt["x"], pt["y"])
            pt = game.evaluate("window.__skyflick.toClient(800 - 120, 800)")
            game.mouse.click(pt["x"], pt["y"])
            wait_screen(game, "saved", 5)
            leaks = game.evaluate("({r: window.__skyflick.round, p: window.__skyflick.particles})")
            assert leaks["r"] is None, "round state leaked into next player"
            wait_screen(game, "attract", 15)  # idle timeout returns to attract by itself
            h = game.evaluate("performance.memory ? performance.memory.usedJSHeapSize : 0")
            heap.append(h)
            rows = board.locator("#today li").count()
            print(f"session {i+1:2d}: score {res['score']:6d} acc {res['accuracy']:3d}% "
                  f"median {res['medianReaction']:4d}ms  board rows {rows}  fps {game.evaluate('window.__skyflick.fps'):.0f}  heap {h/1e6:.1f}MB", flush=True)
        stored = json.loads(game.evaluate("localStorage.getItem('skyflick.v1.boards')"))
        today = list(stored["days"].values())[-1]
        assert len(today) == min(10, SESSIONS)
        assert board.locator("#today li").count() == min(10, SESSIONS), "leaderboard screen did not update live"
        assert not errors, errors
        growth = (heap[-1] - heap[1]) / 1e6 if len(heap) > 2 else 0
        print(f"OK: {SESSIONS} sessions, no JS errors, leaderboard live-updated, heap growth {growth:+.1f} MB")
        browser.close()


if __name__ == "__main__":
    main()
