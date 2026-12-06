import { store } from './storage.js';
import {
    customNotifs, customAmbientData, setCustomNotifs, setCustomAmbientData, setCustomSoundPacks
} from './audio/audio-definitions.js';
import { playChime, toggleAmbientNoise, setChimeVolume, setAmbientVolume } from './audio/audio-engine.js';
import { importAudioFile, removeAudioFile, savePack, deletePack } from './audio/audio-storage.js';
import { updateSoundSelectors, updateCustomPackUI, updateCustomNotifsUI, updateCustomAmbientUI } from './audio/audio-ui.js';

const byId = id => document.getElementById(id);
const triggers = ['alert-session-start', 'alert-break-start', 'alert-session-complete'];

function savePreferences() {
    store.set('soundPreferences', {
        pack: byId('sound-pack-selector').value,
        chime: byId('notification-sound-selector').value,
        ambient: byId('ambient-noise-selector').value,
        chimeVolume: Number(byId('chime-volume').value),
        ambientVolume: Number(byId('ambient-volume').value),
        triggers: Object.fromEntries(triggers.map(id => [id, byId(id).checked]))
    });
}

export async function initAudio() {
    const [notifs, ambient, packs, saved] = await Promise.all([
        store.get('customNotifsData', []), store.get('customAmbientData', null),
        store.get('customSoundPacks', {}), store.get('soundPreferences', {})
    ]);
    if (Array.isArray(notifs)) {
        setCustomNotifs(notifs.filter(item => typeof item === 'string' || typeof item?.src === 'string').map((item, index) => {
            const src = typeof item === 'string' ? item : item.src;
            const name = item.name || (src.startsWith('file://') && src.split('/').pop()) || `Custom Notification ${index + 1}`;
            return { name: name.replace(/^\d+-/, ''), src };
        }));
    }
    setCustomAmbientData(ambient);
    setCustomSoundPacks(packs || {});
    const preferences = saved || {};
    updateSoundSelectors(preferences);
    updateCustomNotifsUI(savePreferences);
    updateCustomAmbientUI();
    updateCustomPackUI();

    for (const [id, volume] of [['chime-volume', preferences.chimeVolume], ['ambient-volume', preferences.ambientVolume]]) {
        if (Number.isFinite(volume) && volume >= 0 && volume <= 1) byId(id).value = volume;
    }
    for (const id of triggers) {
        if (typeof preferences.triggers?.[id] === 'boolean') byId(id).checked = preferences.triggers[id];
        byId(id).addEventListener('change', savePreferences);
    }
    toggleAmbientNoise();
    byId('test-chime-btn').addEventListener('click', () => playChime('test'));
    byId('sound-pack-selector').addEventListener('change', () => {
        updateSoundSelectors();
        toggleAmbientNoise();
        savePreferences();
    });
    byId('notification-sound-selector').addEventListener('change', savePreferences);
    byId('ambient-noise-selector').addEventListener('change', () => {
        toggleAmbientNoise();
        savePreferences();
    });
    for (const [id, setVolume] of [['chime-volume', setChimeVolume], ['ambient-volume', setAmbientVolume]]) {
        byId(id).addEventListener('input', event => {
            setVolume(Number(event.target.value));
            savePreferences();
        });
    }
    setupIndividualUploads();
}

function setupIndividualUploads() {
    async function upload(file, isChime) {
        const src = await importAudioFile(file);
        const previous = customAmbientData;
        try {
            if (isChime) {
                const notifications = [...customNotifs, { name: file.name, src }];
                await store.setConfirmed('customNotifsData', notifications);
                setCustomNotifs(notifications);
                updateCustomNotifsUI(savePreferences);
                updateSoundSelectors({ chime: 'custom-notif-' + (notifications.length - 1) });
            } else {
                await store.setConfirmed('customAmbientData', src);
                setCustomAmbientData(src);
                updateCustomAmbientUI();
                updateSoundSelectors({ ambient: 'custom-ambient' });
                toggleAmbientNoise();
            }
        } catch (error) {
            await removeAudioFile(src);
            throw error;
        }
        savePreferences();
        if (!isChime) await removeAudioFile(previous);
    }

    for (const kind of ['chime', 'ambient']) {
        const input = byId(kind + '-file-input');
        const button = byId('upload-' + kind + '-btn');
        button.addEventListener('click', () => input.click());
        input.addEventListener('change', async () => {
            const file = input.files[0];
            if (!file) return;
            button.disabled = true;
            try { await upload(file, kind === 'chime'); }
            catch (error) { alert(error.message); }
            finally {
                input.value = '';
                button.disabled = false;
            }
        });
    }
    byId('delete-custom-ambient-btn').addEventListener('click', async () => {
        const previous = customAmbientData;
        store.delete('customAmbientData');
        setCustomAmbientData(null);
        updateCustomAmbientUI();
        const wasActive = byId('ambient-noise-selector').value === 'custom-ambient';
        updateSoundSelectors();
        if (wasActive) toggleAmbientNoise();
        savePreferences();
        await removeAudioFile(previous);
    });
}

export async function saveCustomSoundPack(name, notifications, backgrounds) {
    await savePack(name, notifications, backgrounds);
    updateCustomPackUI();
    updateSoundSelectors({ pack: name, chime: '', ambient: 'none' });
    toggleAmbientNoise();
    savePreferences();
}

export async function deleteCustomSoundPack(name) {
    const removed = await deletePack(name);
    const wasActive = byId('sound-pack-selector').value === name;
    updateCustomPackUI();
    updateSoundSelectors();
    if (wasActive) {
        toggleAmbientNoise();
        savePreferences();
    }
    await Promise.all([...removed.notifs, ...removed.ambient].map(track => removeAudioFile(track.src)));
}

export { playChime, toggleAmbientNoise };
