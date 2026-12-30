const { ipcMain, app, Notification, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { fileURLToPath } = require('url');
const windowManager = require('./WindowManager');

let store = null;
let storeInitPromise = null;

async function initStore() {
    if (store) return store;
    if (!storeInitPromise) {
        storeInitPromise = (async () => {
            try {
                await fs.promises.mkdir(app.getPath('userData'), { recursive: true });
                const { default: Store } = await import('electron-store');
                store = new Store();
                return store;
            } catch (err) {
                console.error('[Main] Failed to initialize electron-store:', err);
                return null;
            }
        })();
    }
    return storeInitPromise;
}

const MAX_STORE_VALUE_SIZE = 1024 * 1024; // 1MB limit
const FORBIDDEN_STORE_KEYS = new Set(['superFokusProxyBackup', 'superFokusMacProxyBackup', '__proto__', 'prototype', 'constructor']);
const ALLOWED_AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.webm']);
const MAX_AUDIO_FILE_SIZE = 15 * 1024 * 1024; // 15MB limit

function validateStoreKey(key) {
    if (!key || typeof key !== 'string' || key.length > 128) {
        throw new Error('Store key must be a non-empty string (<= 128 chars)');
    }
    if (key.split(".").some(part => FORBIDDEN_STORE_KEYS.has(part))) {
        throw new Error('Forbidden store key');
    }
    return true;
}

function validateStoreValue(key, value) {
    validateStoreKey(key);
    if (value === undefined) {
        throw new Error('Store value cannot be undefined');
    }
    const serialized = JSON.stringify(value) || '';
    if (serialized.length > MAX_STORE_VALUE_SIZE) {
        throw new Error(`Store value for key "${key}" exceeds maximum size of ${MAX_STORE_VALUE_SIZE} bytes`);
    }
    return true;
}

function isPathInsideDir(targetPath, parentDir) {
    const resolvedTarget = path.resolve(targetPath);
    const resolvedParent = path.resolve(parentDir);
    const prefix = resolvedParent.endsWith(path.sep) ? resolvedParent : resolvedParent + path.sep;
    if (process.platform === 'win32' || process.platform === 'darwin') {
        return resolvedTarget.toLowerCase().startsWith(prefix.toLowerCase());
    }
    return resolvedTarget.startsWith(prefix);
}

const HOTKEY_STORE_KEYS = new Set(['hotkeys-enabled', 'hotkey-pause-resume', 'hotkey-toggle-blocker']);

function handleStoreSideEffects(key, value) {
    if (key === 'closeAllRepeatingReminders') {
        windowManager.setCloseAllRepeatingReminders(value !== false);
    } else if (HOTKEY_STORE_KEYS.has(key)) {
        try {
            require('./HotkeyService').reconfigure();
        } catch {}
    }
}

async function init() {
    ipcMain.on('store-set', async (event, key, value) => {
        if (!windowManager.isOriginSafe(event)) return;
        try {
            validateStoreValue(key, value);
            const activeStore = store || await initStore();
            if (activeStore) activeStore.set(key, value);
            handleStoreSideEffects(key, value);
        } catch (err) {
            console.error('[IpcMainHandlers] Store validation error:', err.message);
        }
    });

    ipcMain.on('store-set-multiple', async (event, dataObj) => {
        if (!windowManager.isOriginSafe(event)) return;
        if (dataObj && typeof dataObj === 'object' && !Array.isArray(dataObj)) {
            const activeStore = store || await initStore();
            if (!activeStore) return;
            for (const [key, value] of Object.entries(dataObj)) {
                try {
                    validateStoreValue(key, value);
                    activeStore.set(key, value);
                    handleStoreSideEffects(key, value);
                } catch (err) {
                    console.error('[IpcMainHandlers] Store validation error for key ' + key + ':', err.message);
                }
            }
        }
    });

    ipcMain.handle('store-get', async (event, key, defaultValue) => {
        if (!windowManager.isOriginSafe(event)) return defaultValue;
        try {
            validateStoreKey(key);
            const activeStore = store || await initStore();
            return activeStore ? activeStore.get(key, defaultValue) : defaultValue;
        } catch (err) {
            return defaultValue;
        }
    });

    // "Delete all data" in Customization → Advanced. Stops everything, undoes site blocks,
    // wipes saved settings, presets, stats and custom sounds, then reloads as a fresh install.
    ipcMain.handle('delete-all-data', async (event) => {
        if (!windowManager.isOriginSafe(event) || event.sender !== windowManager.mainWindow?.webContents) return { ok: false };
        try {
            require('./TimerService').stopAll();
            require('./HealthService').cleanup();
            windowManager.dismissReminderPreview();
            windowManager.closeAllPopups();
            windowManager.setCloseAllRepeatingReminders(true);
            windowManager.destroyPopupPool();
            windowManager.forceKillFullscreen();
            if (windowManager.timerWindow && !windowManager.timerWindow.isDestroyed()) windowManager.timerWindow.hide();

            await new Promise(resolve => require('./BlockerService').resetAll(resolve));

            const activeStore = store || await initStore();
            if (activeStore) {
                // Keep system proxy backups so the original proxy can still be restored.
                const proxyBackup = activeStore.get('superFokusProxyBackup');
                const macProxyBackup = activeStore.get('superFokusMacProxyBackup');
                activeStore.clear();
                if (proxyBackup !== undefined) activeStore.set('superFokusProxyBackup', proxyBackup);
                if (macProxyBackup !== undefined) activeStore.set('superFokusMacProxyBackup', macProxyBackup);
            }
            await fs.promises.rm(path.join(app.getPath('userData'), 'sounds'), { recursive: true, force: true });
            await event.sender.session.clearStorageData({ storages: ['localstorage', 'indexdb', 'cachestorage', 'serviceworkers'] });

            setTimeout(() => {
                const win = windowManager.mainWindow;
                if (win && !win.isDestroyed()) win.reload();
            }, 300);
            return { ok: true };
        } catch (err) {
            console.error('[IpcMainHandlers] Delete all data failed:', err);
            return { ok: false, error: err.message };
        }
    });

    ipcMain.on('store-delete', async (event, key) => {
        if (!windowManager.isOriginSafe(event)) return;
        try {
            validateStoreKey(key);
            const activeStore = store || await initStore();
            if (activeStore) activeStore.delete(key);
        } catch (err) {
            console.error('[IpcMainHandlers] Store delete validation error:', err.message);
        }
    });

    ipcMain.on('theme-changed', (event, themeData) => {
        if (!windowManager.isOriginSafe(event)) return;
        if (!themeData || typeof themeData !== 'object' || typeof themeData.mode !== 'string' || !themeData.mode || themeData.mode.length > 32) return;
        windowManager.setTheme({ mode: themeData.mode, isDark: Boolean(themeData.isDark) });
    });

    ipcMain.on('preview-reminder', (event, preview) => {
        if (!windowManager.isOriginSafe(event) || event.sender !== windowManager.mainWindow?.webContents) return;
        if (!Number.isInteger(preview?.count) || preview.count < 1 || preview.count > 5 ||
            !['small', 'medium', 'large'].includes(preview.size) || typeof preview.message !== 'string') return;
        windowManager.showReminderPreview(preview);
    });
    ipcMain.on('dismiss-reminder-preview', event => {
        if (!windowManager.isOriginSafe(event)) return;
        if (event.sender === windowManager.mainWindow?.webContents) windowManager.dismissReminderPreview();
        else if (windowManager.previewWindows.has(BrowserWindow.fromWebContents(event.sender))) windowManager.dismissReminderPreview(true);
    });

    ipcMain.on('popup-ready', (event) => {
        if (!windowManager.isOriginSafe(event)) return;
        const win = BrowserWindow.fromWebContents(event.sender);
        windowManager.handlePopupReady(win);
    });

    ipcMain.on('popup-rendered', (event, renderId) => {
        if (!windowManager.isOriginSafe(event) || !Number.isInteger(renderId)) return;
        const win = BrowserWindow.fromWebContents(event.sender);
        windowManager.handlePopupRendered(win, renderId);
    });

    ipcMain.on('warm-popup-pool', (event, payload) => {
        if (!windowManager.isOriginSafe(event) || event.sender !== windowManager.mainWindow?.webContents) return;
        const { count, size = 'medium' } = payload || {};
        if (!Number.isInteger(count) || count < 1 || count > 5 || !['small', 'medium', 'large'].includes(size)) return;
        windowManager.warmPopupPool(count, size);
    });

    ipcMain.on('show-reminder-round', (event, payload) => {
        const { message, duration, count, size = 'medium' } = payload || {};
        if (!windowManager.isOriginSafe(event) || event.sender !== windowManager.mainWindow?.webContents) return;
        if (typeof message !== 'string' || !Number.isFinite(duration) || duration <= 0 ||
            !Number.isInteger(count) || count < 1 || count > 5 || !['small', 'medium', 'large'].includes(size)) return;
        windowManager.showReminderRound(message, duration, count, size);
    });

    ipcMain.on('show-popup', (event, payload) => {
        if (!windowManager.isOriginSafe(event) || event.sender !== windowManager.mainWindow?.webContents) return;
        if (typeof payload === 'string') {
            windowManager.createPopupWindow(payload.slice(0, 2000), 10000, null, true);
        } else if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
            const message = typeof payload.message === 'string' ? payload.message.slice(0, 2000) : '';
            const rawDelay = Number(payload.closeDelay);
            const closeDelay = Number.isFinite(rawDelay) && rawDelay >= 1000 && rawDelay <= 3600000 ? Math.round(rawDelay) : 10000;
            const healthType = typeof payload.healthType === 'string' && payload.healthType.length <= 32 ? payload.healthType : null;
            const isAutoclose = Boolean(payload.isAutoclose);
            const type = typeof payload.type === 'string' && payload.type.length <= 64 ? payload.type : null;
            const popupIndex = Number.isInteger(payload.popupIndex) && payload.popupIndex >= 0 && payload.popupIndex < 5 ? payload.popupIndex : 0;
            const totalPopups = Number.isInteger(payload.totalPopups) && payload.totalPopups >= 1 && payload.totalPopups <= 5 ? payload.totalPopups : 1;
            windowManager.createPopupWindow(
                message,
                closeDelay,
                healthType,
                isAutoclose,
                null,
                type,
                popupIndex,
                totalPopups
            );
        }
    });

    ipcMain.on('close-popup', (event, reason) => {
        if (!windowManager.isOriginSafe(event)) return;
        if (windowManager.mainWindow && event.sender === windowManager.mainWindow.webContents) {
            windowManager.closeAllPopups(reason);
        } else {
            const win = BrowserWindow.fromWebContents(event.sender);
            if (win?.isRepeatingReminder && reason === 'manual' && store?.get('closeAllRepeatingReminders', true) !== false) {
                windowManager.closeRepeatingReminders();
            } else if (win && !win.isDestroyed()) {
                win.close();
            }
        }
    });

    // Generic Timer Handlers
    ipcMain.on('open-timer-window', (event, type) => {
        if (!windowManager.isOriginSafe(event)) return;
        const hideTimer = store ? store.get('hide-timer-all-modes', false) : false;
        if (hideTimer) return;
        if (type === 'workflow-break') windowManager._createTimerWindow(type);
        else if (type === 'pomo') windowManager.createPomoTimerWindow();
        else if (type === 'sprint') windowManager.createMicroSprintTimerWindow();
        else if (type === 'flow') windowManager.createFlowTimerWindow();
    });

    ipcMain.on('update-timer-window', (event, data) => {
        if (!windowManager.isOriginSafe(event)) return;
        if (data?.type && data.type !== windowManager.timerWindowType) return;
        if (windowManager.timerWindow && !windowManager.timerWindow.isDestroyed()) {
            windowManager.timerWindow.webContents.send('update-timer-window', data);
        }
    });

    ipcMain.on('close-timer-window', (event, type) => {
        if (type && type !== windowManager.timerWindowType) return;
        if (!windowManager.isOriginSafe(event)) return;
        if (windowManager.timerWindow && !windowManager.timerWindow.isDestroyed()) {
            windowManager.timerWindow.close();
        }
    });

    ipcMain.on('next-phase-triggered', (event) => {
        if (!windowManager.isOriginSafe(event)) return;
        if (windowManager.mainWindow && !windowManager.mainWindow.isDestroyed()) {
            windowManager.mainWindow.webContents.send('start-next-phase');
        }
    });

    ipcMain.handle('save-audio-file', async (event, fileName, arrayBuffer) => {
        if (!windowManager.isOriginSafe(event)) return null;
        if (typeof fileName !== 'string' || !fileName.trim()) return null;
        if (!arrayBuffer || (arrayBuffer.byteLength !== undefined && arrayBuffer.byteLength > MAX_AUDIO_FILE_SIZE)) {
            return null;
        }
        const safeFileName = path.basename(fileName).replace(/[^a-zA-Z0-9._ -]/g, '_');
        const ext = path.extname(safeFileName).toLowerCase();
        if (!ALLOWED_AUDIO_EXTENSIONS.has(ext)) {
            console.warn('[IpcMainHandlers] Rejected audio upload with disallowed extension:', ext);
            return null;
        }
        const soundsDir = path.resolve(app.getPath('userData'), 'sounds');
        await fs.promises.mkdir(soundsDir, { recursive: true });
        const filePath = path.resolve(soundsDir, safeFileName);
        if (!isPathInsideDir(filePath, soundsDir)) {
            return null;
        }
        const buffer = Buffer.from(arrayBuffer);
        if (buffer.length > MAX_AUDIO_FILE_SIZE) return null;
        await fs.promises.writeFile(filePath, buffer);
        return `file://${filePath.replace(/\\/g, '/')}`;
    });

    ipcMain.handle('delete-audio-file', async (event, fileUrl) => {
        if (!windowManager.isOriginSafe(event)) return;
        if (typeof fileUrl !== 'string' || !fileUrl.startsWith('file://')) return;
        try {
            const soundsDir = path.resolve(app.getPath('userData'), 'sounds');
            let candidatePath;
            try {
                candidatePath = fileURLToPath(fileUrl);
            } catch {
                candidatePath = decodeURI(fileUrl.replace(/^file:\/\/\/?/, ''));
            }
            const resolvedPath = path.resolve(candidatePath);
            if (!isPathInsideDir(resolvedPath, soundsDir)) {
                console.warn('[IpcMainHandlers] Blocked path traversal attempt in delete-audio-file:', fileUrl);
                return;
            }
            await fs.promises.unlink(resolvedPath);
        } catch (e) {}
    });

    ipcMain.on('blocker-expand-fullscreen', (event, data) => {
        if (!windowManager.isOriginSafe(event)) return;
        windowManager.createFullscreenWindow(data);
    });

    await initStore();
    if (store) windowManager.setCloseAllRepeatingReminders(store.get('closeAllRepeatingReminders', true) !== false);
}

module.exports = {
    init,
    getStore: () => store
};
