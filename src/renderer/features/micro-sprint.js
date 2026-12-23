import { presetActions } from '../utils/presets.js';
import { ipcRenderer } from '../utils/ipc.js';
import { playChime } from '../utils/audio.js';
import { store } from '../utils/storage.js';
import { sharedState } from '../utils/state.js';
import { stage, endStage, endSession } from '../utils/stats.js';
import { formatTime, setModeRunning, setPauseState } from '../utils/ui-helpers.js';
import { showOSNotification } from '../utils/notifications.js';
import { customAlert } from '../ui/modals.js';

const sprintDurationSelect = document.getElementById('sprint-duration');
const sprintTasksInput = document.getElementById('sprint-tasks');
const startSprintBtn = document.getElementById('start-sprint-btn');
const pauseSprintBtn = document.getElementById('pause-sprint-btn');
const sprintTimerDisplay = document.getElementById('sprint-timer-display');
const sprintCurrentTask = document.getElementById('sprint-current-task');
const sprintTimeLeft = document.getElementById('sprint-time-left');
const sprintTasksLeft = document.getElementById('sprint-tasks-left');
const nextSprintBtn = document.getElementById('next-sprint-btn');
const skipSprintBtn = document.getElementById('skip-sprint-btn');
const sprintAutostartCheckbox = document.getElementById('sprint-autostart');

// --- Sprint State ---
export const sprintState = {
    isSprintRunning: false,
    isSprintPaused: false,
    sprintTasks: [],
    currentSprintTaskIndex: 0,
    sprintTimerSeconds: 0,
    sprintDurationSeconds: 0
};

// Presets and Custom Duration Logic
const sprintPresetsSelect = document.getElementById('sprint-presets');
const deleteSprintPresetBtn = document.getElementById('delete-sprint-preset-btn');
const saveSprintPresetBtn = document.getElementById('save-sprint-preset-btn');
const saveSprintPresetContainer = document.getElementById('save-sprint-preset-container');
const sprintPresetNameInput = document.getElementById('sprint-preset-name-input');
const confirmSaveSprintPresetBtn = document.getElementById('confirm-save-sprint-preset-btn');
const cancelSaveSprintPresetBtn = document.getElementById('cancel-save-sprint-preset-btn');
const customSprintDurationContainer = document.getElementById('custom-sprint-duration-container');
const customSprintDurationInput = document.getElementById('custom-sprint-duration');

let sprintPresets = {};

// Minutes used when the custom field is blank (shared by save, load, preview and run).
export const DEFAULT_SPRINT_MINUTES = 5;

function customMinutes() {
    const value = customSprintDurationInput?.value.trim();
    return value ? Number(value) : DEFAULT_SPRINT_MINUTES;
}

// Returns a message when the custom duration can't be used, or '' when it's fine.
export function sprintDurationError() {
    if (sprintDurationSelect?.value !== 'custom') return '';
    const minutes = customMinutes();
    return Number.isInteger(minutes) && minutes >= 1 ? '' : 'Enter a custom time of at least 1 whole minute.';
}

export function sprintMinutes() {
    if (sprintDurationSelect?.value === 'custom') return customMinutes();
    return parseInt(sprintDurationSelect?.value, 10) || DEFAULT_SPRINT_MINUTES;
}

function currentSprintSettings() {
    const custom = sprintDurationSelect?.value === 'custom';
    return {
        durationVal: sprintDurationSelect ? sprintDurationSelect.value : '5',
        customMins: custom ? customMinutes() : null,
        tasks: sprintTasksInput ? sprintTasksInput.value : '',
        autostart: sprintAutostartCheckbox ? sprintAutostartCheckbox.checked : false
    };
}

const showUpdate = presetActions(sprintPresetsSelect, saveSprintPresetBtn, sprintPresetNameInput, confirmSaveSprintPresetBtn, name => {
    sprintPresets[name] = currentSprintSettings();
    store.set('sprintPresets', sprintPresets);
    checkSprintPresetDeviation();
});

export function checkSprintPresetDeviation() {
    if (!sprintPresetsSelect || !saveSprintPresetBtn) return;
    const val = sprintPresetsSelect.value;
    if (val === 'custom') {
        showUpdate(false);
        return;
    }
    let pDurationVal = '5';
    let pCustomMins = null;
    let pTasks = '';
    let pAutostart = false;
    
    if (val.startsWith('custom-preset-')) {
        const key = val.replace('custom-preset-', '');
        if (sprintPresets[key]) {
            const data = sprintPresets[key];
            pDurationVal = data.durationVal || '5';
            pCustomMins = data.customMins ?? null;
            pTasks = data.tasks || '';
            pAutostart = !!data.autostart;
        }
    } else if (val === 'quick-chores') {
        pDurationVal = '5';
        pTasks = "Clean desk\nCheck email\nStretch";
        pAutostart = true;
    }
    
    const currentDurationVal = sprintDurationSelect ? sprintDurationSelect.value : '5';
    const currentCustomMins = sprintDurationSelect?.value === 'custom' ? customMinutes() : null;
    const currentTasks = sprintTasksInput ? sprintTasksInput.value : '';
    const currentAutostart = sprintAutostartCheckbox ? sprintAutostartCheckbox.checked : false;
    
    const isDifferent = currentDurationVal !== pDurationVal ||
                        (currentDurationVal === 'custom' && String(currentCustomMins) !== String(pCustomMins)) ||
                        currentTasks !== pTasks ||
                        currentAutostart !== pAutostart;
    showUpdate(isDifferent);
}

export async function initSprint() {
    sprintPresets = await store.get('sprintPresets', {});
    if (sprintAutostartCheckbox) {
        sprintAutostartCheckbox.checked = await store.get('sprintAutostart', false);
    }
    updateSprintPresetOptions();

    if (sprintDurationSelect) {
        sprintDurationSelect.addEventListener('change', checkSprintPresetDeviation);
    }
    if (customSprintDurationInput) {
        customSprintDurationInput.addEventListener('input', checkSprintPresetDeviation);
        customSprintDurationInput.addEventListener('change', checkSprintPresetDeviation);
    }
    if (sprintTasksInput) {
        sprintTasksInput.addEventListener('input', checkSprintPresetDeviation);
        sprintTasksInput.addEventListener('change', checkSprintPresetDeviation);
    }
    if (sprintAutostartCheckbox) {
        sprintAutostartCheckbox.addEventListener('change', checkSprintPresetDeviation);
    }
}

if (sprintAutostartCheckbox) {
    sprintAutostartCheckbox.addEventListener('change', (e) => {
        store.set('sprintAutostart', e.target.checked);
    });
}

function updateSprintPresetOptions() {
    if (!sprintPresetsSelect) return;
    Array.from(sprintPresetsSelect.options).forEach(opt => {
        if (opt.value.startsWith('custom-preset-')) {
            sprintPresetsSelect.removeChild(opt);
        }
    });
    Object.keys(sprintPresets).forEach(key => {
        const option = document.createElement('option');
        option.value = `custom-preset-${key}`;
        option.textContent = `Custom: ${key}`;
        sprintPresetsSelect.appendChild(option);
    });
}

if (sprintDurationSelect) {
    sprintDurationSelect.addEventListener('change', (e) => {
        if (e.target.value === 'custom') {
            if (customSprintDurationContainer) customSprintDurationContainer.style.display = 'block';
        } else {
            if (customSprintDurationContainer) customSprintDurationContainer.style.display = 'none';
        }
    });
}

if (sprintPresetsSelect) {
    sprintPresetsSelect.addEventListener('change', (e) => {
        const val = e.target.value;
        if (deleteSprintPresetBtn) {
            deleteSprintPresetBtn.style.display = val.startsWith('custom-preset-') ? 'block' : 'none';
        }
        if (val === 'quick-chores') {
            if (sprintDurationSelect) {
                sprintDurationSelect.value = '5';
                sprintDurationSelect.dispatchEvent(new Event('change'));
            }
            if (sprintTasksInput) sprintTasksInput.value = "Clean desk\nCheck email\nStretch";
            if (sprintAutostartCheckbox) sprintAutostartCheckbox.checked = true;
        } else if (val.startsWith('custom-preset-')) {
            const key = val.replace('custom-preset-', '');
            if (sprintPresets[key]) {
                const data = sprintPresets[key];
                if (sprintDurationSelect) {
                    sprintDurationSelect.value = data.durationVal || '5';
                    sprintDurationSelect.dispatchEvent(new Event('change'));
                }
                if (data.durationVal === 'custom' && customSprintDurationInput) {
                    customSprintDurationInput.value = data.customMins || DEFAULT_SPRINT_MINUTES;
                }
                if (sprintTasksInput) sprintTasksInput.value = data.tasks || '';
                if (sprintAutostartCheckbox && data.autostart !== undefined) {
                    sprintAutostartCheckbox.checked = data.autostart;
                    store.set('sprintAutostart', data.autostart);
                }
            }
        }
        checkSprintPresetDeviation();
    });
}

if (deleteSprintPresetBtn) {
    deleteSprintPresetBtn.addEventListener('click', () => {
        if (!sprintPresetsSelect) return;
        const val = sprintPresetsSelect.value;
        if (val.startsWith('custom-preset-')) {
            const key = val.replace('custom-preset-', '');
            if (confirm(`Delete preset “${key}”?`)) {
                delete sprintPresets[key];
                store.set('sprintPresets', sprintPresets);
                updateSprintPresetOptions();
                sprintPresetsSelect.value = 'custom';
                sprintPresetsSelect.dispatchEvent(new Event('change'));
            }
        }
    });
}

saveSprintPresetBtn.onclick = () => {

    if (saveSprintPresetContainer) saveSprintPresetContainer.style.display = 'flex';
    if (sprintPresetNameInput) sprintPresetNameInput.focus();
};

if (confirmSaveSprintPresetBtn) {
    confirmSaveSprintPresetBtn.addEventListener('click', () => {
        if (!sprintPresetNameInput) return;
        const name = sprintPresetNameInput.value;
        if (name && name.trim()) {
            sprintPresets[name.trim()] = currentSprintSettings();
            store.set('sprintPresets', sprintPresets);
            updateSprintPresetOptions();
            if (sprintPresetsSelect) {
                sprintPresetsSelect.value = `custom-preset-${name.trim()}`;
                sprintPresetsSelect.dispatchEvent(new Event('change'));
            }
            sprintPresetNameInput.value = '';
            if (saveSprintPresetContainer) saveSprintPresetContainer.style.display = 'none';
        }
    });
}

if (cancelSaveSprintPresetBtn) {
    cancelSaveSprintPresetBtn.addEventListener('click', () => {
        if (sprintPresetNameInput) sprintPresetNameInput.value = '';
        if (saveSprintPresetContainer) saveSprintPresetContainer.style.display = 'none';
    });
}

function updateSprintDisplay() {
    if (sprintTimeLeft) sprintTimeLeft.innerText = formatTime(sprintState.sprintTimerSeconds);
    const taskName = sprintState.sprintTasks[sprintState.currentSprintTaskIndex] || `Sprint ${sprintState.currentSprintTaskIndex + 1}`;
    if (sprintCurrentTask) sprintCurrentTask.innerText = taskName;
    const remainingCount = Math.max(0, sprintState.sprintTasks.length - sprintState.currentSprintTaskIndex - 1);
    if (sprintTasksLeft) sprintTasksLeft.innerText = `Tasks left: ${remainingCount}`;

    // Update timer popup - pass only the count to avoid duplicate labeling in the timer window
    ipcRenderer.send('update-timer-window', {
        type: 'sprint',
        task: taskName,
        timeLeft: formatTime(sprintState.sprintTimerSeconds),
        percent: (sprintState.sprintTimerSeconds / sprintState.sprintDurationSeconds) * 100,
        tasksLeft: remainingCount,
        isPaused: sprintState.isSprintPaused
    });
}

ipcRenderer.on('timer-tick', (batchedTicks) => {
    const data = batchedTicks.find(t => t.id === 'sprint');
    if (data) {
        sprintState.sprintTimerSeconds = data.remaining;
        updateSprintDisplay();
    }
});

ipcRenderer.on('request-initial-timer-update', (type) => {
    if (type === 'sprint' && sprintState.isSprintRunning) {
        updateSprintDisplay();
    }
});

ipcRenderer.on('timer-event', (payload) => {
    if (payload.type !== 'sprint' || !sprintState.isSprintRunning) return;
    switch(payload.event) {
        case 'paused':
        case 'resumed':
            sprintState.isSprintPaused = payload.event === 'paused';
            setPauseState(pauseSprintBtn, sprintTimerDisplay, sprintState.isSprintPaused);
            break;
        case 'stopped':
            sprintState.sprintTimerSeconds = 0;
            updateSprintDisplay();
            break;
        case 'complete':
            endStage('sprint');
            playChime('session-complete');
            showOSNotification('end');
            // Nothing to pause between tasks.
            if (pauseSprintBtn) pauseSprintBtn.disabled = true;
            
            if (sprintAutostartCheckbox && sprintAutostartCheckbox.checked) {
                sprintAdvance = setTimeout(() => {
                    sprintState.currentSprintTaskIndex++;
                    if (sprintState.currentSprintTaskIndex >= sprintState.sprintTasks.length) {
                        endSession('sprint', true);
                        stopSprintMode();
                        if (sharedState.workflowMode === 'sprint') {
                            sharedState.triggerNextWorkflowBlock?.();
                        }
                    } else {
                        startNextSprintTask();
                    }
                }, 2000); // 2 second delay before autostarting next
            } else {
                if (nextSprintBtn) nextSprintBtn.style.display = 'block';
                if (skipSprintBtn) skipSprintBtn.style.display = 'block';
            }
            break;
    }
});

export function startNextSprintTask() {
    if (sprintState.currentSprintTaskIndex >= sprintState.sprintTasks.length && sprintState.sprintTasks.length > 0) {
        endSession('sprint', true);
        stopSprintMode();
        if (sharedState.workflowMode === 'sprint') {
            sharedState.triggerNextWorkflowBlock?.();
        }
        return;
    }
    if (nextSprintBtn) nextSprintBtn.style.display = 'none';
    if (skipSprintBtn) skipSprintBtn.style.display = 'block'; // Allow skipping during the sprint
    sprintState.isSprintPaused = false;
    if (pauseSprintBtn) pauseSprintBtn.disabled = false;
    setPauseState(pauseSprintBtn, sprintTimerDisplay, false);
    stage('sprint', 'Task · ' + sprintState.sprintTasks[sprintState.currentSprintTaskIndex], true, sprintState.sprintDurationSeconds);
    sprintState.sprintTimerSeconds = sprintState.sprintDurationSeconds;
    updateSprintDisplay();
    ipcRenderer.send('start-timer', { id: 'sprint', seconds: sprintState.sprintTimerSeconds });
}

let sprintAdvance;
export function stopSprintMode() {
    if (!sprintState.isSprintRunning) return;
    endSession('sprint');
    clearTimeout(sprintAdvance);
    sprintState.isSprintRunning = false;
    sprintState.isSprintPaused = false;
    ipcRenderer.send('stop-timer', 'sprint');
    ipcRenderer.send('close-timer-window', 'sprint');
    setModeRunning('config-micro-sprint', startSprintBtn, false, pauseSprintBtn, sprintTimerDisplay);
    if (sprintTimerDisplay) sprintTimerDisplay.classList.add('hidden');
    if (nextSprintBtn) nextSprintBtn.style.display = 'none';
    if (skipSprintBtn) skipSprintBtn.style.display = 'none';
}

pauseSprintBtn?.addEventListener('click', () => {
    ipcRenderer.send(sprintState.isSprintPaused ? 'resume-timer' : 'pause-timer', 'sprint');
});

export function setPresetAndStart(presetKey) {
    const select = document.getElementById('sprint-presets');
    if (select) {
        select.value = presetKey;
        select.dispatchEvent(new Event('change'));
    }
    startSprintMode();
}
export function startSprintMode() {
    if (!sprintState.isSprintRunning) {
        const error = sprintDurationError();
        if (error) return customAlert(error);
        const rawTasks = sprintTasksInput ? sprintTasksInput.value.split('\n').map(t => t.trim()).filter(Boolean) : [];
        sprintState.sprintTasks = rawTasks.length > 0 ? rawTasks : ['Unnamed Sprint'];
        sprintState.currentSprintTaskIndex = 0;
        sprintState.sprintDurationSeconds = sprintMinutes() * 60;
        
        sprintState.isSprintRunning = true;
        sprintState.isSprintPaused = false;
        setModeRunning('config-micro-sprint', startSprintBtn, true, pauseSprintBtn, sprintTimerDisplay);
        if (sprintTimerDisplay) sprintTimerDisplay.classList.remove('hidden');
        
        ipcRenderer.send('open-timer-window', 'sprint');
        startNextSprintTask();
    }
}

if (startSprintBtn) {
    startSprintBtn.addEventListener('click', () => {
        if (!sprintState.isSprintRunning) {
            startSprintMode();
        } else {
            stopSprintMode();
            if (sharedState.workflowMode === 'sprint') sharedState.stopWorkflow?.();
        }
    });
}

if (nextSprintBtn) {
    nextSprintBtn.addEventListener('click', () => {
        sprintState.currentSprintTaskIndex++;
        if (sprintState.currentSprintTaskIndex >= sprintState.sprintTasks.length) {
            endSession('sprint', true);
            stopSprintMode();
            if (sharedState.workflowMode === 'sprint') {
                sharedState.triggerNextWorkflowBlock?.();
            }
        } else {
            startNextSprintTask();
        }
    });
}

if (skipSprintBtn) {
    skipSprintBtn.addEventListener('click', () => {
        endStage('sprint',false);
        ipcRenderer.send('stop-timer', 'sprint');
        sprintState.currentSprintTaskIndex++;
        if (sprintState.currentSprintTaskIndex >= sprintState.sprintTasks.length) {
            endSession('sprint', true);
            stopSprintMode();
            if (sharedState.workflowMode === 'sprint') {
                sharedState.triggerNextWorkflowBlock?.();
            }
        } else {
            startNextSprintTask();
        }
    });
}

