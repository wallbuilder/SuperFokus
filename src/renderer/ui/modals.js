import { renderChart } from '../utils/stats.js';

const FOCUSABLE_SELECTOR = [
    'button:not([disabled])',
    'a[href]',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    'summary',
    '[tabindex]:not([tabindex="-1"])'
].join(', ');

function getVisibleFocusable(container) {
    if (!container) return [];
    return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(el => {
        if (el.inert || el.closest('[hidden]')) return false;
        const style = window.getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden';
    });
}

// --- Custom Modal Alert Replacement ---
const customAlertModal = document.getElementById('custom-alert-modal');
const customAlertMsgEl = document.getElementById('custom-alert-message');
const customAlertOkBtn = document.getElementById('custom-alert-ok');

function customAlert(message) {
    return new Promise((resolve) => {
        const modal = customAlertModal || document.getElementById('custom-alert-modal');
        const msgEl = customAlertMsgEl || document.getElementById('custom-alert-message');
        const okBtn = customAlertOkBtn || document.getElementById('custom-alert-ok');
        const previousActive = document.activeElement;
        msgEl.textContent = message;
        modal.classList.add('active');
        modal.style.display = 'flex';
        syncModalInertState();
        okBtn.focus();
        function finishAlert() {
            modal.classList.remove('active');
            syncModalInertState();
            setTimeout(() => { modal.style.display = 'none'; }, 300);
            okBtn.removeEventListener('click', onOk);
            modal.removeEventListener('keydown', onKey);
            if (previousActive && previousActive.isConnected && typeof previousActive.focus === 'function') {
                previousActive.focus();
            }
            resolve();
        }
        function onOk() { finishAlert(); }
        function onKey(e) { if (e.key === 'Enter' || e.key === 'Escape') finishAlert(); }
        okBtn.addEventListener('click', onOk);
        modal.addEventListener('keydown', onKey);
    });
}

// --- Side Menu & Modals ---
const menuToggleBtn = document.getElementById('menu-toggle');
const sideMenu = document.getElementById('side-menu');
const menuIcon = menuToggleBtn.querySelector('.icon');

function toggleSidebar() {
    const extraModeModal = document.getElementById('choose-extra-mode');
    if (extraModeModal && extraModeModal.classList.contains('active')) {
        return; // Sidebar lockout
    }
    const isOpen = sideMenu.classList.toggle('open');
    menuToggleBtn.setAttribute('aria-expanded', String(isOpen));
    menuToggleBtn.setAttribute('aria-label', isOpen ? 'Close sidebar' : 'Open sidebar');
    menuIcon.textContent = isOpen ? '\u00d7' : '\u2630';
}

function closeSidebar() {
    if (sideMenu.classList.contains('open')) {
        const hadFocusInside = sideMenu.contains(document.activeElement);
        toggleSidebar();
        if (hadFocusInside) {
            menuToggleBtn?.focus();
        }
    }
}

menuToggleBtn.addEventListener('click', toggleSidebar);

// Modal Logic
const modalOverlays = document.querySelectorAll('.modal-overlay');
const menuItems = document.querySelectorAll('.menu-item');
const modalCloses = document.querySelectorAll('.modal-close');
const modalInertElements = new Set();
let lastModalTrigger = null;

function getBackgroundTargets() {
    return [
        sideMenu,
        document.querySelector('header'),
        document.querySelector('.container'),
        document.getElementById('github-link'),
        document.getElementById('version')
    ].filter(Boolean);
}

function syncModalInertState() {
    const anyActive = Array.from(modalOverlays).some(m => m.classList.contains('active'));
    if (anyActive && !document.body.classList.contains('tour-active')) {
        for (const target of getBackgroundTargets()) {
            if (!target.inert) {
                target.inert = true;
                modalInertElements.add(target);
            }
        }
    } else if (!anyActive && modalInertElements.size > 0) {
        if (!document.body.classList.contains('tour-active')) {
            for (const target of modalInertElements) {
                target.inert = false;
            }
        }
        modalInertElements.clear();
    }
}

function openModal(modalOrId, trigger = document.activeElement) {
    const modal = typeof modalOrId === 'string' ? document.getElementById(modalOrId) : modalOrId;
    if (!modal) return;

    if (trigger && trigger instanceof HTMLElement) {
        const triggerInsideModal = trigger.closest('.modal-overlay');
        if (!triggerInsideModal || !lastModalTrigger) {
            lastModalTrigger = trigger;
        }
    }

    // Close other standard modals first to prevent stacking
    modalOverlays.forEach(m => {
        if (m !== modal && m.id !== 'custom-alert-modal') {
            m.classList.remove('active');
        }
    });

    modal.classList.add('active');
    syncModalInertState();

    if (modal.id === 'modal-focus-stats') {
        requestAnimationFrame(renderChart);
    }

    const dialog = modal.querySelector('.modal-content') || modal;
    const focusables = getVisibleFocusable(dialog);
    const initial = focusables[0] || modal.querySelector('.modal-close') || dialog;
    if (initial && typeof initial.focus === 'function') {
        if (initial === dialog && !dialog.hasAttribute('tabindex')) {
            dialog.setAttribute('tabindex', '-1');
        }
        initial.focus({ preventScroll: true });
    }
}

function closeModal(modalOrId, { restoreFocus = true } = {}) {
    const modal = typeof modalOrId === 'string' ? document.getElementById(modalOrId) : modalOrId;
    if (!modal) return;
    const wasActive = modal.classList.contains('active');
    modal.classList.remove('active');
    syncModalInertState();

    if (!wasActive) return;
    const trigger = lastModalTrigger;
    const anyRemaining = Array.from(modalOverlays).some(m => m.classList.contains('active') && m.id !== 'custom-alert-modal');
    if (anyRemaining) return;

    lastModalTrigger = null;
    if (restoreFocus && trigger && trigger.isConnected && typeof trigger.focus === 'function') {
        if (sideMenu && sideMenu.contains(trigger) && !sideMenu.classList.contains('open')) {
            menuToggleBtn?.focus();
        } else {
            trigger.focus();
        }
    }
}

const modalClassObserver = new MutationObserver(syncModalInertState);
modalOverlays.forEach(m => {
    modalClassObserver.observe(m, { attributes: true, attributeFilter: ['class'] });
    if (m.id !== 'custom-alert-modal') {
        m.addEventListener('click', (e) => {
            if (e.target === m) {
                closeModal(m);
            }
        });
    }
});

// Smart sidebar closing logic:
// Closes sidebar when clicking outside, UNLESS a modal menu is currently active.
document.addEventListener('click', (e) => {
    const isSidebarOpen = sideMenu.classList.contains('open');
    if (!isSidebarOpen) return;

    const isClickInsideSidebar = sideMenu.contains(e.target);
    const isClickOnToggle = menuToggleBtn.contains(e.target);
    const isModalActive = Array.from(modalOverlays).some(modal => modal.classList.contains('active'));

    if (!isClickInsideSidebar && !isClickOnToggle && !isModalActive) {
        closeSidebar();
    }
});

menuItems.forEach(item => {
    item.addEventListener('click', () => {
        const modalId = item.getAttribute('data-modal');
        if (modalId) openModal(modalId, item);
    });
});

modalCloses.forEach(btn => {
    btn.addEventListener('click', () => {
        const modal = btn.closest('.modal-overlay');
        if (modal) closeModal(modal);
    });
});

// Close the active overlay modal with Escape and trap Tab focus within active modal dialogs.
document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]') || document.body.classList.contains('tour-active')) return;

    if (e.key === 'Escape') {
        const active = Array.from(modalOverlays).find(m => m.classList.contains('active') && m.id !== 'custom-alert-modal');
        if (!active) return;
        const closeBtn = active.querySelector('.modal-close');
        if (closeBtn) closeBtn.click();
        else closeModal(active);
        return;
    }

    if (e.key === 'Tab') {
        const alertModal = document.getElementById('custom-alert-modal');
        const active = (alertModal && alertModal.classList.contains('active'))
            ? alertModal
            : Array.from(modalOverlays).find(m => m.classList.contains('active'));
        if (!active) return;

        const container = active.querySelector('.modal-content') || active;
        const focusables = getVisibleFocusable(container);
        if (!focusables.length) {
            e.preventDefault();
            return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
            if (document.activeElement === first || !container.contains(document.activeElement)) {
                e.preventDefault();
                last.focus();
            }
        } else if (document.activeElement === last || !container.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
        }
    }
});

// Tab Logic
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

tabBtns.forEach(btn => {
    btn.addEventListener('keydown', event => {
        const i = Array.from(tabBtns).indexOf(btn);
        const positions = { ArrowLeft: (i + tabBtns.length - 1) % tabBtns.length,
            ArrowRight: (i + 1) % tabBtns.length, Home: 0, End: tabBtns.length - 1 };
        if (!(event.key in positions)) return;
        event.preventDefault();
        const next = tabBtns[positions[event.key]];
        next.click();
        next.focus();
    });
    btn.addEventListener('click', () => {
        tabBtns.forEach(b => {
            b.classList.toggle('active', b === btn);
            b.setAttribute('aria-selected', String(b === btn));
            b.tabIndex = b === btn ? 0 : -1;
        });
        tabContents.forEach(c => {
            c.classList.remove('active');
            c.style.display = 'none';
        });

        const targetId = btn.getAttribute('data-tab');
        const targetContent = document.getElementById(targetId);
        if (targetContent) {
            targetContent.classList.add('active');
            targetContent.style.display = 'block';
        }
    });
});

export { customAlert, closeSidebar, toggleSidebar, openModal, closeModal };
