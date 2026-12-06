import { modeNames } from './theme-config.js';

const themeClasses = Object.keys(modeNames).filter(mode => mode !== 'light').map(mode => mode + '-mode');
let appliedMode;
let requestedMode;
let transition;
let revision = 0;
let customProperties = [];

export function applyWindowTheme({ mode, colors = {} }, updateControls) {
    if (mode === requestedMode && mode !== 'custom') {
        if (mode === appliedMode) updateControls?.();
        return transition?.finished;
    }
    requestedMode = mode;
    const request = ++revision;
    transition?.skipTransition();

    function update() {
        if (request !== revision) return;
        const root = document.documentElement;
        // Capture a fully painted target palette, including controls with inline transitions.
        root.classList.add('applying-theme');
        try {
            document.body.classList.remove(...themeClasses);
            document.body.classList.toggle('cyber-mode', mode.startsWith('cyber-'));
            if (Object.hasOwn(modeNames, mode) && mode !== 'light') document.body.classList.add(mode + '-mode');
            for (const property of customProperties) root.style.removeProperty(property);
            customProperties = mode === 'custom' ? Object.keys(colors).filter(key => key.startsWith('--')) : [];
            for (const property of customProperties) root.style.setProperty(property, colors[property]);
            updateControls?.();
            appliedMode = mode;
            void root.offsetWidth;
        } finally {
            root.classList.remove('applying-theme');
        }
    }

    if (!appliedMode || mode === appliedMode || document.hidden ||
        matchMedia('(prefers-reduced-motion: reduce)').matches || !document.startViewTransition) {
        update();
        return;
    }

    const next = document.startViewTransition({ types: ['theme'], update });
    transition = next;
    // An interrupted transition rejects ready, but still runs its update callback.
    next.ready.catch(() => {});
    next.finished.finally(() => { if (transition === next) transition = undefined; });
    return next.finished;
}
