import { setModeRunning, setPauseState } from '../utils/ui-helpers.js';
import { stage, endSession, discardSession } from '../utils/stats.js';
import { playChime } from '../utils/audio.js';
import { ipcRenderer } from '../utils/ipc.js';
import { MODE_NAMES } from '../utils/modes.js';

// Main-process timers are countdowns, so Flow runs back-to-back day-long
// segments and adds the finished ones to keep counting past 24 hours.
const SEGMENT_SECONDS = 86400;
// Sessions shorter than this are not worth a stats entry (flowstate guidelines).
const MIN_RECORDED_SECONDS = 60;

// --- Flow State ---
export const flowState = {
    isFlowRunning: false,
    isFlowPaused: false,
    flowStartTime: 0,
    completedSegmentsSeconds: 0,
    currentFlowElapsed: 0,
    totalChimeIntervalSeconds: 0,
    nextChimeSeconds: 0
};

const flowChimeIntervalInput = document.getElementById('flow-chime-interval');
const flowChimeIntervalSecondsInput = document.getElementById('flow-chime-interval-seconds');
const startFlowBtn = document.getElementById('start-flow-btn');
const pauseFlowBtn = document.getElementById('pause-flow-btn');
const flowTimerDisplay = document.getElementById('flow-timer-display');
const flowTimeElapsed = document.getElementById('flow-time-elapsed');

ipcRenderer.on('timer-tick', (ticks) => {
    const data = ticks.find(tick => tick.id === 'flow');
    if (data && flowState.isFlowRunning) {
        flowState.currentFlowElapsed = flowState.completedSegmentsSeconds + data.total - data.remaining;
        updateFlowDisplay(flowState.currentFlowElapsed);

        if (flowState.totalChimeIntervalSeconds > 0 && flowState.currentFlowElapsed >= flowState.nextChimeSeconds) {
            playChime();
            flowState.nextChimeSeconds += flowState.totalChimeIntervalSeconds;
        }
    }
});

ipcRenderer.on('timer-event', (payload) => {
    if (payload.type !== 'flow' || !flowState.isFlowRunning) return;
    if (payload.event === 'paused' || payload.event === 'resumed') {
        flowState.isFlowPaused = payload.event === 'paused';
        setPauseState(pauseFlowBtn, flowTimerDisplay, flowState.isFlowPaused);
    } else if (payload.event === 'complete') {
        // A day-long segment ended: bank it and keep the stopwatch going.
        flowState.completedSegmentsSeconds += SEGMENT_SECONDS;
        ipcRenderer.send('start-timer', { id: 'flow', seconds: SEGMENT_SECONDS });
    }
});

ipcRenderer.on('request-initial-timer-update', (type) => {
    if (type === 'flow' && flowState.isFlowRunning) {
        updateFlowDisplay(flowState.currentFlowElapsed);
    }
});

function formatFlowTime(elapsedSeconds) {
    const h = Math.floor(elapsedSeconds / 3600);
    const m = Math.floor((elapsedSeconds % 3600) / 60);
    const s = elapsedSeconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

function updateFlowDisplay(elapsedSeconds) {
    if (!flowTimeElapsed) return;
    const timeStr = formatFlowTime(elapsedSeconds);
    flowTimeElapsed.innerText = timeStr;
    ipcRenderer.send('update-timer-window', {
        type: 'flow',
        task: MODE_NAMES.flow,
        timeLeft: timeStr,
        isPaused: flowState.isFlowPaused
    });
}

function startFlowState() {
    if (flowState.isFlowRunning) return;
    stage('flow', MODE_NAMES.flow);
    flowState.isFlowRunning = true;
    flowState.isFlowPaused = false;
    setModeRunning('config-flow-state', startFlowBtn, true, pauseFlowBtn, flowTimerDisplay);
    if (flowTimerDisplay) flowTimerDisplay.classList.remove('hidden');

    flowState.flowStartTime = Date.now();
    flowState.completedSegmentsSeconds = 0;
    flowState.currentFlowElapsed = 0;
    const chimeIntervalMinutes = parseInt(flowChimeIntervalInput?.value, 10) || 0;
    const chimeIntervalSeconds = parseInt(flowChimeIntervalSecondsInput?.value, 10) || 0;
    flowState.totalChimeIntervalSeconds = Math.max(0, chimeIntervalMinutes * 60 + chimeIntervalSeconds);
    flowState.nextChimeSeconds = flowState.totalChimeIntervalSeconds;

    updateFlowDisplay(0);
    ipcRenderer.send('open-timer-window', 'flow');
    ipcRenderer.send('start-timer', { id: 'flow', seconds: SEGMENT_SECONDS });
}

function stopFlowState() {
    if (!flowState.isFlowRunning) return;
    flowState.isFlowRunning = false;
    flowState.isFlowPaused = false;
    setModeRunning('config-flow-state', startFlowBtn, false, pauseFlowBtn, flowTimerDisplay);
    if (flowTimerDisplay) flowTimerDisplay.classList.add('hidden');

    ipcRenderer.send('stop-timer', 'flow');
    ipcRenderer.send('close-timer-window', 'flow');

    // A stopwatch ends when you stop it, so a real session counts as completed.
    if (flowState.currentFlowElapsed < MIN_RECORDED_SECONDS) discardSession('flow');
    else endSession('flow', true);
}

export async function initFlow() {
    // Flow State has no presets; kept for the shared init pattern.
}

startFlowBtn?.addEventListener('click', () => {
    if (flowState.isFlowRunning) stopFlowState();
    else startFlowState();
});
pauseFlowBtn?.addEventListener('click', () => {
    ipcRenderer.send(flowState.isFlowPaused ? 'resume-timer' : 'pause-timer', 'flow');
});

export { startFlowState, stopFlowState };
