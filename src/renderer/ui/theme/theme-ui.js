import { store } from '../../utils/storage.js';
import * as engine from './theme-engine.js';
import { modeNames } from './theme-config.js';

const el = id => document.getElementById(id);
const choice = mode => el('theme-radio-' + mode);

export async function initTheme() {
    const modal = el('modal-customization');
    const first = el('custom-toggle-state-1');
    const second = el('custom-toggle-state-2');
    const visible = el('toggle-header-dark-mode-switch');
    const transition = el('theme-transition');
    const defaults = { themeMode:'light', customToggleState1:'light', customToggleState2:'dark',
        showHeaderDarkModeToggle:true, themeTransition:'fade' };
    const saved = { ...defaults };
    await Promise.all(Object.keys(saved).map(async key => {
        saved[key] = await store.get(key, defaults[key]);
    }));
    let active;
    function preview(mode, animate = true) {
        const root = document.documentElement;
        active?.skipTransition();
        active = null;
        root.dataset.motion = transition.value;
        const apply = () => {
            root.classList.add('applying-theme');
            engine.setCurrentThemeMode(mode);
            engine.applyTheme();
            void document.body.offsetWidth;
            root.classList.remove('applying-theme');
        };
        if (!animate || mode === engine.currentThemeMode || transition.value === 'none' ||
            matchMedia('(prefers-reduced-motion: reduce)').matches || !document.startViewTransition) {
            apply();
            return;
        }
        const next = document.startViewTransition(() => { if (active === next) apply(); });
        active = next;
        next.finished.finally(() => { if (active === next) active = null; });
    }
    function restore(animate = true) {
        first.value = saved.customToggleState1;
        second.value = saved.customToggleState2;
        visible.checked = saved.showHeaderDarkModeToggle;
        transition.value = saved.themeTransition;
        engine.setCustomToggleState1(first.value);
        engine.setCustomToggleState2(second.value);
        engine.setShowHeaderDarkModeToggle(visible.checked);
        engine.applyHeaderToggleVisibility();
        (choice(saved.themeMode) || choice('light')).checked = true;
        preview(choice(saved.themeMode) ? saved.themeMode : 'light', animate);
    }
    restore(false);
    for (const mode of Object.keys(modeNames)) {
        choice(mode).onchange = () => preview(mode);
    }
    visible.onchange = () => {
        engine.setShowHeaderDarkModeToggle(visible.checked);
        engine.applyHeaderToggleVisibility();
    };
    el('theme-toggle').onclick = () => {
        saved.themeMode = saved.themeMode === saved.customToggleState1 ? saved.customToggleState2 : saved.customToggleState1;
        store.set('themeMode', saved.themeMode);
        restore();
    };
    function save() {
        Object.assign(saved, {
            themeMode: modal.querySelector('[name=theme-selection]:checked').value,
            customToggleState1:first.value, customToggleState2:second.value,
            showHeaderDarkModeToggle:visible.checked, themeTransition:transition.value
        });
        for (const [key, value] of Object.entries(saved)) store.set(key, value);
        restore(false);
        el('theme-saved').textContent = 'Saved';
    }
    modal.onchange = () => { el('theme-saved').textContent = ''; };
    el('save-theme-settings-btn').onclick = save;
    el('theme-close').onclick = () => { save(); modal.querySelector('.modal-close').click(); };
    new MutationObserver(() => {
        if (!modal.classList.contains('active')) {
            el('theme-saved').textContent = '';
            restore();
        }
    }).observe(modal, {attributes:true,attributeFilter:['class']});
}
