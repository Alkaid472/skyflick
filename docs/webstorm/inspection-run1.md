# WebStorm headless inspection — run 1 (before fixes)

Command: `webstorm/bin/inspect.sh <project> .idea/inspectionProfiles/Project_Default.xml <out> -v2 -format json` (WebStorm 2026.3.0.1, build WS-263.7307.348)

| Inspection | Count | Examples |
|---|---|---|
| CssUnusedSymbol | 5 | css/style.css:16 Selector ini is never used; css/style.css:17 Selector pts is never used; css/style.css:18 Selector meta is never used |
| GrazieInspection | 1 | test/core.test.js:1 Possible typo: you repeated a word. |
| JSUnresolvedReference | 63 | js/audio.js:9 Unresolved variable webkitAudioContext; js/core.js:10 Unresolved variable or type module; js/game.js:440 Unresolved variable memory |
| JSUnusedGlobalSymbols | 7 | js/core.js:294 Unused property median; js/game.js:482 Unused property screen; js/game.js:484 Unused property result |
| JSUnusedLocalSymbols | 2 | js/game.js:173 Unused constant i; js/game.js:438 Unused parameter now |
| PointlessArithmeticExpressionJS | 2 | js/game.js:239 -r * 1.0 can be replaced with -r; test/core.test.js:64 (100 + 60) * 1 can be replaced with (100 + 60) |
