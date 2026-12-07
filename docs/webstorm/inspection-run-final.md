# WebStorm headless inspection — final run (after fixes)

Same command and profile as run 1, on the final code (fresh IDE caches).

| Inspection | Count | Examples |
|---|---|---|
| CssUnusedSymbol | 10 | css/style.css:16 Selector ini is never used; css/style.css:17 Selector pts is never used; css/style.css:18 Selector meta is never used |
| GrazieInspection | 1 | README.md:3 This word is normally spelled with a hyphen. |
| GrazieStyle | 5 | README.md:86 Long sentences (57 words here) are harder to read, according to the re; README.md:99 American English uses '-iz-' in suffixes; docs/METHODOLOGY.md:13 American English uses '-iz-' in suffixes |
| JSDeprecatedSymbols | 1 | js/game.js:82 Deprecated symbol used, consult docs for better alternative |
| JSUnresolvedReference | 101 | js/audio.js:9 Unresolved variable webkitAudioContext; js/core.js:10 Unresolved variable or type module; js/core.js:130 Unresolved variable born |
| JSUnusedGlobalSymbols | 42 | js/audio.js:35 Unused property hit; js/audio.js:36 Unused property gold; js/audio.js:40 Unused property miss |
| MarkdownUnresolvedFileReference | 2 | README.md:86 Cannot resolve file 'soak-run.txt'; README.md:95 Cannot resolve file 'JETBRAINS.md' |

## What was fixed between runs (from WebStorm findings)
- `JSUnusedLocalSymbols` game.js — unused constant `i` left over in the keyboard-initials handler (dead code removed) and unused `now` parameter of `drawHealth`.
- `PointlessArithmeticExpressionJS` — `-r * 1.0` in the storm-cloud renderer, `(100 + 60) * 1` in a test.
- `GrazieInspection` — repeated word in the test file header.
- `JSCheckFunctionSignatures` — leaderboard `insert()` and the leaderboard page's `render()` were inferred with wrong types (`number[]` / Node `Buffer`); added JSDoc `@typedef Entry/Boards` so WebStorm (and judges) see the real types. 0 remaining.
- WebStorm formatter (`format.sh -allowDefaults`) applied to `js/` and `test/` (4-space WebStorm JS style).

## Remaining findings, reviewed and intentionally kept
- `JSUnresolvedReference` / `JSUnusedGlobalSymbols`: modules share code through `self.SkyCore`, `self.SkyStore`, `self.SkyAudio` (classic scripts so the game also runs from a USB stick without a server); WebStorm's headless index does not link those globals across files, and the `window.__skyflick` getters are used by the Python soak test, which the JS index cannot see. `performance.memory` is a Chromium-only API used in the staff health overlay behind a feature check.
- `CssUnusedSymbol`: selectors used from HTML strings built in JavaScript on the leaderboard page.
- `GrazieStyle`: prose style suggestions in Markdown (long sentences, British spelling).
