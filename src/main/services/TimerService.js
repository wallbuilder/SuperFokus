const { ipcMain } = require('electron');
const windowManager = require('./WindowManager');

const FORBIDDEN_TIMER_IDS = new Set(['__proto__', 'constructor', 'prototype']);

function isValidTimerId(id) {
    return typeof id === 'string' && id.length > 0 && id.length <= 64 && !FORBIDDEN_TIMER_IDS.has(id);
}

let timers = Object.create(null);
let timerInterval = null;

function startTimerService() {
    if (timerInterval) return;
    timerInterval = setInterval(() => {
        const now = Date.now();
        let activeTimersCount = 0;
        const batchedTicks = [];

        for (const id of Object.keys(timers)) {
            const timer = timers[id];
            if (!timer || !timer.isRunning) continue;

            activeTimersCount++;
            const remaining = Math.max(0, Math.round((timer.endTime - now) / 1000));

            batchedTicks.push({ id, remaining, total: timer.totalSeconds });

            if (remaining <= 0) {
                timer.isRunning = false;
                timer.remainingSeconds = 0;
                windowManager.broadcastToWindows('timer-event', { event: 'complete', type: id });

                if (windowManager.fullscreenOwner === id) {
                    windowManager.forceKillFullscreen();
                }
                delete timers[id];
            }
        }

        if (batchedTicks.length > 0) {
            windowManager.broadcastToWindows('timer-tick', batchedTicks);
        }

        if (activeTimersCount === 0) {
            clearInterval(timerInterval);
            timerInterval = null;
        }
    }, 1000);
}

function init() {
    ipcMain.handle('quick-look-get', event => {
        if (!windowManager.isOriginSafe(event)) return null;
        return {
            timers: { ...timers },
            health: require('./HealthService').getSession(),
            blocker: require('./BlockerService').getStatus()
        };
    });
    windowManager.setFullscreenClosureCheck(() => {
        const breakOrPomoRunning = Object.entries(timers).some(([id, t]) => {
            if (!t.isRunning || (!id.includes('break') && !id.includes('pomo'))) return false;
            return (t.endTime - Date.now()) > 1000;
        });

        const justOpened = windowManager.fullscreenWindow && !windowManager.fullscreenWindow.isDestroyed() &&
                          windowManager.fullscreenWindow.openedAt && (Date.now() - windowManager.fullscreenWindow.openedAt < 1000);

        return !breakOrPomoRunning && !justOpened;
    });

    ipcMain.on('start-timer', (event, data) => {
        if (!windowManager.isOriginSafe(event)) return;
        if (!data || typeof data !== 'object') return;
        const { id, seconds } = data;
        if (!isValidTimerId(id)) return;
        const numSeconds = Number(seconds);
        if (!Number.isFinite(numSeconds) || numSeconds <= 0) return;
        const durationMs = numSeconds * 1000;
        const endTime = Date.now() + durationMs;

        timers[id] = {
            startedAt: Date.now(),
            totalSeconds: numSeconds,
            remainingSeconds: numSeconds,
            endTime: endTime,
            isRunning: true
        };

        windowManager.broadcastToWindows('timer-event', { event: 'started', type: id, data: { id, endTime, seconds: numSeconds } });
        startTimerService();
    });

    ipcMain.on('stop-timer', (event, id) => {
        if (!windowManager.isOriginSafe(event)) return;
        if (!isValidTimerId(id)) return;
        if (timers[id]) {
            timers[id].isRunning = false;
            timers[id].remainingSeconds = 0;
            delete timers[id];
        }
        windowManager.broadcastToWindows('timer-event', { event: 'stopped', type: id });
        if (windowManager.fullscreenOwner === id) {
            windowManager.forceKillFullscreen();
        }
    });

    ipcMain.on('pause-timer', (event, id) => {
        if (!windowManager.isOriginSafe(event)) return;
        if (!isValidTimerId(id)) return;
        if (timers[id] && timers[id].isRunning) {
            timers[id].isRunning = false;
            timers[id].remainingSeconds = Math.max(1, Math.round((timers[id].endTime - Date.now()) / 1000));
        }
        windowManager.broadcastToWindows('timer-event', { event: 'paused', type: id, data: timers[id] ? timers[id].remainingSeconds : 0 });
    });

    ipcMain.on('resume-timer', (event, id) => {
        if (!windowManager.isOriginSafe(event)) return;
        if (!isValidTimerId(id)) return;
        if (timers[id] && !timers[id].isRunning && timers[id].remainingSeconds > 0) {
            const durationMs = timers[id].remainingSeconds * 1000;
            const endTime = Date.now() + durationMs;
            timers[id].endTime = endTime;
            timers[id].isRunning = true;

            windowManager.broadcastToWindows('timer-event', { event: 'resumed', type: id, data: { id, endTime, seconds: timers[id].remainingSeconds } });
            startTimerService();
        }
    });

    ipcMain.on('show-break-popup', (event, data) => {
        if (!windowManager.isOriginSafe(event)) return;
        if (!data || typeof data !== 'object') return;
        const timerId = isValidTimerId(data.timerId) ? data.timerId : 'pomo';
        if (data.fullScreen) {
            windowManager.createFullscreenWindow({ ...data, timerId });
        } else {
            windowManager.createPopupWindow(data.message || `Time for a ${data.type}!`, 10000, null, true, null, timerId);
        }
    });

    ipcMain.on('close-fullscreen', (event, owner) => {
        if (owner !== undefined && owner !== null && !isValidTimerId(owner)) return;
        if (owner && owner !== windowManager.fullscreenOwner) return;
        if (!windowManager.isOriginSafe(event)) return;
        const breakOrPomoRunning = Object.entries(timers).some(([id, t]) => {
            if (!t.isRunning || (!id.includes('break') && !id.includes('pomo'))) return false;
            return (t.endTime - Date.now()) > 1000;
        });

        const justOpened = windowManager.fullscreenWindow && !windowManager.fullscreenWindow.isDestroyed() &&
                          windowManager.fullscreenWindow.openedAt && (Date.now() - windowManager.fullscreenWindow.openedAt < 1000);

        if (breakOrPomoRunning || justOpened) return;

        windowManager.forceKillFullscreen();
        if (windowManager.timerWindow && !windowManager.timerWindow.isDestroyed() && windowManager.timerWindow.isVisible()) {
            windowManager.timerWindow.show();
            windowManager.timerWindow.focus();
            windowManager.timerWindow.setAlwaysOnTop(true);
        }
    });
}

function cleanup() {
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
    timers = Object.create(null);
}

// Used by "Delete all data": drop every timer; the tick loop stops itself when none are left.
function stopAll() {
    for (const id of Object.keys(timers)) {
        windowManager.broadcastToWindows('timer-event', { event: 'stopped', type: id });
    }
    timers = Object.create(null);
}

module.exports = {
    init,
    cleanup,
    stopAll,
    isValidTimerId,
    getTimers: () => timers
};
