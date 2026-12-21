import { store } from './storage.js';
import { ipcRenderer } from './ipc.js';
import { sharedState } from './state.js';
import { createRun, resume, pause, finish, secondsIn, archiveLegacy, dayKey, byDay } from './session-clock.mjs';

const modes = { repeating: 'Repeating Reminders', pomo: 'Pomo Style', sprint: 'Micro-Task Sprint',
    workflow: 'Workflow', flow: 'Flow State', health: 'Health Mode' };
const active = new Map();
const now = () => Date.now() / 1000;
const el = id => document.getElementById(id);
const dateTime = t => new Date(t * 1000).toLocaleString();
const sessions = [];
let archive, chart, days = {}, ready = false;

function duration(value) {
    const n = Math.round(value);
    return [Math.floor(n/3600) + 'h', Math.floor(n/60)%60 + 'm', n%60 + 's']
        .filter(unit => !unit.startsWith('0')).join(' ') || '0s';
}

function owner(type) {
    return sharedState.isWorkflowRunning && (sharedState.workflowMode === type || type === 'workflow-break')
        ? 'workflow' : type;
}

export function stage(type, label, focus = true, length = null) {
    const key = owner(type);
    const time = now();
    if (!active.has(key)) active.set(key, createRun(crypto.randomUUID(), modes[key], time));
    const run = active.get(key);
    pause(run, time);
    run.stages.push({ label, focus, length, start: time });
    if (focus) resume(run, time);
}

export function endStage(type, complete = true) {
    const run = active.get(owner(type));
    const entry = run?.stages.at(-1);
    if (!entry || entry.end != null) return;
    entry.end = now();
    entry.complete = complete;
    pause(run, entry.end);
    // Completed timer stages use the scheduled seconds, excluding IPC latency.
    if (complete && entry.focus && entry.length) {
        let remaining = entry.length;
        for (const span of run.segments) {
            if (span[0] < entry.start) continue;
            span[1] = Math.min(span[1], span[0] + remaining);
            remaining -= span[1] - span[0];
        }
    }
}

export function endSession(type, completed = false) {
    const key = owner(type);
    const run = active.get(key);
    if (!run) return;
    endStage(type, completed);
    if (key !== type) return;
    if (!finish(run, now(), completed)) return;
    active.delete(key);
    run.seconds = Math.round(run.seconds);
    sessions.push(run);
    if (ready) persist(run);
    updateStatsUI();
}

function persist(run) {
    store.set('focusRunsV2.' + run.id, run);
}

ipcRenderer.on('timer-event', ({type, event}) => {
    const run = active.get(owner(type));
    const current = run?.stages.at(-1);
    if (!current?.focus || current.end != null) return;
    if (event === 'paused') pause(run, now());
    if (event === 'resumed') resume(run, now());
});

export async function initStats() {
    try {
        archive = await archiveLegacy(store);
        const previous = Object.values(await store.get('focusRunsV2', {}));
        sessions.forEach(persist);
        sessions.unshift(...previous.sort((a,b) => a.end-b.end));
        ready = true;
    } catch (error) {
        el('stats-warning').textContent = 'Could not verify the stats archive. Previous data is intact. New activity is only available until exit.';
        console.error(error);
    }
    const goal = el('daily-goal');
    goal.value = await store.get('focusGoalMinutes', '');
    goal.onchange = () => {
        if (!goal.reportValidity()) return;
        store.set('focusGoalMinutes', goal.value);
        updateStatsUI();
    };
    el('stats-period').onchange = renderChart;
    el('history-link').onclick = () => {
        el('modal-focus-stats').classList.remove('active');
        el('modal-session-history').classList.add('active');
    };
    el('focus-today').onclick = () => {
        el('modal-focus-stats').classList.add('active');
        requestAnimationFrame(renderChart);
    };
    let today = dayKey(new Date());
    setInterval(() => {
        if (today !== dayKey(new Date())) {
            today = dayKey(new Date());
            updateStatsUI();
        }
    }, 30000);
    updateStatsUI();
}

function add(parent, tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
}

function history() {
    const log = el('session-history-log');
    log.replaceChildren();
    if (!sessions.length) add(log, 'p', 'No sessions yet.');
    for (const run of sessions.slice().reverse()) {
        const row = add(log, 'details', '');
        const status = run.completed ? 'Completed' : 'Interrupted';
        const time = run.mode === modes.health ? duration(run.end-run.start) + ' · Health activity' : duration(run.seconds) + ' focused';
        add(row, 'summary', run.mode + ' · ' + time + ' · ' + status);
        add(row, 'p', dateTime(run.start) + ' – ' + dateTime(run.end));
        const reminders = run.stages.filter(s => s.label === 'Reminder' && s.complete);
        if (reminders.length) add(row, 'p', 'Reminders delivered · ' + reminders.length + ' · Every ' + duration(reminders[0].length));
        for (const s of run.stages) {
            if (run.mode === modes.repeating) continue;
            add(row, 'div', s.label + ' · ' + duration(s.complete && s.length || (s.end ?? run.end) - s.start));
        }
    }
    const old = el('stats-archive');
    old.hidden = !archive;
    if (archive && !old.querySelector('p')) {
        add(old, 'p', (archive.totalFocusTime || 0) + ' minutes · ' + (archive.completedRounds || 0) + ' rounds · Excluded from current stats');
        for (const [day, minutes] of Object.entries(archive.dailyStats || {})) add(old, 'div', day + ' · ' + minutes + 'm');
        for (const item of archive.sessionHistory || []) add(old, 'div', new Date(item.time).toLocaleString() + ' · ' + item.mode + ' · ' + item.duration + 'm');
    }
}

function dateAgo(n) {
    const d = new Date();
    d.setDate(d.getDate()-n);
    return d;
}

export function updateStatsUI() {
    const focus = sessions.filter(r => r.mode !== modes.health);
    const intervals = focus.flatMap(r => r.segments);
    days = byDay(intervals);
    const today = days[dayKey(new Date())] || 0;
    const count = focus.filter(r => r.completed).length;
    let streak = 0;
    const offset = today ? 0 : 1;
    while (days[dayKey(dateAgo(streak + offset))]) streak++;
    const goal = Number(el('daily-goal').value) * 60;
    el('stat-today').textContent = duration(today);
    el('focus-today').textContent = duration(today) + ' focused today';
    el('stat-rounds').textContent = count;
    el('stat-streak').textContent = streak + (streak === 1 ? ' day' : ' days');
    el('stat-goal').textContent = goal ? Math.floor(today/goal*100) + '%' : 'Set a goal';
    el('stat-total-time').textContent = duration(secondsIn(intervals));
    const breakdown = el('mode-breakdown');
    breakdown.replaceChildren();
    const groups = Object.values(modes).map(mode => [mode,focus.filter(r=>r.mode === mode)])
        .filter(([,runs])=>runs.length).sort((a,b)=>b[1].length-a[1].length);
    const average = focus.reduce((n,r)=>n+r.seconds,0)/(focus.length || 1);
    const longest = intervals.reduce((n,[a,b])=>Math.max(n,b-a),0);
    add(breakdown,'p','Average session · ' + duration(average) + '   /   Longest uninterrupted · ' + duration(longest));
    add(breakdown,'p', count + ' completed · ' + (focus.length-count) + ' interrupted');
    for (const [mode,runs] of groups) add(breakdown,'div', mode + ' · ' + runs.length + ' sessions · ' + duration(secondsIn(runs.flatMap(r=>r.segments))) + (mode === groups[0][0] ? ' · Most used' : ''));
    const heat = el('focus-heat');
    heat.replaceChildren();
    const max = Math.max(1,...Object.values(days));
    for (let i=83; i>=0; i--) {
        const date = dateAgo(i), value = days[dayKey(date)] || 0;
        const cell = add(heat,'span','');
        cell.title = date.toLocaleDateString() + ' · ' + duration(value);
        cell.setAttribute('aria-label',cell.title);
        cell.style.opacity = value ? .35 + .65*value/max : .1;
    }
    history();
    renderChart();
}

export function renderChart() {
    if (typeof Chart === 'undefined' || !el('statsChart')?.parentElement.clientWidth) return;
    const labels = [], values = [];
    for (let i=Number(el('stats-period').value)-1; i>=0; i--) {
        const d = dateAgo(i);
        labels.push(d.toLocaleDateString(undefined,{day:'numeric',month:'short'}));
        values.push(Number(((days[dayKey(d)] || 0)/60).toFixed(2)));
    }
    const color = getComputedStyle(document.body).getPropertyValue('--accent-color').trim();
    chart?.destroy();
    chart = new Chart(el('statsChart'), {
        type:'bar', data:{ labels, datasets:[{label:'Focus minutes', data:values, backgroundColor:color}] },
        options:{animation:false, maintainAspectRatio:false, scales:{y:{beginAtZero:true}}}
    });
}