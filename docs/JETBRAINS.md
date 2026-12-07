# JetBrains tools used

## WebStorm 2026.3.0.1 (build WS-263.7307.348)

WebStorm was the project's **code-quality gate**. Its inspection engine and formatter were run headless (the same engine as the IDE's *Code → Inspect Code…* and *Reformat Code*), with the project's settings committed in `.idea/` so anyone can open the folder in WebStorm and get the same results.

### 1. Inspections — `inspect.sh`

```bash
webstorm/bin/inspect.sh . .idea/inspectionProfiles/Project_Default.xml out/ -v2 -format json
```

What WebStorm caught on the first run and what we changed:

| WebStorm inspection | Finding | Fix |
|---|---|---|
| `JSUnusedLocalSymbols` | unused constant `i` in the keyboard-initials handler (left over from an earlier approach) | dead code removed |
| `JSUnusedLocalSymbols` | unused `now` parameter in `drawHealth` | parameter removed |
| `PointlessArithmeticExpressionJS` | `-r * 1.0` in the storm-cloud renderer; `(100 + 60) * 1` in a test | simplified |
| `GrazieInspection` | repeated word in the test-file header | fixed |
| `JSCheckFunctionSignatures` | leaderboard `insert()` / leaderboard `render()` inferred with wrong types | added JSDoc `@typedef Entry` / `Boards` → 0 remaining |
| `CssUnusedSymbol`, `JSUnresolvedReference`, `JSUnusedGlobalSymbols` | cross-file globals (`self.SkyCore`…), test hooks used from the Python soak test, selectors used from JS-built HTML | reviewed, intentionally kept (explained in `webstorm/inspection-run-final.md`) |

Reports: [`webstorm/inspection-run1.md`](webstorm/inspection-run1.md) (before) and [`webstorm/inspection-run-final.md`](webstorm/inspection-run-final.md) (after), plus the raw JSON from both runs.

### 2. Formatter — `format.sh`

```bash
webstorm/bin/format.sh -allowDefaults -r -m '*.js' js test
```

Applied WebStorm's JavaScript code style to all game and test sources (5 files). The unit tests and the browser soak test were re-run afterwards (16/16 pass).

## Other tools

- Node.js built-in test runner (`node:test`) for the rules engine.
- Playwright + Chromium for the booth soak test and for recording the demo footage; ffmpeg + Pillow to edit the video.
- An AI coding assistant helped write and review code; every rule is covered by tests and every WebStorm finding was reviewed by hand.

No paid software or paid license was used.
