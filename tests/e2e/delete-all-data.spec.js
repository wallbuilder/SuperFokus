const { test, expect, _electron: electron } = require('@playwright/test');

test('delete all data requires typing DELETE and resets saved data', async ({}, info) => {
  const profile = info.outputPath('profile');
  const app = await electron.launch({
    args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + profile]
  });

  try {
    const page = await app.firstWindow();
    // Seed saved data
    await page.evaluate(async () => {
      window.electronAPI.store.set('repeatingPresets', { TestPreset: { intervalMins: 5, intervalSecs: 0, rounds: 3, message: 'Hi', popupsCount: 1, popupSize: 'medium', autoclose: 3 } });
      window.electronAPI.store.set('hideTimer', true);
    });
    await expect.poll(() => page.evaluate(() => window.electronAPI.store.get('hideTimer', false))).toBe(true);

    // Open Customization -> Advanced
    await page.click('#menu-toggle');
    await page.click('.menu-item[data-modal="modal-customization"]');
    await page.click('#settings-tab-advanced');
    await page.click('#delete-all-data-btn');

    const dialog = page.locator('#delete-data-confirm');
    const confirmBtn = page.locator('#delete-data-confirm-btn');
    const input = page.locator('#delete-data-input');

    await expect(dialog).toBeVisible();
    await expect(confirmBtn).toBeDisabled();

    // Cancel keeps data intact
    await input.fill('delete');
    await expect(confirmBtn).toBeDisabled();
    await page.click('#delete-data-cancel');
    await expect(dialog).toBeHidden();
    expect(await page.evaluate(() => window.electronAPI.store.get('hideTimer', false))).toBe(true);

    // Confirming with DELETE wipes data and reloads
    await page.click('#delete-all-data-btn');
    await input.fill('DELETE');
    await expect(confirmBtn).toBeEnabled();
    const reloaded = page.waitForEvent('load');
    await confirmBtn.click();
    await reloaded;

    await expect.poll(() => page.evaluate(() => window.electronAPI.store.get('hideTimer', false))).toBe(false);
    await expect.poll(() => page.evaluate(() => window.electronAPI.store.get('repeatingPresets', {}))).toEqual({});
  } finally {
    await app.close();
  }
});
