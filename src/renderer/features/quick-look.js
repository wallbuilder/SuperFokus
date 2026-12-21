import { ipcRenderer } from '../utils/ipc.js';
import { pomoState, stopPomoStyle } from './pomo-timer.js';
import { sprintState, stopSprintMode } from './micro-sprint.js';
import { stopRepeatingReminders } from './repeating.js';
import { stopFlowState } from './flow-state.js';
import './health-mode.js';
import { workflowState, workflowBlocks } from './workflows/workflows-state.js';
import { stopWorkflow } from './workflows/workflows-engine.js';

const names = { pomo: 'Pomo Style', sprint: 'Micro-Task Sprint', repeating: 'Repeating Reminders',
    flow: 'Flow State Stopwatch', workflow: 'Workflows', health: 'Health Mode' };
const stops = { pomo: stopPomoStyle, sprint: stopSprintMode, repeating: stopRepeatingReminders,
    flow: stopFlowState, workflow: stopWorkflow, health: () => document.getElementById('stop-health-btn').click() };
const field = id => document.getElementById('quick-' + id);
const picker = field('picker');
const pause = field('pause');
const stop = field('stop');
const started = new Map();
let snapshot = { timers: {}, health: null, blocker: 'Loading…' };
let manualSelection;
let selected;
let request = 0;

function details(id) {
    if (id === 'pomo') {
        const phase = pomoState.activePomoSequence[pomoState.currentPhaseIndex];
        return (phase?.type === 'break' ? 'Break' : 'Work') + ' · Round ' + (pomoState.currentRepeatCount + 1);
    }
    if (id === 'sprint') return sprintState.sprintTasks[sprintState.currentSprintTaskIndex] || 'Sprint task';
    if (id === 'repeating') return 'Until next reminder';
    if (id === 'flow') return 'Time elapsed';
    return '';
}

function sessions() {
    const entries = [];
    const block = workflowState.isWorkflowRunning && workflowBlocks[workflowState.currentBlockIndex];
    const workflowTimer = block?.type === 'break' ? 'workflow-break' : block?.type;
    const timers = snapshot.timers;
    for (const id of ['pomo', 'sprint', 'repeating', 'flow', 'workflow-break']) {
        const timer = timers[id];
        const workflow = id === workflowTimer;
        const waiting = (id === 'pomo' && pomoState.isPomoRunning) || (id === 'sprint' && sprintState.isSprintRunning);
        if (!timer && !waiting && !workflow) continue;
        const key = workflow ? 'workflow' : id;
        if (!started.has(key)) {
            started.set(key, workflow ? workflowState.startedAt : timer?.startedAt || Date.now());
        }
        const remaining = timer?.isRunning
            ? Math.max(0, Math.round((timer.endTime - Date.now()) / 1000))
            : timer?.remainingSeconds;
        const detail = workflow
            ? 'Step ' + (workflowState.currentBlockIndex + 1) + ' of ' + workflowBlocks.length + ' · ' + (names[id] || 'Break')
            : details(id);
        entries.push({ key, id, paused: timer && !timer.isRunning, waiting: !timer, detail,
            seconds: id === 'flow' && timer ? timer.totalSeconds - remaining : remaining,
            startedAt: started.get(key) });
    }
    const health = snapshot.health;
    if (health) {
        const reminders = health.reminders.map(r => ({ type: r.type, ms: health.paused ? r.remaining : r.deadline - Date.now() }));
        const next = reminders.sort((a,b) => a.ms-b.ms)[0];
        entries.push({ key: 'health', id: 'health', paused: health.paused, startedAt: health.startedAt,
            detail: next.type === 'eye' ? 'Until next eye break' : 'Until next posture check',
            seconds: Math.max(0, Math.ceil(next.ms / 1000)) });
    }
    for (const key of started.keys()) if (!entries.some(e => e.key === key)) started.delete(key);
    return entries.sort((a,b) => b.startedAt-a.startedAt);
}

function render() {
    const entries = sessions();
    if (!entries.some(e => e.key === manualSelection)) manualSelection = null;
    selected = entries.find(e => e.key === manualSelection) || entries[0];
    const keys = entries.map(e => e.key).join(',');
    if (picker.dataset.keys !== keys) {
        picker.replaceChildren(...entries.map(e => new Option(names[e.key], e.key)));
        picker.dataset.keys = keys;
    }
    picker.hidden = entries.length < 2;
    picker.value = selected?.key || '';
    field('mode').textContent = selected ? names[selected.key] : 'No active Fokus mode';
    const state = !selected ? '' : selected.waiting ? 'Between steps' : selected.paused ? 'Paused' : 'In progress';
    if (field('state').textContent !== state) field('state').textContent = state;
    const seconds = selected?.seconds;
    field('clock').textContent = seconds == null ? '' : Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0');
    field('detail').textContent = selected?.detail || '';
    if (!document.getElementById('site-card').dataset.state) field('blocker-state').textContent = snapshot.blocker;
    stop.disabled = !selected;
    pause.disabled = !selected || selected.waiting;
    pause.classList.toggle('resume', Boolean(selected?.paused));
    pause.title = selected?.paused ? 'Resume session' : 'Pause session';
    pause.setAttribute('aria-label', pause.title);
    const healthLabel = document.getElementById('health-status');
    healthLabel.textContent = snapshot.health?.paused ? 'Health Mode is paused.' : 'Health Mode is active! Running in background.';
}

async function refresh() {
    const version = ++request;
    const data = await ipcRenderer.invoke('quick-look-get');
    if (!data || version !== request) return;
    snapshot = data;
    render();
}

picker.addEventListener('change', () => { manualSelection = picker.value; render(); });
pause.addEventListener('click', () => {
    if (!selected || selected.waiting) return;
    const action = selected.paused ? 'resume' : 'pause';
    if (selected.id === 'health') ipcRenderer.send(action + '-health-mode');
    else ipcRenderer.send(action + '-timer', selected.id);
});
stop.addEventListener('click', () => { if (selected) stops[selected.key](); });
field('blocker').addEventListener('click', () => document.querySelector('[data-modal="modal-site-blocker"]').click());
window.addEventListener('workflow-session-changed', render);
ipcRenderer.on('timer-event', refresh);
ipcRenderer.on('quick-look-changed', refresh);
ipcRenderer.on('blocker-status', refresh);
ipcRenderer.on('blocker-error', refresh);
ipcRenderer.on('timer-tick', render);
setInterval(() => { if (snapshot.health && !document.hidden) render(); }, 1000);
refresh();
