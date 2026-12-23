const ipcRenderer = window.electronAPI;

let timerSeconds = 0;
let timerId;
let standaloneTimer;
let isAutoStart = true;

const timerDisplay = document.getElementById('timer');
const nextBtn = document.getElementById('next-btn');

function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

ipcRenderer.on('set-theme', ({ mode } = {}) => {
    if (typeof mode !== 'string') return;
    document.body.dataset.theme = mode;
    for (const theme of ['dark','cyber-green','cyber-blue','cyber-lightblue','cyber-white','ice','minimalist']) {
        document.body.classList.toggle(theme+'-mode', theme === mode);
    }
});

ipcRenderer.on('set-fullscreen-data', (data) => {
    document.getElementById('title').innerText = `${data.type} Time`;
    clearInterval(standaloneTimer);
    timerId = data.timerId;
    nextBtn.style.display = 'none';
    timerSeconds = data.duration;
    isAutoStart = data.autoStart;
    
    updateDisplay();
    if (!timerId) {
        const deadline = Date.now() + timerSeconds * 1000;
        standaloneTimer = setInterval(() => {
            timerSeconds = Math.max(0, Math.round((deadline - Date.now()) / 1000));
            updateDisplay();
            if (!timerSeconds) {
                clearInterval(standaloneTimer);
                onTimerComplete();
            }
        }, 1000);
    }
});

function updateDisplay() {
    timerDisplay.innerText = formatTime(timerSeconds);
}

ipcRenderer.on('timer-tick', ticks => {
    const tick = ticks.find(item => item.id === timerId);
    if (!tick) return;
    timerSeconds = tick.remaining;
    updateDisplay();
    if (timerSeconds === 0) onTimerComplete();
});

function onTimerComplete() {
    if (isAutoStart) {
        // Automatically close when time is up if autostart is on
        // The main process usually handles this but we'll show button as fallback
    } else {
        nextBtn.style.display = 'block';
    }
}

nextBtn.addEventListener('click', () => {
    ipcRenderer.send('next-phase-triggered');
});
