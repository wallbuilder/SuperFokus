const { test, expect, _electron: electron } = require('@playwright/test');

let app, page;
const open = mode => page.click('.home-btn[data-mode="' + mode + '"]');
const home = () => page.click('#header-title');
const runs = () => page.evaluate(async () => Object.values(await window.electronAPI.store.get('focusRunsV2', {}) || {}));

test.beforeEach(async ({}, info) => {
  app = await electron.launch({ args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + info.outputPath('profile')] });
  page = await app.firstWindow();
  await expect(page.locator('#quick-blocker-state')).toHaveText('Off');
});
test.afterEach(async () => { await app?.close(); });

test('every timed mode uses the same Start/Stop and Pause pattern', async () => {
  for (const [mode, id, label] of [['flow-state', 'flow', 'Start Flow State'], ['micro-sprint', 'sprint', 'Start Sprint'],
      ['health-mode', 'health', 'Start Health Mode'], ['pomo-style', 'pomo', 'Start Pomo Style']]) {
    await open(mode);
    const start = page.locator('#start-' + id + '-btn');
    const pause = page.locator('#pause-' + id + '-btn');
    await expect(start).toHaveText('▶ ' + label);
    await expect(pause).toBeHidden();
    await start.click();
    await expect(start).toHaveText('■ Stop');
    await expect(pause).toHaveText('Pause');
    await pause.click();
    await expect(pause).toHaveText('Resume');
    await expect(page.locator('#quick-state')).toHaveText('Paused');
    await pause.click();
    await expect(pause).toHaveText('Pause');
    // Settings fold away while running and can be reopened.
    const view = page.locator('#config-' + mode + ' .view-settings-btn');
    await expect(view).toHaveText('View settings');
    await start.click();
    await expect(start).toHaveText('▶ ' + label);
    await expect(view).toBeHidden();
    await home();
  }
});

test('Sprint rejects a negative or fractional custom duration', async () => {
  await open('micro-sprint');
  await page.selectOption('#sprint-duration', 'custom');
  await page.fill('#custom-sprint-duration', '-5');
  await expect(page.locator('#start-sprint-btn')).toBeDisabled();
  await expect(page.locator('#config-micro-sprint .mode-summary')).toContainText('at least 1 whole minute');
  await page.fill('#custom-sprint-duration', '2.5');
  await expect(page.locator('#start-sprint-btn')).toBeDisabled();
  await page.fill('#custom-sprint-duration', '');
  await expect(page.locator('#start-sprint-btn')).toBeEnabled();
  await expect(page.locator('#config-micro-sprint .mode-summary')).toContainText('5m each');
});

test('a running workflow locks its builder and runs from a copy', async () => {
  await open('workflows');
  await page.evaluate(async () => {
    const state = await import('./src/renderer/features/workflows/workflows-state.js');
    const ui = await import('./src/renderer/features/workflows/workflows-ui.js');
    state.workflowBlocks.push({ id: 'b1', type: 'break', name: 'Break Block', cycles: 1, duration: 5, blocksScreen: false });
    await ui.renderWorkflowStack();
  });
  await page.click('#start-workflow-btn');
  await expect(page.locator('#start-workflow-btn')).toHaveText('■ Stop');
  await expect(page.locator('#workflow-presets')).toBeDisabled();
  const changed = await page.evaluate(async () => {
    const state = await import('./src/renderer/features/workflows/workflows-state.js');
    state.workflowBlocks.push({ id: 'b2', type: 'break', cycles: 1, duration: 1 });
    return state.workflowState.runBlocks.length;
  });
  expect(changed).toBe(1);
  await page.click('#start-workflow-btn');
  await expect(page.locator('#start-workflow-btn')).toHaveText('▶ Start Workflow');
  await expect(page.locator('#workflow-presets')).toBeEnabled();
});

test('Flow under a minute is not recorded and Health without reminders is interrupted', async () => {
  await open('flow-state');
  await page.click('#start-flow-btn');
  await page.click('#start-flow-btn');
  await home();
  await open('health-mode');
  await page.click('#start-health-btn');
  await page.click('#start-health-btn');
  await expect.poll(async () => (await runs()).filter(r => r.mode === 'Health Mode').length).toBe(1);
  const all = await runs();
  expect(all.some(r => r.mode === 'Flow State')).toBe(false);
  expect(all.find(r => r.mode === 'Health Mode').completed).toBe(false);
});

test('Health reminders due together share one popup', async () => {
  await page.evaluate(() => window.electronAPI.send('start-health-mode', {
    eyeSaver: true, postureCheck: true, blockingMode: 'popup',
    eyeSaverInterval: 2000, postureInterval: 2000, eyeBreakDuration: 30000, postureBreakDuration: 30000
  }));
  const popups = () => app.windows().filter(w => w.url().endsWith('/popup.html'));
  await expect.poll(() => popups().length, { timeout: 10000 }).toBe(1);
  const text = popups()[0].locator('#message-content');
  await expect(text).toContainText('Eye Saver');
  await expect(text).toContainText('Posture Check');
  await page.evaluate(() => window.electronAPI.send('stop-health-mode'));
});
