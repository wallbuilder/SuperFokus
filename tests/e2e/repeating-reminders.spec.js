const { _electron: electron } = require('@playwright/test');
const { test, expect } = require('@playwright/test');

test.describe('Repeating Reminders E2E Tests', () => {
  let electronApp;
  let window;

  test.beforeEach(async ({}, info) => {
    electronApp = await electron.launch({ args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + info.outputPath('profile')] });
    window = await electronApp.firstWindow();
  });

  test.afterEach(async () => {
    await electronApp.close();
  });

  test('Repeating Reminders supports up to 5 popups dropdown option', async () => {
    // Open the Repeating Reminders config screen
    await window.click('.home-btn[data-mode="repeating-reminders"]');

    // Check that the dropdown for popups count exists
    const selectLocator = window.locator('#reminder-popups-count');
    await expect(selectLocator).toBeVisible();

    // Verify option '5' is available
    const option5 = selectLocator.locator('option[value="5"]');
    await expect(option5).toHaveText('5');

    // Select option '5'
    await selectLocator.selectOption('5');
    const selectedValue = await selectLocator.inputValue();
    expect(selectedValue).toBe('5');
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
    await expect(window.getByRole('checkbox', { name: 'Close all popups together' })).toBeEnabled();

    const timeLeft = window.locator('#repeating-time-left');
    await expect(timeLeft).toHaveText('00:05');
  });

  test('a workflow preset opens its five reminders at distinct on-screen positions', async () => {
    await window.click('.home-btn[data-mode="repeating-reminders"]');
    await window.selectOption('#repeating-presets', 'custom');
    await window.fill('#reminder-interval', '0');
    await window.fill('#reminder-interval-seconds', '1');
    await window.selectOption('#reminder-popups-count', '5');
    await window.click('#save-repeating-preset-btn');
    await window.fill('#repeating-preset-name-input', 'Placement test');
    await window.click('#confirm-save-repeating-preset-btn');
    await window.selectOption('#repeating-presets', 'concentration');
    await window.evaluate(async () => {
      const { setPresetAndStart } = await import('./src/renderer/features/repeating.js');
      setPresetAndStart('custom-preset-Placement test');
    });

    await expect.poll(() => electronApp.evaluate(({ BrowserWindow, screen }) => {
      const area = screen.getPrimaryDisplay().workArea;
      const positions = BrowserWindow.getAllWindows()
        .filter(win => win.isRepeatingReminder && win.isVisible())
        .map(win => win.getBounds())
        .filter(b => b.x >= area.x && b.y >= area.y &&
          b.x + b.width <= area.x + area.width && b.y + b.height <= area.y + area.height);
      return new Set(positions.map(b => [b.x, b.y].join(','))).size;
    }), { timeout: 10000 }).toBe(5);
  });

  test('Close now follows the saved preference and only dismisses repeating reminders', async () => {
    await window.click('.home-btn[data-mode="repeating-reminders"]');
    const toggle = window.getByRole('checkbox', {name: 'Close all popups together'});
    await expect(toggle).not.toBeChecked();
    const count = () => electronApp.evaluate(({BrowserWindow}) =>
      BrowserWindow.getAllWindows().filter(win => win.isRepeatingReminder).length);
    const round = n => window.evaluate(n => window.electronAPI.send('show-reminder-round', {message: 'Reminder', duration: 60000, count: n}), n);
    const closeOne = async () => {
      const popup = electronApp.windows().find(page => page.url().endsWith('/popup.html'));
      await popup.locator('#close-btn').click();
    };
    await round(3);
    await expect.poll(count).toBe(3);
    await closeOne();
    await expect.poll(count).toBe(2);
    await toggle.check();
    await window.reload();
    await window.click('.home-btn[data-mode="repeating-reminders"]');
    await expect(toggle).toBeChecked();
    await window.evaluate(() => window.electronAPI.send('preview-reminder', {count:1, placement:'fixed', message:'Preview'}));
    await round(5);
    await closeOne();
    await expect.poll(count).toBe(0);
    await window.waitForTimeout(1500); // Wait beyond the last staggered popup.
    expect(await count()).toBe(0);
    expect(await electronApp.evaluate(({BrowserWindow}) =>
      BrowserWindow.getAllWindows().some(win => win.getTitle() === 'Reminder preview'))).toBe(true);
    await round(2);
    await expect.poll(count).toBe(2);
  });
});
