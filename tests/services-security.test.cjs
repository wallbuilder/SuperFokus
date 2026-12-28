const test = require('node:test');
const assert = require('node:assert/strict');
const timerService = require('../src/main/services/TimerService');
const healthService = require('../src/main/services/HealthService');

test('TimerService uses null-prototype map and rejects prototype key collisions', () => {
    const timers = timerService.getTimers();
    assert.equal(Object.getPrototypeOf(timers), null);
    assert.equal('constructor' in timers, false);
    assert.equal('__proto__' in timers, false);
    assert.equal('toString' in timers, false);

    assert.equal(timerService.isValidTimerId('pomo'), true);
    assert.equal(timerService.isValidTimerId('workflow-break'), true);
    assert.equal(timerService.isValidTimerId('__proto__'), false);
    assert.equal(timerService.isValidTimerId('constructor'), false);
    assert.equal(timerService.isValidTimerId('prototype'), false);
    assert.equal(timerService.isValidTimerId(''), false);
    assert.equal(timerService.isValidTimerId(null), false);
    assert.equal(timerService.isValidTimerId('x'.repeat(65)), false);
});

test('HealthService sanitizeDurationMs rejects negative, sub-second, or non-finite values', () => {
    const { sanitizeDurationMs } = healthService;
    assert.equal(sanitizeDurationMs(-1000, 1200000), 1200000);
    assert.equal(sanitizeDurationMs(0, 1200000), 1200000);
    assert.equal(sanitizeDurationMs(1, 1200000), 1200000);
    assert.equal(sanitizeDurationMs(999, 1200000), 1200000);
    assert.equal(sanitizeDurationMs(NaN, 20000), 20000);
    assert.equal(sanitizeDurationMs(Infinity, 20000), 20000);
    assert.equal(sanitizeDurationMs('bad', 20000), 20000);
    assert.equal(sanitizeDurationMs(1000, 20000), 1000);
    assert.equal(sanitizeDurationMs(2000, 1200000), 2000);
    assert.equal(sanitizeDurationMs(999999999, 1200000), 86400000);
});
