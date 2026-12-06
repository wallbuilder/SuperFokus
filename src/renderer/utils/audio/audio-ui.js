import { store } from '../storage.js';
import { customSoundPacks, soundPacks, customNotifs, customAmbientData } from './audio-definitions.js';
import { removeAudioFile } from './audio-storage.js';

function selectAvailable(select, value) {
    if (Array.from(select.options).some(option => option.value === value)) select.value = value;
}

export function updateSoundSelectors({
    pack = document.getElementById('sound-pack-selector').value,
    chime = document.getElementById('notification-sound-selector').value,
    ambient = document.getElementById('ambient-noise-selector').value
} = {}) {
    const selector = document.getElementById('sound-pack-selector');
    const notifications = document.getElementById('notification-sound-selector');
    const backgrounds = document.getElementById('ambient-noise-selector');
    const packs = { ...soundPacks, ...customSoundPacks };
    selector.replaceChildren(...Object.entries(packs).map(([id, entry]) => new Option(entry.label || id, id)));
    selectAvailable(selector, pack);

    const selected = packs[selector.value];
    function trackOption(track) {
        const option = new Option(track.label, track.id);
        if (track.src) {
            option.value = 'pack:' + selector.value + ':' + track.id;
            option.dataset.src = track.src;
        }
        return option;
    }
    notifications.replaceChildren(...selected.notifs.map(trackOption));
    customNotifs.forEach((item, index) => {
        const option = new Option(item.name || `Custom notification ${index + 1}`, 'custom-notif-' + index);
        option.dataset.src = item.src;
        notifications.add(option);
    });
    if (!notifications.length) notifications.add(new Option('None', ''));
    selectAvailable(notifications, chime);
    document.getElementById('test-chime-btn').disabled = !notifications.value;

    backgrounds.replaceChildren(new Option('None', 'none'), ...selected.ambient.map(trackOption));
    if (customAmbientData) {
        const option = new Option('Uploaded background sound', 'custom-ambient');
        option.dataset.src = customAmbientData;
        backgrounds.add(option);
    }
    selectAvailable(backgrounds, ambient);
}

export function updateCustomPackUI() {
    const selector = document.getElementById('custom-packs-selector');
    const previous = selector.value;
    const packs = Object.entries(customSoundPacks);
    selector.replaceChildren(new Option(packs.length ? 'Select a pack' : 'No custom packs', ''),
        ...packs.map(([id, pack]) => new Option(pack.label || id, id)));
    selectAvailable(selector, previous);
    selector.disabled = !packs.length;
    document.getElementById('delete-custom-pack-btn').disabled = !selector.value;
}

export function updateCustomNotifsUI(savePreferences) {
    const container = document.getElementById('custom-notifs-container');
    if (!container) return;
    
    container.innerHTML = '';
    customNotifs.forEach((n, idx) => {
        const div = document.createElement('div');
        div.style.display = 'flex';
        div.style.gap = '10px';
        div.style.alignItems = 'center';
        div.style.padding = '5px 10px';
        div.style.border = '1px solid var(--border-color)';
        div.style.borderRadius = '4px';

        const label = document.createElement('span');
        label.style.flex = '1';
        label.style.fontSize = '0.9rem';
        const name = (n && typeof n === 'object') ? (n.name || `Custom Notification ${idx + 1}`) : `Custom Notification ${idx + 1}`;
        label.textContent = name;

        const delBtn = document.createElement('button');
        delBtn.className = 'action-btn';
        delBtn.style.margin = '0';
        delBtn.style.padding = '5px 10px';
        delBtn.style.background = '#e74c3c';
        delBtn.style.width = 'auto';
        delBtn.innerText = 'Delete';
        delBtn.setAttribute('aria-label', 'Delete ' + name);
        delBtn.onclick = async () => {
            const item = customNotifs[idx];
            const soundSrc = (item && typeof item === 'object') ? item.src : item;
            const selector = document.getElementById('notification-sound-selector');
            let chime = selector.value;
            if (chime.startsWith('custom-notif-')) {
                const selected = Number(chime.slice('custom-notif-'.length));
                if (selected === idx) chime = '';
                if (selected > idx) chime = 'custom-notif-' + (selected - 1);
            }
            customNotifs.splice(idx, 1);
            store.set('customNotifsData', customNotifs);
            updateCustomNotifsUI(savePreferences);
            updateSoundSelectors({ chime });
            savePreferences();
            await removeAudioFile(soundSrc);
        };

        div.appendChild(label);
        div.appendChild(delBtn);
        container.appendChild(div);
    });

    const uploadBtn = document.getElementById('upload-chime-btn');
    if (uploadBtn) {
        if (customNotifs.length >= 10) {
            uploadBtn.style.display = 'none';
        } else {
            uploadBtn.style.display = 'block';
        }
    }
}

export function updateCustomAmbientUI() {
    const container = document.getElementById('custom-ambient-container');
    if (!container) return;

    document.getElementById('upload-ambient-btn').textContent = customAmbientData
        ? 'Replace your background file' : 'Choose a background file';
    if (customAmbientData) {
        container.style.display = 'flex';
    } else {
        container.style.display = 'none';
    }
}
