export const soundPacks = {
    classic: {
        label: 'Classic (Default)',
        notifs: [
            { id: 'classic-notif-1', label: 'Rising chime' },
            { id: 'classic-notif-2', label: 'Soft beep' },
            { id: 'classic-notif-3', label: 'Rising buzz' },
            { id: 'nature-notif-1', label: 'Chime (Legacy)' }
        ],
        ambient: [
            { id: 'classic-bg-1', label: 'Low rumble' },
            { id: 'classic-bg-2', label: 'Brown noise' },
            { id: 'classic-bg-3', label: 'Filtered noise' }
        ]
    },
    nature: {
        label: 'Nature (Zen)',
        notifs: [
            { id: 'nature-notif-1', label: 'Water splash' },
            { id: 'nature-notif-2', label: 'Lightning' },
            { id: 'nature-notif-3', label: 'Owl hoot' }
        ],
        ambient: [
            { id: 'nature-bg-1', label: 'Forest birds' },
            { id: 'nature-bg-2', label: 'Deep sea' },
            { id: 'nature-bg-3', label: 'Rain' }
        ]
    },
    mechanical: {
        label: 'Mechanical',
        notifs: [
            { id: 'mech-notif-1', label: 'Laser charge' },
            { id: 'mech-notif-2', label: 'Robot movement' },
            { id: 'mech-notif-3', label: 'Robot clicks' }
        ],
        ambient: [
            { id: 'mech-bg-1', label: 'Slow hum' },
            { id: 'mech-bg-2', label: 'Machine pulse' },
            { id: 'mech-bg-3', label: 'Sweeping hum' }
        ]
    }
};

export let customSoundPacks = {};
export let customNotifs = [];
export let customAmbientData = null;

export function setCustomSoundPacks(val) { customSoundPacks = val; }
export function setCustomNotifs(val) { customNotifs = val; }
export function setCustomAmbientData(val) { customAmbientData = val; }
