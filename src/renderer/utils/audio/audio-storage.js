import { store } from '../storage.js';
import { customSoundPacks, setCustomSoundPacks, soundPacks } from './audio-definitions.js';

export async function importAudioFile(file) {
    const name = file.name.replace(/[^a-zA-Z0-9.-]/g, '_');
    const src = await window.electronAPI.invoke('save-audio-file', `${crypto.randomUUID()}-${name}`, await file.arrayBuffer());
    if (!src) throw new Error(`Could not import "${file.name}". Choose a supported audio file under 15 MB.`);
    return src;
}

export async function removeAudioFile(src) {
    if (src?.startsWith('file://')) await window.electronAPI.invoke('delete-audio-file', src);
}

export async function savePack(name, notifications, backgrounds) {
    if (!name) throw new Error('Enter a name for your sound pack.');
    if (Object.hasOwn(soundPacks, name) || Object.hasOwn(customSoundPacks, name)) {
        throw new Error(`A sound pack named "${name}" already exists. Choose a different name.`);
    }
    if (!notifications.length && !backgrounds.length) throw new Error('Add at least one sound to your pack.');

    const imported = [];
    async function importTracks(files, kind) {
        const tracks = [];
        for (const file of files) {
            const src = await importAudioFile(file);
            imported.push(src);
            tracks.push({ id: `${kind}-${tracks.length}`, label: file.name, src });
        }
        return tracks;
    }
    try {
        const pack = {
            label: name,
            notifs: await importTracks(notifications, 'notif'),
            ambient: await importTracks(backgrounds, 'ambient')
        };
        const packs = { ...customSoundPacks, [name]: pack };
        await store.setConfirmed('customSoundPacks', packs);
        setCustomSoundPacks(packs);
    } catch (error) {
        await Promise.all(imported.map(removeAudioFile));
        throw error;
    }
}

export async function deletePack(name) {
    const pack = customSoundPacks[name];
    const packs = { ...customSoundPacks };
    delete packs[name];
    await store.setConfirmed('customSoundPacks', packs);
    setCustomSoundPacks(packs);
    return pack;
}
