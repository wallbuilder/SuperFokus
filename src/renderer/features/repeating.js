import { presetActions } from '../utils/presets.js';
import { ipcRenderer } from '../utils/ipc.js';
import { playChime } from '../utils/audio.js';
import { store } from '../utils/storage.js';
import { sharedState } from '../utils/state.js';
import { showOSNotification } from '../utils/notifications.js';
import { customAlert } from '../ui/modals.js';
import { stage, endStage, endSession } from '../utils/stats.js';
import { formatTime, setStartStop, setPauseState } from '../utils/ui-helpers.js';

// --- Repeating State ---
export const repeatingState = {
    repeatingTimer: 0,
    currentRounds: 0,
    popupsCount: 1,
    isRepeatingRunning: false,
    isRepeatingPaused: false,
    currentRepeatingTotalSeconds: 0
};


const byId = id => document.getElementById(id);
const setup = byId('repeating-setup');
const minutes = byId('reminder-interval');
const seconds = byId('reminder-interval-seconds');
const count = byId('reminder-rounds');
const infinite = byId('infinite-rounds');
const message = byId('reminder-message');
const delay = byId('reminder-autoclose');
const popupChoices = [...setup.querySelectorAll('[name="rr-popups"]')];
const popupSize = byId('reminder-popup-size');
const shortcuts = setup.querySelectorAll('[data-seconds]');
const startRepeatingBtn = byId('start-repeating-btn');
const pauseRepeatingBtn = byId('pause-repeating-btn');
const view = byId('repeating-view');
const preview = byId('preview-round');
const presets = byId('repeating-presets');
const save = byId('save-repeating-preset-btn');
const saveForm = byId('save-repeating-preset-container');
const presetName = byId('repeating-preset-name-input');
const remove = byId('delete-repeating-preset-btn');
const customPrefix = 'custom-preset-';
const builtins = {
    concentration: { intervalSecs: 30, message: 'Stay focused! Keep up the concentration.' },
    'high-intensity': { intervalSecs: 20, rounds: 10, message: 'High-intensity work! Push through!' },
    'quick-work': { intervalMins: 1, message: 'Quick work sprint. Stay on task.' }
};
let saved = {};
let activePreset;
let reminderNumber = 1;

function settings() {
    return {
        intervalMins: Number(minutes.value),
        intervalSecs: Number(seconds.value),
        rounds: count.valueAsNumber || 5,
        infinite: infinite.checked,
        message: message.value,
        popupsCount: Number(popupChoices.find(input => input.checked).value),
        popupSize: popupSize.value,
        autoclose: delay.valueAsNumber
    };
}

function quantity(value, unit) {
    return value + ' ' + unit + (value === 1 ? '' : 's');
}

function duration(total) {
    return [[Math.floor(total / 3600), 'hour'], [Math.floor(total / 60) % 60, 'minute'], [total % 60, 'second']]
        .filter(([value]) => value).map(([value, unit]) => quantity(value, unit)).join(' ');
}

function validationError() {
    if (!minutes.validity.valid || !seconds.validity.valid || Number(minutes.value) + Number(seconds.value) <= 0)
        return 'Enter a positive interval with whole minutes and 0–59 seconds.';
    if (!infinite.checked && (!count.value || !count.validity.valid))
        return 'Enter at least one reminder using a whole number.';
    if (!delay.validity.valid) return 'Set the popup close time to at least one whole second.';
    return '';
}

export function refresh() {
    const s = settings();
    const interval = s.intervalMins * 60 + s.intervalSecs;
    const error = validationError();
    byId('rounds-container').hidden = s.infinite;
    byId('rr-unit').textContent = s.rounds === 1 ? 'reminder' : 'reminders';
    for (const button of shortcuts) {
        button.setAttribute('aria-pressed', Number(button.dataset.seconds) === interval);
    }
    const popups = quantity(s.popupsCount, 'popup');
    byId('repeating-popup-summary').textContent = popups + ' · ' + popupSize.selectedOptions[0].text + ' · ' + (delay.validity.valid ? s.autoclose + 's' : 'Check time');
    if (repeatingState.isRepeatingRunning) {
        byId('rr-schedule').textContent = 'Every ' + duration(interval) + ' · ' + popups + ' each time';
        byId('rr-description').textContent = 'Stop reminders to edit these settings.';
        return;
    }
    byId('rr-schedule').textContent = error || 'Every ' + duration(interval) + ' · ' +
        (s.infinite ? 'Until stopped' : quantity(s.rounds, 'reminder'));
    byId('rr-description').textContent = error ? '' : 'First reminder in ' + duration(interval) + '. ' +
        (s.infinite ? '' : duration(interval * s.rounds) + ' total. ') +
        popups + ' each time, closing after ' + quantity(s.autoclose, 'second') + '.';
    startRepeatingBtn.disabled = !!error;
    save.disabled = byId('confirm-save-repeating-preset-btn').disabled = !!error;
    preview.disabled = !!error;
    const changed = activePreset && Object.keys(s).some(key => s[key] !== activePreset[key]);
    showUpdate(changed);
}

setup.addEventListener('input', refresh);
setup.addEventListener('change', refresh);
for (const button of shortcuts) {
    button.onclick = () => {
        minutes.value = Math.floor(button.dataset.seconds / 60);
        seconds.value = button.dataset.seconds % 60;
        refresh();
    };
}
for (const button of setup.querySelectorAll('[data-step]')) {
    button.onclick = () => {
        count.value = Math.max(1, Math.floor(Number(count.value)) + Number(button.dataset.step));
        refresh();
    };
}

function showPopups() {
    const { message, autoclose, popupsCount, popupSize } = settings();
    setTimeout(() => ipcRenderer.send('show-reminder-round', {
        message, duration: autoclose * 1000, count: popupsCount, size: popupSize
    }), 0);
}

function showSettings(visible) {
    setup.hidden = !visible;
    view.textContent = visible ? 'Hide settings' : 'View settings';
    view.setAttribute('aria-expanded', visible);
}
view.onclick = () => showSettings(setup.hidden);

function setRunning(running) {
    repeatingState.isRepeatingRunning = running;
    repeatingState.isRepeatingPaused = false;
    for (const control of setup.querySelectorAll('button, select, textarea, input:not([data-editable-while-running])')) {
        control.disabled = running;
    }
    byId('repeating-timer-display').classList.toggle('hidden', !running);
    byId('repeating-timer-display').classList.remove('paused');
    pauseRepeatingBtn.hidden = view.hidden = !running;
    setPauseState(pauseRepeatingBtn, byId('repeating-timer-display'), false);
    setStartStop(startRepeatingBtn, running);
    if (!running) restoreAfterWorkflow();
    showSettings(!running);
    refresh();
}

function updateRepeatingDisplay() {
    const { repeatingTimer, currentRepeatingTotalSeconds, isRepeatingPaused } = repeatingState;
    byId('repeating-caption').textContent = isRepeatingPaused ? 'Paused' : 'Next reminder in';
    byId('repeating-time-left').textContent = formatTime(repeatingTimer);
    byId('repeating-progress').max = currentRepeatingTotalSeconds;
    byId('repeating-progress').value = currentRepeatingTotalSeconds - repeatingTimer;
    byId('repeating-rounds-left').textContent = 'Reminder ' + reminderNumber +
        (infinite.checked ? ' · Until stopped' : ' of ' + count.value);
}

ipcRenderer.on('timer-tick', (batchedTicks) => {
    const data = batchedTicks.find(t => t.id === 'repeating');
    if (data && repeatingState.isRepeatingRunning) {
        repeatingState.repeatingTimer = data.remaining;
        updateRepeatingDisplay();
    }
});

ipcRenderer.on('timer-event', (payload) => {
    if (payload.type !== 'repeating' || !repeatingState.isRepeatingRunning) return;
    switch(payload.event) {
        case 'resumed':
        case 'paused':
            repeatingState.isRepeatingPaused = payload.event === 'paused';
            setPauseState(pauseRepeatingBtn, null, repeatingState.isRepeatingPaused);
            document.getElementById('repeating-timer-display')?.classList.toggle('paused', repeatingState.isRepeatingPaused);
            if (repeatingState.isRepeatingPaused) repeatingState.repeatingTimer = payload.data;
            updateRepeatingDisplay();
            break;
        case 'stopped':
            repeatingState.repeatingTimer = 0;
            updateRepeatingDisplay();
            break;
        case 'complete':
            playChime();
            showOSNotification('end');
            endStage('repeating');
            showPopups();

            if (--repeatingState.currentRounds === 0) {
                endSession('repeating', true);
                stopRepeatingReminders();
                if (sharedState.workflowMode === 'repeating') sharedState.triggerNextWorkflowBlock?.();
            } else {
                reminderNumber++;
                repeatingState.repeatingTimer = repeatingState.currentRepeatingTotalSeconds;
                updateRepeatingDisplay();
                stage('repeating','Reminder',true,repeatingState.repeatingTimer);
                ipcRenderer.send('start-timer', { id: 'repeating', seconds: repeatingState.repeatingTimer });
            }
            break;
    }
});

// The user's own form, saved while a workflow drives this mode and put back afterwards.
let workflowRestore = null;

function restoreAfterWorkflow() {
    if (!workflowRestore) return;
    const { fields, preset, active } = workflowRestore;
    workflowRestore = null;
    for (const [el, prop, value] of fields) el[prop] = value;
    presets.value = preset;
    remove.style.display = preset.startsWith(customPrefix) ? 'block' : 'none';
    activePreset = active;
}

export function setPresetAndStart(presetKey) {
    if (!repeatingState.isRepeatingRunning) {
        workflowRestore = {
            fields: [...setup.querySelectorAll('input, textarea, select')].map(el => {
                const prop = ['checkbox', 'radio'].includes(el.type) ? 'checked' : 'value';
                return [el, prop, el[prop]];
            }),
            preset: presets.value,
            active: activePreset
        };
    }
    presets.value = presetKey;
    presets.dispatchEvent(new Event('change'));
    // Workflows advance one reminder at a time.
    byId('finite-rounds').checked = true;
    count.value = 1;

    startRepeatingReminders();
}

export function startRepeatingReminders() {
    if (repeatingState.isRepeatingRunning) return;
    const error = validationError();
    if (error) return customAlert(error);
    const s = settings();
    const total = s.intervalMins * 60 + s.intervalSecs;
    repeatingState.currentRepeatingTotalSeconds = repeatingState.repeatingTimer = total;
    repeatingState.currentRounds = s.infinite ? Infinity : s.rounds;
    repeatingState.popupsCount = s.popupsCount;
    reminderNumber = 1;
    byId('repeating-frequency').textContent = 'Every ' + duration(total);
    byId('repeating-quote').textContent = s.message ? '“' + s.message + '”' : '';
    startRepeatingBtn.disabled = false;
    stage('repeating','Reminder',true,total);
    setRunning(true);
    updateRepeatingDisplay();
    ipcRenderer.send('start-timer', { id: 'repeating', seconds: total });
    ipcRenderer.send('warm-popup-pool', { count: s.popupsCount, size: s.popupSize });
}

export function stopRepeatingReminders() {
    if (!repeatingState.isRepeatingRunning) return;
    endSession('repeating');
    setRunning(false);
    ipcRenderer.send('stop-timer', 'repeating');
    ipcRenderer.send('close-popup', 'repeating');
}

if (startRepeatingBtn) {
    startRepeatingBtn.addEventListener('click', () => {
        if (!repeatingState.isRepeatingRunning) {
            startRepeatingReminders();
        } else {
            stopRepeatingReminders();
            if (sharedState.workflowMode === 'repeating') sharedState.stopWorkflow?.();
        }
    });
}

export async function initRepeating() {
    const closeAll = byId('close-all-reminders');
    closeAll.checked = await store.get('closeAllRepeatingReminders', true);
    closeAll.addEventListener('change', () => store.set('closeAllRepeatingReminders', closeAll.checked));
    saved = await store.get('repeatingPresets', {});
    updateOptions();
    refresh();
}

function updateOptions() {
    presets.querySelectorAll('option[value^="custom-preset-"]').forEach(option => option.remove());
    for (const name of Object.keys(saved)) presets.add(new Option('Custom: ' + name, customPrefix + name));
}

presets.addEventListener('change', () => {
    const key = presets.value;
    const custom = key.startsWith(customPrefix);
    const data = custom ? saved[key.slice(customPrefix.length)] : builtins[key];
    remove.style.display = custom ? 'block' : 'none';
    saveForm.style.display = 'none';
    if (data) {
        minutes.value = data.intervalMins || 0;
        seconds.value = data.intervalSecs || 0;
        count.value = data.rounds || 5;
        byId(data.infinite ? 'infinite-rounds' : 'finite-rounds').checked = true;
        message.value = data.message || '';
        delay.value = data.autoclose || 3;
        (popupChoices[data.popupsCount - 1] || popupChoices[0]).checked = true;
        popupSize.value = ['small', 'medium', 'large'].includes(data.popupSize) ? data.popupSize : 'medium';
    }
    activePreset = data ? settings() : null;
    refresh();
});

remove.onclick = () => {
    const name = presets.value.slice(customPrefix.length);
    if (!confirm('Delete preset “' + name + '”?')) return;
    delete saved[name];
    store.set('repeatingPresets', saved);
    updateOptions();
    presets.value = 'custom';
    presets.dispatchEvent(new Event('change'));
};

function savePreset(name) {
    saved[name] = settings();
    store.set('repeatingPresets', saved);
    updateOptions();
    presets.value = customPrefix + name;
    presets.dispatchEvent(new Event('change'));
    presetName.value = '';
}

const showUpdate = presetActions(presets, save, presetName, byId('confirm-save-repeating-preset-btn'), savePreset);
save.onclick = () => {
    saveForm.style.display = 'flex';
    presetName.focus();
};
byId('confirm-save-repeating-preset-btn').onclick = () => {
    if (presetName.value.trim()) savePreset(presetName.value.trim());
};
byId('cancel-save-repeating-preset-btn').onclick = () => {
    presetName.value = '';
    saveForm.style.display = 'none';
};

export function initializeRepeatingButtonListeners() {
    pauseRepeatingBtn?.addEventListener('click', () => {
        ipcRenderer.send(repeatingState.isRepeatingPaused ? 'resume-timer' : 'pause-timer', 'repeating');
    });
}
