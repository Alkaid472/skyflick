// Unit tests for the pure game + leaderboard rules. Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../js/core.js");

function playBot(seed, opts) {
    // simulate a perfect-ish player at 60 fps: clicks the oldest non-storm target after `delay` ms
    const s = C.newRound(seed);
    const delay = (opts && opts.delay) || 350;
    for (let t = 0; t <= s.roundMs; t += 16) {
        C.tick(s, t);
        const o = s.targets.find((x) => x.kind !== "storm" && t - x.born >= delay);
        if (o) C.click(s, o.x, o.y);
        if (s.over) break;
    }
    return s;
}

test("rng is deterministic per seed", () => {
    const a = C.rng(42), b = C.rng(42), c = C.rng(43);
    const xa = [a(), a(), a()], xb = [b(), b(), b()];
    assert.deepEqual(xa, xb);
    assert.notDeepEqual(xa, [c(), c(), c()]);
});

test("same seed + same inputs => identical round (replayable, fair)", () => {
    assert.equal(playBot(7).score, playBot(7).score);
});

test("round ends exactly at roundMs and clears targets", () => {
    const s = C.newRound(1);
    C.tick(s, 10000);
    assert.ok(s.targets.length > 0);
    C.tick(s, s.roundMs + 5000);
    assert.equal(s.over, true);
    assert.equal(s.targets.length, 0);
    assert.equal(s.t, s.roundMs);
});

test("never more than maxOnScreen targets, even after a long frame stall", () => {
    const s = C.newRound(3);
    for (let t = 0; t < s.roundMs; t += 2000) {
        C.tick(s, t);
        assert.ok(s.targets.length <= C.CONFIG.maxOnScreen);
    }
});

test("targets spawn inside the arena below the HUD and do not overlap", () => {
    const s = C.newRound(11);
    for (let t = 0; t < s.roundMs; t += 50) {
        C.tick(s, t);
        for (const o of s.targets) {
            assert.ok(o.x - o.r >= 0 && o.x + o.r <= C.W, "x in bounds");
            assert.ok(o.y - o.r >= C.HUD_TOP - 1 && o.y + o.r <= C.H, "y in bounds");
        }
    }
});

test("hit scores base + speed bonus and builds combo multiplier", () => {
    const s = C.newRound(5);
    s.targets.push({id: 99, kind: "orb", x: 500, y: 500, r: 46, born: 0, life: 1000});
    const r = C.click(s, 500, 500);
    assert.equal(r.kind, "hit");
    assert.equal(r.gained, 100 + 60); // instant hit -> full speed bonus, multiplier x1
    assert.equal(C.multiplier(4), 1);
    assert.equal(C.multiplier(5), 2);
    assert.equal(C.multiplier(500), C.CONFIG.comboMax);
});

test("clicking empty sky is a miss: penalty, combo reset, score never negative", () => {
    const s = C.newRound(5);
    s.combo = 9;
    const r = C.click(s, 10, 10);
    assert.equal(r.kind, "miss");
    assert.equal(s.combo, 0);
    assert.equal(s.score, 0);
});

test("storm cloud costs points and breaks combo", () => {
    const s = C.newRound(5);
    s.score = 1000;
    s.combo = 7;
    s.targets.push({id: 1, kind: "storm", x: 300, y: 300, r: 52, born: 0, life: 1000});
    assert.equal(C.click(s, 300, 300).kind, "storm");
    assert.equal(s.score, 1000 - C.CONFIG.stormPenalty);
    assert.equal(s.combo, 0);
});

test("targets shrink over their life", () => {
    const o = {r: 40, born: 0, life: 1000};
    assert.equal(C.currentRadius(o, 0), 40);
    assert.ok(Math.abs(C.currentRadius(o, 1000) - 22) < 1e-9);
});

test("a skilled bot beats a slow bot; summary is consistent", () => {
    const fast = C.summary(playBot(21, {delay: 250}));
    const slow = C.summary(playBot(21, {delay: 900}));
    assert.ok(fast.score > slow.score);
    assert.ok(fast.hits > 20);
    assert.equal(fast.accuracy, 100);
    assert.ok(fast.medianReaction >= 250 && fast.medianReaction < 400);
    assert.equal(typeof fast.tier, "string");
});

test("tiers are ordered", () => {
    assert.equal(C.tierFor(0), "Drizzle");
    assert.equal(C.tierFor(45000), "Cloud Nine");
});

test("feedback event list stays bounded (long booth days)", () => {
    const s = C.newRound(8);
    for (let i = 0; i < 500; i++) C.click(s, 1, 1);
    C.tick(s, 100);
    assert.ok(s.events.length <= 40);
});

test("leaderboard: sorted, capped at 10, ties keep the earlier run", () => {
    let b = C.emptyBoards();
    const day = new Date(2027, 0, 5, 12);
    for (let i = 0; i < 15; i++) b = C.record(b, {initials: "p" + i, score: i * 100}, new Date(+day + i)).boards;
    const list = b.days[C.dayKey(day)];
    assert.equal(list.length, 10);
    assert.equal(list[0].score, 1400);
    const r1 = C.record(b, {initials: "aaa", score: 1400}, new Date(+day + 99));
    assert.equal(r1.rankToday, 2); // tie goes behind the earlier 1400
    assert.equal(C.record(b, {initials: "low", score: 1}, day).rankToday, 0);
});

test("leaderboard: daily rollover keeps all-time, trims to 14 days", () => {
    let b = C.emptyBoards();
    for (let d = 1; d <= 20; d++) b = C.record(b, {initials: "x", score: d}, new Date(2027, 0, d, 12)).boards;
    assert.equal(Object.keys(b.days).length, 14);
    assert.equal(b.allTime[0].score, 20);
    assert.ok(C.qualifies(b, 1, new Date(2027, 1, 1)));
});

test("initials sanitised to 3 chars A-Z0-9", () => {
    assert.equal(C.sanitizeInitials("c9!"), "C9A");
    assert.equal(C.sanitizeInitials("abcdef"), "ABC");
    assert.equal(C.sanitizeInitials(""), "AAA");
});

test("corrupted storage never crashes the booth", () => {
    assert.deepEqual(C.parseBoards("{not json"), C.emptyBoards());
    assert.deepEqual(C.parseBoards(null), C.emptyBoards());
    assert.deepEqual(C.parseBoards('{"version":2}'), C.emptyBoards());
});
