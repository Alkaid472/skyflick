/* Tiny WebAudio synth: every sound is generated, so there are no asset files to license or load. */
(function (root) {
    "use strict";
    let ctx = null;
    let muted = false;

    function ensure() {
        if (!ctx) {
            const AC = root.AudioContext || root.webkitAudioContext;
            if (!AC) return null;
            ctx = new AC();
        }
        if (ctx.state === "suspended") ctx.resume();
        return ctx;
    }

    function blip(freq, dur, type, gain, slide) {
        if (muted) return;
        const c = ensure();
        if (!c) return;
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = type || "sine";
        o.frequency.setValueAtTime(freq, c.currentTime);
        if (slide) o.frequency.exponentialRampToValueAtTime(slide, c.currentTime + dur);
        g.gain.setValueAtTime(gain || 0.15, c.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
        o.connect(g).connect(c.destination);
        o.start();
        o.stop(c.currentTime + dur + 0.02);
    }

    root.SkyAudio = {
        unlock: ensure,
        hit: (mult) => blip(520 + 90 * (mult || 1), 0.09, "triangle", 0.18, 980 + 120 * (mult || 1)),
        gold: () => {
            blip(880, 0.12, "square", 0.08, 1760);
            setTimeout(() => blip(1320, 0.12, "square", 0.06, 2000), 60);
        },
        miss: () => blip(180, 0.08, "sine", 0.06, 120),
        storm: () => blip(110, 0.3, "sawtooth", 0.12, 55),
        tick: () => blip(660, 0.06, "square", 0.05),
        go: () => blip(990, 0.25, "square", 0.07, 1480),
        end: () => {
            blip(523, 0.15, "triangle", 0.15);
            setTimeout(() => blip(784, 0.3, "triangle", 0.15), 150);
        },
        toggleMute: () => (muted = !muted),
    };
})(self);
