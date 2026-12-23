import { pomoState, setPresetAndStart as pomoSetPresetAndStart } from './pomo-timer.js';
import { sprintState, setPresetAndStart as sprintSetPresetAndStart } from './micro-sprint.js';
import { repeatingState, setPresetAndStart as repeatingSetPresetAndStart } from './repeating.js';

export const timerState = {
    pomo: pomoState,
    sprint: sprintState,
    repeating: repeatingState
};

export function setPresetAndStart(type, presetKey) {
    if (type === 'pomo') {
        pomoSetPresetAndStart(presetKey);
    } else if (type === 'sprint') {
        sprintSetPresetAndStart(presetKey);
    } else if (type === 'repeating') {
        repeatingSetPresetAndStart(presetKey);
    }
}

