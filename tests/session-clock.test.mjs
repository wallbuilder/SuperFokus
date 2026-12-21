import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, resume, pause, finish, secondsIn } from '../src/renderer/utils/session-clock.mjs';

test('ten reminders form one five-minute run, excluding a pause and duplicate events', () => {
    const run = createRun('sample', 'Repeating Reminders', 0);
    let time = 0;
    for (let i = 0; i < 10; i++) {
        resume(run, time);
        time += 30;
        pause(run, time);
        if (i === 3) time += 30;
    }
    assert.equal(finish(run, time, true), true);
    assert.equal(finish(run, time + 1, true), false);
    assert.equal(run.seconds, 300);
    assert.equal(run.end, 330);
});

test('two ten-minute sessions with a four-minute overlap count sixteen minutes', () => {
    assert.equal(secondsIn([[360, 960], [0, 600]]), 960);
});
