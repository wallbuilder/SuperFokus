const { BrowserWindow, screen, Menu, app, shell, Tray } = require('electron');
const path = require('path');
const { fileURLToPath } = require('url');
const testWindowMode = require('./TestWindowMode');

const APP_ROOT = path.resolve(__dirname, '../../..');
const MAX_POPUP_POOL_SIZE = 5;
const POPUP_HTML_PATH = path.join(__dirname, '../../renderer/ui/popup.html');

class WindowManager {
    constructor() {
        this.mainWindow = null;
        this.popupWindow = null;
        this.popupWindows = new Set();
        this.popupPool = [];
        this.previewWindows = new Set();
        this.pendingReminderPopups = new Set();
        this.closeAllRepeatingReminders = true;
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
        if (val) this.destroyPopupPool();
    }

    getThemeBackgroundColor(mode = this.currentThemeData?.mode) {
        switch (mode) {
            case 'dark': return '#141a28';
            case 'ice': return '#eaf6fc';
            case 'minimalist': return '#ffffff';
            case 'cyber-green':
            case 'cyber-blue':
            case 'cyber-lightblue':
            case 'cyber-white':
                return '#000000';
            default: return '#f5f7fa';
        }
    }

    setCloseAllRepeatingReminders(enabled) {
        this.closeAllRepeatingReminders = Boolean(enabled);
        this.updateReminderLabels();
    }

    setTheme(themeData) {
        this.currentThemeData = themeData;
        this.broadcastToWindows('set-theme', themeData);
        const bgColor = this.getThemeBackgroundColor();
        for (const win of new Set([...this.popupWindows, ...this.popupPool, ...this.previewWindows])) {
            if (win && !win.isDestroyed()) {
                try { win.setBackgroundColor(bgColor); } catch (e) {}
            }
        }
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

    getAppIconPath() {
        return process.platform === 'win32'
            ? path.join(__dirname, '../../../assets/fokusicon-win.ico')
            : path.join(__dirname, '../../../assets/fokusicon.png');
    }

    _createWindow(options = {}) {
        const defaultOptions = {
            ...(process.platform === 'win32' ? { icon: this.getAppIconPath() } : {}),
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                sandbox: true,
                preload: path.join(__dirname, '../preload.js'),
            },
        };

        const { webPreferences, ...restOptions } = options;
        const winOptions = testWindowMode.sanitizeWindowOptions({
            ...defaultOptions,
            ...restOptions,
            webPreferences: {
                ...defaultOptions.webPreferences,
                ...webPreferences,
            },
        });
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
            icon: this.getAppIconPath(),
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

        const iconPath = this.getAppIconPath();
        try {
            this.tray = new Tray(iconPath);
            this._lastTrayMenuSignature = null;
            this.updateTrayState(null, true);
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

    updateTrayState(summary, forceMenu = false) {
        if (!this.tray) return;

        const formatSecs = (secs) => {
            const safe = Math.max(0, Math.floor(secs || 0));
            const m = Math.floor(safe / 60);
            const s = safe % 60;
            return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        };

        let tooltip = 'SuperFokus';
        let statusLabel = 'No active focus session';
        let signature = 'idle';

        if (summary && summary.id) {
            const timeStr = formatSecs(summary.remainingSeconds);
            const stateWord = summary.isRunning ? 'Running' : 'Paused';
            tooltip = `SuperFokus — ${summary.label} (${stateWord}: ${timeStr})`;
            statusLabel = `${summary.label}: ${timeStr} (${stateWord})`;
            signature = `${summary.id}:${summary.isRunning ? 'run' : 'pause'}`;
        }

        try {
            this.tray.setToolTip(tooltip);
        } catch {}

        if (!forceMenu && signature === this._lastTrayMenuSignature) return;
        this._lastTrayMenuSignature = signature;

        const template = [
            { label: statusLabel, enabled: false },
            { type: 'separator' }
        ];

        if (summary && summary.id) {
            const timerService = require('./TimerService');
            template.push(
                {
                    label: summary.isRunning ? 'Pause Focus' : 'Resume Focus',
                    click: () => {
                        if (summary.isRunning) {
                            timerService.pauseTimerById(summary.id, 'tray');
                        } else {
                            timerService.resumeTimerById(summary.id);
                        }
                    }
                },
                {
                    label: 'End Session',
                    click: () => {
                        timerService.stopTimerById(summary.id);
                    }
                },
                { type: 'separator' }
            );
        }

        template.push(
            {
                label: 'Show SuperFokus',
                click: () => {
                    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
                        if (this.mainWindow.isMinimized()) this.mainWindow.restore();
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
        );

        try {
            this.tray.setContextMenu(Menu.buildFromTemplate(template));
        } catch (err) {
            console.error('[WindowManager] Failed to update tray menu:', err.message);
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

    handlePopupReady(win) {
        if (!win || win.isDestroyed()) return;
        win._popupReady = true;
        if (typeof win._onPopupReady === 'function') {
            const cb = win._onPopupReady;
            win._onPopupReady = null;
            cb();
        }
    }

    handlePopupRendered(win, renderId) {
        if (!win || win.isDestroyed()) return;
        if (win._pendingRenderReveal && win._pendingRenderReveal.renderId === renderId) {
            const { reveal } = win._pendingRenderReveal;
            win._pendingRenderReveal = null;
            reveal();
        }
    }

    _deliverPopupPayload(win, payload, { focus = true, isDarwinFloating = true } = {}) {
        if (!win || win.isDestroyed()) return;
        const renderId = (win._renderGeneration || 0) + 1;
        win._renderGeneration = renderId;
        if (win._showFallbackTimer) {
            clearTimeout(win._showFallbackTimer);
            win._showFallbackTimer = null;
        }
        const fullPayload = { ...payload, theme: this.currentThemeData, renderId };
        const reveal = () => {
            if (win.isDestroyed() || win._renderGeneration !== renderId) return;
            if (win._showFallbackTimer) {
                clearTimeout(win._showFallbackTimer);
                win._showFallbackTimer = null;
            }
            win._pendingRenderReveal = null;
            if (process.platform === 'darwin' && isDarwinFloating) {
                try {
                    win.setAlwaysOnTop(true, 'floating');
                    win.setVisibleOnAllWorkspaces(true);
                    win.setFullScreenable(false);
                } catch (e) {
                    console.warn('Mac popup window tuning failed', e);
                }
            }
            if (!win.isVisible()) {
                if (focus) win.show();
                else win.showInactive();
            } else if (focus) {
                win.focus();
            }
        };
        const sendNow = () => {
            if (win.isDestroyed() || win._renderGeneration !== renderId) return;
            win._pendingRenderReveal = { renderId, reveal };
            win._showFallbackTimer = setTimeout(reveal, 120);
            win.webContents.send('display-message', fullPayload);
        };
        if (win._popupReady) {
            sendNow();
        } else {
            win._onPopupReady = sendNow;
        }
    }

    _createPopupWindowShell(options = {}) {
        const { webPreferences, ...restOptions } = options;
        const win = this._createWindow({
            show: false,
            backgroundColor: this.getThemeBackgroundColor(),
            alwaysOnTop: true,
            frame: true,
            resizable: false,
            autoHideMenuBar: true,
            ...restOptions,
            webPreferences: {
                backgroundThrottling: false,
                ...webPreferences,
            },
        });
        if (process.platform !== 'darwin') win.removeMenu();
        win._popupReady = false;
        win._renderGeneration = 0;
        win.webContents.once('did-finish-load', () => this.handlePopupReady(win));
        win.loadFile(POPUP_HTML_PATH);
        return win;
    }

    _createRepeatingPopupWindow(options = {}) {
        const win = this._createPopupWindowShell(options);
        win._isPooledRepeating = true;
        win.isRepeatingReminder = false;
        win.popupOwner = null;
        win.on('close', (e) => {
            if (this.isQuitting || win._forceDestroy) return;
            e.preventDefault();
            this._releaseRepeatingWindow(win, true);
        });
        win.on('closed', () => {
            if (win._autoDismissTimer) {
                clearTimeout(win._autoDismissTimer);
                win._autoDismissTimer = null;
            }
            if (win._showFallbackTimer) {
                clearTimeout(win._showFallbackTimer);
                win._showFallbackTimer = null;
            }
            const wasActive = Boolean(win.isRepeatingReminder);
            this.popupWindows.delete(win);
            this.popupPool = this.popupPool.filter(w => w !== win && !w.isDestroyed());
            if (wasActive) this.updateReminderLabels();
            if (this.popupWindow === win) this.popupWindow = null;
        });
        return win;
    }

    _releaseRepeatingWindow(win, notifyMain = true, { skipLabelUpdate = false } = {}) {
        if (!win || win.isDestroyed()) return;
        if (win._autoDismissTimer) {
            clearTimeout(win._autoDismissTimer);
            win._autoDismissTimer = null;
        }
        if (win._showFallbackTimer) {
            clearTimeout(win._showFallbackTimer);
            win._showFallbackTimer = null;
        }
        win._pendingRenderReveal = null;
        win._renderGeneration = (win._renderGeneration || 0) + 1;
        const wasActive = Boolean(win.isRepeatingReminder);
        win.isRepeatingReminder = false;
        win.popupOwner = null;
        win.healthReminderType = null;
        this.popupWindows.delete(win);
        if (this.popupWindow === win) this.popupWindow = null;
        win.hide();
        try {
            win.webContents.send('reset-popup');
        } catch (e) {}
        if (wasActive) {
            if (!skipLabelUpdate) this.updateReminderLabels();
            if (notifyMain && this.mainWindow && !this.mainWindow.isDestroyed()) {
                this.mainWindow.webContents.send('popup-closed');
            }
        }
        this.popupPool = this.popupPool.filter(w => !w.isDestroyed());
        if (!this.isQuitting && this.popupPool.length < MAX_POPUP_POOL_SIZE) {
            if (!this.popupPool.includes(win)) this.popupPool.push(win);
        } else {
            win._forceDestroy = true;
            win.destroy();
        }
    }

    warmPopupPool(count, size = 'medium') {
        const target = Math.min(Math.max(0, Math.floor(count)), MAX_POPUP_POOL_SIZE);
        this.popupPool = this.popupPool.filter(w => !w.isDestroyed());
        const activeRepeating = [...this.popupWindows].filter(w => w.isRepeatingReminder && !w.isDestroyed()).length;
        const needed = Math.max(0, target - (this.popupPool.length + activeRepeating));
        if (!needed) return;
        const scale = this.popupScale(size);
        const area = screen.getPrimaryDisplay().workArea;
        const width = Math.min(Math.round(500 * scale), area.width);
        const height = Math.min(Math.round(350 * scale), area.height);
        for (let i = 0; i < needed; i++) {
            this.popupPool.push(this._createRepeatingPopupWindow({ width, height }));
        }
    }

    destroyPopupPool() {
        const pooled = this.popupPool.splice(0, this.popupPool.length);
        for (const win of pooled) {
            if (win && !win.isDestroyed()) {
                win._forceDestroy = true;
                win.destroy();
            }
        }
    }

    _positionPopupWindow(win, { x, y, width, height }) {
        const cur = win.getBounds();
        if (cur.width !== width || cur.height !== height) {
            win.setResizable(true);
            win.setBounds({ x, y, width, height });
            win.setResizable(false);
        } else if (cur.x !== x || cur.y !== y) {
            win.setPosition(x, y);
        }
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
            const win = this._createPopupWindowShell(options);
            this.previewWindows.add(win);
            win.on('closed', () => {
                if (this.previewWindows.delete(win)) this.dismissReminderPreview(true);
            });
            this._deliverPopupPayload(win, { preview: true, message, scale }, { focus: i === count - 1, isDarwinFloating: false });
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

    createPopupWindow(message, autoDismissMs = 10000, healthType = null, isAutoclose = false, healthConfig = null, popupType = null, popupIndex = 0, totalPopups = 1, popupSize = 'medium', extra = {}) {
        let targetWin = null;

        if (popupType === 'Repeating Reminder') {
            const scale = this.popupScale(popupSize);
            const area = screen.getPrimaryDisplay().workArea;
            const winOptions = {
                width: Math.min(Math.round(500 * scale), area.width),
                height: Math.min(Math.round(350 * scale), area.height),
            };
            if (totalPopups > 1) {
                this.scatterPopup(winOptions, [...this.popupWindows].filter(w => w.isRepeatingReminder && !w.isDestroyed()));
            } else {
                winOptions.x = area.x + Math.floor((area.width - winOptions.width) / 2);
                winOptions.y = area.y + Math.floor((area.height - winOptions.height) / 2);
            }

            while (this.popupPool.length && !targetWin) {
                const candidate = this.popupPool.pop();
                if (candidate && !candidate.isDestroyed()) targetWin = candidate;
            }
            if (targetWin) {
                if (targetWin._autoDismissTimer) {
                    clearTimeout(targetWin._autoDismissTimer);
                    targetWin._autoDismissTimer = null;
                }
                if (targetWin._showFallbackTimer) {
                    clearTimeout(targetWin._showFallbackTimer);
                    targetWin._showFallbackTimer = null;
                }
                try { targetWin.setBackgroundColor(this.getThemeBackgroundColor()); } catch (e) {}
                this._positionPopupWindow(targetWin, winOptions);
            } else {
                targetWin = this._createRepeatingPopupWindow(winOptions);
            }

            targetWin.isRepeatingReminder = true;
            targetWin.healthReminderType = healthType;
            targetWin.popupOwner = 'repeating';
            this.popupWindows.add(targetWin);

            const activeCount = [...this.popupWindows].filter(w => w.isRepeatingReminder && !w.isDestroyed()).length;
            const closeLabel = typeof extra.closeLabel === 'string'
                ? extra.closeLabel
                : (activeCount > 1 && this.closeAllRepeatingReminders ? 'Close all' : 'Close now');

            this._deliverPopupPayload(targetWin, {
                message,
                closeDelay: autoDismissMs,
                healthType,
                isBlocking: false,
                isAutoclose,
                scale,
                closeLabel,
            }, { focus: popupIndex === 0 });

            if (!extra.skipLabelBroadcast) this.updateReminderLabels();
        } else {
            const isBlocking = healthType && healthConfig && healthConfig.blockingMode === 'fullscreen';
            let shouldReuse = false;

            if (this.popupWindow && !this.popupWindow.isDestroyed() && !this.popupWindow.isRepeatingReminder && this.currentPopupIsBlocking === isBlocking) {
                shouldReuse = true;
                targetWin = this.popupWindow;
            }

            if (shouldReuse) {
                if (targetWin._autoDismissTimer) {
                    clearTimeout(targetWin._autoDismissTimer);
                    targetWin._autoDismissTimer = null;
                }
                try { targetWin.setBackgroundColor(this.getThemeBackgroundColor()); } catch (e) {}
            } else {
                if (this.popupWindow && !this.popupWindow.isDestroyed() && this.currentPopupIsBlocking !== isBlocking) {
                    this.popupWindow.destroy();
                    this.popupWindow = null;
                }

                let winOptions = {
                    width: 500,
                    height: 350,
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
                }

                targetWin = this._createPopupWindowShell(winOptions);
                this.popupWindows.add(targetWin);
                this.popupWindow = targetWin;

                targetWin.on('close', (e) => {
                    if (!this.isQuitting) {
                        e.preventDefault();
                        if (targetWin._autoDismissTimer) {
                            clearTimeout(targetWin._autoDismissTimer);
                            targetWin._autoDismissTimer = null;
                        }
                        targetWin.hide();
                        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
                            this.mainWindow.webContents.send('popup-closed');
                        }
                    }
                });

                targetWin.on('closed', () => {
                    if (targetWin._autoDismissTimer) {
                        clearTimeout(targetWin._autoDismissTimer);
                        targetWin._autoDismissTimer = null;
                    }
                    if (targetWin._showFallbackTimer) {
                        clearTimeout(targetWin._showFallbackTimer);
                        targetWin._showFallbackTimer = null;
                    }
                    this.popupWindows.delete(targetWin);
                    if (this.popupWindow === targetWin) {
                        this.popupWindow = null;
                    }
                });
            }

            targetWin.healthReminderType = healthType;
            targetWin.popupOwner = popupType;

            this._deliverPopupPayload(targetWin, {
                message,
                closeDelay: autoDismissMs,
                healthType,
                isBlocking,
                isAutoclose,
                scale: 1,
            }, { focus: true });
        }

        if (targetWin._autoDismissTimer) {
            clearTimeout(targetWin._autoDismissTimer);
            targetWin._autoDismissTimer = null;
        }
        if (autoDismissMs > 0) {
            const winToClose = targetWin;
            targetWin._autoDismissTimer = setTimeout(() => {
                winToClose._autoDismissTimer = null;
                try {
                    if (winToClose && !winToClose.isDestroyed()) {
                        winToClose.close();
                    }
                } catch (err) {}
            }, autoDismissMs);
        }
    }

    showReminderRound(message, duration, count, size = 'medium') {
        const activeRepeatingCount = [...this.popupWindows].filter(win => win.isRepeatingReminder && !win.isDestroyed()).length;
        const expectedTotal = activeRepeatingCount + count;
        const closeLabel = expectedTotal > 1 && this.closeAllRepeatingReminders ? 'Close all' : 'Close now';
        for (let index = 0; index < count; index++) {
            this.createPopupWindow(message, duration, null, true, null, 'Repeating Reminder', index, count, size, {
                closeLabel,
                skipLabelBroadcast: true,
            });
        }
        this.updateReminderLabels();
    }

    updateReminderLabels() {
        const reminders = [...this.popupWindows].filter(win => win.isRepeatingReminder && !win.isDestroyed());
        const payload = { count: reminders.length, closeAll: this.closeAllRepeatingReminders };
        for (const win of reminders) win.webContents.send('reminder-count', payload);
    }

    closeRepeatingReminders() {
        for (const timer of this.pendingReminderPopups) clearTimeout(timer);
        this.pendingReminderPopups.clear();
        const reminders = [...this.popupWindows].filter(win => win.isRepeatingReminder && !win.isDestroyed());
        for (const win of reminders) {
            this._releaseRepeatingWindow(win, true, { skipLabelUpdate: true });
        }
        this.updateReminderLabels();
    }

    closeAllPopups(owner) {
        if (!owner || owner === 'repeating') this.closeRepeatingReminders();
        for (const win of [...this.popupWindows]) {
            if (!win.isDestroyed() && (!owner || win.popupOwner === owner)) win.close();
        }
        if (!owner) this.destroyPopupPool();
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
            ...this.popupWindows,
            ...this.popupPool,
            ...this.previewWindows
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
