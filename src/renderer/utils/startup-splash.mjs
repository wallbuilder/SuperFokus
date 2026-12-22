export const DEFAULT_STARTUP_SPLASH_SECONDS = 2;
export const MAX_STARTUP_SPLASH_SECONDS = 5;
export const SPLASH_FADE_MS = 400;

export function normalizeStartupSplashSeconds(savedSeconds) {
    return Number.isInteger(savedSeconds) && savedSeconds >= 0 && savedSeconds <= MAX_STARTUP_SPLASH_SECONDS
        ? savedSeconds
        : DEFAULT_STARTUP_SPLASH_SECONDS;
}

export function computeRemainingSplashMs(splashStartMs, seconds, nowMs) {
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    if (!Number.isFinite(splashStartMs) || !Number.isFinite(nowMs)) return Math.ceil(seconds * 1000);
    const clampedStart = Math.min(splashStartMs, nowMs);
    const remaining = clampedStart + seconds * 1000 - nowMs;
    return remaining > 0 ? Math.ceil(remaining) : 0;
}

export function createSplashPaintTracker({
    perf = globalThis.performance,
    doc = globalThis.document,
    PerfObserver = globalThis.PerformanceObserver,
    raf = typeof globalThis.requestAnimationFrame === 'function' ? globalThis.requestAnimationFrame.bind(globalThis) : null,
    setTimer = globalThis.setTimeout.bind(globalThis),
    clearTimer = globalThis.clearTimeout.bind(globalThis),
    fallbackDelayMs = 250
} = {}) {
    const getFcp = () => {
        if (!perf || typeof perf.getEntriesByName !== 'function') return null;
        const entry = perf.getEntriesByName('first-contentful-paint')[0];
        return entry && Number.isFinite(entry.startTime) && entry.startTime >= 0 ? entry.startTime : null;
    };
    const isVisible = () => !doc || doc.visibilityState === 'visible';
    const now = () => (perf && typeof perf.now === 'function' ? perf.now() : Date.now());

    const startedHidden = !isVisible();
    let resolvedStart = null;
    let observer = null;
    let waitPromise = null;
    let resolveWait = null;
    let fallbackTimer = null;
    let frameScheduled = false;

    const cleanup = () => {
        if (observer) {
            try { observer.disconnect(); } catch (e) {}
            observer = null;
        }
        if (fallbackTimer !== null) {
            clearTimer(fallbackTimer);
            fallbackTimer = null;
        }
        if (doc && typeof doc.removeEventListener === 'function') {
            doc.removeEventListener('visibilitychange', onVisibilityChange);
        }
    };

    const record = (timestamp) => {
        if (resolvedStart !== null) return;
        resolvedStart = Number.isFinite(timestamp) && timestamp >= 0 ? timestamp : now();
        cleanup();
        if (resolveWait) {
            const done = resolveWait;
            resolveWait = null;
            done(resolvedStart);
        }
    };

    const scheduleVisibleFrame = (allowFcp) => {
        if (resolvedStart !== null || frameScheduled) return;
        if (allowFcp && isVisible()) {
            const existing = getFcp();
            if (existing !== null) {
                record(existing);
                return;
            }
        }
        if (typeof raf === 'function') {
            frameScheduled = true;
            raf(() => {
                if (resolvedStart !== null) return;
                raf(() => {
                    frameScheduled = false;
                    if (resolvedStart !== null || !isVisible()) return;
                    const fcp = allowFcp ? getFcp() : null;
                    record(fcp !== null ? fcp : now());
                });
            });
        } else if (isVisible()) {
            record(now());
        }
    };

    const onVisibilityChange = () => {
        if (isVisible()) {
            // Document just became visible; measure from this visible paint frame
            // rather than any paint timestamp recorded while hidden.
            scheduleVisibleFrame(false);
        }
    };

    if (!startedHidden) {
        const initialFcp = getFcp();
        if (initialFcp !== null) {
            resolvedStart = initialFcp;
        } else {
            if (typeof PerfObserver === 'function') {
                try {
                    observer = new PerfObserver(list => {
                        const paint = list.getEntriesByName('first-contentful-paint')[0];
                        if (paint && Number.isFinite(paint.startTime) && isVisible()) {
                            record(paint.startTime);
                        }
                    });
                    observer.observe({ type: 'paint', buffered: true });
                } catch (e) {}
            }
            scheduleVisibleFrame(true);
        }
    } else if (doc && typeof doc.addEventListener === 'function') {
        doc.addEventListener('visibilitychange', onVisibilityChange);
    }

    return {
        getSplashStart() {
            if (resolvedStart !== null) return Promise.resolve(resolvedStart);
            if (!startedHidden && isVisible()) {
                const existing = getFcp();
                if (existing !== null) {
                    record(existing);
                    return Promise.resolve(resolvedStart);
                }
            }
            if (!waitPromise) {
                waitPromise = new Promise(resolve => {
                    resolveWait = resolve;
                    if (isVisible()) scheduleVisibleFrame(!startedHidden);
                    fallbackTimer = setTimer(() => {
                        const fcp = !startedHidden && isVisible() ? getFcp() : null;
                        record(fcp !== null ? fcp : now());
                    }, fallbackDelayMs);
                });
            }
            return waitPromise;
        },
        dispose: cleanup
    };
}
