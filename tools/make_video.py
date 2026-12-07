"""Edit the raw footage from record_demo.py into the <3 min demo video (ffmpeg + Pillow).
usage: python3 tools/make_video.py RAWDIR OUT.mp4
"""
import json, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

RAW, OUT = sys.argv[1], sys.argv[2]
TMP = os.path.join(RAW, "seg")
os.makedirs(TMP, exist_ok=True)
M = json.load(open(os.path.join(RAW, "marks.json")))
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
ENC = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-r", "30", "-an"]


def run(args):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y"] + args, check=True)


def card(name, title, lines, secs, mono=False, sub=None):
    img = Image.new("RGB", (1280, 720))
    d = ImageDraw.Draw(img)
    for y in range(720):  # sky gradient like the game
        k = y / 719
        d.line([(0, y), (1280, y)], fill=(int(6 + 23 * k), int(18 + 125 * k), int(43 + 173 * k)))
    d.text((640, 90), title, font=ImageFont.truetype(BOLD, 56), fill="white", anchor="mm")
    if sub:
        d.text((640, 150), sub, font=ImageFont.truetype(BOLD, 26), fill="#ffd166", anchor="mm")
    f = ImageFont.truetype(MONO if mono else REG, 22 if mono else 30)
    y = 210
    for ln in lines:
        d.text((90 if mono else 120, y), ln, font=f, fill="#e8f6ff")
        y += 34 if mono else 50
    png = os.path.join(TMP, name + ".png")
    img.save(png)
    run(["-loop", "1", "-t", str(secs), "-i", png] + ENC + [os.path.join(TMP, name + ".mp4")])


def esc(s):
    return s.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\u2019").replace(",", "\\,")


def caption_filter(caps, t0):
    parts = []
    for a, b, txt in caps:
        parts.append(
            f"drawtext=fontfile={BOLD}:expansion=none:text='{esc(txt)}':fontsize=30:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=14:"
            f"x=(w-text_w)/2:y=h-70:enable='between(t,{a - t0},{b - t0})'")
    return ",".join(parts) if parts else "null"


def clip(name, src, start, end, caps):
    vf = "scale=1280:720," + caption_filter(caps, start)
    run(["-ss", str(start), "-to", str(end), "-i", src, "-vf", vf] + ENC + [os.path.join(TMP, name + ".mp4")])


game = os.path.join(RAW, "game.webm")
board = os.path.join(RAW, "board.webm")
r = M["result"]
segs = []

card("00_title", "SKYFLICK", [
    "A 45-second, mouse-only reaction & flick-aim game",
    "built for Cloud9 x JetBrains event booths.",
    "",
    "\u2022 One input: click     \u2022 Resets itself between fans",
    "\u2022 Live leaderboard on a 2nd monitor \u2014 no Wi-Fi needed",
], 6, sub="Cloud9 x JetBrains: Sky's The Limit \u2014 Category 3: Event Mini Game")
segs.append("00_title")

s = M["click_start"]
clip("01_attract", game, 0.4, s, [(0.4, s, "Attract screen: the whole ruleset in 4 lines + today's best score")])
segs.append("01_attract")

p, e = M["play"], M["results"]
clip("02_play", game, s, e, [
    (s, p, "Click anywhere \u2192 3-2-1 \u2192 45-second round"),
    (p, p + 11, "White orbs = reaction time. Targets shrink as they age \u2192 faster hits score more"),
    (p + 11, p + 22, "Cyan flick diamonds always spawn FAR from your last hit \u2192 trains flick aim"),
    (p + 22, p + 33, "Storm clouds: DON'T click (\u2212150, combo reset) \u2192 trigger discipline"),
    (p + 33, e, "Clean streaks build a combo up to x5 \u00b7 difficulty ramps over the round"),
])
segs.append("02_play")

clip("03_results", game, e, e + 8, [(e, e + 8, f"Skill stats, not just points: {r['accuracy']}% accuracy \u00b7 {r['medianReaction']} ms median reaction")])
segs.append("03_results")
i0 = M["initials_done"]
clip("04_initials", game, i0 - 5, M["saved"] + 0.3, [(i0 - 5, M["saved"] + 1, "Mouse-only initials with \u25b2/\u25bc \u2192 SAVE (auto-saves after 20 s idle)")])
segs.append("04_initials")

# side by side: game + leaderboard screen at the moment of saving
sv, ar = M["saved"], M["auto_reset"]
off = M["board_offset"]
cap = caption_filter([(sv, ar, "2nd monitor updates instantly \u2014 no server, works offline")], sv)
run(["-ss", str(sv), "-to", str(ar + 2.5), "-i", game, "-ss", str(sv + off), "-to", str(ar + 2.5 + off), "-i", board,
     "-filter_complex",
     "color=c=0x06122b:s=1280x720[bg];[0]scale=632:356[g];[1]scale=632:356[b];"
     "[bg][g]overlay=5:150:shortest=1[x];[x][b]overlay=643:150,"
     f"drawtext=fontfile={BOLD}:text='PLAYER SCREEN':fontsize=26:fontcolor=0xffd166:x=200:y=110,"
     f"drawtext=fontfile={BOLD}:text='LEADERBOARD SCREEN (2nd monitor)':fontsize=26:fontcolor=0xffd166:x=720:y=110,"
     f"drawtext=fontfile={BOLD}:text='Back to the attract screen by itself for the next fan':fontsize=30:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=14:x=(w-text_w)/2:y=h-70:enable='gte(t,{ar - sv})',"
     + cap] + ENC + [os.path.join(TMP, "05_dual.mp4")])
segs.append("05_dual")

soak = [l.rstrip() for l in open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs", "soak-run.txt"))][:8]
card("06_booth", "Booth-ready, and tested", [
    "$ npm test   \u2192  16/16 unit tests pass (rules, caps, leaderboard, roll-over)",
    "",
    *[l.split("   #")[0][:84] for l in soak],
    "",
    "Hard caps: 5 targets \u00b7 160 particles \u00b7 40 events \u00b7 14 days of history",
    "Any render error \u2192 back to attract screen. Corrupt storage \u2192 fresh board.",
], 10, mono=True, sub="Soak test: real Chromium, real mouse clicks, back-to-back players")
segs.append("06_booth")

card("07_jetbrains", "Built with WebStorm", [
    "WebStorm 2026.3 inspection engine (inspect.sh, committed .idea profile):",
    "  \u2022 dead code: unused constant + unused parameter \u2192 removed",
    "  \u2022 pointless arithmetic (-r * 1.0, x * 1) \u2192 simplified",
    "  \u2022 signature/type checks \u2192 JSDoc Entry/Boards typedefs added",
    "  \u2022 Grazie typo in tests \u2192 fixed",
    "WebStorm formatter (format.sh) \u2192 JetBrains JS code style",
    "Before/after reports: docs/webstorm/",
], 9, sub="JetBrains tooling as the project's quality gate")
segs.append("07_jetbrains")

card("08_end", "Play SkyFlick", [
    "alkaid472.github.io/skyflick",
    "",
    "Code (MIT): github.com/Alkaid472/skyflick",
    "No frameworks \u00b7 no build step \u00b7 no assets \u00b7 no network calls",
    "Original names & art \u2014 no Riot Games content",
], 6, sub="Thanks for watching!")
segs.append("08_end")

lst = os.path.join(TMP, "list.txt")
open(lst, "w").write("".join(f"file '{os.path.join(TMP, n)}.mp4'\n" for n in segs))
run(["-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", "-movflags", "+faststart", OUT])
print(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", OUT], capture_output=True, text=True).stdout)
