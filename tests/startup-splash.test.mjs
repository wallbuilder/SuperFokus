import test from 'node:test';
import assert from 'node:assert/strict';
import {
    DEFAULT_STARTUP_SPLASH_SECONDS,
    normalizeStartupSplashSeconds,
    computeRemainingSplashMs,
    createSplashPaintTracker
} from '../src/renderer/utils/startup-splash.mjs';

test('normalizeStartupSplashSeconds preserves valid integers 0..5 and defaults otherwise', () => {
    assert.equal(normalizeStartupSplashSeconds(undefined), DEFAULT_STARTUP_SPLASH_SECONDS);
    assert.equal(normalizeStartupSplashSeconds(null), DEFAULT_STARTUP_SPLASH_SECONDS);
    assert.equal(normalizeStartupSplashSeconds(0), 0);
    assert.equal(normalizeStartupSplashSeconds(2), 2);
    assert.equal(normalizeStartupSplashSeconds(5), 5);
    assert.equal(normalizeStartupSplashSeconds(-1), DEFAULT_STARTUP_SPLASH_SECONDS);
    assert.equal(normalizeStartupSplashSeconds(6), DEFAULT_STARTUP_SPLASH_SECONDS);
    assert.equal(normalizeStartupSplashSeconds(2.5), DEFAULT_STARTUP_SPLASH_SECONDS);
    assert.equal(normalizeStartupSplashSeconds('0'), DEFAULT_STARTUP_SPLASH_SECONDS);
    assert.equal(normalizeStartupSplashSeconds(NaN), DEFAULT_STARTUP_SPLASH_SECONDS);
});

test('computeRemainingSplashMs calculates remaining delay and clamps properly', () => {
    assert.equal(computeRemainingSplashMs(400, 2, 650), 1750);
    assert.equal(computeRemainingSplashMs(400, 2, 2400), 0);
    assert.equal(computeRemainingSplashMs(400, 2, 3000), 0);
    assert.equal(computeRemainingSplashMs(400, 0, 500), 0);
    assert.equal(computeRemainingSplashMs(900, 2, 500), 2000);
    assert.equal(computeRemainingSplashMs(NaN, 2, 500), 2000);
});

test('createSplashPaintTracker uses already-recorded FCP synchronously when visible', async () => {
    let observerCreated = false;
    const tracker = createSplashPaintTracker({
        perf: {
            now: () => 520,
            getEntriesByName: name => name === 'first-contentful-paint' ? [{ startTime: 310 }] : []
        },
        doc: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
        PerfObserver: class { constructor() { observerCreated = true; } }
    });
    assert.equal(observerCreated, false);
    assert.equal(await tracker.getSplashStart(), 310);
});

test('createSplashPaintTracker captures FCP emitted via PerformanceObserver before getSplashStart', async () => {
    let observerCallback = null;
    let disconnected = false;
    const tracker = createSplashPaintTracker({
        perf: { now: () => 600, getEntriesByName: () => [] },
        doc: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
        PerfObserver: class {
            constructor(cb) { observerCallback = cb; }
            observe() {}
            disconnect() { disconnected = true; }
        },
        raf: () => {}
    });
    observerCallback({
        getEntriesByName: name => name === 'first-contentful-paint' ? [{ startTime: 425 }] : []
    });
    assert.equal(disconnected, true);
    assert.equal(await tracker.getSplashStart(), 425);
});

test('createSplashPaintTracker falls back to animation frames when buffered FCP is missing', async () => {
    let currentTime = 300;
    const rafQueue = [];
    const tracker = createSplashPaintTracker({
        perf: { now: () => currentTime, getEntriesByName: () => [] },
        doc: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
        PerfObserver: class { observe() {} disconnect() {} },
        raf: cb => { rafQueue.push(cb); }
    });
    assert.equal(rafQueue.length, 1);
    currentTime = 316;
    rafQueue.shift()();
    assert.equal(rafQueue.length, 1);
    currentTime = 332;
    rafQueue.shift()();
    assert.equal(await tracker.getSplashStart(), 332);
});

test('createSplashPaintTracker never hangs if neither FCP nor rAF fires', async () => {
    let currentTime = 700;
    let scheduledCb = null;
    const tracker = createSplashPaintTracker({
        perf: { now: () => currentTime, getEntriesByName: () => [] },
        doc: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
        PerfObserver: class { observe() {} disconnect() {} },
        raf: () => {},
        setTimer: cb => { scheduledCb = cb; return 1; },
        clearTimer: () => {},
        fallbackDelayMs: 50
    });
    const startPromise = tracker.getSplashStart();
    assert.equal(typeof scheduledCb, 'function');
    currentTime = 750;
    scheduledCb();
    assert.equal(await startPromise, 750);
});

test('createSplashPaintTracker ignores hidden pre-visibility FCP and starts on visibilitychange', async () => {
    let currentTime = 100;
    let visListener = null;
    const rafQueue = [];
    const doc = {
        visibilityState: 'hidden',
        addEventListener(event, cb) { if (event === 'visibilitychange') visListener = cb; },
        removeEventListener(event, cb) { if (event === 'visibilitychange' && visListener === cb) visListener = null; }
    };
    const tracker = createSplashPaintTracker({
        perf: {
            now: () => currentTime,
            getEntriesByName: name => name === 'first-contentful-paint' ? [{ startTime: 80 }] : []
        },
        doc,
        PerfObserver: class { observe() {} disconnect() {} },
        raf: cb => { rafQueue.push(cb); },
        setTimer: () => 1,
        clearTimer: () => {}
    });

    const startPromise = tracker.getSplashStart();
    currentTime = 900;
    doc.visibilityState = 'visible';
    visListener();
    rafQueue.shift()();
    currentTime = 916;
    rafQueue.shift()();

    assert.equal(await startPromise, 916);
    assert.equal(visListener, null);
});
