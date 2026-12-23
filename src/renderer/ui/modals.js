import { renderChart } from '../utils/stats.js';

// --- Custom Modal Alert Replacement ---
const customAlertModal = document.getElementById('custom-alert-modal');
const customAlertMsgEl = document.getElementById('custom-alert-message');
const customAlertOkBtn = document.getElementById('custom-alert-ok');

function customAlert(message, options = {}) {
    return new Promise((resolve) => {
        const modal = customAlertModal || document.getElementById('custom-alert-modal');
        const msgEl = customAlertMsgEl || document.getElementById('custom-alert-message');
        const okBtn = customAlertOkBtn || document.getElementById('custom-alert-ok');
        let previousActive = document.activeElement;
        msgEl.textContent = message;
        modal.classList.add('active');
        modal.style.display = 'flex';
        okBtn.focus();
        function closeModal() {
            modal.classList.remove('active');
            setTimeout(() => { modal.style.display = 'none'; }, 300);
            okBtn.removeEventListener('click', onOk);
            modal.removeEventListener('keydown', onKey);
            if (previousActive && typeof previousActive.focus === 'function') {
                previousActive.focus();
            }
            resolve();
        }
        function onOk() { closeModal(); }
        function onKey(e) { if (e.key === 'Enter' || e.key === 'Escape') closeModal(); }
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
        toggleSidebar();
    }
}


menuToggleBtn.addEventListener('click', toggleSidebar);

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

// Modal Logic
const modalOverlays = document.querySelectorAll('.modal-overlay');
const menuItems = document.querySelectorAll('.menu-item');
const modalCloses = document.querySelectorAll('.modal-close');

let lastModalTrigger = null;

menuItems.forEach(item => {
    item.addEventListener('click', () => {
        const modalId = item.getAttribute('data-modal');
        const modal = document.getElementById(modalId);
        if (modal) {
            lastModalTrigger = item;
            // Close other modals first to prevent stacking
            modalOverlays.forEach(m => m.classList.remove('active'));
            modal.classList.add('active');
            if (modal.id === 'modal-focus-stats') requestAnimationFrame(renderChart);
        }
    });
});

// Close the active overlay modal with Escape (respecting native dialogs, customAlert, and the live tour).
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (document.querySelector('dialog[open]') || document.body.classList.contains('tour-active')) return;
    const active = Array.from(modalOverlays).find(m => m.classList.contains('active') && m.id !== 'custom-alert-modal');
    if (!active) return;
    const closeBtn = active.querySelector('.modal-close');
    if (closeBtn) closeBtn.click();
    else active.classList.remove('active');
    if (!active.classList.contains('active') && lastModalTrigger && typeof lastModalTrigger.focus === 'function') {
        lastModalTrigger.focus();
        lastModalTrigger = null;
    }
});

modalCloses.forEach(btn => {
    btn.addEventListener('click', () => {
        const modal = btn.closest('.modal-overlay');
        queueMicrotask(() => {
            if (modal && !modal.classList.contains('active') && lastModalTrigger && typeof lastModalTrigger.focus === 'function') {
                lastModalTrigger.focus();
                lastModalTrigger = null;
            }
        });
    });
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

export { customAlert, closeSidebar, toggleSidebar };
