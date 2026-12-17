import { store } from '../utils/storage.js';
import { timerState } from './TimerService.js';
import { workflowState, workflowBlocks, workflowPresets } from './workflows/workflows-state.js';

const defaultPin = 'pomo/quick-study';
const modes = [
    { id: 'pomo', name: 'Pomo Style', running: () => timerState.pomo.isPomoRunning },
    { id: 'sprint', name: 'Micro-Task Sprint', running: () => timerState.sprint.isSprintRunning },
    { id: 'repeating', name: 'Repeating Reminders', running: () => timerState.repeating.isRepeatingRunning },
    { id: 'workflow', name: 'Workflows', running: () => workflowState.isWorkflowRunning }
];

export async function initDashboard() {
    const selector = document.getElementById('quick-start-preset');
    const button = document.getElementById('quick-start');
    const caption = document.getElementById('quick-start-name');
    const descriptions = document.getElementById('show-mode-descriptions');
    const [storedPin, showDescriptions] = await Promise.all([
        store.get('dashboardQuickStart', defaultPin), store.get('dashboardModeDescriptions', true)
    ]);
    let pin = storedPin;
    const choices = new Map();

    function conflict({ mode, key }) {
        if (mode.running()) return mode.name + ' is already active';
        if (workflowState.isWorkflowRunning && workflowBlocks.some(block => block.type === mode.id)) {
            return 'This mode is in the active workflow';
        }
        if (mode.id === 'workflow') {
            const blocks = workflowPresets[key.slice('custom-preset-'.length)] || [];
            const busy = modes.find(other => other.running() && blocks.some(block => block.type === other.id));
            if (busy) return busy.name + ' is already active';
        }
        return '';
    }

    function renderShortcut() {
        const choice = choices.get(pin);
        const reason = conflict(choice);
        caption.textContent = reason ? choice.label + ' · ' + reason : choice.label;
        button.disabled = Boolean(reason);
    }

    function refreshChoices() {
        choices.clear();
        const groups = [];
        for (const mode of modes) {
            const group = document.createElement('optgroup');
            group.label = mode.name;
            const source = document.getElementById(mode.id + '-presets');
            for (const option of source.options) {
                if (option.value === 'custom' || !option.value) continue;
                const id = mode.id + '/' + option.value;
                const label = option.textContent.trim();
                choices.set(id, { mode, source, key: option.value, label });
                group.append(new Option(label, id));
            }
            if (group.children.length) groups.push(group);
        }
        selector.replaceChildren(...groups);
        if (!choices.has(pin)) {
            pin = defaultPin;
            store.set('dashboardQuickStart', pin);
        }
        selector.value = pin;
        renderShortcut();
    }

    function applyDescriptions() {
        document.getElementById('dashboard-layout').classList.toggle('hide-mode-descriptions', !descriptions.checked);
    }
    descriptions.checked = showDescriptions;
    applyDescriptions();
    descriptions.addEventListener('change', () => {
        applyDescriptions();
        store.set('dashboardModeDescriptions', descriptions.checked);
    });

    refreshChoices();
    // Preset editors rebuild their options after a save, rename or deletion.
    const observer = new MutationObserver(refreshChoices);
    for (const mode of modes) observer.observe(document.getElementById(mode.id + '-presets'), { childList: true });
    selector.addEventListener('change', () => {
        pin = selector.value;
        store.set('dashboardQuickStart', pin);
        renderShortcut();
    });
    document.getElementById('change-quick-start').addEventListener('click', () => {
        document.querySelector('[data-modal="modal-customization"]').click();
        document.querySelector('[data-tab="tab-dashboard"]').click();
        selector.focus();
    });
    button.addEventListener('click', () => {
        const choice = choices.get(pin);
        if (!conflict(choice)) {
            choice.source.value = choice.key;
            choice.source.dispatchEvent(new Event('change'));
            document.getElementById('start-' + choice.mode.id + '-btn').click();
        }
        renderShortcut();
    });
    window.electronAPI.on('timer-event', renderShortcut);
    window.addEventListener('workflow-session-changed', renderShortcut);
}
