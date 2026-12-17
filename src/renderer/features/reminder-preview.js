import { playChime } from '../utils/audio.js';
import { ipcRenderer } from '../utils/ipc.js';

const byId = id => document.getElementById(id);
const quantity = (value, unit) => value + ' ' + unit + (value === 1 ? '' : 's');

export function initReminderPreview() {
    const editor = byId('config-repeating-reminders');
    const button = byId('preview-round');
    const summary = byId('reminder-summary');
    function refresh() {
        const minutes = byId('reminder-interval');
        const seconds = byId('reminder-interval-seconds');
        const rounds = byId('reminder-rounds');
        const count = Number(byId('reminder-popups-count').value);
        const infinite = byId('infinite-rounds').checked;
        let text;
        let valid = false;
        if (!minutes.validity.valid || !seconds.validity.valid || !(Number(minutes.value) + Number(seconds.value) > 0)) {
            text = 'Enter an interval greater than zero, with seconds between 0 and 59.';
        } else if (!infinite && (!rounds.validity.valid || !rounds.value)) {
            text = 'Enter at least one round or select Infinite Rounds.';
        } else {
            const interval = [[Number(minutes.value), 'minute'], [Number(seconds.value), 'second']]
                .filter(([value]) => value > 0).map(([value, unit]) => quantity(value, unit)).join(' and ');
            text = 'Every ' + interval + ', show ' + quantity(count, 'popup') + '. ' +
                (infinite ? 'Repeat until stopped.' : 'Run for ' + quantity(Number(rounds.value), 'round') + '.');
            valid = true;
        }
        summary.textContent = text;
        button.disabled = !valid;
    }
    editor.addEventListener('input', refresh);
    editor.addEventListener('change', refresh);
    byId('repeating-presets').addEventListener('change', refresh);
    button.addEventListener('click', () => {
        refresh();
        if (button.disabled) return;
        if (byId('preview-sound').checked) playChime();
        ipcRenderer.send('preview-reminder', {
            count: Number(byId('reminder-popups-count').value),
            placement: byId('preview-position').value,
            message: byId('reminder-message').value || 'Time for a reminder.'
        });
    });
    ipcRenderer.on('reminder-preview-dismissed', () => button.focus());
    window.addEventListener('pagehide', () => ipcRenderer.send('dismiss-reminder-preview'));
    refresh();
    return refresh;
}
