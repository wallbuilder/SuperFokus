const { ipcMain } = require('electron');
const windowManager = require('./WindowManager');

let session = null;
let interval = null;

function changed() {
    windowManager.mainWindow?.webContents.send('quick-look-changed');
}

function cleanup() {
    clearInterval(interval);
    interval = null;
    session = null;
}

// Reminders due within this window of each other are shown together, so one
// popup never overwrites another (e.g. Eye Saver + Posture Check every 3 hours).
const MERGE_WINDOW_MS = 5000;
const MIN_DURATION_MS = 1000;
const MAX_DURATION_MS = 24 * 60 * 60 * 1000;

function sanitizeDurationMs(value, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < MIN_DURATION_MS) return fallback;
    return Math.min(Math.round(n), MAX_DURATION_MS);
}

function dueReminders(reminders, now) {
    if (!reminders.some(reminder => now >= reminder.deadline)) return [];
    return reminders.filter(reminder => reminder.deadline - now <= MERGE_WINDOW_MS);
}

function combine(due) {
    return {
        message: due.map(reminder => reminder.message).join('\n\n'),
        duration: Math.max(...due.map(reminder => reminder.duration)),
        type: due.length === 1 ? due[0].type : due.map(reminder => reminder.type).join('+')
    };
}

function checkReminders() {
    if (!session || session.paused) return;
    const now = Date.now();
    const due = dueReminders(session.reminders, now);
    if (!due.length) return;
    const popup = combine(due);
    windowManager.createPopupWindow(popup.message, popup.duration, popup.type, false, session.config);
    // Reset from the same moment so reminders that fired together stay in step.
    for (const reminder of due) reminder.deadline = now + reminder.interval;
    session.delivered += 1;
    changed();
}

function init() {
    ipcMain.on('start-health-mode', (event, config) => {
        if (!windowManager.isOriginSafe(event) || !config || typeof config !== 'object') return;
        cleanup();
        const startedAt = Date.now();
        const reminders = [];
        function add(type, message, interval, duration) {
            reminders.push({ type, message, interval, duration, deadline: startedAt + interval });
        }
        if (config.eyeSaver) add('eye', 'Eye Saver: Look at something 20 feet away for 20 seconds.',
            sanitizeDurationMs(config.eyeSaverInterval, 1200000), sanitizeDurationMs(config.eyeBreakDuration, 20000));
        if (config.postureCheck) add('posture', 'Posture Check: Time to sit up straight and stretch for a minute.',
            sanitizeDurationMs(config.postureInterval, 2700000), sanitizeDurationMs(config.postureBreakDuration, 50000));
        if (reminders.length) {
            session = { startedAt, paused: false, config, reminders, delivered: 0 };
            interval = setInterval(checkReminders, 1000);
        }
        changed();
    });
    ipcMain.on('pause-health-mode', event => {
        if (!windowManager.isOriginSafe(event) || !session || session.paused) return;
        session.paused = true;
        for (const reminder of session.reminders) reminder.remaining = Math.max(0, reminder.deadline - Date.now());
        changed();
    });
    ipcMain.on('resume-health-mode', event => {
        if (!windowManager.isOriginSafe(event) || !session?.paused) return;
        for (const reminder of session.reminders) reminder.deadline = Date.now() + reminder.remaining;
        session.paused = false;
        changed();
    });
    ipcMain.on('stop-health-mode', event => {
        if (!windowManager.isOriginSafe(event)) return;
        cleanup();
        for (const win of windowManager.popupWindows) {
            if (!win.isDestroyed() && win.healthReminderType) win.close();
        }
        changed();
    });
}

module.exports = { init, cleanup, getSession: () => session, dueReminders, combine, sanitizeDurationMs };
