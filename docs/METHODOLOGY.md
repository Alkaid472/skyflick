# Methodology

## The problem (Category 3)

Cloud9 and JetBrains need something fans can play **in a few minutes while waiting in line**, that anyone understands instantly, that resets itself between players, and that keeps running all day — ideally with a local high-score board on a second screen that doesn't depend on venue Wi-Fi.

## Approach

1. **Design from the booth backwards.** Before any gameplay, we fixed the operational constraints: ≤ ~70 s per visitor, mouse only, zero staff interaction, unattended recovery, offline. Every feature had to pass "does this slow the line or need a staff member?".
2. **One verb, four nouns.** The only action is *click*. Depth comes from four target types that each test one competitive skill:
   - orbs → raw reaction time,
   - flick diamonds (spawned ≥ 650 px from your last hit) → flick aim,
   - gold orbs → target prioritisation,
   - storm clouds → discipline / not shooting everything that moves.
3. **Show a skill number, not just points.** The results screen shows *median reaction time* and *accuracy* — numbers a competitive player cares about and wants to improve on the next visit.
4. **Pure rules core.** All rules live in `js/core.js` with a seeded RNG and no DOM, so the game is deterministic for a given seed and every rule (scoring, combo, caps, spawn bounds, leaderboard ordering, tie-break, daily roll-over, corrupted storage) is covered by unit tests.
5. **Booth hardening.**
   - Idle timers on every non-play screen → the game always returns to the attract screen.
   - Hard caps on everything that could grow (targets, particles, feedback events, stored days).
   - A `try/catch` around each frame: a bug can never freeze the booth; it resets to the start screen.
   - Offline: service worker + localStorage + BroadcastChannel; no server.
6. **Prove it with a soak test.** `test/soak.py` plays many sessions back-to-back in a real browser with real mouse clicks and asserts clean resets, live leaderboard updates and no errors.
7. **Quality gate with WebStorm.** WebStorm's inspection engine and formatter were run over the codebase and their findings fixed (see `JETBRAINS.md`).

## Scoring

`points = (base + speedBonus) × multiplier`
- base: orb 100, flick 160, gold 300
- speedBonus: 60 × (1 − age/life) — instant hit = +60, last-moment hit = +0
- multiplier: 1 + ⌊combo / 5⌋, capped at 5
- miss (empty sky) −25, storm −150 (score never below 0), both reset combo

Ties on the leaderboard go to the earlier run (it got there first).
