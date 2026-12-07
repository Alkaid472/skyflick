"""Record raw demo footage of a full booth session (game screen + leaderboard screen).

Plays one real 45-second round with mouse movement + clicks (scripted player),
enters initials with the on-screen buttons, saves, and lets the game auto-reset.
Writes webm files + a JSON of event timestamps to the output dir for editing.
usage: python3 tools/record_demo.py OUTDIR
"""
import json, os, random, sys, time, http.server, socketserver, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "demo-raw")
os.makedirs(OUT, exist_ok=True)
sys.path.insert(0, ROOT)


def serve():
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    h = lambda *a: http.server.SimpleHTTPRequestHandler(*a, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    s = socketserver.TCPServer(("127.0.0.1", 0), h)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s.server_address[1]


def main():
    seed_boards = json.load(open(os.path.join(OUT, "seed_boards.json")))
    port = serve()
    base = f"http://127.0.0.1:{port}"
    rnd = random.Random(4)
    marks = {}
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        ctx = b.new_context(viewport={"width": 1280, "height": 720}, record_video_dir=OUT,
                            record_video_size={"width": 1280, "height": 720})
        ctx.add_init_script("if (!localStorage.getItem('skyflick.v1.boards')) localStorage.setItem('skyflick.v1.boards', %s);"
                            % json.dumps(json.dumps(seed_boards)))
        board = ctx.new_page()
        tb = time.time()
        board.goto(f"{base}/leaderboard.html")
        game = ctx.new_page()
        t0 = time.time()
        game.goto(f"{base}/index.html")
        mark = lambda k: marks.__setitem__(k, round(time.time() - t0, 2))
        mark("attract")
        game.mouse.move(900, 600)
        time.sleep(5)
        game.mouse.move(640, 420, steps=15)
        mark("click_start")
        game.mouse.click(640, 420)
        while game.evaluate("window.__skyflick.screen") != "play":
            time.sleep(0.02)
        mark("play")
        x, y = 640, 420
        while game.evaluate("window.__skyflick.screen") == "play":
            reaction = rnd.choice([380, 450, 520, 600, 680])
            tgt = game.evaluate("""() => { const r = window.__skyflick.round; if (!r) return null;
                const o = r.targets.filter(x => x.kind !== 'storm' && r.t - x.born > %d)
                     .sort((a,b) => (b.kind==='gold') - (a.kind==='gold') || a.born - b.born)[0];
                if (!o) return null; const p = window.__skyflick.toClient(o.x, o.y); return [p.x, p.y]; }""" % reaction)
            if tgt:
                sloppy = rnd.random() < 0.1
                tx = tgt[0] + (rnd.uniform(-70, 70) if sloppy else rnd.uniform(-6, 6))
                ty = tgt[1] + (rnd.uniform(-70, 70) if sloppy else rnd.uniform(-6, 6))
                game.mouse.move(tx, ty, steps=4)
                game.mouse.click(tx, ty)
                x, y = tx, ty
            else:
                time.sleep(0.02)
        mark("results")
        res = game.evaluate("window.__skyflick.result")
        time.sleep(3)

        def press(lx, ly, n=1):
            pt = game.evaluate(f"window.__skyflick.toClient({lx}, {ly})")
            game.mouse.move(pt["x"], pt["y"], steps=8)
            for _ in range(n):
                game.mouse.click(pt["x"], pt["y"])
                time.sleep(0.25)

        # initials S K Y -> C 9 F using the on-screen arrows (mouse only)
        press(650, 650, 16)  # slot 0 down: S -> C
        press(800, 460, 35 - 10)        # slot 1 up: K -> 9
        press(950, 650, 19)  # slot 2 down: Y -> F
        mark("initials_done")
        time.sleep(1)
        press(690, 800)                 # SAVE
        mark("saved")
        while game.evaluate("window.__skyflick.screen") != "attract":
            time.sleep(0.1)
        mark("auto_reset")
        time.sleep(3)
        marks["board_offset"] = round(t0 - tb, 2)  # board video started this much earlier
        marks["result"] = res
        gv, bv = game.video.path(), board.video.path()
        ctx.close()
        b.close()
    os.replace(gv, os.path.join(OUT, "game.webm"))
    os.replace(bv, os.path.join(OUT, "board.webm"))
    json.dump(marks, open(os.path.join(OUT, "marks.json"), "w"), indent=1)
    print(json.dumps(marks))


if __name__ == "__main__":
    main()
