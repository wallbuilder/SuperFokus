import { stage, endStage, endSession } from '../../utils/stats.js';
import { ipcRenderer } from '../../utils/ipc.js';
import { sharedState } from '../../utils/state.js';
import { customAlert } from '../../ui/modals.js';
import { playChime } from '../../utils/audio.js';
import { setPresetAndStart } from '../TimerService.js';
import { formatTime, setModeRunning } from '../../utils/ui-helpers.js';
import { showOSNotification } from '../../utils/notifications.js';
import { workflowState, workflowBlocks } from './workflows-state.js';
import { stopPomoStyle } from '../pomo-timer.js';
import { stopSprintMode } from '../micro-sprint.js';
import { stopRepeatingReminders } from '../repeating.js';
import { switchMode } from '../../renderer.js';

const startWorkflowBtn = document.getElementById('start-workflow-btn');

let nextStepTimeout;

export function resetWorkflowState(completed = false) {
    endSession('workflow',completed);
    clearTimeout(nextStepTimeout);
    sharedState.triggerNextWorkflowBlock = null;
    sharedState.workflowMode = null;
    workflowState.isWorkflowRunning = false;
    sharedState.isWorkflowRunning = false;
    workflowState.currentBlockIndex = 0;
    workflowState.currentCycle = 0;
    workflowState.runBlocks = [];
    setModeRunning('config-workflows', startWorkflowBtn, false);
    window.dispatchEvent(new Event('workflow-session-changed'));
}

export function stopWorkflow() {
    const type = sharedState.workflowMode;
    resetWorkflowState();
    if (type === 'pomo') stopPomoStyle();
    if (type === 'sprint') stopSprintMode();
    if (type === 'repeating') stopRepeatingReminders();
    if (type === 'break') {
        ipcRenderer.send('stop-timer', 'workflow-break');
        ipcRenderer.send('close-popup', 'workflow-break');
        ipcRenderer.send('close-fullscreen', 'workflow-break');
        ipcRenderer.send('close-timer-window', 'workflow-break');
    }
}

export function startNextWorkflowBlock() {
    if (!workflowState.isWorkflowRunning) return;
    const blocks = workflowState.runBlocks;

    if (workflowState.currentBlockIndex >= blocks.length) {
        customAlert('Workflow complete.');
        resetWorkflowState(true);
        if (document.getElementById('dashboard-layout').style.display === 'none') switchMode('workflows');
        return;
    }

    const currentBlock = blocks[workflowState.currentBlockIndex];

    if (workflowState.currentCycle >= currentBlock.cycles) {
        workflowState.currentBlockIndex++;
        workflowState.currentCycle = 0;
        startNextWorkflowBlock();
        return;
    }

    workflowState.currentCycle++;
    sharedState.workflowMode = currentBlock.type;

    // Execute Break Block if it is next in the Workflow
    if (currentBlock.type === 'break') {
        stage('workflow-break','Workflow break',false);
        const durationSecs = (currentBlock.duration || 5) * 60;

        // Ensure timer is registered in main BEFORE showing the popup
        ipcRenderer.send('start-timer', { id: 'workflow-break', seconds: durationSecs });

        ipcRenderer.send('show-break-popup', { 
            timerId: 'workflow-break',
            type: 'Break', 
            duration: durationSecs, 
            fullScreen: currentBlock.blocksScreen,
            autoStart: true 
        });

        if (!currentBlock.blocksScreen) {
            ipcRenderer.send('open-timer-window', 'workflow-break');
            ipcRenderer.send('update-timer-window', {
                type: 'workflow-break',
                phase: 'Break',
                timeLeft: formatTime(durationSecs),
                percent: 100
            });
        }
        return;
    }

    const modeMap = {
        'pomo': 'pomo-style',
        'sprint': 'micro-sprint',
        'repeating': 'repeating-reminders'
    };

    if (document.getElementById('dashboard-layout').style.display === 'none') switchMode(modeMap[currentBlock.type]);

    requestAnimationFrame(() => {
        if (!workflowState.isWorkflowRunning) return;
        setPresetAndStart(currentBlock.type, currentBlock.presetKey);
    }); // slight delay to ensure UI updates after switching modes
}

// Track listeners to prevent duplicates and enable cleanup
let engineListenersInitialized = false;
let cleanupTimerTick = null;
let cleanupTimerEvent = null;

export function setupEngineListeners() {
    // Prevent duplicate listener registration
    if (engineListenersInitialized) {
        return;
    }

    sharedState.stopWorkflow = () => {
        if (!workflowState.isWorkflowRunning) return;
        stopWorkflow();
        switchMode('workflows');
    };

    if (startWorkflowBtn) {
        startWorkflowBtn.addEventListener('click', () => {
            if (workflowState.isWorkflowRunning) {
                sharedState.stopWorkflow();
                return;
            }
            if (workflowBlocks.length === 0) {
                customAlert('Add at least one block to the building stack first.');
                return;
            }
            // Run from a copy so edits to the builder can't change a running workflow.
            workflowState.runBlocks = structuredClone(workflowBlocks);
            workflowState.startedAt = Date.now();
            workflowState.isWorkflowRunning = true;
            sharedState.isWorkflowRunning = true;
            sharedState.triggerNextWorkflowBlock = () => {
                endStage('workflow');
                clearTimeout(nextStepTimeout);
                nextStepTimeout = setTimeout(startNextWorkflowBlock, 500);
            };
            workflowState.currentBlockIndex = 0;
            workflowState.currentCycle = 0;
            setModeRunning('config-workflows', startWorkflowBtn, true);
            startNextWorkflowBlock();
        });
    }

    cleanupTimerTick = ipcRenderer.on('timer-tick', (batchedTicks) => {
        const data = batchedTicks.find(t => t.id === 'workflow-break');
        if (data) {
            const currentBlock = workflowState.runBlocks[workflowState.currentBlockIndex];
            if (currentBlock && currentBlock.type === 'break') {
                ipcRenderer.send('update-timer-window', {
                    type: 'workflow-break',
                    phase: 'Break',
                    timeLeft: formatTime(data.remaining),
                    percent: data.total > 0 ? (data.remaining / data.total) * 100 : 0
                });
            }
        }
    });

    cleanupTimerEvent = ipcRenderer.on('timer-event', (payload) => {
        if (payload.type === 'workflow-break' && payload.event === 'complete') {
            playChime('session-start');
            showOSNotification('start');
            ipcRenderer.send('close-popup', 'workflow-break');
            ipcRenderer.send('close-fullscreen', 'workflow-break');
            ipcRenderer.send('close-timer-window', 'workflow-break');
            
            if (workflowState.isWorkflowRunning || sharedState.isWorkflowRunning) {
                sharedState.triggerNextWorkflowBlock?.();
            }
        }
    });

    engineListenersInitialized = true;
}

export function cleanupEngineListeners() {
    if (!engineListenersInitialized) return;
    
    if (typeof cleanupTimerTick === 'function') {
        cleanupTimerTick();
    }
    if (typeof cleanupTimerEvent === 'function') {
        cleanupTimerEvent();
    }
    
    engineListenersInitialized = false;
    cleanupTimerTick = null;
    cleanupTimerEvent = null;
}
