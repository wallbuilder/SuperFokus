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

  test('Preview shows the selected popup count without starting a timer', async () => {
    await window.click('.home-btn[data-mode="repeating-reminders"]');
    await window.click('#repeating-options summary');
    await window.click('#reminder-popups-count label:last-child');
    await expect(window.locator('#repeating-popup-summary')).toHaveText('5 popups · Medium · 3s');
    const before = electronApp.windows().length;
    await window.click('#preview-round');
    await expect.poll(() => electronApp.windows().length).toBe(before + 5);
    await expect(window.locator('#repeating-timer-display')).toBeHidden();
  });

  test('Schedule, running controls and selected choices work across themes', async () => {
    await window.click('.home-btn[data-mode="repeating-reminders"]');
    for (const theme of ['light','dark','ice','minimalist','cyber-green','cyber-white','cyber-lightblue','cyber-blue']) {
      await window.evaluate(theme => document.getElementById('theme-radio-' + theme).click(), theme);
      if (theme !== 'light') await expect(window.locator('body')).toHaveClass(new RegExp(theme + '-mode'));
      const dropdown = window.locator('#repeating-presets');
      await dropdown.focus();
      if (process.platform === 'darwin') {
        await dropdown.selectOption('concentration');
        await expect(dropdown).toHaveValue('concentration');
        await dropdown.selectOption('custom');
      } else {
        await dropdown.press('ArrowDown');
        await expect(dropdown).toHaveValue('concentration');
        await dropdown.press('ArrowUp');
      }
      const menu = await dropdown.evaluate(el => {
        const disabled = new Option('Unavailable');
        disabled.disabled = true;
        el.add(disabled);
        const style = option => {
          const { colorScheme, color, backgroundColor } = getComputedStyle(option);
          return { colorScheme, color, backgroundColor };
        };
        const values = [el.selectedOptions[0], el.options[1], disabled].map(style);
        disabled.remove();
        return values;
      });
      expect(menu[0].colorScheme === 'dark').toBe(theme === 'dark');
      if (theme === 'dark') {
        expect(menu[0].backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
        expect(menu[1]).toEqual(menu[0]);
        expect(menu[2].color).not.toBe(menu[0].color);
      }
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
    await window.click('#repeating-view');
    await window.click('#repeating-options summary');
    await expect(window.getByRole('checkbox', { name: 'Close all reminder popups together' })).toBeEnabled();

    const timeLeft = window.locator('#repeating-time-left');
    await expect(timeLeft).toHaveText('00:05');
  });

  test('a workflow preset opens its five reminders at distinct on-screen positions', async () => {
    await window.click('.home-btn[data-mode="repeating-reminders"]');
    await window.selectOption('#repeating-presets', 'custom');
    await window.fill('#reminder-interval', '0');
    await window.fill('#reminder-interval-seconds', '1');
    await window.click('#repeating-options summary');
    await window.click('#reminder-popups-count label:last-child');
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
    await window.click('#repeating-options summary');
    const toggle = window.getByRole('checkbox', {name: 'Close all reminder popups together'});
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    const count = () => electronApp.evaluate(({BrowserWindow}) =>
      BrowserWindow.getAllWindows().filter(win => win.isRepeatingReminder).length);
    const round = n => window.evaluate(n => window.electronAPI.send('show-reminder-round', {message: 'Reminder', duration: 60000, count: n}), n);
    const closeOne = async () => {
      // A preview uses the same HTML as a live reminder. Identify the actual owner.
      let live;
      await expect.poll(async () => {
        for (const popup of electronApp.windows()) {
          if (!popup.url().endsWith('/popup.html') || popup.isClosed()) continue;
          const handle = await electronApp.browserWindow(popup);
          const reminder = await handle.evaluate(win => Boolean(win.isRepeatingReminder) && win.isVisible());
          await handle.dispose();
          if (reminder) {
            live = popup;
            return true;
          }
        }
        return false;
      }).toBe(true);
      await live.locator('#close-btn').click();
    };
    await round(3);
    await expect.poll(count).toBe(3);
    await closeOne();
    await expect.poll(count).toBe(2);
    await toggle.check();
    await window.reload();
    await window.click('.home-btn[data-mode="repeating-reminders"]');
    await window.click('#repeating-options summary');
    await expect(toggle).toBeChecked();
    await window.evaluate(() => window.electronAPI.send('preview-reminder', {count:1, size:'large', message:'Preview'}));
    await expect.poll(() => electronApp.evaluate(({BrowserWindow}) => {
      const win = BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Reminder preview');
      return win && win.getBounds().width;
    })).toBe(650);
    const previewExists = () => electronApp.evaluate(({BrowserWindow}) =>
      BrowserWindow.getAllWindows().some(win => win.getTitle() === 'Reminder preview'));
    await expect.poll(previewExists).toBe(true);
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

  test('pre-warmed 5 large repeating reminders load message immediately and recycle cleanly', async () => {
    await window.click('.home-btn[data-mode="repeating-reminders"]');
    await window.fill('#reminder-interval', '0');
    await window.fill('#reminder-interval-seconds', '1');
    await window.fill('#reminder-rounds', '2');
    await window.fill('#reminder-message', 'First round message');
    await window.click('#repeating-options summary');
    await window.fill('#reminder-autoclose', '60');
    await window.click('#reminder-popups-count label:last-child');
    await window.selectOption('#reminder-popup-size', 'large');
    await window.click('#start-repeating-btn');

    const activeCount = () => electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().filter(win => win.isRepeatingReminder && win.isVisible()).length);

    await expect.poll(activeCount, { timeout: 10000 }).toBe(5);

    const firstRound = await electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .filter(win => win.isRepeatingReminder && win.isVisible())
        .map(win => ({ width: win.getBounds().width, height: win.getBounds().height })));
    expect(firstRound).toHaveLength(5);
    for (const bounds of firstRound) {
      expect(bounds.width).toBe(650);
    }

    const firstMessages = [];
    for (const popup of electronApp.windows()) {
      if (!popup.url().endsWith('/popup.html') || popup.isClosed()) continue;
      const handle = await electronApp.browserWindow(popup);
      const isLive = await handle.evaluate(win => Boolean(win.isRepeatingReminder) && win.isVisible());
      await handle.dispose();
      if (!isLive) continue;
      firstMessages.push(await popup.locator('#message-content').textContent());
      expect(await popup.locator('#close-btn').isEnabled()).toBe(true);
    }
    expect(firstMessages).toEqual(Array(5).fill('First round message'));

    await window.evaluate(() => window.electronAPI.send('close-popup', 'repeating'));
    await expect.poll(activeCount).toBe(0);

    await window.evaluate(() => window.electronAPI.send('show-reminder-round', {
      message: 'Second round reused',
      duration: 60000,
      count: 5,
      size: 'large'
    }));
    await expect.poll(activeCount, { timeout: 10000 }).toBe(5);

    const secondMessages = [];
    for (const popup of electronApp.windows()) {
      if (!popup.url().endsWith('/popup.html') || popup.isClosed()) continue;
      const handle = await electronApp.browserWindow(popup);
      const isLive = await handle.evaluate(win => Boolean(win.isRepeatingReminder) && win.isVisible());
      await handle.dispose();
      if (!isLive) continue;
      secondMessages.push(await popup.locator('#message-content').textContent());
      expect(await popup.locator('#close-btn').isEnabled()).toBe(true);
    }
    expect(secondMessages).toEqual(Array(5).fill('Second round reused'));
  });
});
