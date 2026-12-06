import { store } from './storage.js';

let totalFocusTime = 0; // in minutes
let completedRounds = 0;
let dailyStats = {}; // { "YYYY-MM-DD": minutes }
let sessionHistory = []; // [{ time, mode, duration }]

// Daily chart buckets in older profiles use UTC. Use completion timestamps for the
// home screen's local day, then keep its total independently of the 50-entry history.
let todayProgress;
let midnightTimer;

function localDay(date) {
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-');
}

function progressFor(now) {
    const day = localDay(now);
    if (todayProgress?.day !== day) {
        const entries = sessionHistory.filter(entry => localDay(new Date(entry.time)) === day);
        todayProgress = {
            day,
            minutes: entries.reduce((total, entry) => total + (Number(entry.duration) || 0), 0),
            completed: entries.length > 0,
            // On upgrade the old history can be missing earlier sessions from today.
            partial: entries.length === 50 && completedRounds > 50
        };
    }
    return todayProgress;
}

function renderHomeProgress() {
    const now = new Date();
    const progress = progressFor(now);
    const link = document.getElementById('home-progress');
    document.getElementById('home-prompt').hidden = progress.completed;
    link.hidden = !progress.completed;
    if (progress.completed) {
        const unit = progress.minutes === 1 ? 'minute' : 'minutes';
        link.textContent = progress.minutes
            ? `${progress.partial ? 'At least ' : ''}${progress.minutes} ${unit} focused today`
            : 'Focus session completed today';
    }
    clearTimeout(midnightTimer);
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    midnightTimer = setTimeout(renderHomeProgress, midnight - now);
}

export async function initStats() {
    totalFocusTime = await store.get('totalFocusTime', 0);
    completedRounds = await store.get('completedRounds', 0);
    dailyStats = await store.get('dailyStats', {});
    sessionHistory = await store.get('sessionHistory', []);
    todayProgress = await store.get('dashboardFocusToday', null);
    document.getElementById('home-progress').addEventListener('click', () => {
        document.querySelector('[data-modal="modal-focus-stats"]').click();
    });
    window.addEventListener('focus', renderHomeProgress);
    document.addEventListener('visibilitychange', renderHomeProgress);
    await updateStatsUI();
}

export async function updateStatsUI() {
    const statTotalTimeEl = document.getElementById('stat-total-time');
    const statRoundsEl = document.getElementById('stat-rounds');
    if (statTotalTimeEl) statTotalTimeEl.innerText = `${totalFocusTime}m`;
    if (statRoundsEl) statRoundsEl.innerText = completedRounds;
    renderHomeProgress();
    renderHistory();
}

export function renderHistory() {
    const sessionHistoryLog = document.getElementById('session-history-log');
    if (!sessionHistoryLog) return;

    sessionHistoryLog.textContent = '';

    if (sessionHistory.length === 0) {
        const emptyDiv = document.createElement('div');
        emptyDiv.style.color = 'var(--timer-subtext)';
        emptyDiv.style.textAlign = 'center';
        emptyDiv.textContent = 'No history yet.';
        sessionHistoryLog.appendChild(emptyDiv);
        return;
    }

    sessionHistory.slice().reverse().forEach(session => {
        const row = document.createElement('div');
        row.style.borderBottom = '1px solid var(--border-color)';
        row.style.padding = '8px 0';

        const modeDiv = document.createElement('div');
        modeDiv.style.fontWeight = 'bold';
        modeDiv.style.color = 'var(--timer-text)';
        modeDiv.textContent = String(session.mode || 'Focus Session');

        const metaDiv = document.createElement('div');
        metaDiv.style.display = 'flex';
        metaDiv.style.justifyContent = 'space-between';
        metaDiv.style.color = 'var(--timer-subtext)';
        metaDiv.style.fontSize = '0.8rem';

        const timeSpan = document.createElement('span');
        timeSpan.textContent = new Date(session.time).toLocaleString();

        const durationSpan = document.createElement('span');
        durationSpan.textContent = `${Number(session.duration) || 0}m focused`;

        metaDiv.appendChild(timeSpan);
        metaDiv.appendChild(durationSpan);
        row.appendChild(modeDiv);
        row.appendChild(metaDiv);
        sessionHistoryLog.appendChild(row);
    });
}

export function recordFocusSession(minutes, mode = 'Focus Session') {
    const now = new Date();
    const progress = progressFor(now);
    progress.minutes += minutes;
    progress.completed = true;
    totalFocusTime += minutes;
    completedRounds += 1;
    
    sessionHistory.push({
        time: now.toISOString(),
        mode: mode,
        duration: minutes
    });
    
    if (sessionHistory.length > 50) sessionHistory.shift();
    
    const today = now.toISOString().split('T')[0];
    dailyStats[today] = (dailyStats[today] || 0) + minutes;
    
    store.setMultiple({ totalFocusTime, completedRounds, sessionHistory, dailyStats, dashboardFocusToday: progress });

    updateStatsUI();
    renderChart();
}

let statsChartInstance = null;
export function renderChart() {
    const canvas = document.getElementById('statsChart');
    if (!canvas?.parentElement.clientWidth) return;
    const ctx = canvas.getContext('2d');
    
    const labels = [];
    const data = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const dateStr = d.toISOString().split('T')[0];
        labels.push(d.toLocaleDateString('en-US', { weekday: 'short' }));
        data.push(dailyStats[dateStr] || 0);
    }

    if (statsChartInstance) {
        statsChartInstance.resize();
        statsChartInstance.data.labels = labels;
        statsChartInstance.data.datasets[0].data = data;
        statsChartInstance.update();
        return;
    }

    if (typeof Chart === 'undefined') return;

    statsChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Focus Minutes',
                data: data,
                backgroundColor: 'rgba(106, 17, 203, 0.6)',
                borderColor: 'rgba(106, 17, 203, 1)',
                borderWidth: 1
            }]
        },
        options: {
            scales: {
                y: { beginAtZero: true }
            },
            responsive: true,
            maintainAspectRatio: false
        }
    });
}
