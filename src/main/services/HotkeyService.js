const { globalShortcut } = require('electron');

const DEFAULT_HOTKEYS = {
    pauseResume: 'CommandOrControl+Shift+P',
    toggleBlocker: 'CommandOrControl+Shift+B'
};

let storeGetter = null;
let handlers = {
    onPauseResume: null,
    onToggleBlocker: null
};
let registeredAccelerators = [];

function getStoreValue(key, defaultValue) {
    try {
        const s = typeof storeGetter === 'function' ? storeGetter() : null;
        return s ? s.get(key, defaultValue) : defaultValue;
    } catch {
        return defaultValue;
    }
}

function isValidAccelerator(acc) {
    return typeof acc === 'string' && acc.trim().length > 0 && acc.trim().length <= 64;
}

function unregisterAll() {
    for (const acc of registeredAccelerators) {
        try {
            globalShortcut.unregister(acc);
        } catch (err) {
            console.warn(`[HotkeyService] Failed to unregister "${acc}":`, err.message);
        }
    }
    registeredAccelerators = [];
}

function registerShortcut(accelerator, callback) {
    if (!isValidAccelerator(accelerator) || typeof callback !== 'function') return false;
    const clean = accelerator.trim();
    try {
        const success = globalShortcut.register(clean, callback);
        if (success) {
            registeredAccelerators.push(clean);
            return true;
        }
        console.warn(`[HotkeyService] Could not register global shortcut "${clean}" (already in use).`);
        return false;
    } catch (err) {
        console.warn(`[HotkeyService] Invalid shortcut "${clean}":`, err.message);
        return false;
    }
}

function reconfigure() {
    unregisterAll();
    const enabled = getStoreValue('hotkeys-enabled', true) !== false;
    if (!enabled) return { enabled: false, registered: [] };

    const pauseAcc = getStoreValue('hotkey-pause-resume', DEFAULT_HOTKEYS.pauseResume);
    const blockerAcc = getStoreValue('hotkey-toggle-blocker', DEFAULT_HOTKEYS.toggleBlocker);

    if (handlers.onPauseResume && pauseAcc !== 'none') {
        registerShortcut(pauseAcc, handlers.onPauseResume);
    }
    if (handlers.onToggleBlocker && blockerAcc !== 'none' && blockerAcc !== pauseAcc) {
        registerShortcut(blockerAcc, handlers.onToggleBlocker);
    }
    return { enabled: true, registered: [...registeredAccelerators] };
}

function init(options = {}) {
    if (typeof options.getStore === 'function') storeGetter = options.getStore;
    if (typeof options.onPauseResume === 'function') handlers.onPauseResume = options.onPauseResume;
    if (typeof options.onToggleBlocker === 'function') handlers.onToggleBlocker = options.onToggleBlocker;
    return reconfigure();
}

function cleanup() {
    unregisterAll();
}

module.exports = {
    DEFAULT_HOTKEYS,
    init,
    reconfigure,
    cleanup,
    getRegistered: () => [...registeredAccelerators]
};
