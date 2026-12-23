import { stage, endSession } from '../utils/stats.js';
import { ipcRenderer } from '../utils/ipc.js';
import { setModeRunning } from '../utils/ui-helpers.js';

// --- Health Mode ---
const startHealthBtn = document.getElementById('start-health-btn');
const pauseHealthBtn = document.getElementById('pause-health-btn');
const healthEyeSaver = document.getElementById('health-eye-saver');
const healthPostureCheck = document.getElementById('health-posture-check');
const healthStatus = document.getElementById('health-status');

export const healthState = { isHealthRunning: false, isHealthPaused: false };

export const HEALTH_STATUS = {
    running: 'Health Mode is running in the background.',
    paused: 'Health Mode is paused.'
};

function showStatus() {
    if (!healthStatus) return;
    healthStatus.hidden = !healthState.isHealthRunning;
    healthStatus.textContent = healthState.isHealthPaused ? HEALTH_STATUS.paused : HEALTH_STATUS.running;
    healthStatus.classList.toggle('paused', healthState.isHealthPaused);
    if (pauseHealthBtn) pauseHealthBtn.textContent = pauseHealthBtn.title = healthState.isHealthPaused ? 'Resume' : 'Pause';
}

export function startHealthMode() {
    if (healthState.isHealthRunning || (!healthEyeSaver?.checked && !healthPostureCheck?.checked)) return;
    stage('health', [healthEyeSaver.checked && 'Eye Saver', healthPostureCheck.checked && 'Posture Check'].filter(Boolean).join(' · '), false);
    healthState.isHealthRunning = true;
    healthState.isHealthPaused = false;
    setModeRunning('config-health-mode', startHealthBtn, true, pauseHealthBtn);
    showStatus();
    ipcRenderer.send('start-health-mode', {
        eyeSaver: healthEyeSaver.checked,
        postureCheck: healthPostureCheck.checked,
        blockingMode: 'popup'
    });
}

export async function stopHealthMode() {
    if (!healthState.isHealthRunning) return;
    healthState.isHealthRunning = false;
    healthState.isHealthPaused = false;
    // Health Mode has no natural end: it counts as completed once a reminder was delivered.
    const snapshot = await ipcRenderer.invoke('quick-look-get').catch(() => null);
    endSession('health', (snapshot?.health?.delivered || 0) > 0);
    ipcRenderer.send('stop-health-mode');
    setModeRunning('config-health-mode', startHealthBtn, false, pauseHealthBtn);
    showStatus();
}

startHealthBtn?.addEventListener('click', () => {
    if (healthState.isHealthRunning) stopHealthMode();
    else startHealthMode();
});
pauseHealthBtn?.addEventListener('click', () => {
    ipcRenderer.send(healthState.isHealthPaused ? 'resume-health-mode' : 'pause-health-mode');
});

// Pause/resume can also come from Quick Look, so follow the main-process session.
ipcRenderer.on('quick-look-changed', async () => {
    if (!healthState.isHealthRunning) return;
    const snapshot = await ipcRenderer.invoke('quick-look-get').catch(() => null);
    if (!snapshot?.health || !healthState.isHealthRunning) return;
    healthState.isHealthPaused = Boolean(snapshot.health.paused);
    showStatus();
});
