import { playChime } from '../utils/audio.js';
import { ipcRenderer } from '../utils/ipc.js';

const byId = id => document.getElementById(id);
import { refresh } from './repeating.js';

export function initReminderPreview() {
    const button = byId('preview-round');
    button.addEventListener('click', () => {
        refresh();
        if (button.disabled) return;
        if (byId('preview-sound').checked) playChime();
        ipcRenderer.send('preview-reminder', {
            count: Number(document.querySelector('[name=rr-popups]:checked').value),
            placement: byId('preview-position').value,
            message: byId('reminder-message').value || 'Time for a reminder.'
        });
    });
    ipcRenderer.on('reminder-preview-dismissed', () => button.focus());
    window.addEventListener('pagehide', () => ipcRenderer.send('dismiss-reminder-preview'));
    refresh();
    return refresh;
}
