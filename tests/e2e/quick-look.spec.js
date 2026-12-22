const { test, expect, _electron: electron } = require('@playwright/test');

let app, page;
const tile = id => page.locator('#quick-' + id);
const home = () => page.click('#header-title');
async function start(mode, button) {
  await page.click('.home-btn[data-mode="' + mode + '"]');
  await page.click(button);
  await home();
}
test.beforeEach(async ({}, info) => {
  app = await electron.launch({ args: ['src/main/main.js', '--no-single-instance','--test-profile=' + info.outputPath('profile')] });
  page = await app.firstWindow();
  await expect(tile('blocker-state')).toHaveText('Off');
});
test.afterEach(async () => { await app?.close(); });

test('Quick Look, mini-timer and mode controls share one session', async () => {
  await expect(tile('pause')).toBeDisabled();
  const opened = app.waitForEvent('window');
  await start('pomo-style', '#start-pomo-btn');
  const mini = await opened;
  await expect(tile('mode')).toHaveText('Pomo Style');
  await expect(tile('detail')).toContainText('Round 1');
  await tile('pause').focus();
  await page.keyboard.press('Space');
  await expect(mini.locator('#play-pause-btn')).toHaveAttribute('title', 'Resume');
  await mini.click('#play-pause-btn');
  await expect(tile('state')).toHaveText('In progress');
  await page.click('.home-btn[data-mode="pomo-style"]');
  await page.click('#pause-pomo-btn');
  await home();
  await expect(tile('state')).toHaveText('Paused');
  await tile('stop').click();
  await expect(tile('mode')).toHaveText('No active Fokus mode');
});

test('selection, health deadlines and theme changes preserve independent sessions', async () => {
  await page.click('.home-btn[data-mode="health-mode"]');
  await page.click('#start-health-btn');
  await expect(page.locator('#health-status')).toBeVisible();
  await expect(page.locator('#health-status')).toContainText('Health mode started');
  await home();
  await expect(tile('detail')).toContainText('eye break');
  await tile('pause').click();
  await expect(tile('state')).toHaveText('Paused');
  const frozen = await tile('clock').textContent();
  await start('flow-state', '#start-flow-btn');
  await expect(tile('mode')).toHaveText('Flow State Stopwatch');
  await tile('picker').selectOption('health');
  await expect(tile('clock')).toHaveText(frozen);
  await start('micro-sprint', '#start-sprint-btn');
  await expect(tile('picker')).toHaveValue('health');
  await tile('pause').click();
  await expect(tile('state')).toHaveText('In progress');
  await tile('stop').click();
  await expect(tile('mode')).toHaveText('Micro-Task Sprint');
  await tile('stop').click();
  await expect(tile('mode')).toHaveText('Flow State Stopwatch');
  await expect(tile('state')).toHaveText('In progress');
  await tile('stop').click();
  await expect(tile('picker')).toBeHidden();
});

test('completed reminders disappear and expose the remaining session', async () => {
  await start('flow-state', '#start-flow-btn');
  await page.click('.home-btn[data-mode="repeating-reminders"]');
  await page.fill('#reminder-interval', '0');
  await page.fill('#reminder-interval-seconds', '3');
  await page.fill('#reminder-rounds', '1');
  await page.click('#start-repeating-btn');
  await home();
  await expect(tile('mode')).toHaveText('Repeating Reminders');
  await expect(tile('mode')).toHaveText('Flow State Stopwatch', { timeout: 8000 });
  await expect(tile('picker')).toBeHidden();
});

test('workflow transitions and stopping leave a separate session running', async () => {
  await start('flow-state', '#start-flow-btn');
  await page.click('.home-btn[data-mode="workflows"]');
  await page.evaluate(async () => {
    const state = await import('./src/renderer/features/workflows/workflows-state.js');
    state.setWorkflowBlocks([{ type: 'break', duration: 0.05, cycles: 1 },
      { type: 'pomo', presetKey: 'quick-study', cycles: 1 }]);
  });
  await page.click('#start-workflow-btn');
  await home();
  await expect(tile('detail')).toContainText('Step 1 of 2');
  await tile('pause').click();
  await expect(tile('state')).toHaveText('Paused');
  await tile('pause').click();
  await expect(tile('detail')).toContainText('Step 2 of 2', { timeout: 10000 });
  await home();
  await tile('stop').click();
  await expect(tile('mode')).toHaveText('Flow State Stopwatch');
  await expect(tile('picker')).toBeHidden();
});

test('blocker row follows confirmed changes and reports a failed apply', async () => {
  await tile('blocker').click();
  await expect(page.locator('#modal-site-blocker')).toBeVisible();
  await page.click('label.toggle-switch:has(#site-blocker-enabled) .slider');
  await page.fill('#domain-list', 'example.com');
  await page.click('#save-blocker-btn');
  await expect(tile('blocker-state')).toHaveText('On');
  await app.evaluate(() => { process.env.SUPERFOKUS_MOCK_ELEVATION_FAILURE = 'apply-file'; });
  await page.fill('#domain-list', 'example.net');
  await page.click('#save-blocker-btn');
  await expect(tile('blocker-state')).toHaveText('Couldn’t apply changes');
  await expect(page.locator('#blocker-status-display')).toHaveText('Failed to apply changes');
  await expect(page.locator('#blocker-confirmed')).toContainText('Active');
  await app.evaluate(() => { delete process.env.SUPERFOKUS_MOCK_ELEVATION_FAILURE; });
  await page.click('label.toggle-switch:has(#site-blocker-enabled) .slider');
  await page.click('#save-blocker-btn');
  await expect(tile('blocker-state')).toHaveText('Off');
});

test('dashboard quick look height and sidebar controls stay legible', async () => {
  const panel = await page.locator('#quick-look').boundingBox();
  expect(panel.height).toBeGreaterThanOrEqual(224);

  const titleLines = await page.locator('#site-card').evaluate(element => {
    const title = Array.from(element.childNodes).find(node =>
      node.nodeType === Node.TEXT_NODE && node.textContent.trim()
    );
    const range = document.createRange();
    range.selectNodeContents(title);
    return range.getClientRects().length;
  });
  expect(titleLines).toBe(1);

  const toggle = page.locator('#menu-toggle');
  const icon = toggle.locator('.icon');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toHaveText('×');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toHaveText('☰');
});

test('tile placement and colors follow window width and theme', async ({}, info) => {
  await start('flow-state', '#start-flow-btn');
  await page.setViewportSize({ width: 980, height: 800 });
  const grid = await page.locator('#home-menu').boundingBox();
  const panel = page.locator('#quick-look');
  const box = await panel.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(grid.x + grid.width);
  expect(box.y).toBeCloseTo(grid.y, 0);
  const colors = new Set();
  for (const mode of ['light', 'dark', 'cyber-green', 'cyber-blue', 'cyber-white', 'cyber-lightblue']) {
    await page.evaluate(async mode => {
      const theme = await import('./src/renderer/ui/theme/theme-engine.js');
      theme.setCurrentThemeMode(mode);
      theme.applyTheme();
      await Promise.all(document.body.getAnimations({ subtree: true })
        .filter(animation => animation.effect.getTiming().iterations !== Infinity)
        .map(animation => animation.finished.catch(() => {})));
    }, mode);
    colors.add(await panel.evaluate(el => getComputedStyle(el).backgroundColor));
    await expect(tile('mode')).toHaveText('Flow State Stopwatch');
    await panel.screenshot({ path: info.outputPath(mode + '.png') });
  }
  expect(colors.size).toBeGreaterThanOrEqual(3);
  await page.setViewportSize({ width: 480, height: 800 });
  const narrow = await page.locator('#home-menu').boundingBox();
  expect(narrow.x).toBeGreaterThanOrEqual(0);
  expect(narrow.x + narrow.width).toBeLessThanOrEqual(480);
  await page.screenshot({ path: info.outputPath('narrow.png'), fullPage: true });
  expect((await panel.boundingBox()).y).toBeGreaterThanOrEqual(narrow.y + narrow.height);
  await expect(tile('pause')).toHaveText('');
  await expect(tile('stop')).toHaveText('');
});
