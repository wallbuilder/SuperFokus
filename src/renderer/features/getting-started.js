import { store } from '../utils/storage.js';
import { ipcRenderer } from '../utils/ipc.js';
import { openModal, closeModal } from '../ui/modals.js';
import { repeatingState } from './repeating.js';
import { workflowState } from './workflows/workflows-state.js';
import { initReminderPreview } from './reminder-preview.js';

const byId = id => document.getElementById(id);
const steps = [
    ['Choose a mode', 'Select Repeating Reminders to open a sample focus nudge.'],
    ['Adjust a preset', 'Change Popups per reminder and watch the summary update below.'],
    ['Preview one round', 'Select Preview one round to test it, then click Dismiss preview.'],
    ['Quick Start', 'Launch your pinned preset in one click, or select Change preset anytime.']
];

export async function initGettingStarted(returnToHome, switchMode) {
    const refresh = initReminderPreview();
    const invitation = byId('tour-invitation');
    const guide = byId('tour-guide');
    const header = document.querySelector('header');
    const tile = document.querySelector('[data-mode="repeating-reminders"]');
    const countGroup = byId('popups-count-container');
    const preview = byId('reminder-preview');
    const summary = byId('reminder-summary');
    const quick = byId('quick-start-tile');
    const footer = byId('tour-footer');
    const dots = [...byId('tour-dots').children];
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
    let rafId = 0;

    // Mount popover on body so fixed positioning is viewport-relative and never shifts page layout.
    document.body.append(guide);

    // Keep practice on real controls while marking leaf sibling subtrees inert for spotlight dimming.
    function restrictTo(parent, interactive, spotlighted) {
        for (const el of parent.children) {
            if (interactive.includes(el) || el.inert) continue;
            if (spotlighted.some(node => el !== node && el.contains(node))) {
                restrictTo(el, interactive, spotlighted);
            } else {
                el.inert = true;
                restricted.push(el);
            }
        }
    }

    function clearStep() {
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
        }
        for (const el of restricted) el.inert = false;
        restricted = [];
        summary.classList.remove('tour-companion');
        targets.forEach(el => el.classList.remove('tour-target'));
        ipcRenderer.send('dismiss-reminder-preview');
    }

    function minGuideTop() {
        return Math.max(12, Math.round((header ? header.getBoundingClientRect().bottom : 0) + 12));
    }

    function scrollTargetIntoView() {
        const target = targets[step];
        if (!target) return;
        const minTop = minGuideTop();
        const vh = document.documentElement.clientHeight;
        const gh = guide.offsetHeight;
        const gap = 14;

        if (step === 0) {
            window.scrollTo(0, 0);
            return;
        }
        if (step === 1) {
            const desiredTop = minTop + gh + gap + 8;
            const delta = target.getBoundingClientRect().top - desiredTop;
            if (Math.abs(delta) > 4) window.scrollBy(0, delta);
            return;
        }
        if (step === 2) {
            const rect = target.getBoundingClientRect();
            const idealCenter = (vh + minTop + gh) / 2 - rect.height / 2;
            const desiredTop = Math.max(minTop + gh + gap + 8, Math.min(vh - rect.height - 20, idealCenter));
            const delta = rect.top - desiredTop;
            if (Math.abs(delta) > 4) window.scrollBy(0, delta);
            return;
        }
        const rect = target.getBoundingClientRect();
        if (rect.top < minTop || rect.bottom > vh - 16) {
            target.scrollIntoView({ block: 'center', behavior: 'auto' });
        }
    }

    function positionGuide() {
        if (step < 0 || guide.hidden) return;
        const target = targets[step];
        if (!target) return;
        const rect = target.getBoundingClientRect();
        const gw = guide.offsetWidth;
        const gh = guide.offsetHeight;
        const vw = document.documentElement.clientWidth;
        const vh = document.documentElement.clientHeight;
        const minTop = minGuideTop();
        const margin = 12;
        const gap = 14;

        const preferAbove = step === 1 || step === 2;
        const fitsAbove = rect.top - gap - gh >= minTop;
        const fitsBelow = rect.bottom + gap + gh <= vh - margin;

        let placement;
        let top;
        let left;

        if (!fitsAbove && !fitsBelow && vw - rect.right - gap - margin >= gw) {
            placement = 'right';
            left = Math.round(rect.right + gap);
            top = Math.round(rect.top + (rect.height - gh) / 2);
        } else if (!fitsAbove && !fitsBelow && rect.left - gap - margin >= gw) {
            placement = 'left';
            left = Math.round(rect.left - gap - gw);
            top = Math.round(rect.top + (rect.height - gh) / 2);
        } else if (preferAbove && (fitsAbove || !fitsBelow)) {
            placement = 'top';
            top = rect.top - gap - gh;
        } else if (!preferAbove && fitsBelow) {
            placement = 'bottom';
            top = rect.bottom + gap;
        } else if (fitsAbove) {
            placement = 'top';
            top = rect.top - gap - gh;
        } else {
            placement = 'bottom';
            const bottomEdge = step === 1 ? Math.max(rect.bottom, summary.getBoundingClientRect().bottom) : rect.bottom;
            top = bottomEdge + gap;
        }

        top = Math.min(Math.max(minTop, Math.round(top)), Math.max(minTop, vh - gh - margin));
        const centerX = rect.left + rect.width / 2;
        if (left == null) {
            left = Math.min(Math.max(margin, Math.round(centerX - gw / 2)), Math.max(margin, vw - gw - margin));
        }
        const arrowX = Math.min(Math.max(20, Math.round(centerX - left)), Math.max(20, gw - 20));

        guide.style.top = top + 'px';
        guide.style.left = left + 'px';
        guide.dataset.placement = placement;
        guide.style.setProperty('--tour-arrow-x', arrowX + 'px');
    }

    function schedulePosition() {
        if (step < 0 || guide.hidden || rafId) return;
        rafId = requestAnimationFrame(() => {
            rafId = 0;
            positionGuide();
        });
    }

    function showStep(index) {
        clearStep();
        step = index;
        document.body.classList.add('tour-active');
        document.body.dataset.tourStep = String(step);
        if (step === 0 || step === 3) returnToHome();
        else switchMode('repeating-reminders');

        targets[step].classList.add('tour-target');
        summary.classList.toggle('tour-companion', step === 1);
        byId('tour-step').textContent = 'Step ' + (step + 1) + ' of 4 · ' + steps[step][0];
        byId('tour-instruction').textContent = steps[step][1] +
            (step === 3 ? ' Pinned: ' + byId('quick-start-name').textContent + '.' : '');
        footer.hidden = step === 0;
        byId('tour-back').hidden = step === 0;
        byId('tour-next').hidden = step === 0;
        byId('tour-next').textContent = step === 3 ? 'Finish tour' : 'Next';
        dots.forEach((dot, i) => dot.classList.toggle('active', i === step));
        guide.hidden = false;

        scrollTargetIntoView();
        positionGuide();

        const interactive = [guide];
        if (step < 3) interactive.push(targets[step]);
        if (step === 1) interactive.push(summary);
        const spotlighted = step === 3 ? [guide, targets[3]] : interactive;
        restrictTo(document.body, interactive, spotlighted);
        byId('tour-step').focus({ preventScroll: true });
    }

    function start(replay) {
        const busy = repeatingState.isRepeatingRunning || workflowState.isWorkflowRunning;
        byId('tour-busy').hidden = !busy;
        if (busy) {
            if (!replay) {
                openModal('modal-customization', byId('take-tour'));
                document.querySelector('[data-tab="tab-advanced"]').click();
                byId('replay-tour').focus();
            }
            return;
        }
        previousMode = document.querySelector('.config-section.active')?.id.slice(7);
        fromSettings = replay;
        invitation.hidden = true;
        closeModal('modal-customization', { restoreFocus: false });
        wasOpen = options.open;
        options.open = true;
        const originalInfinite = byId('infinite-rounds').checked;
        const previousPopup = popupInputs.find(input => input.checked) || popupInputs[0];
        const values = {
            'repeating-presets': 'custom', 'reminder-interval': '0', 'reminder-interval-seconds': '30',
            'reminder-rounds': '3', 'finite-rounds': true, 'reminder-autoclose': '10',
            'reminder-message': 'Take a breath and check your focus.', 'reminder-popup-size': 'medium', 'preview-sound': false
        };
        snapshot = Object.entries(values).map(([id, sample]) => {
            const el = byId(id);
            const prop = ['checkbox', 'radio'].includes(el.type) ? 'checked' : 'value';
            const original = el[prop];
            el[prop] = sample;
            return { el, prop, original };
        });
        snapshot.push({ el: previousPopup, prop: 'checked', original: true });
        snapshot.push({ el: byId('infinite-rounds'), prop: 'checked', original: originalInfinite });
        popupInputs[0].checked = true;
        refresh();
        showStep(0);
    }

    function finish() {
        clearStep();
        document.body.classList.remove('tour-active');
        delete document.body.dataset.tourStep;
        for (const { el, prop, original } of snapshot) el[prop] = original;
        byId('infinite-rounds').dispatchEvent(new Event('change'));
        options.open = wasOpen;
        refresh();
        step = -1;
        guide.hidden = true;
        if (previousMode) switchMode(previousMode);
        else returnToHome();
        if (fromSettings) {
            openModal('modal-customization', byId('replay-tour'));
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
    window.addEventListener('scroll', schedulePosition, { capture: true, passive: true });
    window.addEventListener('resize', schedulePosition, { passive: true });
    window.addEventListener('keydown', event => {
        if (step >= 0 && event.key === 'Escape') { event.preventDefault(); finish(); }
    });

    if (await store.get('gettingStartedInvitation') === 'pending') {
        invitation.hidden = false;
        store.set('gettingStartedInvitation', 'shown');
    }
}
