import { store } from '../utils/storage.js';
import { customAlert } from './modals.js';
import { ipcRenderer } from '../utils/ipc.js';

export async function setupIntegrationUI() {
    const startToggle = document.getElementById('notif-start-toggle');
    const startSettings = document.getElementById('notif-start-settings');
    const startTitle = document.getElementById('notif-start-title');
    const startBody = document.getElementById('notif-start-body');

    const endToggle = document.getElementById('notif-end-toggle');
    const endSettings = document.getElementById('notif-end-settings');
    const endTitle = document.getElementById('notif-end-title');
    const endBody = document.getElementById('notif-end-body');

    const pausedToggle = document.getElementById('notif-paused-toggle');
    const pausedSettings = document.getElementById('notif-paused-settings');
    const pausedThreshold = document.getElementById('notif-paused-threshold');
    const pausedSoundMode = document.getElementById('notif-paused-sound-mode');
    const pausedRepeat = document.getElementById('notif-paused-repeat');

    const hotkeysToggle = document.getElementById('hotkeys-enabled-toggle');
    const hotkeysSettings = document.getElementById('hotkeys-settings');
    const hotkeyPauseResume = document.getElementById('hotkey-pause-resume');
    const hotkeyToggleBlocker = document.getElementById('hotkey-toggle-blocker');

    const autoPauseToggle = document.getElementById('auto-pause-toggle');
    const autoPauseSettings = document.getElementById('auto-pause-settings');
    const autoPauseMinutes = document.getElementById('auto-pause-minutes');

    const saveBtn = document.getElementById('save-integration-settings-btn');

    // Load initial state
    const startEnabled = await store.get('notif-start-enabled', false);
    startToggle.checked = startEnabled;
    startSettings.style.display = startEnabled ? 'block' : 'none';
    startTitle.value = await store.get('notif-start-title', 'Round Started');
    startBody.value = await store.get('notif-start-body', 'Time to focus!');

    const endEnabled = await store.get('notif-end-enabled', false);
    endToggle.checked = endEnabled;
    endSettings.style.display = endEnabled ? 'block' : 'none';
    endTitle.value = await store.get('notif-end-title', 'Round Ended');
    endBody.value = await store.get('notif-end-body', 'Great job! Take a break.');

    if (pausedToggle) {
        const pausedEnabled = await store.get('notif-paused-enabled', true) !== false;
        pausedToggle.checked = pausedEnabled;
        if (pausedSettings) pausedSettings.style.display = pausedEnabled ? 'block' : 'none';
        if (pausedThreshold) pausedThreshold.value = String(await store.get('notif-paused-threshold-min', 10));
        if (pausedSoundMode) pausedSoundMode.value = await store.get('notif-paused-sound-mode', 'app');
        if (pausedRepeat) pausedRepeat.value = await store.get('notif-paused-repeat', 'once');

        pausedToggle.addEventListener('change', (e) => {
            if (pausedSettings) pausedSettings.style.display = e.target.checked ? 'block' : 'none';
        });
    }

    if (hotkeysToggle) {
        const hotkeysEnabled = await store.get('hotkeys-enabled', true) !== false;
        hotkeysToggle.checked = hotkeysEnabled;
        if (hotkeysSettings) hotkeysSettings.style.display = hotkeysEnabled ? 'block' : 'none';
        if (hotkeyPauseResume) hotkeyPauseResume.value = await store.get('hotkey-pause-resume', 'CommandOrControl+Shift+P');
        if (hotkeyToggleBlocker) hotkeyToggleBlocker.value = await store.get('hotkey-toggle-blocker', 'CommandOrControl+Shift+B');

        hotkeysToggle.addEventListener('change', (e) => {
            if (hotkeysSettings) hotkeysSettings.style.display = e.target.checked ? 'block' : 'none';
        });
    }

    if (autoPauseToggle) {
        const autoPauseEnabled = Boolean(await store.get('auto-pause-enabled', false));
        autoPauseToggle.checked = autoPauseEnabled;
        if (autoPauseSettings) autoPauseSettings.style.display = autoPauseEnabled ? 'block' : 'none';
        if (autoPauseMinutes) autoPauseMinutes.value = String(await store.get('auto-pause-idle-min', 5));

        autoPauseToggle.addEventListener('change', (e) => {
            const checked = e.target.checked;
            if (autoPauseSettings) autoPauseSettings.style.display = checked ? 'block' : 'none';
            store.set('auto-pause-enabled', checked);
        });

        if (autoPauseMinutes) {
            autoPauseMinutes.addEventListener('change', (e) => {
                store.set('auto-pause-idle-min', Number(e.target.value) || 5);
            });
        }
    }

    // Load and bind hide-timer setting
    const hideTimerToggle = document.getElementById('hide-timer-toggle');
    const hideTimerEnabled = await store.get('hide-timer-all-modes', false);
    if (hideTimerToggle) {
        hideTimerToggle.checked = hideTimerEnabled;
        if (hideTimerEnabled) {
            document.body.classList.add('hide-timer-active');
        }
        hideTimerToggle.addEventListener('change', async (e) => {
            const isChecked = e.target.checked;
            await store.set('hide-timer-all-modes', isChecked);
            if (isChecked) {
                document.body.classList.add('hide-timer-active');
                if (ipcRenderer) {
                    ipcRenderer.send('close-timer-window');
                }
            } else {
                document.body.classList.remove('hide-timer-active');
            }
        });
    }

    // Bind Failsafe button
    const clearBlockerModalBtn = document.getElementById('clear-blocker-modal-btn');
    if (clearBlockerModalBtn) {
        clearBlockerModalBtn.addEventListener('click', () => {
            if (confirm('Are you sure you want to clear all SuperFokus block entries from your system?')) {
                if (ipcRenderer) {
                    ipcRenderer.send('clear-all-blocks');
                }
            }
        });
    }

    // Toggle event listeners
    startToggle.addEventListener('change', async (e) => {
        startSettings.style.display = e.target.checked ? 'block' : 'none';
        if (e.target.checked && Notification.permission !== "granted") {
            const perm = await Notification.requestPermission();
            if (perm !== "granted") {
                startToggle.checked = false;
                startSettings.style.display = 'none';
                customAlert("Notification permission denied. Please allow notifications in your OS/browser settings.");
            }
        }
    });

    endToggle.addEventListener('change', async (e) => {
        endSettings.style.display = e.target.checked ? 'block' : 'none';
        if (e.target.checked && Notification.permission !== "granted") {
            const perm = await Notification.requestPermission();
            if (perm !== "granted") {
                endToggle.checked = false;
                endSettings.style.display = 'none';
                customAlert("Notification permission denied. Please allow notifications in your OS/browser settings.");
            }
        }
    });

    // Create Test Notification Button dynamically next to Save button
    const testNotifBtn = document.createElement('button');
    testNotifBtn.className = 'action-btn';
    testNotifBtn.innerText = 'Test Notification';
    testNotifBtn.style.marginRight = '10px';
    testNotifBtn.style.backgroundColor = 'var(--input-bg)';
    testNotifBtn.style.color = 'var(--text-color)';
    testNotifBtn.style.border = '1px solid var(--border-color)';
    
    testNotifBtn.addEventListener('click', async () => {
        if ('Notification' in window && Notification.permission !== "granted") {
            await Notification.requestPermission();
        }
        
        if (Notification.permission === 'denied') {
            customAlert('macOS is blocking notifications! Please open System Settings -> Notifications, and enable them for the Terminal/Code Editor you are using to run this app.');
        } else {
            if (ipcRenderer) {
                ipcRenderer.send('show-os-notification', { 
                    title: 'SuperFokus Test', 
                    body: 'Notifications are working properly!' 
                });
            } else if ('Notification' in window && Notification.permission === 'granted') {
                new Notification('SuperFokus Test', { body: 'Notifications are working properly!', silent: false });
            }
        }
    });

    if (saveBtn && saveBtn.parentNode) {
        saveBtn.parentNode.insertBefore(testNotifBtn, saveBtn);
    }

    // Save functionality
    saveBtn.addEventListener('click', async () => {
        const updates = {
            'notif-start-enabled': startToggle.checked,
            'notif-start-title': startTitle.value.trim() || 'Round Started',
            'notif-start-body': startBody.value.trim() || 'Time to focus!',
            'notif-end-enabled': endToggle.checked,
            'notif-end-title': endTitle.value.trim() || 'Round Ended',
            'notif-end-body': endBody.value.trim() || 'Great job! Take a break.'
        };
        if (pausedToggle) {
            updates['notif-paused-enabled'] = pausedToggle.checked;
            if (pausedThreshold) updates['notif-paused-threshold-min'] = Number(pausedThreshold.value) || 10;
            if (pausedSoundMode) updates['notif-paused-sound-mode'] = pausedSoundMode.value || 'app';
            if (pausedRepeat) updates['notif-paused-repeat'] = pausedRepeat.value || 'once';
        }
        if (hotkeysToggle) {
            updates['hotkeys-enabled'] = hotkeysToggle.checked;
            if (hotkeyPauseResume) updates['hotkey-pause-resume'] = hotkeyPauseResume.value || 'CommandOrControl+Shift+P';
            if (hotkeyToggleBlocker) updates['hotkey-toggle-blocker'] = hotkeyToggleBlocker.value || 'CommandOrControl+Shift+B';
        }
        store.setMultiple(updates);

        const originalText = saveBtn.innerText;
        const originalBackground = saveBtn.style.backgroundColor || '';
        const originalTransition = saveBtn.style.transition || '';

        saveBtn.style.transition = 'background-color 0.2s ease';
        saveBtn.innerText = 'Setting Saved';
        saveBtn.style.backgroundColor = '#e74c3c'; // SuperFokus red
        
        setTimeout(() => { 
            saveBtn.innerText = originalText; 
            saveBtn.style.backgroundColor = originalBackground;
            setTimeout(() => { saveBtn.style.transition = originalTransition; }, 200);
        }, 5000);
    });
}
