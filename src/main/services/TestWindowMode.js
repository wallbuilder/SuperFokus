function isEnabled() {
    return process.argv.includes('--no-single-instance')
        && process.env.SUPERFOKUS_FOREGROUND_TESTS !== '1';
}

function isOpacitySupported() {
    return process.platform === 'win32' || process.platform === 'darwin';
}

function sanitizeWindowOptions(options = {}) {
    if (!isEnabled()) return options;

    const sanitized = { ...options };
    // Avoid Win32 owner-window activation when closing child/preview windows.
    delete sanitized.parent;

    sanitized.show = false;
    sanitized.alwaysOnTop = false;
    sanitized.fullscreen = false;
    sanitized.simpleFullscreen = false;
    sanitized.kiosk = false;
    sanitized.skipTaskbar = true;
    sanitized.paintWhenInitiallyHidden = true;

    if (isOpacitySupported()) {
        sanitized.focusable = false;
        sanitized.opacity = 0;
    }

    return sanitized;
}

function configureWindow(win, { initiallyVisible = false } = {}) {
    if (!isEnabled() || !win || win.isDestroyed()) return win;

    const { screen } = require('electron');
    const origShowInactive = win.showInactive.bind(win);
    const origRestore = win.restore.bind(win);

    const showInBackground = () => {
        if (win.isDestroyed()) return;
        try { win.setAlwaysOnTop(false); } catch (e) {}
        if (isOpacitySupported()) {
            try { win.setOpacity(0); } catch (e) {}
        }
        try { win.setIgnoreMouseEvents(true); } catch (e) {}
        origShowInactive();
    };

    try { win.setIgnoreMouseEvents(true); } catch (e) {}
    if (isOpacitySupported()) {
        try { win.setOpacity(0); } catch (e) {}
    }

    win.show = showInBackground;
    win.showInactive = showInBackground;
    win.focus = () => {};
    win.moveTop = () => {};
    win.setAlwaysOnTop = () => {};
    win.setFullScreen = () => {};
    win.setSimpleFullScreen = () => {};
    win.setKiosk = () => {};
    win.maximize = () => {
        if (win.isDestroyed()) return;
        try {
            const area = screen.getPrimaryDisplay().workArea;
            win.setBounds({ x: area.x, y: area.y, width: area.width, height: area.height });
        } catch (e) {}
    };
    win.restore = () => {
        if (win.isDestroyed()) return;
        if (win.isMinimized()) origRestore();
        showInBackground();
    };

    if (initiallyVisible) {
        showInBackground();
    }

    return win;
}

module.exports = {
    isEnabled,
    sanitizeWindowOptions,
    configureWindow,
};
