import { store } from '../utils/storage.js';
import { ipcRenderer } from '../utils/ipc.js';
import { repeatingState } from './repeating.js';
import { workflowState } from './workflows/workflows-state.js';
import { initReminderPreview } from './reminder-preview.js';

const byId = id => document.getElementById(id);
const steps = [
    ['Choose a mode', 'Open Repeating Reminders to try a reminder that appears at regular intervals.'],
    ['Understand a preset', 'This sample runs every 30 seconds for 3 rounds. Try changing Popups per reminder and read the summary.'],
    ['Preview one round', 'Choose a placement, then select Preview one round. Dismiss preview closes the whole sample.'],
    ['Find Quick Start', 'Quick Start launches the preset named on its tile. Use Change preset whenever you want to pin another.']
];

export async function initGettingStarted(returnToHome, switchMode) {
    const refresh = initReminderPreview();
    const invitation = byId('tour-invitation');
    const guide = byId('tour-guide');
    const menu = byId('home-menu');
    const tile = menu.querySelector('[data-mode="repeating-reminders"]');
    const countGroup = byId('popups-count-container');
    const preview = byId('reminder-preview');
    const summary = byId('reminder-summary');
    const quick = byId('quick-start-tile');
    const targets = [tile, countGroup, preview, quick];
    let step = -1;
    let snapshot;
    const options = byId('repeating-options');
    let wasOpen;
    const popupInputs = [...byId('reminder-popups-count').querySelectorAll('input')];
    const version = await ipcRenderer.invoke('app-version');
    byId('startup-version').textContent = 'v' + version;
    byId('version').textContent = byId('about-version').textContent = 'SuperFokus v' + version;
    let previousMode;
    let fromSettings = false;
    let restricted = [];

    // Keep practice on the real controls, with unrelated actions unavailable by mouse or keyboard.
    function restrictTo(parent, allowed) {
        for (const el of parent.children) {
            if (allowed.includes(el) || el.inert) continue;
            if (allowed.some(control => el.contains(control))) restrictTo(el, allowed);
            else {
                el.inert = true;
                restricted.push(el);
            }
        }
    }

    function clearStep() {
        for (const el of restricted) el.inert = false;
        restricted = [];
        byId('repeating-setup').append(summary);
        targets.forEach(el => el.classList.remove('tour-target'));
        ipcRenderer.send('dismiss-reminder-preview');
    }

    function showStep(index) {
        clearStep();
        step = index;
        if (step === 0 || step === 3) returnToHome();
        else switchMode('repeating-reminders');
        const anchor = step === 1 ? countGroup : step === 2 ? preview : byId('dashboard-layout');
        anchor.before(guide);
        targets[step].classList.add('tour-target');
        byId('tour-step').textContent = 'Step ' + (step + 1) + ' of 4 · ' + steps[step][0];
        byId('tour-instruction').textContent = steps[step][1] +
            (step === 3 ? ' Your pin is ' + byId('quick-start-name').textContent + '.' : '');
        byId('tour-back').hidden = step === 0;
        byId('tour-next').hidden = step === 0;
        byId('tour-next').textContent = step === 3 ? 'Finish tour' : 'Next';
        guide.hidden = false;
        const allowed = [guide];
        if (step < 3) allowed.push(targets[step]);
        if (step === 1) {
            countGroup.after(summary);
            allowed.push(summary);
        }
        restrictTo(document.body, allowed);
        byId('tour-step').focus();
    }

    function start(replay) {
        const busy = repeatingState.isRepeatingRunning || workflowState.isWorkflowRunning;
        byId('tour-busy').hidden = !busy;
        if (busy) {
            if (!replay) {
                byId('modal-customization').classList.add('active');
                document.querySelector('[data-tab="tab-advanced"]').click();
                byId('replay-tour').focus();
            }
            return;
        }
        previousMode = document.querySelector('.config-section.active')?.id.slice(7);
        fromSettings = replay;
        invitation.hidden = true;
        byId('modal-customization').classList.remove('active');
        wasOpen = options.open;
        options.open = true;
        const originalInfinite = byId('infinite-rounds').checked;
        const values = {
            'repeating-presets': 'custom', 'reminder-interval': '0', 'reminder-interval-seconds': '30',
            'reminder-rounds': '3', 'finite-rounds': true, 'reminder-autoclose': '10',
            'reminder-message': 'Take a breath and check your focus.', 'preview-position': 'random', 'preview-sound': false
        };
        snapshot = Object.entries(values).map(([id, sample]) => {
            const el = byId(id);
            const prop = ['checkbox','radio'].includes(el.type) ? 'checked' : 'value';
            const original = el[prop];
            el[prop] = sample;
            return { el, prop, original };
        });
        snapshot.push({el: popupInputs.find(input => input.checked), prop: 'checked', original: true});
        snapshot.push({el: byId('infinite-rounds'), prop: 'checked', original: originalInfinite});
        popupInputs[1].checked = true;
        refresh();
        showStep(0);
    }

    function finish() {
        clearStep();
        for (const { el, prop, original } of snapshot) el[prop] = original;
        byId('infinite-rounds').dispatchEvent(new Event('change'));
        options.open = wasOpen;
        refresh();
        step = -1;
        guide.hidden = true;
        byId('dashboard-layout').before(guide);
        if (previousMode) switchMode(previousMode);
        else returnToHome();
        if (fromSettings) {
            byId('modal-customization').classList.add('active');
            byId('replay-tour').focus();
        } else tile.focus();
    }

    byId('take-tour').onclick = () => start(false);
    const confirmation = byId('replay-confirm');
    byId('replay-tour').onclick = () => {
        if (repeatingState.isRepeatingRunning || workflowState.isWorkflowRunning) return start(true);
        byId('tour-busy').hidden = true;
        confirmation.returnValue = '';
        confirmation.showModal();
    };
    confirmation.querySelector('form').onsubmit = event => {
        event.preventDefault();
        confirmation.close();
        if (event.submitter?.value === 'start') start(true);
    };
    byId('skip-tour').onclick = () => { invitation.hidden = true; tile.focus(); };
    byId('tour-exit').onclick = finish;
    byId('tour-next').onclick = () => step === 3 ? finish() : showStep(step + 1);
    byId('tour-back').onclick = () => showStep(step - 1);
    tile.addEventListener('click', () => { if (step === 0) showStep(1); });
    window.addEventListener('keydown', event => {
        if (step >= 0 && event.key === 'Escape') { event.preventDefault(); finish(); }
    });

    menu.prepend(invitation);
    if (await store.get('gettingStartedInvitation') === 'pending') {
        invitation.hidden = false;
        store.set('gettingStartedInvitation', 'shown');
    }
}
