/*
 * Offline leaderboard storage shared by the game screen and the
 * second-monitor leaderboard screen. localStorage is the source of truth;
 * BroadcastChannel (plus the 'storage' event as a fallback) pushes updates
 * instantly between windows on the same machine. No network involved.
 */
(function (root) {
    "use strict";
    const KEY = "skyflick.v1.boards";
    const core = root.SkyCore;
    let channel = null;
    try {
        channel = new BroadcastChannel("skyflick");
    } catch (_) {
        channel = null;
    }

    function load() {
        try {
            return core.parseBoards(localStorage.getItem(KEY));
        } catch (_) {
            return core.emptyBoards();
        }
    }

    function save(boards) {
        try {
            localStorage.setItem(KEY, JSON.stringify(boards));
        } catch (_) {
            /* storage full or disabled: the round still finishes */
        }
        if (channel) channel.postMessage({type: "boards", at: Date.now()});
    }

    function submit(entry, now) {
        const res = core.record(load(), entry, now || new Date());
        save(res.boards);
        return res;
    }

    function onChange(fn) {
        if (channel) channel.onmessage = () => fn(load());
        root.addEventListener("storage", (e) => {
            if (e.key === KEY) fn(load());
        });
    }

    function clearToday(now) {
        const b = load();
        delete b.days[core.dayKey(now || new Date())];
        save(b);
    }

    function exportJson() {
        return JSON.stringify(load(), null, 2);
    }

    root.SkyStore = {KEY, load, save, submit, onChange, clearToday, exportJson};
})(self);
