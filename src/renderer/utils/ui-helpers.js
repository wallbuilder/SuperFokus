export function setInputsLocked(sectionId, locked) {
    const section = document.getElementById(sectionId);
    if (!section) return;
    const inputs = section.querySelectorAll('input, select, textarea, button');
    inputs.forEach(input => {
        const text = input.textContent ? input.textContent.toLowerCase() : '';
        const isStopBtn = text.includes('stop') || input.id.includes('stop') || input.className.includes('stop');
        const isContinueBtn = text.includes('continue') || input.id.includes('continue') || input.className.includes('continue');
        const isPauseBtn = text.includes('pause') || input.id.includes('pause') || input.className.includes('pause');
        
        if (isStopBtn || isContinueBtn || isPauseBtn || input.hasAttribute('data-editable-while-running')) {
            input.disabled = false; // Always enabled
        } else {
            input.disabled = locked;
        }
    });
}

// Shared Start/Stop pattern: one button switches between "▶ Start <label>" and "■ Stop".
export function setStartStop(btn, running) {
    if (!btn) return;
    btn.classList.toggle('start-btn', !running);
    btn.classList.toggle('stop-btn', running);
    btn.textContent = running ? '■ Stop' : '▶ ' + (btn.dataset.label || 'Start');
}

// Shared Pause/Resume button state, plus the paused look on the timer display.
export function setPauseState(btn, display, paused) {
    if (btn) btn.textContent = btn.title = paused ? 'Resume' : 'Pause';
    display?.classList.toggle('paused', paused);
}

function viewSettingsButton(section, startBtn) {
    let view = section.querySelector('.view-settings-btn');
    if (!view) {
        view = document.createElement('button');
        view.type = 'button';
        view.className = 'view-settings-btn';
        view.dataset.editableWhileRunning = '';
        view.hidden = true;
        view.onclick = () => {
            const open = section.classList.toggle('settings-open');
            view.textContent = open ? 'Hide settings' : 'View settings';
            view.setAttribute('aria-expanded', open);
        };
        startBtn.parentElement.after(view);
    }
    return view;
}

// Locks, folds and relabels a mode section when it starts or stops.
export function setModeRunning(sectionId, startBtn, running, pauseBtn = null, display = null) {
    const section = document.getElementById(sectionId);
    if (!section) return;
    setStartStop(startBtn, running);
    if (pauseBtn) {
        pauseBtn.hidden = !running;
        pauseBtn.disabled = false;
        setPauseState(pauseBtn, display, false);
    }
    section.classList.toggle('mode-running', running);
    section.classList.remove('settings-open');
    const view = viewSettingsButton(section, startBtn);
    view.hidden = !running;
    view.textContent = 'View settings';
    view.setAttribute('aria-expanded', 'false');
    setInputsLocked(sectionId, running);
    // Let summaries and validation recompute (e.g. re-disable an invalid Start).
    section.dispatchEvent(new Event('change'));
}

export function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function escapeHtml(unsafe) {
    if (!unsafe || typeof unsafe !== 'string') return unsafe;
    return unsafe
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
