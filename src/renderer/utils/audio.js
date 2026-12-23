import { store } from './storage.js';
import {
    soundPacks,
    customSoundPacks,
    customNotifs,
    customAmbientData,
    setCustomSoundPacks,
    setCustomNotifs,
    setCustomAmbientData
} from './audio/audio-definitions.js';
import {
    playChime,
    toggleAmbientNoise,
    setChimeVolume,
    setAmbientVolume
} from './audio/audio-engine.js';
import {
    loadFileAsDataURL,
    saveCustomSoundPack as savePackLogic,
    deleteCustomSoundPack as deletePackLogic
} from './audio/audio-storage.js';
import {
    updateSoundSelectors,
    updateCustomNotifsUI,
    updateCustomAmbientUI,
    updateCustomPackUI
} from './audio/audio-ui.js';

/**
 * Facade for Audio Utilities
 */

function persistSelectedSoundControls() {
    const packSelector = document.getElementById('sound-pack-selector');
    const notifSelector = document.getElementById('notification-sound-selector');
    const ambientSelector = document.getElementById('ambient-noise-selector');
    if (packSelector) store.set('selectedSoundPack', packSelector.value);
    if (notifSelector) store.set('selectedNotificationSound', notifSelector.value);
    if (ambientSelector) store.set('selectedAmbientNoise', ambientSelector.value);
}

export async function initAudio() {
    const [
        savedCustomNotifs,
        savedCustomAmbient,
        savedCustomSoundPacks,
        savedPack,
        savedNotif,
        savedAmbient,
        savedChimeVol,
        savedAmbientVol,
        savedAlertStart,
        savedAlertBreak,
        savedAlertComplete
    ] = await Promise.all([
        store.get('customNotifsData', []),
        store.get('customAmbientData', null),
        store.get('customSoundPacks', {}),
        store.get('selectedSoundPack', 'classic'),
        store.get('selectedNotificationSound', ''),
        store.get('selectedAmbientNoise', 'none'),
        store.get('chimeVolume', 1),
        store.get('ambientVolume', 0.5),
        store.get('alertSessionStart', true),
        store.get('alertBreakStart', true),
        store.get('alertSessionComplete', true)
    ]);

    if (Array.isArray(savedCustomNotifs)) {
        const normalized = savedCustomNotifs.map((n, idx) => {
            if (typeof n === 'string') {
                let name = `Custom Notification ${idx + 1}`;
                if (n.startsWith('file://')) {
                    name = n.substring(n.lastIndexOf('/') + 1);
                    const match = name.match(/^\d+-(.+)$/);
                    if (match) {
                        name = match[1];
                    }
                }
                return { name, src: n };
            }
            if (n && typeof n === 'object' && n.name) {
                const match = n.name.match(/^\d+-(.+)$/);
                if (match) {
                    n.name = match[1];
                }
            }
            return n;
        });
        setCustomNotifs(normalized);
    }

    if (savedCustomAmbient && typeof savedCustomAmbient === 'string') {
        setCustomAmbientData(savedCustomAmbient);
    }

    if (savedCustomSoundPacks && typeof savedCustomSoundPacks === 'object') {
        setCustomSoundPacks(savedCustomSoundPacks);
        Object.assign(soundPacks, savedCustomSoundPacks);
    }

    // Populate custom lists & pack options before restoring saved selections
    updateCustomNotifsUI();
    updateCustomAmbientUI();
    updateCustomPackUI();
    updateSoundSelectors();

    const packSelector = document.getElementById('sound-pack-selector');
    if (packSelector && typeof savedPack === 'string' && soundPacks[savedPack]) {
        packSelector.value = savedPack;
        updateSoundSelectors();
    }

    const notifSelector = document.getElementById('notification-sound-selector');
    if (notifSelector && typeof savedNotif === 'string' &&
        Array.from(notifSelector.options).some(o => o.value === savedNotif)) {
        notifSelector.value = savedNotif;
    }

    const ambientSelector = document.getElementById('ambient-noise-selector');
    if (ambientSelector && typeof savedAmbient === 'string' &&
        Array.from(ambientSelector.options).some(o => o.value === savedAmbient)) {
        ambientSelector.value = savedAmbient;
    }

    const chimeVol = Number.isFinite(Number(savedChimeVol)) ? Math.min(1, Math.max(0, Number(savedChimeVol))) : 1;
    const chimeVolumeInput = document.getElementById('chime-volume');
    if (chimeVolumeInput) chimeVolumeInput.value = String(chimeVol);
    setChimeVolume(chimeVol);

    const ambientVol = Number.isFinite(Number(savedAmbientVol)) ? Math.min(1, Math.max(0, Number(savedAmbientVol))) : 0.5;
    const ambientVolumeInput = document.getElementById('ambient-volume');
    if (ambientVolumeInput) ambientVolumeInput.value = String(ambientVol);
    setAmbientVolume(ambientVol);

    const alertStartEl = document.getElementById('alert-session-start');
    if (alertStartEl) alertStartEl.checked = Boolean(savedAlertStart);
    const alertBreakEl = document.getElementById('alert-break-start');
    if (alertBreakEl) alertBreakEl.checked = Boolean(savedAlertBreak);
    const alertCompleteEl = document.getElementById('alert-session-complete');
    if (alertCompleteEl) alertCompleteEl.checked = Boolean(savedAlertComplete);

    if (ambientSelector && ambientSelector.value !== 'none') {
        toggleAmbientNoise();
    }

    setupEventListeners();
}

function setupEventListeners() {
    const testChimeBtn = document.getElementById('test-chime-btn');
    if (testChimeBtn) {
        testChimeBtn.addEventListener('click', () => playChime('test'));
    }

    const chimeVolumeInput = document.getElementById('chime-volume');
    if (chimeVolumeInput) {
        chimeVolumeInput.addEventListener('input', (e) => {
            const val = parseFloat(e.target.value);
            if (Number.isFinite(val)) {
                setChimeVolume(val);
                store.set('chimeVolume', val);
            }
        });
    }

    const soundPackSelector = document.getElementById('sound-pack-selector');
    if (soundPackSelector) {
        soundPackSelector.addEventListener('change', () => {
            updateSoundSelectors();
            persistSelectedSoundControls();
            toggleAmbientNoise();
        });
    }

    const notifSelector = document.getElementById('notification-sound-selector');
    if (notifSelector) {
        notifSelector.addEventListener('change', () => {
            store.set('selectedNotificationSound', notifSelector.value);
        });
    }

    const ambientNoiseSelector = document.getElementById('ambient-noise-selector');
    if (ambientNoiseSelector) {
        ambientNoiseSelector.addEventListener('change', () => {
            store.set('selectedAmbientNoise', ambientNoiseSelector.value);
            toggleAmbientNoise();
        });
    }

    const ambientVolumeInput = document.getElementById('ambient-volume');
    if (ambientVolumeInput) {
        ambientVolumeInput.addEventListener('input', (e) => {
            const val = parseFloat(e.target.value);
            if (Number.isFinite(val)) {
                setAmbientVolume(val);
                store.set('ambientVolume', val);
            }
        });
    }

    for (const [id, key] of [
        ['alert-session-start', 'alertSessionStart'],
        ['alert-break-start', 'alertBreakStart'],
        ['alert-session-complete', 'alertSessionComplete']
    ]) {
        const checkbox = document.getElementById(id);
        if (checkbox) {
            checkbox.addEventListener('change', () => {
                store.set(key, checkbox.checked);
            });
        }
    }

    const chimeFileInput = document.getElementById('chime-file-input');
    const uploadChimeBtn = document.getElementById('upload-chime-btn');

    if (uploadChimeBtn && chimeFileInput) {
        uploadChimeBtn.addEventListener('click', () => {
            if (customNotifs.length < 10) {
                chimeFileInput.click();
            }
        });

        chimeFileInput.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                try {
                    const dataUrl = await loadFileAsDataURL(file);
                    if (dataUrl) {
                        customNotifs.push({ name: file.name, src: dataUrl });
                        store.set('customNotifsData', customNotifs);
                        updateCustomNotifsUI();
                        updateSoundSelectors();

                        const selector = document.getElementById('notification-sound-selector');
                        if (selector) {
                            selector.value = `custom-notif-${customNotifs.length - 1}`;
                            store.set('selectedNotificationSound', selector.value);
                        }
                    }
                } catch (err) {
                    console.error('Error uploading custom notification sound:', err);
                }
            }
            e.target.value = '';
        });
    }

    const ambientFileInput = document.getElementById('ambient-file-input');
    const uploadAmbientBtn = document.getElementById('upload-ambient-btn');
    const deleteAmbientBtn = document.getElementById('delete-custom-ambient-btn');

    if (uploadAmbientBtn && ambientFileInput) {
        uploadAmbientBtn.addEventListener('click', () => {
            ambientFileInput.click();
        });

        ambientFileInput.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (file) {
                try {
                    const prevAmbient = customAmbientData;
                    const fileUrl = await loadFileAsDataURL(file);
                    if (fileUrl) {
                        if (window.electronAPI && prevAmbient && typeof prevAmbient === 'string' &&
                            prevAmbient.startsWith('file://') && prevAmbient !== fileUrl) {
                            await window.electronAPI.invoke('delete-audio-file', prevAmbient).catch(() => {});
                        }
                        setCustomAmbientData(fileUrl);
                        store.set('customAmbientData', fileUrl);
                        updateCustomAmbientUI();
                        updateSoundSelectors();

                        const ambientSelector = document.getElementById('ambient-noise-selector');
                        if (ambientSelector) {
                            ambientSelector.value = 'custom-ambient';
                            store.set('selectedAmbientNoise', 'custom-ambient');
                            toggleAmbientNoise();
                        }
                    }
                } catch (err) {
                    console.error('Error uploading custom ambient sound:', err);
                }
            }
            e.target.value = '';
        });
    }

    if (deleteAmbientBtn) {
        deleteAmbientBtn.addEventListener('click', async () => {
            const prevAmbient = customAmbientData;
            if (window.electronAPI && prevAmbient && typeof prevAmbient === 'string' && prevAmbient.startsWith('file://')) {
                await window.electronAPI.invoke('delete-audio-file', prevAmbient).catch(() => {});
            }
            setCustomAmbientData(null);
            store.delete('customAmbientData');
            updateCustomAmbientUI();
            updateSoundSelectors();
            const ambientSelector = document.getElementById('ambient-noise-selector');
            if (ambientSelector) store.set('selectedAmbientNoise', ambientSelector.value);
            toggleAmbientNoise();
        });
    }
}

export async function saveCustomSoundPack(packName, notifs, ambient) {
    await savePackLogic(packName, notifs, ambient);
    updateSoundSelectors();
    updateCustomPackUI();

    const packSelector = document.getElementById('sound-pack-selector');
    if (packSelector && soundPacks[packName]) {
        packSelector.value = packName;
        updateSoundSelectors();
        persistSelectedSoundControls();
        toggleAmbientNoise();
    }
    alert(`Custom soundpack "${packName}" saved successfully!`);
}

export async function deleteCustomSoundPack(packName) {
    const success = await deletePackLogic(packName);
    if (success) {
        updateSoundSelectors();
        updateCustomPackUI();
        persistSelectedSoundControls();
        toggleAmbientNoise();
        alert(`Custom soundpack "${packName}" deleted.`);
    }
}

export {
    playChime,
    toggleAmbientNoise,
    loadFileAsDataURL,
    updateCustomPackUI,
    updateSoundSelectors,
    updateCustomNotifsUI,
    updateCustomAmbientUI
};
