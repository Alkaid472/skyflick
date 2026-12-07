/*
 * SkyFlick core: pure, deterministic game + leaderboard logic.
 * No DOM access here, so the whole ruleset is unit-testable in Node
 * (see test/core.test.js) and the browser layer only draws and forwards input.
 *
 * Works as a classic <script> (exposes window.SkyCore) and as a CommonJS module.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    else root.SkyCore = api;
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    /** Logical arena size. The renderer scales this to any screen. */
    const W = 1600;
    const H = 900;
    const HUD_TOP = 90; // keep targets clear of the score bar

    const CONFIG = Object.freeze({
        roundMs: 45000,
        countdownMs: 3000,
        // difficulty ramps linearly from start -> end over the round
        spawnEveryStart: 700,
        spawnEveryEnd: 360,
        lifeStart: 1700,
        lifeEnd: 950,
        maxOnScreen: 5,
        radius: {orb: 46, flick: 30, gold: 34, storm: 52},
        points: {orb: 100, flick: 160, gold: 300},
        stormPenalty: 150,
        missPenalty: 25,
        speedBonusMax: 60, // extra points for an instant hit, fades to 0 at end of life
        comboStep: 5, // every 5 clean hits -> multiplier +1
        comboMax: 5,
    });

    // Original tier names (no game-publisher IP).
    const TIERS = [
        {min: 0, name: "Drizzle"},
        {min: 8000, name: "Cumulus"},
        {min: 18000, name: "Stratus"},
        {min: 30000, name: "Thunderhead"},
        {min: 45000, name: "Cloud Nine"},
    ];

    /* ---------- deterministic RNG (mulberry32) ---------- */
    function rng(seed) {
        let a = seed >>> 0;
        return function () {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    const lerp = (a, b, k) => a + (b - a) * k;
    const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

    /* ---------- round state ---------- */
    function newRound(seed, roundMs) {
        return {
            seed: seed >>> 0,
            roundMs: roundMs > 0 ? roundMs : CONFIG.roundMs,
            rand: rng(seed),
            t: 0, // ms since the round started (after countdown)
            over: false,
            nextSpawn: 400,
            nextId: 1,
            targets: [],
            lastHit: {x: W / 2, y: H / 2},
            score: 0,
            combo: 0,
            bestCombo: 0,
            hits: 0,
            misses: 0, // clicks on empty sky
            expired: 0, // targets that timed out
            storms: 0, // storm clouds clicked
            reactions: [], // ms from spawn to hit, per hit
            flickHits: 0,
            events: [], // feedback for the renderer: {kind, x, y, text, t}
        };
    }

    function progress(s) {
        return clamp(s.t / s.roundMs, 0, 1);
    }

    function multiplier(combo) {
        return Math.min(CONFIG.comboMax, 1 + Math.floor(combo / CONFIG.comboStep));
    }

    function pickKind(s) {
        const r = s.rand();
        const p = progress(s);
        if (r < 0.06) return "gold";
        if (r < 0.06 + lerp(0.08, 0.18, p)) return "storm";
        if (r < 0.06 + lerp(0.08, 0.18, p) + 0.25) return "flick";
        return "orb";
    }

    function spawn(s) {
        const kind = pickKind(s);
        const rad = CONFIG.radius[kind];
        let x, y;
        // Flick targets appear far from the last hit to force a big mouse flick.
        for (let tries = 0; tries < 12; tries++) {
            x = lerp(rad + 20, W - rad - 20, s.rand());
            y = lerp(HUD_TOP + rad, H - rad - 20, s.rand());
            const d = Math.hypot(x - s.lastHit.x, y - s.lastHit.y);
            const overlaps = s.targets.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + rad + 12);
            if (overlaps) continue;
            if (kind !== "flick" || d > 650) break;
        }
        const life = lerp(CONFIG.lifeStart, CONFIG.lifeEnd, progress(s)) * (kind === "flick" ? 0.8 : 1);
        const t = {id: s.nextId++, kind, x, y, r: rad, born: s.t, life};
        s.targets.push(t);
        return t;
    }

    /** Advance the round to time t (ms). Spawns and expires targets. */
    function tick(s, t) {
        if (s.over) return s;
        s.t = Math.min(t, s.roundMs);
        // expire
        for (let i = s.targets.length - 1; i >= 0; i--) {
            const o = s.targets[i];
            if (s.t - o.born >= o.life) {
                s.targets.splice(i, 1);
                if (o.kind !== "storm") {
                    s.expired++;
                    s.combo = 0;
                    s.events.push({kind: "expire", x: o.x, y: o.y, text: "", t: s.t});
                }
            }
        }
        // spawn (catch up if the frame was long, but never exceed the cap)
        while (s.t >= s.nextSpawn && !s.over) {
            if (s.targets.length < CONFIG.maxOnScreen) spawn(s);
            s.nextSpawn += lerp(CONFIG.spawnEveryStart, CONFIG.spawnEveryEnd, progress(s));
        }
        if (s.t >= s.roundMs) {
            s.over = true;
            s.targets.length = 0;
        }
        // keep the feedback list bounded for long booth sessions
        if (s.events.length > 40) s.events.splice(0, s.events.length - 40);
        return s;
    }

    /** Target radius shrinks to 55% over its life: faster hits are easier. */
    function currentRadius(o, t) {
        const k = clamp((t - o.born) / o.life, 0, 1);
        return o.r * (1 - 0.45 * k);
    }

    /** Handle a click at logical (x, y). Returns what happened. */
    function click(s, x, y) {
        if (s.over) return {kind: "none"};
        // topmost (newest) target wins
        for (let i = s.targets.length - 1; i >= 0; i--) {
            const o = s.targets[i];
            if (Math.hypot(o.x - x, o.y - y) <= currentRadius(o, s.t) + 4) {
                s.targets.splice(i, 1);
                if (o.kind === "storm") {
                    s.storms++;
                    s.combo = 0;
                    s.score = Math.max(0, s.score - CONFIG.stormPenalty);
                    s.events.push({kind: "storm", x: o.x, y: o.y, text: "-" + CONFIG.stormPenalty, t: s.t});
                    return {kind: "storm", target: o};
                }
                const age = s.t - o.born;
                const speed = Math.round(CONFIG.speedBonusMax * (1 - clamp(age / o.life, 0, 1)));
                s.combo++;
                s.bestCombo = Math.max(s.bestCombo, s.combo);
                const mult = multiplier(s.combo);
                const gained = (CONFIG.points[o.kind] + speed) * mult;
                s.score += gained;
                s.hits++;
                if (o.kind === "flick") s.flickHits++;
                s.reactions.push(age);
                s.lastHit = {x: o.x, y: o.y};
                s.events.push({kind: "hit", x: o.x, y: o.y, text: "+" + gained, t: s.t, mult});
                return {kind: "hit", target: o, gained, mult, reaction: age};
            }
        }
        s.misses++;
        s.combo = 0;
        s.score = Math.max(0, s.score - CONFIG.missPenalty);
        s.events.push({kind: "miss", x, y, text: "", t: s.t});
        return {kind: "miss"};
    }

    function median(xs) {
        if (!xs.length) return 0;
        const a = xs.slice().sort((p, q) => p - q);
        const m = a.length >> 1;
        return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
    }

    function tierFor(score) {
        let name = TIERS[0].name;
        for (const t of TIERS) if (score >= t.min) name = t.name;
        return name;
    }

    function summary(s) {
        const clicks = s.hits + s.misses + s.storms;
        return {
            score: s.score,
            hits: s.hits,
            misses: s.misses,
            expired: s.expired,
            storms: s.storms,
            bestCombo: s.bestCombo,
            flickHits: s.flickHits,
            accuracy: clicks ? Math.round((100 * s.hits) / clicks) : 0,
            medianReaction: Math.round(median(s.reactions)),
            bestReaction: s.reactions.length ? Math.round(Math.min.apply(null, s.reactions)) : 0,
            tier: tierFor(s.score),
        };
    }

    /* ---------- leaderboard (pure; storage is injected) ---------- */
    const BOARD_SIZE = 10;
    const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

    function dayKey(date) {
        const d = date instanceof Date ? date : new Date(date);
        const p = (n) => String(n).padStart(2, "0");
        return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
    }

    function sanitizeInitials(s) {
        const up = String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        return (up + "AAA").slice(0, 3);
    }

    function emptyBoards() {
        return {version: 1, days: {}, allTime: []};
    }

    /**
     * @typedef {{initials: string, score: number, accuracy: number, medianReaction: number, at: number}} Entry
     * @typedef {{version: number, days: Object<string, Entry[]>, allTime: Entry[]}} Boards
     */

    /**
     * @param {Entry[]} list
     * @param {Entry} entry
     * @param {number} [max]
     * @returns {Entry[]}
     */
    function insert(list, entry, max) {
        const out = list.concat([entry]);
        // higher score first; ties go to the earlier run (it got there first)
        out.sort((a, b) => b.score - a.score || a.at - b.at);
        return out.slice(0, max || BOARD_SIZE);
    }

    /** Returns {boards, rankToday, rankAllTime} without mutating the input. */
    function record(boards, entry, now) {
        const b = boards && boards.version === 1 ? boards : emptyBoards();
        const key = dayKey(now);
        /** @type {Entry} */
        const e = {
            initials: sanitizeInitials(entry.initials),
            score: Math.max(0, Math.floor(entry.score || 0)),
            accuracy: entry.accuracy | 0,
            medianReaction: entry.medianReaction | 0,
            at: +now,
        };
        const today = insert(b.days[key] || [], e);
        const allTime = insert(b.allTime || [], e);
        const days = Object.assign({}, b.days, {[key]: today});
        // keep only the 14 most recent days so localStorage never grows unbounded
        const keys = Object.keys(days).sort().slice(-14);
        const trimmed = {};
        for (const k of keys) trimmed[k] = days[k];
        return {
            boards: {version: 1, days: trimmed, allTime},
            rankToday: today.indexOf(e) + 1, // 0 = did not place
            rankAllTime: allTime.indexOf(e) + 1,
        };
    }

    function qualifies(boards, score, now) {
        const list = (boards && boards.days && boards.days[dayKey(now)]) || [];
        return list.length < BOARD_SIZE || score > list[list.length - 1].score;
    }

    function parseBoards(text) {
        try {
            const b = JSON.parse(text);
            if (b && b.version === 1 && b.days && Array.isArray(b.allTime)) return b;
        } catch (_) {
            /* corrupted storage: start fresh rather than crash the booth */
        }
        return emptyBoards();
    }

    return {
        W, H, HUD_TOP, CONFIG, TIERS, LETTERS, BOARD_SIZE,
        rng, newRound, tick, click, currentRadius, multiplier, summary, tierFor, median,
        dayKey, sanitizeInitials, emptyBoards, record, qualifies, parseBoards,
    };
});
