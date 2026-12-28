const { BrowserWindow, screen, Menu, app, shell, Tray } = require('electron');
const path = require('path');
const { fileURLToPath } = require('url');
const testWindowMode = require('./TestWindowMode');

const APP_ROOT = path.resolve(__dirname, '../../..');

class WindowManager {
    constructor() {
        this.mainWindow = null;
        this.popupWindow = null;
        this.popupWindows = new Set();
        this.previewWindows = new Set();
        this.pendingReminderPopups = new Set();
        this.timerWindow = null;
        this.fullscreenWindow = null;
        this.isQuitting = false;
        this.currentThemeData = { mode: 'light', isDark: false };
        this.currentPopupIsBlocking = false;
        this.isFocusLocked = false;
        this.canCloseFullscreen = () => true;
        this.tray = null;
    }

    setFocusLock(locked) {
        this.isFocusLocked = locked;
    }

    setFullscreenClosureCheck(checker) {
        this.canCloseFullscreen = checker;
    }

    setQuitting(val) {
        this.isQuitting = val;
    }

    setTheme(themeData) {
        this.currentThemeData = themeData;
        this.broadcastToWindows('set-theme', themeData);
    }

    isOriginSafe(event) {
        try {
            if (!event || !event.senderFrame || !event.senderFrame.url) return false;
            const parsed = new URL(event.senderFrame.url);
            if (parsed.protocol !== 'file:') return false;
            const resolvedPath = path.resolve(fileURLToPath(parsed));
            const page = path.relative(APP_ROOT, resolvedPath).split(path.sep).join('/');
            return ['index.html', 'src/renderer/ui/popup.html', 'src/renderer/ui/timer-window.html',
                'src/renderer/ui/fullscreen-popup.html'].includes(page);
        } catch (e) {
            return false;
        }
    }

    isSafeExternalUrl(url) {
        try {
            const parsedUrl = new URL(url);
            return parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:';
        } catch (e) {
            return false;
        }
    }

    setupNavigationHandlers(window) {
        if (!window) return;

        window.webContents.on('will-attach-webview', (event) => {
            event.preventDefault();
        });
        
        window.webContents.setWindowOpenHandler(({ url }) => {
            if (this.isSafeExternalUrl(url)) {
                shell.openExternal(url);
            }
            return { action: 'deny' };
        });

        window.webContents.on('will-navigate', (event, url) => {
            event.preventDefault();
            if (this.isSafeExternalUrl(url)) {
                shell.openExternal(url);
            }
        });
    }

    _createWindow(options = {}) {
        const defaultOptions = {
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                sandbox: true,
                preload: path.join(__dirname, '../preload.js'),
            },
        };

        const winOptions = testWindowMode.sanitizeWindowOptions({ ...defaultOptions, ...options });
        const win = new BrowserWindow(winOptions);
        testWindowMode.configureWindow(win, { initiallyVisible: options.show !== false });
        this.setupNavigationHandlers(win);
        return win;
    }

    createWindow() {
        const windowOptions = {
            width: 900,
            height: 700,
            show: false,
            icon: path.join(__dirname, '../../../assets/fokusicon.png'),
        };

        if (process.platform === 'darwin') {
            windowOptions.vibrancy = 'under-window';
            windowOptions.titleBarStyle = 'hiddenInset';
            windowOptions.transparent = true;
        }

        this.mainWindow = this._createWindow(windowOptions);

        this.mainWindow.maximize();
        this.mainWindow.loadFile(path.join(__dirname, '../../../index.html'));

        this.mainWindow.once('ready-to-show', () => {
            this.mainWindow.show();
        });

        this.mainWindow.on('close', (event) => {
            if (!this.isQuitting) {
                event.preventDefault();
                this.mainWindow.hide();
            }
        });

        this.createTray();

        return this.mainWindow;
    }

    createTray() {
        if (this.tray || testWindowMode.isEnabled()) return;

        const iconPath = path.join(__dirname, '../../../assets/fokusicon.png');
        try {
            this.tray = new Tray(iconPath);
            const contextMenu = Menu.buildFromTemplate([
                { 
                    label: 'Show SuperFokus', 
                    click: () => {
                        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
                            this.mainWindow.show();
                            this.mainWindow.focus();
                        }
                    } 
                },
                { type: 'separator' },
                { 
                    label: 'Quit', 
                    click: () => {
                        this.isQuitting = true;
                        app.quit();
                    } 
                }
            ]);
            this.tray.setToolTip('SuperFokus');
            this.tray.setContextMenu(contextMenu);
            this.tray.on('click', () => {
                if (this.mainWindow && !this.mainWindow.isDestroyed()) {
                    if (this.mainWindow.isVisible()) {
                        this.mainWindow.focus();
                    } else {
                        this.mainWindow.show();
                        this.mainWindow.focus();
                    }
                }
            });
        } catch (err) {
            console.error('[WindowManager] Tray creation failed:', err.message);
        }
    }

    createApplicationMenu() {
        const template = [
            {
                label: 'SuperFokus',
                submenu: [
                    { role: 'about' },
                    { type: 'separator' },
                    { role: 'services' },
                    { type: 'separator' },
                    { role: 'hide' },
                    { role: 'hideOthers' },
                    { role: 'unhide' },
                    { type: 'separator' },
                    {
                        label: 'Quit',
                        accelerator: 'Command+Q',
                        click: () => {
                            this.isQuitting = true;
                            app.quit();
                        }
                    }
                ]
            },
            {
                label: 'Edit',
                submenu: [
                    { role: 'undo' },
                    { role: 'redo' },
                    { type: 'separator' },
                    { role: 'cut' },
                    { role: 'copy' },
                    { role: 'paste' },
                    { role: 'selectAll' }
                ]
            },
            {
                label: 'View',
                submenu: [
                    { role: 'reload' },
                    { role: 'forceReload' },
                    ...(!app.isPackaged ? [{ role: 'toggleDevTools' }] : []),
                    { type: 'separator' },
                    { role: 'resetZoom' },
                    { role: 'zoomIn' },
                    { role: 'zoomOut' },
                    { type: 'separator' },
                    { role: 'togglefullscreen' }
                ]
            },
            {
                label: 'Window',
                submenu: [
                    { role: 'minimize' },
                    { role: 'close' }
                ]
            }
        ];

        const menu = Menu.buildFromTemplate(template);
        Menu.setApplicationMenu(menu);
    }

    scatterPopup(options, windows) {
        const area = screen.getPrimaryDisplay().workArea;
        options.width = Math.min(options.width, area.width);
        options.height = Math.min(options.height, area.height);
        const existing = windows.filter(win => !win.isDestroyed()).map(win => win.getBounds());
        // Favor open space while giving each cycle a fresh layout.
        let bestDistance = -1;
        for (let attempt = 0; attempt < 24; attempt++) {
            const x = area.x + Math.round(Math.random() * (area.width - options.width));
            const y = area.y + Math.round(Math.random() * (area.height - options.height));
            const distance = Math.min(...existing.map(pos => Math.hypot(x - pos.x, y - pos.y)));
            if (distance > bestDistance) {
                Object.assign(options, { x, y });
                bestDistance = distance;
            }
            if (!existing.length) break;
        }
    }

    popupScale(size) {
        return { small: 0.8, large: 1.3 }[size] || 1;
    }

    showReminderPreview({ count, size, message }) {
        this.dismissReminderPreview();
        const scale = this.popupScale(size);
        for (let i = 0; i < count; i++) {
            const options = { width: Math.round(500 * scale), height: Math.round(350 * scale), parent: this.mainWindow, alwaysOnTop: true, resizable: false, show: false, autoHideMenuBar: true };
            if (count > 1) {
                this.scatterPopup(options, [...this.previewWindows]);
            } else {
                const area = screen.getPrimaryDisplay().workArea;
                options.width = Math.min(area.width, options.width);
                options.height = Math.min(area.height, options.height);
                options.x = area.x + Math.floor((area.width - options.width) / 2);
                options.y = area.y + Math.floor((area.height - options.height) / 2);
            }
            const win = this._createWindow(options);
            if (process.platform !== 'darwin') win.removeMenu();
            this.previewWindows.add(win);
            win.webContents.once('did-finish-load', () => {
                win.webContents.send('set-theme', this.currentThemeData);
                win.webContents.send('display-message', { preview: true, message, scale });
                win.show();
            });
            win.on('closed', () => {
                if (this.previewWindows.delete(win)) this.dismissReminderPreview(true);
            });
            win.loadFile(path.join(__dirname, '../../renderer/ui/popup.html'));
        }
    }

    dismissReminderPreview(restoreFocus = false) {
        const windows = [...this.previewWindows];
        this.previewWindows.clear();
        for (const win of windows) {
            if (!win.isDestroyed()) win.destroy();
        }
        if (restoreFocus && this.mainWindow && !this.mainWindow.isDestroyed()) {
            this.mainWindow.focus();
            this.mainWindow.webContents.send('reminder-preview-dismissed');
        }
    }

    createPopupWindow(message, autoDismissMs = 10000, healthType = null, isAutoclose = false, healthConfig = null, popupType = null, popupIndex = 0, totalPopups = 1, popupSize = 'medium') {
        const isBlocking = healthType && healthConfig && healthConfig.blockingMode === 'fullscreen';
        let targetWin = null;
        let shouldReuse = false;

        if (this.popupWindow && !this.popupWindow.isDestroyed() && !this.popupWindow.isRepeatingReminder && popupType !== 'Repeating Reminder' && this.currentPopupIsBlocking === isBlocking) {
            shouldReuse = true;
            targetWin = this.popupWindow;
        }

        if (shouldReuse) {
            targetWin.show();
            targetWin.webContents.send('display-message', {
                message,
                closeDelay: autoDismissMs,
                healthType,
                isBlocking,
                isAutoclose
            });
        } else {
            if (this.popupWindow && !this.popupWindow.isDestroyed() && this.currentPopupIsBlocking !== isBlocking && popupType !== 'Repeating Reminder') {
                this.popupWindow.destroy();
                this.popupWindow = null;
            }

            const scale = popupType === 'Repeating Reminder' ? this.popupScale(popupSize) : 1;
            let winOptions = {
                width: Math.round(500 * scale),
                height: Math.round(350 * scale),
                alwaysOnTop: true,
                frame: true,
                resizable: false,
                autoHideMenuBar: true,
            };

            if (isBlocking) {
                winOptions.width = screen.getPrimaryDisplay().workAreaSize.width;
                winOptions.height = screen.getPrimaryDisplay().workAreaSize.height;
                winOptions.x = 0;
                winOptions.y = 0;
                winOptions.frame = false;
                winOptions.fullscreen = false;
                winOptions.resizable = false;
                this.currentPopupIsBlocking = true;
            } else {
                this.currentPopupIsBlocking = false;
                if (popupType === 'Repeating Reminder' && totalPopups > 1) {
                    this.scatterPopup(winOptions, [...this.popupWindows].filter(win => win.isRepeatingReminder));
                }
            }

            targetWin = this._createWindow(winOptions);
            if (process.platform !== 'darwin') targetWin.removeMenu();

            if (!this.popupWindows) {
                this.popupWindows = new Set();
            }
            this.popupWindows.add(targetWin);

            if (popupType === 'Repeating Reminder') {
                targetWin.isRepeatingReminder = true;
            }

            if (!this.popupWindow || this.popupWindow.isDestroyed() || popupIndex === 0) {
                this.popupWindow = targetWin;
            }

            targetWin.loadFile(path.join(__dirname, '../../renderer/ui/popup.html'));

            targetWin.webContents.on('did-finish-load', () => {
                if (targetWin.isRepeatingReminder) this.updateReminderLabels();
                targetWin.webContents.send('set-theme', this.currentThemeData);
                if (process.platform === 'darwin') {
                    try {
                        targetWin.setAlwaysOnTop(true, 'floating');
                        targetWin.setVisibleOnAllWorkspaces(true);
                        targetWin.setFullScreenable(false);
                    } catch (e) {
                        console.warn('Mac popup window tuning failed', e);
                    }
                }

                targetWin.webContents.send('display-message', {
                    message,
                    closeDelay: autoDismissMs,
                    healthType,
                    isBlocking,
                    isAutoclose,
                    scale
                });
            });

            targetWin.on('close', (e) => {
                if (!this.isQuitting) {
                    if (targetWin.isRepeatingReminder) {
                        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
                            this.mainWindow.webContents.send('popup-closed');
                        }
                    } else {
                        e.preventDefault();
                        targetWin.hide();
                        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
                            this.mainWindow.webContents.send('popup-closed');
                        }
                    }
                }
            });

            targetWin.on('closed', () => {
                if (this.popupWindows) {
                    this.popupWindows.delete(targetWin);
                    if (targetWin.isRepeatingReminder) this.updateReminderLabels();
                }
                if (this.popupWindow === targetWin) {
                    this.popupWindow = null;
                }
            });

            targetWin.on('blur', () => {
                // This will be handled by the blocker service if macBlockActive is needed
            });
        }

        targetWin.healthReminderType = healthType;
        targetWin.popupOwner = targetWin.isRepeatingReminder ? 'repeating' : popupType;
        if (autoDismissMs > 0) {
            const winToClose = targetWin;
            setTimeout(() => {
                try {
                    if (winToClose && !winToClose.isDestroyed()) {
                        winToClose.close();
                    }
                } catch (err) {}
            }, autoDismissMs);
        }
    }

    showReminderRound(message, duration, count, size = 'medium') {
        for (let index = 0; index < count; index++) {
            const timer = setTimeout(() => {
                this.pendingReminderPopups.delete(timer);
                this.createPopupWindow(message, duration, null, true, null, 'Repeating Reminder', index, count, size);
            }, index * 300);
            this.pendingReminderPopups.add(timer);
        }
    }

    updateReminderLabels() {
        const reminders = [...this.popupWindows].filter(win => win.isRepeatingReminder && !win.isDestroyed());
        for (const win of reminders) win.webContents.send('reminder-count', reminders.length);
    }

    closeRepeatingReminders() {
        for (const timer of this.pendingReminderPopups) clearTimeout(timer);
        this.pendingReminderPopups.clear();
        for (const win of this.popupWindows) {
            if (win.isRepeatingReminder && !win.isDestroyed()) win.close();
        }
    }

    closeAllPopups(owner) {
        if (!owner || owner === 'repeating') this.closeRepeatingReminders();
        for (const win of this.popupWindows) {
            if (!win.isDestroyed() && (!owner || win.popupOwner === owner)) win.close();
        }
    }

    _createTimerWindow(type) {
        this.timerWindowType = type;
        let targetDisplay = screen.getPrimaryDisplay();
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
            targetDisplay = screen.getDisplayMatching(this.mainWindow.getBounds());
        }
        const { width: screenWidth, height: screenHeight, x: screenX, y: screenY } = targetDisplay.workArea;
        const windowWidth = 400;
        const windowHeight = 250;
        const x = screenX;
        const y = screenY + screenHeight - windowHeight;

        if (this.timerWindow && !this.timerWindow.isDestroyed()) {
            this.timerWindow.setPosition(x, y);
            this.timerWindow.setSize(windowWidth, windowHeight);
            this.timerWindow.show();
            this.timerWindow.webContents.send('set-theme', this.currentThemeData);
            this.timerWindow.webContents.send('init-timer', this.timerWindowType);
            return this.timerWindow;
        }

        this.timerWindow = this._createWindow({
            width: windowWidth,
            height: windowHeight,
            x: x,
            y: y,
            alwaysOnTop: true,
            frame: true,
            resizable: true,
            autoHideMenuBar: true,
        });
        if (process.platform !== 'darwin') this.timerWindow.removeMenu();

        try {
            this.timerWindow.setAlwaysOnTop(true, 'floating');
            this.timerWindow.setVisibleOnAllWorkspaces(true);
            this.timerWindow.setFullScreenable(false);
        } catch (e) {
            console.warn('Timer window tuning failed', e);
        }

        this.timerWindow.loadFile(path.join(__dirname, '../../renderer/ui/timer-window.html'));

        this.timerWindow.webContents.on('did-finish-load', () => {
            this.timerWindow.webContents.send('set-theme', this.currentThemeData);
            this.timerWindow.webContents.send('init-timer', this.timerWindowType);
        });

        // Closing the mini timer only hides it; the mode keeps running (flowstate guidelines).
        this.timerWindow.on('close', (e) => {
            if (!this.isQuitting) {
                e.preventDefault();
                this.timerWindow.hide();
            }
        });

        return this.timerWindow;
    }

    createPomoTimerWindow() { return this._createTimerWindow('pomo'); }
    createMicroSprintTimerWindow() { return this._createTimerWindow('sprint'); }
    createFlowTimerWindow() { return this._createTimerWindow('flow'); }

    createFullscreenWindow(data) {
        this.fullscreenOwner = data.timerId;
        if (this.fullscreenWindow && !this.fullscreenWindow.isDestroyed()) {
            if (process.platform === 'darwin') {
                try {
                    this.fullscreenWindow.setAlwaysOnTop(true, 'screen-saver');
                    this.fullscreenWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
                } catch (e) {}
            }
            
            this.fullscreenWindow.openedAt = Date.now();
            this.fullscreenWindow.show();
            try { this.fullscreenWindow.focus(); } catch (e) {}
            this.fullscreenWindow.webContents.send('set-fullscreen-data', data);
            return;
        }

        const windowConfig = {
            alwaysOnTop: true,
            frame: false,
            show: false,
        };

        if (process.platform === 'darwin') {
            windowConfig.simpleFullscreen = true;
            windowConfig.fullscreen = true;
            windowConfig.kiosk = false;
        } else {
            windowConfig.fullscreen = true;
            windowConfig.kiosk = true;
        }

        this.fullscreenWindow = this._createWindow(windowConfig);
        this.fullscreenWindow.openedAt = Date.now();

        this.fullscreenWindow.once('ready-to-show', () => {
            this.fullscreenWindow.show();
            try { this.fullscreenWindow.focus(); } catch (e) {}
            
            if (process.platform === 'darwin') {
                try {
                    this.fullscreenWindow.setAlwaysOnTop(true, 'screen-saver');
                    this.fullscreenWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
                } catch (e) {
                    console.warn('Mac fullscreen window tuning failed', e);
                }
            }
        });

        this.fullscreenWindow.loadFile(path.join(__dirname, '../../renderer/ui/fullscreen-popup.html'));

        this.fullscreenWindow.webContents.on('did-finish-load', () => {
            this.fullscreenWindow.webContents.send('set-theme', this.currentThemeData);
            this.fullscreenWindow.webContents.send('set-fullscreen-data', data);
        });

        this.fullscreenWindow.on('close', (e) => {
            if (!this.isQuitting) {
                if (!this.fullscreenWindow.forceClose) {
                    if (!this.canCloseFullscreen()) {
                        e.preventDefault();
                        return;
                    }
                }

                if (process.platform === 'darwin') {
                    try { this.fullscreenWindow.setKiosk(false); } catch (e) {}
                    try { this.fullscreenWindow.setAlwaysOnTop(false); } catch (e) {}
                    try { this.fullscreenWindow.setSimpleFullScreen(false); } catch (e) {}
                }

                if (this.mainWindow && !this.mainWindow.isDestroyed()) {
                    this.mainWindow.webContents.send('popup-closed');
                    this.mainWindow.webContents.send('fullscreen-closed');
                    this.mainWindow.show();
                }
                
                this.fullscreenWindow = null;
            }
        });

        this.fullscreenWindow.on('blur', () => {
            if (!this.isQuitting && this.fullscreenWindow && !this.fullscreenWindow.forceClose) {
                try {
                    this.fullscreenWindow.focus();
                    if (process.platform === 'darwin') {
                        this.fullscreenWindow.setAlwaysOnTop(true, 'screen-saver');
                    } else {
                        this.fullscreenWindow.setAlwaysOnTop(true);
                    }
                } catch (e) {}
            }
        });

        this.fullscreenWindow.on('minimize', () => {
            if (!this.isQuitting && this.fullscreenWindow && !this.fullscreenWindow.forceClose) {
                try { this.fullscreenWindow.restore(); this.fullscreenWindow.focus(); } catch (e) {}
            }
        });
        this.fullscreenWindow.on('hide', () => {
            if (!this.isQuitting && this.fullscreenWindow && !this.fullscreenWindow.forceClose) {
                try { this.fullscreenWindow.show(); this.fullscreenWindow.focus(); } catch (e) {}
            }
        });
    }

    forceKillFullscreen() {
        if (this.fullscreenWindow && !this.fullscreenWindow.isDestroyed()) {
            this.fullscreenWindow.forceClose = true;
            
            if (process.platform === 'darwin') {
                try { this.fullscreenWindow.setKiosk(false); } catch (e) {}
                try { this.fullscreenWindow.setAlwaysOnTop(false); } catch (e) {}
                try { this.fullscreenWindow.setSimpleFullScreen(false); } catch (e) {}
            }

            this.fullscreenWindow.destroy(); 
            this.fullscreenWindow = null;
            
            if (this.mainWindow && !this.mainWindow.isDestroyed()) {
                this.mainWindow.webContents.send('popup-closed');
                this.mainWindow.webContents.send('fullscreen-closed');
                this.mainWindow.show();
            }
        }
    }

    broadcastToWindows(channel, ...args) {
        const windows = [
            this.mainWindow,
            this.timerWindow,
            this.fullscreenWindow,
            ...this.popupWindows
        ];

        // Optimization: Only send timer ticks to visible windows to reduce IPC spam
        const isTimerTickChannel = channel === 'timer-tick';

        const uniqueWindows = new Set(windows.filter(win => win && !win.isDestroyed()));

        uniqueWindows.forEach(win => {
            // Skip sending timer ticks to hidden windows
            if (isTimerTickChannel && !win.isVisible()) {
                return;
            }
            win.webContents.send(channel, ...args);
        });
    }
}

module.exports = new WindowManager();
