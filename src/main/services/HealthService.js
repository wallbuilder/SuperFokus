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

function checkReminders() {
    if (!session || session.paused) return;
    for (const reminder of session.reminders) {
        if (Date.now() < reminder.deadline) continue;
        windowManager.createPopupWindow(reminder.message, reminder.duration, reminder.type, false, session.config);
        reminder.deadline = Date.now() + reminder.interval;
        changed();
    }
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
            Number(config.eyeSaverInterval) || 1200000, Number(config.eyeBreakDuration) || 20000);
        if (config.postureCheck) add('posture', 'Posture Check: Time to sit up straight and stretch for a minute.',
            Number(config.postureInterval) || 2700000, Number(config.postureBreakDuration) || 50000);
        if (reminders.length) {
            session = { startedAt, paused: false, config, reminders };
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

module.exports = { init, cleanup, getSession: () => session };
