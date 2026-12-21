import { presetActions } from '../utils/presets.js';
import { ipcRenderer } from '../utils/ipc.js';
import { store } from '../utils/storage.js';
import { sharedState } from '../utils/state.js';
import { customAlert } from '../ui/modals.js';
import { playChime } from '../utils/audio.js';
import { showOSNotification } from '../utils/notifications.js';
import { setInputsLocked, toggleStartStopButton } from '../utils/ui-helpers.js';
import { stage, endStage, endSession } from '../utils/stats.js';

// --- Pomo State ---
export const pomoState = {
    pomoSequence: [
        { type: 'work', duration: 25 },
        { type: 'break', duration: 5 }
    ],
    isPomoRunning: false,
    isPomoPaused: false,
    pomoTimer: 0,
    currentPhaseIndex: 0,
    currentRepeatCount: 0,
    totalRepeatsPlanned: 1,
    activePomoSequence: []
};

const sequenceListEl = document.getElementById('pomo-sequence-list');
const addWorkBtn = document.getElementById('add-work-btn');
const addBreakBtn = document.getElementById('add-break-btn');

const pomoPresetsSelect = document.getElementById('pomo-presets');
const savePomoPresetBtn = document.getElementById('save-pomo-preset-btn');
const deletePomoPresetBtn = document.getElementById('delete-pomo-preset-btn');
const savePresetContainer = document.getElementById('save-preset-container');
const presetNameInput = document.getElementById('preset-name-input');
const confirmSavePresetBtn = document.getElementById('confirm-save-preset-btn');
const cancelSavePresetBtn = document.getElementById('cancel-save-preset-btn');
const pomoRepeatsInput = document.getElementById('pomo-repeats');
const pomoInfiniteCheckbox = document.getElementById('pomo-infinite');

let customPresets = {};

const showUpdate = presetActions(pomoPresetsSelect, savePomoPresetBtn, presetNameInput, confirmSavePresetBtn, name => {
    const repeatsVal = pomoRepeatsInput.value;
    customPresets[name] = {
        sequence: JSON.parse(JSON.stringify(pomoState.pomoSequence)),
        repeats: repeatsVal
    };
    store.set('customPomoPresets', customPresets);
    checkPomoPresetDeviation();
});

function sequencesEqual(seq1, seq2) {
    if (!seq1 || !seq2) return false;
    if (seq1.length !== seq2.length) return false;
    for (let i = 0; i < seq1.length; i++) {
        const p1 = seq1[i];
        const p2 = seq2[i];
        if (p1.type !== p2.type) return false;
        if (p1.duration !== p2.duration) return false;
        if ((p1.unit || 'mins') !== (p2.unit || 'mins')) return false;
    }
    return true;
}

export function checkPomoPresetDeviation() {
    if (!pomoPresetsSelect || !savePomoPresetBtn) return;
    const val = pomoPresetsSelect.value;
    if (val === 'custom') {
        showUpdate(false);
        return;
    }
    let presetSeq = [];
    let presetRepeats = 1;
    
    if (val.startsWith('custom-preset-')) {
        const key = val.replace('custom-preset-', '');
        if (customPresets[key]) {
            const data = customPresets[key];
            if (Array.isArray(data)) {
                presetSeq = data;
                presetRepeats = 1;
            } else {
                presetSeq = data.sequence || [];
                presetRepeats = data.repeats || 1;
            }
        }
    } else {
        if (val === 'deep-work') {
            presetSeq = [{ type: 'work', duration: 50 }, { type: 'break', duration: 10 }];
        } else if (val === 'quick-study') {
            presetSeq = [{ type: 'work', duration: 25 }, { type: 'break', duration: 5 }];
        } else if (val === 'homework') {
            presetSeq = [{ type: 'work', duration: 45 }, { type: 'break', duration: 15 }];
        }
    }
    
    const currentSeq = pomoState.pomoSequence;
    const currentRepeats = pomoRepeatsInput ? pomoRepeatsInput.value : 1;
    const isDifferent = !sequencesEqual(currentSeq, presetSeq) || String(currentRepeats) !== String(presetRepeats);
    showUpdate(isDifferent);
}

export async function initPomo() {
    customPresets = await store.get('customPomoPresets', {});
    updatePresetOptions();
    renderSequence();

    if (pomoRepeatsInput) {
        pomoRepeatsInput.addEventListener('input', checkPomoPresetDeviation);
        pomoRepeatsInput.addEventListener('change', checkPomoPresetDeviation);
    }
    if (pomoInfiniteCheckbox) {
        pomoInfiniteCheckbox.addEventListener('change', checkPomoPresetDeviation);
    }
}

function updatePresetOptions() {
    if (!pomoPresetsSelect) return;
    // Clear existing custom presets
    Array.from(pomoPresetsSelect.options).forEach(opt => {
        if (opt.value.startsWith('custom-preset-')) {
            pomoPresetsSelect.removeChild(opt);
        }
    });
    
    Object.keys(customPresets).forEach(key => {
        const option = document.createElement('option');
        option.value = `custom-preset-${key}`;
        option.textContent = `Custom: ${key}`;
        pomoPresetsSelect.appendChild(option);
    });
}

if (pomoPresetsSelect) {
    pomoPresetsSelect.addEventListener('change', (e) => {
        const val = e.target.value;
        if (deletePomoPresetBtn) {
            deletePomoPresetBtn.style.display = val.startsWith('custom-preset-') ? 'block' : 'none';
        }
        if (val === 'deep-work') {
            pomoState.pomoSequence = [{ type: 'work', duration: 50 }, { type: 'break', duration: 10 }];
            if (pomoRepeatsInput) pomoRepeatsInput.value = 1;
            if (pomoInfiniteCheckbox) {
                pomoInfiniteCheckbox.checked = false;
                pomoInfiniteCheckbox.dispatchEvent(new Event('change'));
            }
        } else if (val === 'quick-study') {
            pomoState.pomoSequence = [{ type: 'work', duration: 25 }, { type: 'break', duration: 5 }];
            if (pomoRepeatsInput) pomoRepeatsInput.value = 1;
            if (pomoInfiniteCheckbox) {
                pomoInfiniteCheckbox.checked = false;
                pomoInfiniteCheckbox.dispatchEvent(new Event('change'));
            }
        } else if (val === 'homework') {
            pomoState.pomoSequence = [{ type: 'work', duration: 45 }, { type: 'break', duration: 15 }];
            if (pomoRepeatsInput) pomoRepeatsInput.value = 1;
            if (pomoInfiniteCheckbox) {
                pomoInfiniteCheckbox.checked = false;
                pomoInfiniteCheckbox.dispatchEvent(new Event('change'));
            }
        } else if (val.startsWith('custom-preset-')) {
            const key = val.replace('custom-preset-', '');
            if (customPresets[key]) {
                const data = customPresets[key];
                if (Array.isArray(data)) {
                    pomoState.pomoSequence = JSON.parse(JSON.stringify(data));
                    if (pomoRepeatsInput) pomoRepeatsInput.value = 1;
                } else if (data.sequence) {
                    pomoState.pomoSequence = JSON.parse(JSON.stringify(data.sequence));
                    if (pomoRepeatsInput) {
                        pomoRepeatsInput.value = data.repeats || 1;
                    }
                }
                if (pomoInfiniteCheckbox) {
                    pomoInfiniteCheckbox.checked = false;
                    pomoInfiniteCheckbox.dispatchEvent(new Event('change'));
                }
            }
        }
        renderSequence();
        checkPomoPresetDeviation();
    });
}

if (deletePomoPresetBtn) {
    deletePomoPresetBtn.addEventListener('click', () => {
        const val = pomoPresetsSelect.value;
        if (val.startsWith('custom-preset-')) {
            const key = val.replace('custom-preset-', '');
            if (confirm(`Are you sure you want to delete preset "${key}"?`)) {
                delete customPresets[key];
                store.set('customPomoPresets', customPresets);
                updatePresetOptions();
                pomoPresetsSelect.value = 'custom';
                pomoPresetsSelect.dispatchEvent(new Event('change'));
            }
        }
    });
}

savePomoPresetBtn.onclick = () => {

    if (pomoState.pomoSequence.length === 0) {
        customAlert('Add phases to sequence before saving as preset.');
        return;
    }
    savePresetContainer.style.display = 'flex';
    presetNameInput.focus();
};

if (confirmSavePresetBtn) {
    confirmSavePresetBtn.addEventListener('click', () => {
        const name = presetNameInput.value;
        if (name && name.trim()) {
            const repeatsVal = pomoRepeatsInput ? pomoRepeatsInput.value : 1;
            customPresets[name.trim()] = {
                sequence: JSON.parse(JSON.stringify(pomoState.pomoSequence)),
                repeats: repeatsVal
            };
            store.set('customPomoPresets', customPresets);
            updatePresetOptions();
            pomoPresetsSelect.value = `custom-preset-${name.trim()}`;
            pomoPresetsSelect.dispatchEvent(new Event('change'));
            presetNameInput.value = '';
            savePresetContainer.style.display = 'none';
        }
    });
}

if (cancelSavePresetBtn) {
    cancelSavePresetBtn.addEventListener('click', () => {
        presetNameInput.value = '';
        savePresetContainer.style.display = 'none';
    });
}

ipcRenderer.on('pomo-popup-closed', () => {
    if (pomoState.isPomoRunning) {
        stopPomoStyle();
    }
});

function movePhase(from, to) {
    const phases = pomoState.pomoSequence;
    if (pomoState.isPomoRunning || !Number.isInteger(from) || from < 0 || from >= phases.length || to < 0 || to >= phases.length || from === to) return;
    phases.splice(to, 0, phases.splice(from, 1)[0]);
    renderSequence();
    sequenceListEl.children[to].querySelector('.phase-grip').focus();
}

function renderSequence() {
    if (!sequenceListEl) return;
    sequenceListEl.innerHTML = '';
    pomoState.pomoSequence.forEach((item, index) => {
        const unit = item.unit || 'mins';
        const div = document.createElement('div');
        div.className = 'sequence-item';
        div.innerHTML = `
            <span>${item.type === 'work' ? 'Work' : 'Break'} Phase</span>
            <div style="display: flex; align-items: center;">
                <input type="number" min="1" value="${item.duration}" data-index="${index}" style="width: 90px;">
                <select data-index="${index}" style="margin-left: 5px; width: 70px; padding: 5px;">
                    <option value="mins" ${unit === 'mins' ? 'selected' : ''}>mins</option>
                    <option value="secs" ${unit === 'secs' ? 'selected' : ''}>secs</option>
                </select>
                <button class="remove-btn" data-index="${index}" style="margin-left: 10px;">X</button>
            </div>
        `;
        div.dataset.kind = item.type;
        const grip = document.createElement('button');
        grip.className = 'phase-grip';
        grip.textContent = '⠿';
        grip.title = 'Drag to reorder or use the up and down arrows';
        grip.setAttribute('aria-label', 'Move phase ' + (index+1));
        grip.draggable = true;
        grip.onkeydown = e => {
            if (!['ArrowUp','ArrowDown'].includes(e.key)) return;
            e.preventDefault();
            movePhase(index, index + (e.key === 'ArrowUp' ? -1 : 1));
        };
        grip.ondragstart = e => e.dataTransfer.setData('application/x-fokus-phase', String(index));
        div.ondragover = e => {
            if (!e.dataTransfer.types.includes('application/x-fokus-phase')) return;
            e.preventDefault();
            div.classList.add('drag-target');
        };
        div.ondragleave = () => div.classList.remove('drag-target');
        div.ondrop = e => {
            e.preventDefault();
            div.classList.remove('drag-target');
            movePhase(parseInt(e.dataTransfer.getData('application/x-fokus-phase'),10),index);
        };
        div.prepend(grip);
        if (sequenceListEl) sequenceListEl.appendChild(div);
    });
    checkPomoPresetDeviation();
}

export function updateSequenceDuration(idx, val, unit) {
    if (idx >= 0 && idx < pomoState.pomoSequence.length) {
        if (val !== undefined) pomoState.pomoSequence[idx].duration = val;
        if (unit !== undefined) pomoState.pomoSequence[idx].unit = unit;
    }
}

if (sequenceListEl) {
    sequenceListEl.addEventListener('change', (e) => {
        if (e.target.tagName === 'INPUT' && e.target.type === 'number') {
            const idx = e.target.getAttribute('data-index');
            if (idx !== null) {
                let val = parseInt(e.target.value, 10);
                if (isNaN(val) || val <= 0) {
                    val = 1;
                    e.target.value = 1;
                }
                const unitSelect = sequenceListEl.querySelector(`select[data-index="${idx}"]`);
                if (unitSelect && unitSelect.value === 'secs' && val >= 60) {
                    val = 59;
                    e.target.value = val;
                }
                updateSequenceDuration(idx, val);
            }
        } else if (e.target.tagName === 'SELECT') {
            const idx = e.target.getAttribute('data-index');
            if (idx !== null) {
                const newUnit = e.target.value;
                updateSequenceDuration(idx, undefined, newUnit);
                if (newUnit === 'secs') {
                    const input = sequenceListEl.querySelector(`input[data-index="${idx}"]`);
                    if (input) {
                        let val = parseInt(input.value, 10) || 1;
                        if (val >= 60) {
                            val = 59;
                            input.value = val;
                            updateSequenceDuration(idx, val);
                        }
                    }
                }
            }
        }
        checkPomoPresetDeviation();
    });

    sequenceListEl.addEventListener('click', (e) => {
        if (e.target.classList.contains('remove-btn')) {
            const idx = e.target.getAttribute('data-index');
            if (idx !== null) {
                pomoState.pomoSequence.splice(idx, 1);
                renderSequence();
            }
        }
    });
}

if (addWorkBtn) addWorkBtn.addEventListener('click', () => { pomoState.pomoSequence.push({ type: 'work', duration: 25 }); renderSequence(); });
if (addBreakBtn) addBreakBtn.addEventListener('click', () => { pomoState.pomoSequence.push({ type: 'break', duration: 5 }); renderSequence(); });

const startPomoBtn = document.getElementById('start-pomo-btn');
const pausePomoBtn = document.getElementById('pause-pomo-btn');
const continuePomoBtn = document.getElementById('continue-pomo-btn');
const pomoAutostartCheckbox = document.getElementById('pomo-autostart');
const pomoCyclesContainer = document.getElementById('pomo-cycles-container');
const pomoInfiniteStatus = document.getElementById('pomo-infinite-status');

if (pomoInfiniteCheckbox) {
    pomoInfiniteCheckbox.addEventListener('change', (e) => {
        if (e.target.checked) {
            if (pomoCyclesContainer) pomoCyclesContainer.classList.add('hidden');
            if (pomoInfiniteStatus) pomoInfiniteStatus.style.display = 'block';
        } else {
            if (pomoCyclesContainer) pomoCyclesContainer.classList.remove('hidden');
            if (pomoInfiniteStatus) pomoInfiniteStatus.style.display = 'none';
        }
    });
}
const pomoTimerDisplay = document.getElementById('pomo-timer-display');
const pomoTimeLeft = document.getElementById('pomo-time-left');
const pomoStatusText = document.getElementById('pomo-status-text');
const pomoRoundsLeft = document.getElementById('pomo-rounds-left');

function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

function formatPhaseDuration(totalSeconds) {
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    if (m > 0 && s > 0) return `${m}m ${s}s`;
    if (m > 0) return `${m}m`;
    return `${s}s`;
}

function updatePomoDisplay(notifyWindow = false) {
    if (pomoTimeLeft) pomoTimeLeft.innerText = formatTime(pomoState.pomoTimer);
    const currentPhase = pomoState.isPomoRunning ? pomoState.activePomoSequence[pomoState.currentPhaseIndex] : pomoState.pomoSequence[0];
    if (pomoStatusText) pomoStatusText.innerText = currentPhase ? (currentPhase.type === 'work' ? 'Work Session' : 'Break Time') : 'Finished';
    
    const nextPhaseIdx = pomoState.currentPhaseIndex + 1;
    let nextText = '--';
    const sourceSeq = pomoState.isPomoRunning ? pomoState.activePomoSequence : pomoState.pomoSequence;
    
    function getPhaseSecs(phase) {
        if (phase.totalSeconds) return phase.totalSeconds;
        return phase.duration * ((phase.unit || 'mins') === 'mins' ? 60 : 1);
    }

    if (nextPhaseIdx < sourceSeq.length) {
        const nextPhase = sourceSeq[nextPhaseIdx];
        nextText = `${nextPhase.type === 'work' ? 'Work' : 'Break'} (${formatPhaseDuration(getPhaseSecs(nextPhase))})`;
    } else if (pomoInfiniteCheckbox && pomoInfiniteCheckbox.checked || pomoState.currentRepeatCount + 1 < pomoState.totalRepeatsPlanned) {
        const firstPhase = sourceSeq[0];
        if (firstPhase) {
            nextText = `Repeat: ${firstPhase.type === 'work' ? 'Work' : 'Break'} (${formatPhaseDuration(getPhaseSecs(firstPhase))})`;
        }
    } else {
        nextText = 'Finish';
    }
    if (pomoRoundsLeft) pomoRoundsLeft.innerText = `Next: ${nextText}`;

    if (notifyWindow) {
        const totalSecs = currentPhase ? getPhaseSecs(currentPhase) : 1;
        const percent = currentPhase ? (pomoState.pomoTimer / totalSecs) * 100 : 0;
        const phaseName = currentPhase ? (currentPhase.type === 'work' ? 'Work Session' : 'Break Time') : 'Finished';
        
        ipcRenderer.send('update-timer-window', {
            type: 'pomo',
            phase: phaseName,
            timeLeft: formatTime(pomoState.pomoTimer),
            percent: percent,
            isPaused: pomoState.isPomoPaused
        });
    }
}

ipcRenderer.on('timer-tick', (batchedTicks) => {
    const data = batchedTicks.find(t => t.id === 'pomo');
    if (data) {
        pomoState.pomoTimer = data.remaining;
        updatePomoDisplay(true);
    }
});

ipcRenderer.on('request-initial-timer-update', (type) => {
    if (type === 'pomo' && pomoState.isPomoRunning) {
        updatePomoDisplay(true);
    }
});

ipcRenderer.on('timer-event', (payload) => {
    if (payload.type !== 'pomo') return;
    const pausePomoBtn = document.getElementById('pause-pomo-btn');
    const timerDisplay = document.getElementById('pomo-timer-display');
    switch(payload.event) {
        case 'paused':
            pomoState.pomoTimer = payload.data;
            pomoState.isPomoPaused = true;
            if (pausePomoBtn) {
                pausePomoBtn.innerHTML = 'Resume <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
                pausePomoBtn.title = 'Resume';
            }
            if (timerDisplay) timerDisplay.classList.add('paused');
            updatePomoDisplay();
            break;
        case 'resumed':
            pomoState.isPomoPaused = false;
            if (pausePomoBtn) {
                pausePomoBtn.innerHTML = 'Pause <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>';
                pausePomoBtn.title = 'Pause';
            }
            if (timerDisplay) timerDisplay.classList.remove('paused');
            updatePomoDisplay();
            break;
        case 'stopped':
            pomoState.pomoTimer = 0;
            pomoState.isPomoPaused = false;
            if (pausePomoBtn) {
                pausePomoBtn.innerHTML = 'Pause <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>';
                pausePomoBtn.title = 'Pause';
            }
            if (timerDisplay) timerDisplay.classList.remove('paused');
            updatePomoDisplay();
            break;
        case 'complete':
            handlePhaseEnd();
            break;
    }
});

function startPomoPhase() {
    if (pomoState.currentPhaseIndex >= pomoState.activePomoSequence.length) {
        pomoState.currentRepeatCount++;
        if (pomoInfiniteCheckbox && pomoInfiniteCheckbox.checked || pomoState.currentRepeatCount < pomoState.totalRepeatsPlanned) {
            pomoState.currentPhaseIndex = 0;
        } else {
            stopPomoStyle();
            return;
        }
    }
    
    if (continuePomoBtn) continuePomoBtn.style.display = 'none';
    const currentPhase = pomoState.activePomoSequence[pomoState.currentPhaseIndex];
    stage('pomo', currentPhase.type === 'work' ? 'Pomo Work' : 'Pomo Break', currentPhase.type === 'work', currentPhase.totalSeconds);
    pomoState.pomoTimer = currentPhase.totalSeconds;
    updatePomoDisplay();

    // Ensure timer is registered in main BEFORE showing the popup to avoid instant-close race conditions
    ipcRenderer.send('start-timer', { id: 'pomo', seconds: pomoState.pomoTimer, durationSeconds: pomoState.pomoTimer });

    if (currentPhase.type === 'break') {
        const pomoActionEl = document.querySelector('input[name="pomo-action"]:checked');
        const pomoAction = pomoActionEl ? pomoActionEl.value : 'block';
        ipcRenderer.send('show-break-popup', { 
            type: 'Break', 
            duration: currentPhase.totalSeconds, 
            fullScreen: (pomoAction === 'block'),
            autoStart: pomoAutostartCheckbox ? pomoAutostartCheckbox.checked : false
        });
    }
}

function handlePhaseEnd() {
    endStage('pomo');
    const finishedPhase = pomoState.activePomoSequence[pomoState.currentPhaseIndex];
    
    if (pomoState.currentPhaseIndex >= pomoState.activePomoSequence.length - 1 && (!pomoInfiniteCheckbox || !pomoInfiniteCheckbox.checked) && pomoState.currentRepeatCount + 1 >= pomoState.totalRepeatsPlanned) {
        endSession('pomo', true);
        playChime('session-complete');
        showOSNotification('end');
        stopPomoStyle();
        if (sharedState.workflowMode === 'pomo') {
            sharedState.triggerNextWorkflowBlock?.();
        }
        return;
    } else {
        if (finishedPhase.type === 'work') {
            playChime('break-start');
            showOSNotification('end');

        } else {
            playChime('session-start');
            showOSNotification('start');
        }
    }

    ipcRenderer.send('close-popup', 'pomo');
    ipcRenderer.send('close-fullscreen', 'pomo');
    
    pomoState.currentPhaseIndex++;

    if (pomoAutostartCheckbox && pomoAutostartCheckbox.checked) {
        startPomoPhase();
    } else {
        pomoState.pomoTimer = 0; // Ensure display reads 0
        updatePomoDisplay();
        if (continuePomoBtn) continuePomoBtn.style.display = 'block';
    }
}

export function stopPomoStyle() {
    if (!pomoState.isPomoRunning) return;
    endSession('pomo');
    pomoState.isPomoRunning = false;
    pomoState.isPomoPaused = false;
    ipcRenderer.send('stop-timer', 'pomo');
    toggleStartStopButton(startPomoBtn);
    setInputsLocked('config-pomo-style', false);
    if (pomoTimerDisplay) pomoTimerDisplay.classList.add('hidden');
    if (continuePomoBtn) continuePomoBtn.style.display = 'none';
    if(pausePomoBtn) {
        pausePomoBtn.style.display = 'none';
        pausePomoBtn.innerHTML = 'Pause <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>';
        pausePomoBtn.title = 'Pause';
    }
    ipcRenderer.send('close-timer-window', 'pomo');
    ipcRenderer.send('close-popup', 'pomo');
    ipcRenderer.send('close-fullscreen', 'pomo');
}

export function startPomoStyle() {
    if (!pomoState.isPomoRunning) {
        if (pomoState.pomoSequence.length === 0) {
            customAlert('Please add at least one phase to the sequence.');
            return;
        }
        
        pomoState.activePomoSequence = [];
        pomoState.pomoSequence.forEach(phase => {
            const phaseSecs = phase.duration * ((phase.unit || 'mins') === 'mins' ? 60 : 1);
            if (pomoState.activePomoSequence.length > 0 && pomoState.activePomoSequence[pomoState.activePomoSequence.length - 1].type === phase.type) {
                pomoState.activePomoSequence[pomoState.activePomoSequence.length - 1].totalSeconds += phaseSecs;
            } else {
                pomoState.activePomoSequence.push({ type: phase.type, totalSeconds: phaseSecs });
            }
        });

        pomoState.totalRepeatsPlanned = pomoRepeatsInput ? (parseInt(pomoRepeatsInput.value, 10) || 1) : 1;
        pomoState.isPomoRunning = true;
        pomoState.isPomoPaused = false;
        pomoState.currentPhaseIndex = 0;
        pomoState.currentRepeatCount = 0;
        toggleStartStopButton(startPomoBtn);
        setInputsLocked('config-pomo-style', true);
        if (pomoTimerDisplay) pomoTimerDisplay.classList.remove('hidden');
        if(pausePomoBtn) {
            pausePomoBtn.style.display = 'block';
            pausePomoBtn.innerHTML = 'Pause <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>';
            pausePomoBtn.title = 'Pause';
        }
        ipcRenderer.send('open-timer-window', 'pomo');
        startPomoPhase();
    }
}

if (startPomoBtn) {
    startPomoBtn.addEventListener('click', () => {
        if (!pomoState.isPomoRunning) {
            startPomoStyle();
        } else {
            stopPomoStyle();
            if (sharedState.workflowMode === 'pomo') {
                const stopWf = document.getElementById('stop-workflow-btn');
                if (stopWf) stopWf.click();
            }
        }
    });
}

// More robust pause button handling for Pomo Style using event delegation
document.addEventListener('click', (e) => {
    const btn = e.target.closest('#pause-pomo-btn');
    if (btn) {
        // Allow pause/resume if timer has been started, regardless of current state
        if (!pomoState.isPomoPaused) {
            ipcRenderer.send('pause-timer', 'pomo');
            pomoState.isPomoPaused = true;
            const timerDisplay = document.getElementById('pomo-timer-display');
            if (timerDisplay) timerDisplay.classList.add('paused');
            btn.innerHTML = 'Resume <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
            btn.title = 'Resume';
        } else {
            ipcRenderer.send('resume-timer', 'pomo');
            pomoState.isPomoPaused = false;
            const timerDisplay = document.getElementById('pomo-timer-display');
            if (timerDisplay) timerDisplay.classList.remove('paused');
            btn.innerHTML = 'Pause <svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>';
            btn.title = 'Pause';
        }
    }
});

if (continuePomoBtn) continuePomoBtn.addEventListener('click', startPomoPhase);

ipcRenderer.on('start-next-phase', () => {
    if (sharedState.workflowMode === 'break') {
        ipcRenderer.send('stop-timer', 'workflow-break');
        ipcRenderer.send('close-popup', 'workflow-break');
        ipcRenderer.send('close-fullscreen', 'workflow-break');
        ipcRenderer.send('close-timer-window', 'workflow-break');
        sharedState.triggerNextWorkflowBlock?.();
    } else {
        ipcRenderer.send('stop-timer', 'pomo');
        handlePhaseEnd();
    }
});

export function setPresetAndStart(presetKey) {
    const select = document.getElementById('pomo-presets');
    if (select) {
        select.value = presetKey;
        select.dispatchEvent(new Event('change'));
    }
    startPomoStyle();
}

