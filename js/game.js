/*
 * SkyFlick booth game: screens, input and rendering.
 * Game rules live in core.js; this file only draws and forwards clicks.
 *
 * Screen flow:  attract -> countdown -> play -> results (initials) -> attract
 * Every non-play screen falls back to attract after a period of no input,
 * so an abandoned session never blocks the next fan in line.
 */
(function () {
    "use strict";
    const C = self.SkyCore;
    const S = self.SkyStore;
    const A = self.SkyAudio;
    const {W, H} = C;

    const params = new URLSearchParams(location.search);
    const ROUND_MS = (+params.get("round") || 45) * 1000; // ?round=10 for quick staff tests
    const IDLE_RESULTS_MS = 20000; // auto-save initials if the player walks away
    const IDLE_SAVED_MS = 6000;

    const canvas = document.getElementById("game");
    const ctx = canvas.getContext("2d");

    /* ---------- layout / scaling (letterboxed 16:9) ---------- */
    let scale = 1, offX = 0, offY = 0, dpr = 1;

    function resize() {
        dpr = Math.min(self.devicePixelRatio || 1, 2);
        canvas.width = Math.round(innerWidth * dpr);
        canvas.height = Math.round(innerHeight * dpr);
        scale = Math.min(canvas.width / W, canvas.height / H);
        offX = (canvas.width - W * scale) / 2;
        offY = (canvas.height - H * scale) / 2;
    }

    addEventListener("resize", resize);
    resize();

    function toLogical(clientX, clientY) {
        return {x: (clientX * dpr - offX) / scale, y: (clientY * dpr - offY) / scale};
    }

    function toClient(x, y) {
        return {x: (x * scale + offX) / dpr, y: (y * scale + offY) / dpr};
    }

    /* ---------- app state ---------- */
    const app = {
        screen: "attract",
        since: performance.now(), // when the current screen started
        lastInput: performance.now(),
        round: null,
        result: null,
        initials: ["S", "K", "Y"],
        saved: null,
        boards: S.load(),
        sessions: 0,
        fps: 60,
        showHealth: params.has("health"),
        particles: [],
        clouds: makeClouds(),
        lastCount: 3,
    };
    S.onChange((b) => (app.boards = b));

    function go(screen) {
        app.screen = screen;
        app.since = performance.now();
        app.lastInput = app.since;
    }

    function startRound() {
        A.unlock();
        app.round = C.newRound((Math.random() * 2 ** 32) >>> 0, ROUND_MS);
        app.particles.length = 0;
        app.lastCount = 3;
        A.tick();
        go("countdown");
    }

    function finishRound() {
        app.result = C.summary(app.round);
        app.sessions++;
        A.end();
        go("results");
    }

    function saveScore(skip) {
        if (!skip) {
            const res = S.submit(Object.assign({initials: app.initials.join("")}, app.result), new Date());
            app.boards = res.boards;
            app.saved = res;
        } else {
            app.saved = {rankToday: 0, rankAllTime: 0, skipped: true};
        }
        app.round = null; // drop the round so nothing leaks between players
        go("saved");
    }

    /* ---------- results screen buttons (logical coords) ---------- */
    const SLOT_X = [W / 2 - 150, W / 2, W / 2 + 150];
    const SLOT_Y = 560;
    const buttons = () => {
        const b = [];
        SLOT_X.forEach((x, i) => {
            b.push({id: "up" + i, x: x - 50, y: SLOT_Y - 130, w: 100, h: 60, act: () => cycle(i, 1)});
            b.push({id: "dn" + i, x: x - 50, y: SLOT_Y + 60, w: 100, h: 60, act: () => cycle(i, -1)});
        });
        b.push({id: "save", x: W / 2 - 230, y: 760, w: 220, h: 80, act: () => saveScore(false)});
        b.push({id: "skip", x: W / 2 + 10, y: 760, w: 220, h: 80, act: () => saveScore(true)});
        return b;
    };

    function cycle(i, d) {
        const L = C.LETTERS;
        const k = (L.indexOf(app.initials[i]) + d + L.length) % L.length;
        app.initials[i] = L[k];
        A.tick();
    }

    /* ---------- input ---------- */
    const pointer = {x: -100, y: -100};
    canvas.addEventListener("pointermove", (e) => {
        const p = toLogical(e.clientX, e.clientY);
        pointer.x = p.x;
        pointer.y = p.y;
    });

    canvas.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        const now = performance.now();
        app.lastInput = now;
        const p = toLogical(e.clientX, e.clientY);
        pointer.x = p.x;
        pointer.y = p.y;
        switch (app.screen) {
            case "attract":
                startRound();
                break;
            case "play": {
                const r = C.click(app.round, p.x, p.y);
                if (r.kind === "hit") {
                    r.target.kind === "gold" ? A.gold() : A.hit(r.mult);
                    burst(r.target.x, r.target.y, r.target.kind === "gold" ? "#ffd166" : "#bfe9ff", 14);
                } else if (r.kind === "storm") {
                    A.storm();
                    burst(r.target.x, r.target.y, "#6b6f86", 18);
                } else if (r.kind === "miss") A.miss();
                break;
            }
            case "results":
                for (const b of buttons()) {
                    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
                        b.act();
                        break;
                    }
                }
                break;
            case "saved":
                if (now - app.since > 800) go("attract");
                break;
        }
    });

    addEventListener("keydown", (e) => {
        app.lastInput = performance.now();
        // staff controls
        if (e.ctrlKey && e.shiftKey && e.code === "KeyX") {
            S.clearToday();
            app.boards = S.load();
            return;
        }
        if (e.ctrlKey && e.shiftKey && e.code === "KeyE") {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([S.exportJson()], {type: "application/json"}));
            a.download = "skyflick-leaderboard-" + C.dayKey(new Date()) + ".json";
            a.click();
            return;
        }
        if (e.code === "KeyH" && app.screen !== "results") app.showHealth = !app.showHealth;
        if (e.code === "KeyM" && app.screen !== "results") A.toggleMute();
        if (e.code === "KeyF" && app.screen !== "results") document.documentElement.requestFullscreen?.();
        if (app.screen === "attract" && (e.code === "Space" || e.code === "Enter")) startRound();
        if (app.screen === "results") {
            if (/^[a-zA-Z0-9]$/.test(e.key)) {
                app.typed = (app.typed || 0) % 3;
                app.initials[app.typed++] = e.key.toUpperCase();
            } else if (e.code === "Enter") saveScore(false);
        }
    });

    /* ---------- effects ---------- */
    const MAX_PARTICLES = 160;

    function burst(x, y, color, n) {
        for (let i = 0; i < n; i++) {
            if (app.particles.length >= MAX_PARTICLES) app.particles.shift();
            const a = Math.random() * Math.PI * 2;
            const v = 150 + Math.random() * 350;
            app.particles.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5, age: 0, color});
        }
    }

    function makeClouds() {
        const r = C.rng(9);
        const out = [];
        for (let i = 0; i < 9; i++) {
            out.push({x: r() * W, y: 120 + r() * (H - 200), s: 0.6 + r() * 1.2, v: 8 + r() * 22, a: 0.05 + r() * 0.08});
        }
        return out;
    }

    /* ---------- drawing helpers ---------- */
    function text(str, x, y, size, color, align, weight) {
        ctx.font = (weight || "800") + " " + size + "px 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
        ctx.fillStyle = color || "#fff";
        ctx.textAlign = align || "center";
        ctx.textBaseline = "middle";
        ctx.fillText(str, x, y);
    }

    function puff(x, y, s, color) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 40 * s, 0, Math.PI * 2);
        ctx.arc(x + 45 * s, y - 18 * s, 50 * s, 0, Math.PI * 2);
        ctx.arc(x + 95 * s, y, 38 * s, 0, Math.PI * 2);
        ctx.rect(x, y - 10 * s, 95 * s, 48 * s);
        ctx.fill();
    }

    function drawSky(dt) {
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, "#06122b");
        g.addColorStop(0.6, "#0b3a6e");
        g.addColorStop(1, "#1d8fd8");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        for (const c of app.clouds) {
            c.x += c.v * dt;
            if (c.x > W + 150) c.x = -250;
            puff(c.x, c.y, c.s, "rgba(255,255,255," + c.a + ")");
        }
    }

    function drawTarget(o, t) {
        const r = C.currentRadius(o, t);
        const k = Math.min(1, (t - o.born) / o.life);
        ctx.save();
        ctx.translate(o.x, o.y);
        if (o.kind === "storm") {
            puff(-r, 0, r / 48, "#3b3f55");
            ctx.fillStyle = "#ffd166";
            ctx.beginPath();
            ctx.moveTo(-6, 4);
            ctx.lineTo(10, 4);
            ctx.lineTo(-2, 30);
            ctx.lineTo(16, 30);
            ctx.lineTo(-14, 70);
            ctx.lineTo(0, 40);
            ctx.lineTo(-16, 40);
            ctx.closePath();
            ctx.fill();
        } else {
            const color = o.kind === "gold" ? "#ffd166" : o.kind === "flick" ? "#5ff2ff" : "#ffffff";
            ctx.shadowColor = color;
            ctx.shadowBlur = 24;
            ctx.fillStyle = color;
            ctx.beginPath();
            if (o.kind === "flick") {
                ctx.moveTo(0, -r);
                ctx.lineTo(r, 0);
                ctx.lineTo(0, r);
                ctx.lineTo(-r, 0);
                ctx.closePath();
            } else ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
            ctx.fillStyle = "#0b3a6e";
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.35, 0, Math.PI * 2);
            ctx.fill();
            // life ring: shows how long is left
            ctx.strokeStyle = "rgba(255,255,255,0.85)";
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.arc(0, 0, r + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - k));
            ctx.stroke();
            if (o.kind === "gold") text("x3", 0, 0, 20, "#0b3a6e");
        }
        ctx.restore();
    }

    function button(b, label, primary) {
        ctx.fillStyle = primary ? "#1d9bf0" : "rgba(255,255,255,0.12)";
        roundRect(b.x, b.y, b.w, b.h, 18);
        ctx.fill();
        text(label, b.x + b.w / 2, b.y + b.h / 2, 34, "#fff");
    }

    function roundRect(x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    function todayList() {
        return app.boards.days[C.dayKey(new Date())] || [];
    }

    /* ---------- screens ---------- */
    function drawAttract(now) {
        const pulse = 0.5 + 0.5 * Math.sin(now / 300);
        text("SKYFLICK", W / 2, 170, 150, "#ffffff");
        text("45-second reaction & flick-aim challenge", W / 2, 265, 38, "#bfe9ff", "center", "600");
        // legend
        const L = [
            ["#ffffff", "Sky orb", "+100"],
            ["#5ff2ff", "Flick diamond (far away)", "+160"],
            ["#ffd166", "Gold orb", "+300"],
            ["#3b3f55", "Storm cloud - DON'T click", "-150"],
        ];
        L.forEach((l, i) => {
            const y = 360 + i * 62;
            ctx.fillStyle = l[0];
            ctx.beginPath();
            ctx.arc(W / 2 - 360, y, 20, 0, Math.PI * 2);
            ctx.fill();
            text(l[1], W / 2 - 320, y, 32, "#fff", "left", "600");
            text(l[2], W / 2 + 360, y, 32, l[2][0] === "-" ? "#ff8a8a" : "#9dffb0", "right");
        });
        text("Faster hits score more. Clean hits build a combo up to x5.", W / 2, 625, 30, "#d9f1ff", "center", "500");
        ctx.globalAlpha = 0.55 + 0.45 * pulse;
        text("CLICK ANYWHERE TO PLAY", W / 2, 720, 64, "#ffd166");
        ctx.globalAlpha = 1;
        const top = todayList()[0];
        text(top ? "Today's best: " + top.initials + "  " + top.score.toLocaleString() : "No scores yet today - set the bar!", W / 2, 820, 34, "#ffffff", "center", "700");
    }

    function drawCountdown(now) {
        const left = 3 - Math.floor((now - app.since) / 1000);
        if (left !== app.lastCount && left > 0) {
            app.lastCount = left;
            A.tick();
        }
        if (left <= 0) {
            A.go();
            app.playStart = now;
            go("play");
            return;
        }
        text(String(left), W / 2, H / 2, 260, "#ffffff");
        text("Get your mouse ready", W / 2, H / 2 + 190, 40, "#bfe9ff", "center", "600");
    }

    function drawPlay(now, dt) {
        const r = app.round;
        C.tick(r, now - app.playStart);
        for (const o of r.targets) drawTarget(o, r.t);
        // floating score text
        for (const e of r.events) {
            const age = r.t - e.t;
            if (age > 700 || !e.text) continue;
            ctx.globalAlpha = 1 - age / 700;
            text(e.text, e.x, e.y - 40 - age * 0.06, e.kind === "storm" ? 40 : 34, e.kind === "storm" ? "#ff8a8a" : "#ffffff");
            ctx.globalAlpha = 1;
        }
        drawParticles(dt);
        // HUD
        ctx.fillStyle = "rgba(3,10,26,0.55)";
        ctx.fillRect(0, 0, W, 76);
        const left = Math.max(0, (r.roundMs - r.t) / 1000);
        text(r.score.toLocaleString(), 40, 40, 48, "#fff", "left");
        text("x" + C.multiplier(r.combo) + "  combo " + r.combo, W / 2, 40, 36, r.combo >= C.CONFIG.comboStep ? "#ffd166" : "#bfe9ff");
        text(left.toFixed(1) + "s", W - 40, 40, 48, left < 10 ? "#ff8a8a" : "#fff", "right");
        ctx.fillStyle = "#1d9bf0";
        ctx.fillRect(0, 76, W * (left / (r.roundMs / 1000)), 6);
        if (r.over) finishRound();
    }

    function drawParticles(dt) {
        for (let i = app.particles.length - 1; i >= 0; i--) {
            const p = app.particles[i];
            p.age += dt;
            if (p.age > p.life) {
                app.particles.splice(i, 1);
                continue;
            }
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            ctx.globalAlpha = 1 - p.age / p.life;
            ctx.fillStyle = p.color;
            ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
        }
        ctx.globalAlpha = 1;
    }

    function drawResults(now) {
        const s = app.result;
        text("TIME!", W / 2, 70, 70, "#ffd166");
        text(s.score.toLocaleString(), W / 2, 160, 110, "#fff");
        text("Rank: " + s.tier, W / 2, 240, 40, "#bfe9ff", "center", "700");
        const stats = [
            ["Accuracy", s.accuracy + "%"],
            ["Median reaction", s.medianReaction + " ms"],
            ["Best combo", String(s.bestCombo)],
            ["Flicks hit", String(s.flickHits)],
        ];
        stats.forEach((st, i) => {
            const x = W / 2 - 540 + i * 360;
            text(st[1], x, 305, 44, "#fff");
            text(st[0], x, 348, 22, "#bfe9ff", "center", "600");
        });
        const placed = C.qualifies(app.boards, s.score, new Date());
        text(placed ? "You made today's top 10! Enter your initials:" : "Enter initials:", W / 2, 398, 30, placed ? "#9dffb0" : "#d9f1ff", "center", "700");
        const bs = buttons();
        SLOT_X.forEach((x, i) => {
            ctx.fillStyle = "rgba(255,255,255,0.12)";
            roundRect(x - 55, SLOT_Y - 60, 110, 120, 16);
            ctx.fill();
            text(app.initials[i], x, SLOT_Y, 90, "#fff");
            button(bs[i * 2], "\u25B2");
            button(bs[i * 2 + 1], "\u25BC");
        });
        button(bs[6], "SAVE", true);
        button(bs[7], "SKIP");
        const idle = Math.ceil((IDLE_RESULTS_MS - (now - app.lastInput)) / 1000);
        if (idle <= 10) text("Auto-saving in " + idle + "s", W / 2, 870, 24, "#bfe9ff", "center", "600");
        if (now - app.lastInput > IDLE_RESULTS_MS) saveScore(false);
    }

    function drawSaved(now) {
        const sv = app.saved;
        if (sv.skipped) text("Thanks for playing!", W / 2, 200, 80, "#fff");
        else if (sv.rankToday) text("#" + sv.rankToday + " today!", W / 2, 200, 100, "#ffd166");
        else text("Score saved - so close!", W / 2, 200, 80, "#fff");
        if (sv.rankAllTime && sv.rankAllTime <= 3) text("All-time #" + sv.rankAllTime + "!", W / 2, 300, 50, "#9dffb0");
        drawBoard(todayList(), W / 2 - 360, 380, 720);
        text("Next player: click to play", W / 2, 860, 30, "#bfe9ff", "center", "600");
        if (now - app.lastInput > IDLE_SAVED_MS) go("attract");
    }

    function drawBoard(list, x, y, w) {
        text("TODAY'S TOP 5", x + w / 2, y, 34, "#bfe9ff");
        list.slice(0, 5).forEach((e, i) => {
            const yy = y + 60 + i * 64;
            const mine = app.saved && app.saved.rankToday === i + 1;
            ctx.fillStyle = mine ? "rgba(255,209,102,0.25)" : "rgba(255,255,255,0.07)";
            roundRect(x, yy - 26, w, 52, 12);
            ctx.fill();
            text(String(i + 1), x + 30, yy, 32, "#ffd166", "left");
            text(e.initials, x + 110, yy, 36, "#fff", "left");
            text(e.score.toLocaleString(), x + w - 30, yy, 36, "#fff", "right");
        });
    }

    /** Big high-contrast crosshair: readable from the back of a booth crowd. */
    function drawCrosshair() {
        ctx.strokeStyle = "#5ff2ff";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, 14, 0, Math.PI * 2);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            ctx.moveTo(pointer.x + dx * 8, pointer.y + dy * 8);
            ctx.lineTo(pointer.x + dx * 22, pointer.y + dy * 22);
        }
        ctx.stroke();
    }

    function drawHealth() {
        const n = app.round ? app.round.targets.length : 0;
        const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + " MB" : "n/a";
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.fillRect(W - 360, H - 150, 350, 140);
        const lines = ["fps " + app.fps.toFixed(0), "screen " + app.screen, "targets " + n + "  particles " + app.particles.length, "sessions " + app.sessions + "  heap " + mem];
        lines.forEach((l, i) => text(l, W - 345, H - 125 + i * 32, 22, "#9dffb0", "left", "600"));
    }

    /* ---------- main loop ---------- */
    let last = performance.now();

    function frame(now) {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        app.fps = app.fps * 0.95 + (dt > 0 ? 1 / dt : 60) * 0.05;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = "#020814";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(scale, 0, 0, scale, offX, offY);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.clip();
        drawSky(dt);
        try {
            if (app.screen === "attract") drawAttract(now);
            else if (app.screen === "countdown") drawCountdown(now);
            else if (app.screen === "play") drawPlay(now, dt);
            else if (app.screen === "results") drawResults(now);
            else if (app.screen === "saved") drawSaved(now);
        } catch (err) {
            // A booth game must never freeze: log it and fall back to the start screen.
            console.error(err);
            app.round = null;
            go("attract");
        }
        drawCrosshair();
        if (app.showHealth) drawHealth();
        ctx.restore();
        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);

    // Test/automation hook (read-only view + coordinate helper).
    self.__skyflick = {
        get screen() {
            return app.screen;
        },
        get round() {
            return app.round;
        },
        get result() {
            return app.result;
        },
        get sessions() {
            return app.sessions;
        },
        get particles() {
            return app.particles.length;
        },
        get fps() {
            return app.fps;
        },
        toClient,
    };

    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
        navigator.serviceWorker.register("sw.js").catch(() => {
        });
    }
})();
