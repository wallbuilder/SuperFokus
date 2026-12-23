// One source of truth for mode names shown in the UI, stats and Quick Look.
export const MODE_NAMES = Object.freeze({
    repeating: 'Repeating Reminders',
    pomo: 'Pomo Style',
    sprint: 'Micro-Task Sprint',
    flow: 'Flow State',
    health: 'Health Mode',
    workflow: 'Workflows',
    blocker: 'Site Blocker'
});

// Names stored by older versions, mapped to the current ones.
export const LEGACY_MODE_NAMES = Object.freeze({
    'Workflow': MODE_NAMES.workflow,
    'Flow State Stopwatch': MODE_NAMES.flow
});
