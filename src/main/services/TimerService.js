const { ipcMain, Notification, powerMonitor } = require('electron');
const path = require('path');
const windowManager = require('./WindowManager');

const FORBIDDEN_TIMER_IDS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_REPEAT_REMINDERS = 3;
const MONITOR_INTERVAL_MS = 15000;

function isValidTimerId(id) {
    return typeof id === 'string' && id.length > 0 && id.length <= 64 && !FORBIDDEN_TIMER_IDS.has(id);
}

const MODE_LABELS = {
    pomo: 'Pomodoro',
    'pomo-break': 'Break',
    sprint: 'Micro-Sprint',
    flow: 'Flow State',
    repeating: 'Repeating Reminder',
    'workflow-break': 'Workflow Break'
};

function formatTimerLabel(id) {
    if (MODE_LABELS[id]) return MODE_LABELS[id];
    if (typeof id === 'string' && id.startsWith('pomo')) return 'Pomodoro';
    if (typeof id === 'string' && id.startsWith('sprint')) return 'Micro-Sprint';
    if (typeof id === 'string' && id.startsWith('flow')) return 'Flow State';
    if (typeof id === 'string' && id.startsWith('repeating')) return 'Repeating Reminder';
    return 'Focus';
}

let timers = Object.create(null);
let timerInterval = null;
let monitorInterval = null;
let storeGetter = null;
let lastTrayTickSecond = -1;

function getStoreValue(key, defaultValue) {
    try {
        const s = typeof storeGetter === 'function' ? storeGetter() : null;
        return s ? s.get(key, defaultValue) : defaultValue;
    } catch {
        return defaultValue;
    }
}

function getPrimaryTimerSummary() {
    const ids = Object.keys(timers);
    if (ids.length === 0) return null;

    // Prefer a running timer; otherwise pick the most recently paused timer
    let primaryId = ids.find(id => timers[id] && timers[id].isRunning);
    if (!primaryId) {
        primaryId = ids.reduce((best, id) => {
            if (!timers[id]) return best;
            if (!best) return id;
            return (timers[id].pausedAt || 0) >= (timers[best].pausedAt || 0) ? id : best;
        }, null);
    }
    if (!primaryId || !timers[primaryId]) return null;

    const t = timers[primaryId];
    const remainingSeconds = t.isRunning
        ? Math.max(0, Math.round((t.endTime - Date.now()) / 1000))
        : Math.max(0, t.remainingSeconds || 0);

    return {
        id: primaryId,
        label: formatTimerLabel(primaryId),
        isRunning: Boolean(t.isRunning),
        remainingSeconds
    };
}

function notifyTray(forceMenu = false) {
    if (typeof windowManager.updateTrayState === 'function') {
        windowManager.updateTrayState(getPrimaryTimerSummary(), forceMenu);
    }
}

function stopTimerById(id) {
    if (!isValidTimerId(id)) return false;
    if (timers[id]) {
        timers[id].isRunning = false;
        timers[id].remainingSeconds = 0;
        delete timers[id];
    }
    windowManager.broadcastToWindows('timer-event', { event: 'stopped', type: id });
    if (windowManager.fullscreenOwner === id) {
        windowManager.forceKillFullscreen();
    }
    notifyTray(true);
    ensureMonitorLifecycle();
    return true;
}

function pauseTimerById(id, reason = 'manual') {
    if (!isValidTimerId(id)) return false;
    const timer = timers[id];
    if (!timer || !timer.isRunning) return false;

    const now = Date.now();
    timer.isRunning = false;
    timer.remainingSeconds = Math.max(1, Math.round((timer.endTime - now) / 1000));
    timer.pausedAt = now;
    timer.pausedRemindersSent = 0;
    timer.lastReminderAt = null;
    timer.pausedReason = reason;

    windowManager.broadcastToWindows('timer-event', {
        event: 'paused',
        type: id,
        data: timer.remainingSeconds,
        reason
    });
    notifyTray(true);
    ensureMonitorLifecycle();
    return true;
}

function resumeTimerById(id) {
    if (!isValidTimerId(id)) return false;
    const timer = timers[id];
    if (!timer || timer.isRunning || timer.remainingSeconds <= 0) return false;

    const durationMs = timer.remainingSeconds * 1000;
    const endTime = Date.now() + durationMs;
    timer.endTime = endTime;
    timer.isRunning = true;
    timer.pausedAt = null;
    timer.pausedRemindersSent = 0;
    timer.lastReminderAt = null;
    timer.pausedReason = null;

    windowManager.broadcastToWindows('timer-event', {
        event: 'resumed',
        type: id,
        data: { id, endTime, seconds: timer.remainingSeconds }
    });
    startTimerService();
    notifyTray(true);
    ensureMonitorLifecycle();
    return true;
}

function togglePrimaryTimerPause() {
    const summary = getPrimaryTimerSummary();
    if (!summary) return { changed: false, action: null };
    if (summary.isRunning) {
        const ok = pauseTimerById(summary.id, 'hotkey');
        return { changed: ok, action: ok ? 'paused' : null, id: summary.id };
    }
    const ok = resumeTimerById(summary.id);
    return { changed: ok, action: ok ? 'resumed' : null, id: summary.id };
}

function stopPrimaryTimer() {
    const summary = getPrimaryTimerSummary();
    if (!summary) return false;
    return stopTimerById(summary.id);
}

function showPausedReminderNotification(id, elapsedMinutes) {
    const soundMode = getStoreValue('notif-paused-sound-mode', 'app');
    const label = formatTimerLabel(id);
    const title = 'Focus Mode Paused';
    const body = `Your ${label} session has been paused for ${elapsedMinutes} min. Ready to resume?`;

    if (Notification && typeof Notification.isSupported === 'function' && Notification.isSupported()) {
        const options = {
            title,
            body,
            silent: soundMode !== 'os'
        };
        if (process.platform === 'win32') {
            options.icon = path.join(__dirname, '../../assets/fokusicon-win.png');
        }
        const notif = new Notification(options);
        notif.on('click', () => {
            if (windowManager.mainWindow && !windowManager.mainWindow.isDestroyed()) {
                if (windowManager.mainWindow.isMinimized()) windowManager.mainWindow.restore();
                windowManager.mainWindow.show();
                windowManager.mainWindow.focus();
            }
        });
        notif.show();
    }

    if (soundMode === 'app') {
        windowManager.broadcastToWindows('play-paused-reminder-sound', { id, elapsedMinutes });
    }
}

function evaluateIdleAndPausedReminders(now = Date.now(), idleSecondsOverride = null) {
    const ids = Object.keys(timers);
    if (ids.length === 0) return;

    // 1. Smart Auto-Pause on Idle
    const autoPauseEnabled = Boolean(getStoreValue('auto-pause-enabled', false));
    if (autoPauseEnabled) {
        const idleMinRaw = Number(getStoreValue('auto-pause-idle-min', 5));
        const idleMin = Number.isFinite(idleMinRaw) && idleMinRaw >= 1 ? idleMinRaw : 5;
        const idleThresholdSec = idleMin * 60;
        let idleSeconds = idleSecondsOverride;
        if (idleSeconds === null && powerMonitor && typeof powerMonitor.getSystemIdleTime === 'function') {
            try {
                idleSeconds = powerMonitor.getSystemIdleTime();
            } catch {
                idleSeconds = 0;
            }
        }
        if (typeof idleSeconds === 'number' && idleSeconds >= idleThresholdSec) {
            for (const id of ids) {
                if (timers[id] && timers[id].isRunning) {
                    pauseTimerById(id, 'idle');
                }
            }
        }
    }

    // 2. Paused-Focus Reminders (enabled by default on first boot)
    const reminderEnabled = getStoreValue('notif-paused-enabled', true) !== false;
    if (!reminderEnabled) return;

    const thresholdMinRaw = Number(getStoreValue('notif-paused-threshold-min', 10));
    const thresholdMin = Number.isFinite(thresholdMinRaw) && thresholdMinRaw >= 1 ? thresholdMinRaw : 10;
    const thresholdMs = thresholdMin * 60 * 1000;
    const repeatMode = getStoreValue('notif-paused-repeat', 'once');
    const maxReminders = repeatMode === 'repeat' ? MAX_REPEAT_REMINDERS : 1;

    for (const id of ids) {
        const timer = timers[id];
        if (!timer || timer.isRunning || !timer.pausedAt) continue;
        if ((timer.pausedRemindersSent || 0) >= maxReminders) continue;

        const referenceTime = timer.lastReminderAt || timer.pausedAt;
        if (now - referenceTime >= thresholdMs) {
            const elapsedMinutes = Math.max(1, Math.round((now - timer.pausedAt) / 60000));
            timer.pausedRemindersSent = (timer.pausedRemindersSent || 0) + 1;
            timer.lastReminderAt = now;
            showPausedReminderNotification(id, elapsedMinutes);
        }
    }
}

function ensureMonitorLifecycle() {
    const hasTimers = Object.keys(timers).length > 0;
    if (hasTimers && !monitorInterval) {
        monitorInterval = setInterval(() => {
            evaluateIdleAndPausedReminders();
        }, MONITOR_INTERVAL_MS);
    } else if (!hasTimers && monitorInterval) {
        clearInterval(monitorInterval);
        monitorInterval = null;
    }
}

function startTimerService() {
    if (timerInterval) return;
    timerInterval = setInterval(() => {
        const now = Date.now();
        let activeTimersCount = 0;
        const batchedTicks = [];
        let completedAny = false;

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
                completedAny = true;
            }
        }

        if (batchedTicks.length > 0) {
            windowManager.broadcastToWindows('timer-tick', batchedTicks);
            const currentSec = Math.floor(now / 1000);
            if (currentSec !== lastTrayTickSecond && currentSec % 5 === 0) {
                lastTrayTickSecond = currentSec;
                notifyTray(false);
            }
        }

        if (completedAny) {
            notifyTray(true);
            ensureMonitorLifecycle();
        }

        if (activeTimersCount === 0) {
            clearInterval(timerInterval);
            timerInterval = null;
        }
    }, 1000);
}

function init(options = {}) {
    if (typeof options.getStore === 'function') {
        storeGetter = options.getStore;
    }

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
            isRunning: true,
            pausedAt: null,
            pausedRemindersSent: 0,
            lastReminderAt: null,
            pausedReason: null
        };

        windowManager.broadcastToWindows('timer-event', { event: 'started', type: id, data: { id, endTime, seconds: numSeconds } });
        startTimerService();
        notifyTray(true);
        ensureMonitorLifecycle();
    });

    ipcMain.on('stop-timer', (event, id) => {
        if (!windowManager.isOriginSafe(event)) return;
        stopTimerById(id);
    });

    ipcMain.on('pause-timer', (event, id) => {
        if (!windowManager.isOriginSafe(event)) return;
        if (!isValidTimerId(id)) return;
        if (!pauseTimerById(id, 'manual')) {
            windowManager.broadcastToWindows('timer-event', { event: 'paused', type: id, data: timers[id] ? timers[id].remainingSeconds : 0 });
        }
    });

    ipcMain.on('resume-timer', (event, id) => {
        if (!windowManager.isOriginSafe(event)) return;
        resumeTimerById(id);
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
    if (monitorInterval) {
        clearInterval(monitorInterval);
        monitorInterval = null;
    }
    timers = Object.create(null);
    notifyTray(true);
}

// Used by "Delete all data": drop every timer; the tick loop stops itself when none are left.
function stopAll() {
    for (const id of Object.keys(timers)) {
        windowManager.broadcastToWindows('timer-event', { event: 'stopped', type: id });
    }
    timers = Object.create(null);
    notifyTray(true);
    ensureMonitorLifecycle();
}

module.exports = {
    init,
    cleanup,
    stopAll,
    isValidTimerId,
    pauseTimerById,
    resumeTimerById,
    stopTimerById,
    togglePrimaryTimerPause,
    stopPrimaryTimer,
    getPrimaryTimerSummary,
    evaluateIdleAndPausedReminders,
    setStoreGetter: (fn) => { storeGetter = fn; },
    getTimers: () => timers
};
