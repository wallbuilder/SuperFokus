const { _electron: electron } = require('@playwright/test');
const { test, expect } = require('@playwright/test');

test.describe('Repeating Reminders E2E Tests', () => {
  let electronApp;
  let window;

  test.beforeEach(async () => {
    electronApp = await electron.launch({ args: ['src/main/main.js', '--no-single-instance'] });
    window = await electronApp.firstWindow();
  });

  test.afterEach(async () => {
    await electronApp.close();
  });

  test('Preview shows the selected popup count without starting a timer', async () => {
    await window.click('.home-btn[data-mode="repeating-reminders"]');
    await window.click('#repeating-options summary');
    await window.click('#reminder-popups-count label:last-child');
    await expect(window.locator('#repeating-popup-summary')).toHaveText('5 popups · 10s');
    const before = electronApp.windows().length;
    await window.click('#repeating-preview');
    await expect.poll(() => electronApp.windows().length).toBe(before + 5);
    await expect(window.locator('#repeating-timer-display')).toBeHidden();
  });

  test('Schedule, running controls and selected choices work across themes', async () => {
    await window.click('.home-btn[data-mode="repeating-reminders"]');
    for (const theme of ['light','dark','cyber-green','cyber-white','cyber-lightblue','cyber-blue']) {
      await window.evaluate(theme => document.getElementById('theme-radio-' + theme).click(), theme);
      if (theme !== 'light') await expect(window.locator('body')).toHaveClass(new RegExp(theme + '-mode'));
      await window.click('#repeating-shortcuts [data-seconds="900"]');
      await window.click('label:has(#finite-rounds)');
      await window.fill('#reminder-rounds', '5');
      await expect(window.locator('#rr-description')).toContainText('1 hour 15 minutes total');
      await window.fill('#reminder-interval', '0');
      await expect(window.locator('#start-repeating-btn')).toBeDisabled();
      await window.fill('#reminder-interval-seconds', '30');
      await expect(window.locator('[data-seconds="30"]')).toHaveAttribute('aria-pressed', 'true');
      await window.click('label:has(#infinite-rounds)');
      await expect(window.locator('#rounds-container')).toBeHidden();
      await expect(window.locator('#rr-schedule')).toHaveText('Every 30 seconds · Until stopped');
      expect(await window.locator('#repeating-setup').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await window.click('#start-repeating-btn');
      await expect(window.locator('#repeating-setup')).toBeHidden();
      await window.click('#pause-repeating-btn');
      await expect(window.locator('#pause-repeating-btn')).toHaveText('Resume');
      await window.click('#repeating-view');
      await expect(window.locator('#reminder-message')).toBeDisabled();
      await window.click('#pause-repeating-btn');
      await expect(window.locator('#pause-repeating-btn')).toHaveText('Pause');
      await window.click('#start-repeating-btn');
      await expect(window.locator('#reminder-message')).toBeEnabled();
    }
  });

  test('Repeating Reminders starts successfully and displays countdown', async () => {
    // Open the Repeating Reminders config screen
    await window.click('.home-btn[data-mode="repeating-reminders"]');

    // Fill interval (0 min, 5 sec) and rounds (3)
    await window.fill('#reminder-interval', '0');
    await window.fill('#reminder-interval-seconds', '5');
    await window.fill('#reminder-rounds', '3');

    // Click the start button
    await window.click('#start-repeating-btn');

    // Verify timer display is visible and countdown has started
    const timerDisplay = window.locator('#repeating-timer-display');
    await expect(timerDisplay).toBeVisible();

    const timeLeft = window.locator('#repeating-time-left');
    await expect(timeLeft).toHaveText('00:05');
  });
});
