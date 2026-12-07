# SkyFlick ☁️🎯

**A 45-second, mouse-only reaction & flick-aim mini game built for esports event booths — with a live leaderboard for a second monitor that works with no Wi-Fi.**

Cloud9 x JetBrains: Sky's The Limit Hackathon 2026 — **Category 3: Event Mini Game**

- ▶️ **Play now:** https://alkaid472.github.io/skyflick/
- 🏆 **Leaderboard screen (open on a 2nd monitor, same browser):** https://alkaid472.github.io/skyflick/leaderboard.html
- 🎬 **Demo video (1:47):** https://youtu.be/nmSTdqojCc4 (also in the repo: [`docs/skyflick-demo.mp4`](docs/skyflick-demo.mp4))

---

## Why this game

A booth game has a different job from a normal game: the line must keep moving, a stranger must understand it in five seconds, and it must survive eight hours of back-to-back players without anyone from staff touching it. SkyFlick is designed around those constraints first.

| Booth requirement | How SkyFlick meets it |
|---|---|
| Fast | One round is exactly **45 s**; whole visit (countdown → play → initials) ≈ 60–70 s. |
| No tutorial | **One input: click.** The start screen explains the 4 target types in 4 lines. |
| Skill that matters to gamers | Trains **reaction time, flick aim and target discipline** — the core mechanical skills of tactical shooters. Results show median reaction (ms) and accuracy, not just points. |
| Resets cleanly | Every screen except the round itself returns to the attract screen on its own (results auto-save after 20 s idle, thank-you screen after 6 s). Round state is dropped after every player — verified by the soak test. |
| Responsive under sustained use | Hard caps on on-screen targets (5), particles (160) and feedback events (40); leaderboard history trimmed to 14 days. Soak test checks heap growth across sessions. |
| Local live leaderboard, no Wi-Fi | Scores live in `localStorage`; the leaderboard page updates **instantly** via `BroadcastChannel` (+ `storage` event fallback + 5 s poll that also handles the midnight roll-over). A service worker caches everything after one visit, so the booth PC can go fully offline. |
| Never freezes | Render loop errors are caught and the game falls back to the attract screen; corrupted storage is detected and replaced instead of crashing. |

## How to play

Click anything good, as fast as you can:

| Target | Points | Notes |
|---|---|---|
| ⚪ Sky orb | +100 | the bread and butter |
| 🔷 Flick diamond | +160 | always spawns **far** from your last hit → trains flicks |
| 🟡 Gold orb | +300 | rare |
| ⛈️ Storm cloud | **−150** | don't click it — breaks your combo |

- **Faster = more:** up to +60 speed bonus per hit, and targets shrink as they age.
- **Combo:** every 5 clean hits raises the multiplier, up to **x5**. A miss, a storm or a target you let expire resets it.
- Difficulty ramps over the 45 s (more targets, shorter lives, more storms).
- Ranks: Drizzle → Cumulus → Stratus → Thunderhead → **Cloud Nine**.
- Enter 3 initials with the ▲/▼ buttons (mouse only — typing also works) and hit **SAVE**.

## Running it at a booth

1. Open `https://alkaid472.github.io/skyflick/` once while online (or serve the folder locally: `npm start` → http://localhost:8080). After that it works offline.
2. Press **F** for fullscreen on the player monitor.
3. Click **"Leaderboard screen ↗"** (bottom-right corner), drag that window to the second monitor, fullscreen it (F11).

Staff keys (keyboard, not needed by players):

| Key | Action |
|---|---|
| `F` | fullscreen |
| `M` | mute / unmute |
| `H` | health overlay (fps, entities, sessions, JS heap) |
| `Ctrl+Shift+E` | export the leaderboard as JSON (e.g. to pick prize winners) |
| `Ctrl+Shift+X` | clear today's leaderboard |
| `?round=20` URL param | shorter rounds for quick testing |

## Architecture

```
index.html        game screen (one <canvas>, letterboxed 16:9, any resolution)
leaderboard.html  second-monitor leaderboard (Today top 10 + All-time top 5)
js/core.js        PURE rules: seeded RNG, spawning, difficulty ramp, scoring, combo, tiers,
                  leaderboard insert / daily roll-over / sanitising. No DOM → unit-tested in Node.
js/store.js       localStorage + BroadcastChannel sync between the two screens
js/game.js        screens, input, rendering (Canvas 2D), idle/auto-reset logic
js/audio.js       all sounds synthesised with WebAudio (no asset files)
sw.js             cache-first service worker for offline booths
test/core.test.js 16 unit tests (node:test)
test/soak.py      booth soak test in real Chromium with real mouse clicks
```

No frameworks, no build step, no external assets, no network calls: copy the folder to any machine and it runs.

## Tests

```bash
npm test                       # 16 unit tests for rules + leaderboard
pip install playwright && python3 -m playwright install chromium
python3 test/soak.py 20 8      # 20 back-to-back players, 8-second rounds
```

The soak test drives the real game with mouse clicks (a human-ish bot with 250–600 ms reaction and ~12% sloppy clicks), saves initials with the on-screen buttons, and asserts after every player that the round state was released, the game returned to the attract screen by itself, the second-monitor leaderboard updated **without a reload**, and no JavaScript error occurred. Example output is in [`docs/soak-run.txt`](docs/soak-run.txt).

## JetBrains tools used

- **WebStorm 2026.3** (build WS-263.7307.348) — used as the project's code-quality gate:
  - **WebStorm inspections** (`inspect.sh`, the IDE's inspection engine run headless with the committed `.idea/inspectionProfiles/Project_Default.xml`) — run on the code and its findings fixed: an unused constant left in the initials-typing handler, an unused parameter, a pointless `* 1.0` / `* 1` arithmetic expression, a repeated-word typo flagged by Grazie, and function-signature checks. Before/after reports: [`docs/webstorm/`](docs/webstorm/).
  - **WebStorm code formatter** (`format.sh`) — applied WebStorm's JavaScript code style to `js/` and `test/`.
  - The `.idea/` project settings are committed so judges can open the folder in WebStorm and get the same inspection profile.

Details: [`docs/JETBRAINS.md`](docs/JETBRAINS.md). Methodology: [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md).

## Originality & IP

All names, art (drawn procedurally on canvas) and sounds (synthesised) are original. SkyFlick is *inspired by* the aim and reaction skills used in tactical shooters but uses no Riot Games names, artwork, assets or content. "Cloud9" and "JetBrains" are referenced only to identify the hackathon.

## License

[MIT](LICENSE)
