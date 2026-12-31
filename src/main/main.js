const { app, Notification, ipcMain, session } = require('electron');
const path = require('path');
const util = require('util');

// Installed builds use the per-user Electron directory outside the read-only ASAR.
const testProfile = process.argv.includes('--no-single-instance') && app.commandLine.getSwitchValue('test-profile');
if (testProfile && path.isAbsolute(testProfile)) app.setPath('userData', testProfile);
else if (!app.isPackaged) {
    const profile = process.argv.includes('--no-single-instance')
        ? '../../test-results/electron-data'
        : '../../electron-data';
    app.setPath('userData', path.join(__dirname, profile));
}

// Services
const windowManager = require('./services/WindowManager');
const testWindowMode = require('./services/TestWindowMode');

ipcMain.handle('app-version', (event) => {
    if (!windowManager.isOriginSafe(event)) return null;
    return app.isPackaged ? app.getVersion() : require('../../package.json').version;
});
let blockerService;
let timerService;
let healthService;
let ipcMainHandlers;
let hotkeyService;

console.log('[Main Process] Starting modular SuperFokus...');

// Prevent multiple instances
const isTestMode = process.argv.includes('--no-single-instance');
if (!isTestMode) {
    const gotTheLock = app.requestSingleInstanceLock();
    if (!gotTheLock) {
        app.quit();
    } else {
        app.on('second-instance', () => {
            if (windowManager.mainWindow) {
                if (!windowManager.mainWindow.isVisible()) {
                    windowManager.mainWindow.show();
                }
                if (windowManager.mainWindow.isMinimized()) windowManager.mainWindow.restore();
                windowManager.mainWindow.focus();
            }
        });
    }
}

app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
app.commandLine.appendSwitch('disable-http-cache');

app.name = 'SuperFokus';

app.whenReady().then(async () => {
    // Set AppUserModelId for native notifications and taskbar grouping (Windows only).
    // Use a distinct ID for unpackaged dev builds so Windows does not group them with the installed release .exe.
    if (process.platform === 'win32') {
        app.setAppUserModelId(app.isPackaged ? 'com.superfokus.app' : 'com.superfokus.app.dev');
    }

    // Enforce strict permission handling (only allow notifications from safe local origins)
    if (session && session.defaultSession) {
        const ALLOWED_PERMISSIONS = new Set(['notifications']);
        session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
            const url = webContents ? webContents.getURL() : '';
            const isLocalFile = url.startsWith('file://');
            callback(isLocalFile && ALLOWED_PERMISSIONS.has(permission));
        });
        session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
            const isLocalFile = typeof requestingOrigin === 'string' && requestingOrigin.startsWith('file://');
            return isLocalFile && ALLOWED_PERMISSIONS.has(permission);
        });
    }
    
    ipcMain.on('show-os-notification', (event, payload) => {
        if (testWindowMode.isEnabled()) return;
        if (!windowManager.isOriginSafe(event)) return;
        if (!payload || typeof payload !== 'object') return;
        const title = typeof payload.title === 'string' ? payload.title.slice(0, 200) : 'SuperFokus';
        const body = typeof payload.body === 'string' ? payload.body.slice(0, 1000) : '';
        if (Notification.isSupported()) {
            const options = { title, body, silent: Boolean(payload.silent) };
            // Only apply icon and urgency to Windows; macOS can silently fail if the icon path is missing in Dev Mode.
            if (process.platform === 'win32') {
                options.icon = path.join(__dirname, '../../assets/fokusicon-win.png');
                options.urgency = 'critical';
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
    });

    ipcMain.on('request-initial-timer-update', (event, type) => {
        if (!windowManager.isOriginSafe(event)) return;
        if (typeof type !== 'string' || type.length > 32) return;
        windowManager.broadcastToWindows('request-initial-timer-update', type);
    });

    // Load and initialize core IPC and background services BEFORE creating the window
    // so renderer startup requests never race against uninitialized handlers or stores.
    blockerService = require('./services/BlockerService');
    timerService = require('./services/TimerService');
    healthService = require('./services/HealthService');
    ipcMainHandlers = require('./services/IpcMainHandlers');
    hotkeyService = require('./services/HotkeyService');

    timerService.init({ getStore: () => ipcMainHandlers.getStore() });
    healthService.init();
    await Promise.all([
        ipcMainHandlers.init(),
        blockerService.init()
    ]);

    hotkeyService.init({
        getStore: () => ipcMainHandlers.getStore(),
        onPauseResume: () => timerService.togglePrimaryTimerPause(),
        onToggleBlocker: () => blockerService.toggleActive()
    });

    // Initialize Window & Menu after IPC handlers and stores are ready
    windowManager.createWindow();
    windowManager.createApplicationMenu();

    if (process.platform === 'darwin') {
        if (testWindowMode.isEnabled()) {
            try { app.dock?.hide(); } catch (e) {}
        } else {
            try { app.dock.setIcon(path.join(__dirname, '../../assets/fokusicon.png')); } catch (e) {}
        }
        require('./services/MacOptimizationService').init(windowManager.mainWindow);
    }

    process.on('uncaughtException', (err) => {
        console.error('CRITICAL UNCAUGHT EXCEPTION:', err);
        // Do not use runElevated with interactive prompt on crash; perform synchronous best-effort recovery.
        if (blockerService) {
            try { blockerService.emergencyCleanupSync(); } catch (e) {}
        }
        process.exit(1);
    });

    app.on('activate', () => {
        if (!windowManager.mainWindow || windowManager.mainWindow.isDestroyed()) {
            windowManager.createWindow();
        } else {
            windowManager.mainWindow.show();
        }
    });

    // Handle signals for graceful shutdown (useful for VS Code debugging)
    const handleSignal = (signal) => {
        console.log(`[Main Process] Received ${signal}, initiating cleanup...`);
        app.quit();
    };
    process.on('SIGINT', () => handleSignal('SIGINT'));
    process.on('SIGTERM', () => handleSignal('SIGTERM'));

}).catch(err => {
    console.error('CRITICAL STARTUP ERROR:', err);
});

// Lifecycle handling
app.on('before-quit', () => {
    windowManager.setQuitting(true);
});

let isClearingOnQuit = false;
app.on('will-quit', (e) => {
    if (hotkeyService) hotkeyService.cleanup();
    if (timerService) timerService.cleanup();
    if (healthService) healthService.cleanup();

    if (blockerService && blockerService.needsAsyncCleanup() && !isClearingOnQuit) {
        e.preventDefault();
        isClearingOnQuit = true;
        blockerService.cleanup(() => {
            app.quit();
        });
    } else if (blockerService && !isClearingOnQuit) {
        blockerService.cleanup();
    }
});

app.on('window-all-closed', () => {
    // Handled by tray/isQuitting
});

// Most of this code is generated by AI