const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

// Stub electron & WindowManager so TimerService and HotkeyService can be unit-tested in Node
const originalLoad = Module._load;
const registeredHotkeys = new Map();
const sentBroadcasts = [];
const shownNotifications = [];
let trayUpdates = [];

const electronMock = {
    ipcMain: { on: () => {}, handle: () => {} },
    Notification: class MockNotification {
        constructor(opts) {
            this.opts = opts;
            this.handlers = {};
        }
        on(ev, fn) { this.handlers[ev] = fn; }
        show() { shownNotifications.push(this.opts); }
        static isSupported() { return true; }
    },
    powerMonitor: {
        getSystemIdleTime: () => 0
    },
    globalShortcut: {
        register: (acc, fn) => { registeredHotkeys.set(acc, fn); return true; },
        unregister: (acc) => { registeredHotkeys.delete(acc); }
    },
    app: { getPath: () => '', getVersion: () => '1.1.0' }
};

Module._load = function (request, parent, isMain) {
    if (request === 'electron') return electronMock;
    return originalLoad.apply(this, arguments);
};

const windowManager = require('../src/main/services/WindowManager');
windowManager.broadcastToWindows = (channel, payload) => {
    sentBroadcasts.push({ channel, payload });
};
windowManager.updateTrayState = (summary, force) => {
    trayUpdates.push({ summary, force });
};
windowManager.forceKillFullscreen = () => {};

const timerService = require('../src/main/services/TimerService');
const hotkeyService = require('../src/main/services/HotkeyService');

function makeStore(initial = {}) {
    const map = new Map(Object.entries(initial));
    return {
        get: (k, def) => (map.has(k) ? map.get(k) : def),
        set: (k, v) => map.set(k, v)
    };
}

test('TimerService pause, resume, toggle, and stop lifecycle', () => {
    timerService.cleanup();
    sentBroadcasts.length = 0;
    trayUpdates.length = 0;

    const timers = timerService.getTimers();
    const now = Date.now();
    timers.pomo = {
        startedAt: now,
        totalSeconds: 1500,
        remainingSeconds: 1500,
        endTime: now + 1500 * 1000,
        isRunning: true,
        pausedAt: null,
        pausedRemindersSent: 0,
        lastReminderAt: null
    };

    let summary = timerService.getPrimaryTimerSummary();
    assert.equal(summary.id, 'pomo');
    assert.equal(summary.isRunning, true);

    const toggled1 = timerService.togglePrimaryTimerPause();
    assert.deepEqual(toggled1, { changed: true, action: 'paused', id: 'pomo' });
    assert.equal(timers.pomo.isRunning, false);
    assert.ok(timers.pomo.pausedAt > 0);

    const toggled2 = timerService.togglePrimaryTimerPause();
    assert.deepEqual(toggled2, { changed: true, action: 'resumed', id: 'pomo' });
    assert.equal(timers.pomo.isRunning, true);
    assert.equal(timers.pomo.pausedAt, null);

    assert.equal(timerService.stopPrimaryTimer(), true);
    assert.equal(timerService.getPrimaryTimerSummary(), null);
});

test('TimerService Smart Auto-Pause pauses running timer when idle threshold exceeded', () => {
    timerService.cleanup();
    sentBroadcasts.length = 0;

    const store = makeStore({ 'auto-pause-enabled': true, 'auto-pause-idle-min': 5 });
    timerService.setStoreGetter(() => store);

    const timers = timerService.getTimers();
    const now = Date.now();
    timers.sprint = {
        startedAt: now,
        totalSeconds: 600,
        remainingSeconds: 600,
        endTime: now + 600 * 1000,
        isRunning: true
    };

    // Below threshold (120s < 300s) -> stays running
    timerService.evaluateIdleAndPausedReminders(now, 120);
    assert.equal(timers.sprint.isRunning, true);

    // At/above threshold (300s >= 300s) -> auto-paused
    timerService.evaluateIdleAndPausedReminders(now, 300);
    assert.equal(timers.sprint.isRunning, false);
    assert.equal(timers.sprint.pausedReason, 'idle');

    // Disabled -> does not pause
    timerService.resumeTimerById('sprint');
    store.set('auto-pause-enabled', false);
    timerService.evaluateIdleAndPausedReminders(now, 999);
    assert.equal(timers.sprint.isRunning, true);
});

test('TimerService Paused-Focus Reminder defaults on, respects sound mode & repeat cap', () => {
    timerService.cleanup();
    sentBroadcasts.length = 0;
    shownNotifications.length = 0;

    // Empty store -> notif-paused-enabled defaults to true, 10 min, app sound, once
    const store = makeStore({});
    timerService.setStoreGetter(() => store);

    const timers = timerService.getTimers();
    const t0 = 1_000_000;
    timers.pomo = {
        startedAt: t0,
        totalSeconds: 1500,
        remainingSeconds: 900,
        endTime: t0 + 900 * 1000,
        isRunning: false,
        pausedAt: t0,
        pausedRemindersSent: 0,
        lastReminderAt: null
    };

    // 5 min elapsed (< 10 min) -> no notification
    timerService.evaluateIdleAndPausedReminders(t0 + 5 * 60 * 1000, 0);
    assert.equal(shownNotifications.length, 0);

    // 10 min elapsed -> fires 1 silent OS notification + 1 app sound broadcast
    timerService.evaluateIdleAndPausedReminders(t0 + 10 * 60 * 1000, 0);
    assert.equal(shownNotifications.length, 1);
    assert.equal(shownNotifications[0].silent, true);
    assert.ok(sentBroadcasts.some(b => b.channel === 'play-paused-reminder-sound'));

    // Repeat mode = once -> does not fire again at 25 min
    timerService.evaluateIdleAndPausedReminders(t0 + 25 * 60 * 1000, 0);
    assert.equal(shownNotifications.length, 1);

    // Switch to 'os' sound + 'repeat' -> silent: false and capped at 3 total
    store.set('notif-paused-sound-mode', 'os');
    store.set('notif-paused-repeat', 'repeat');
    timerService.evaluateIdleAndPausedReminders(t0 + 25 * 60 * 1000, 0);
    timerService.evaluateIdleAndPausedReminders(t0 + 40 * 60 * 1000, 0);
    timerService.evaluateIdleAndPausedReminders(t0 + 55 * 60 * 1000, 0);
    assert.equal(shownNotifications.length, 3);
    assert.equal(shownNotifications[1].silent, false);
});

test('HotkeyService registers, reconfigures, and cleans up global shortcuts', () => {
    registeredHotkeys.clear();
    const store = makeStore({ 'hotkeys-enabled': true });

    let pauseCalls = 0;
    let blockerCalls = 0;
    const res = hotkeyService.init({
        getStore: () => store,
        onPauseResume: () => { pauseCalls++; },
        onToggleBlocker: () => { blockerCalls++; }
    });

    assert.equal(res.enabled, true);
    assert.deepEqual(res.registered, ['CommandOrControl+Shift+P', 'CommandOrControl+Shift+B']);

    registeredHotkeys.get('CommandOrControl+Shift+P')();
    registeredHotkeys.get('CommandOrControl+Shift+B')();
    assert.equal(pauseCalls, 1);
    assert.equal(blockerCalls, 1);

    store.set('hotkeys-enabled', false);
    const res2 = hotkeyService.reconfigure();
    assert.equal(res2.enabled, false);
    assert.equal(registeredHotkeys.size, 0);

    hotkeyService.cleanup();
    assert.equal(registeredHotkeys.size, 0);
});
