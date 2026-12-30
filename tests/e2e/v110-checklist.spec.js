const { _electron: electron } = require('@playwright/test');
const { test, expect } = require('@playwright/test');

test('1.1.0 Paused-Focus Reminders, Hotkeys, and Smart Auto-Pause defaults and persistence', async ({}, info) => {
  let electronApp = null;
  let electronApp2 = null;

  try {
    const profileDir = info.outputPath('profile');
    electronApp = await electron.launch({
      args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + profileDir]
    });
    const window = await electronApp.firstWindow();

    // Open Customization -> Integration
    await window.click('#menu-toggle');
    await window.click('[data-modal="modal-customization"]');
    await window.click('.tab-btn[data-tab="tab-integration"]');

    // Verify first-boot defaults
    await expect(window.locator('#notif-paused-toggle')).toBeChecked();
    await expect(window.locator('#notif-paused-threshold')).toHaveValue('10');
    await expect(window.locator('#notif-paused-sound-mode')).toHaveValue('app');
    await expect(window.locator('#notif-paused-repeat')).toHaveValue('once');
    await expect(window.locator('#hotkeys-enabled-toggle')).toBeChecked();

    // Customize Integration settings
    await window.selectOption('#notif-paused-threshold', '15');
    await window.selectOption('#notif-paused-sound-mode', 'os');
    await window.selectOption('#notif-paused-repeat', 'repeat');
    await window.click('label.settings-switch:has(#hotkeys-enabled-toggle) .slider');
    await window.click('#save-integration-settings-btn');

    // Switch to Advanced tab -> verify Smart Auto-Pause defaults off, then enable
    await window.click('.tab-btn[data-tab="tab-advanced"]');
    await expect(window.locator('#auto-pause-toggle')).not.toBeChecked();
    await window.click('label.settings-switch:has(#auto-pause-toggle) .slider');
    await window.selectOption('#auto-pause-minutes', '10');
    await window.waitForTimeout(200);

    await electronApp.close();
    electronApp = null;

    // Relaunch and verify persistence
    electronApp2 = await electron.launch({
      args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + profileDir]
    });
    const window2 = await electronApp2.firstWindow();

    await window2.click('#menu-toggle');
    await window2.click('[data-modal="modal-customization"]');
    await window2.click('.tab-btn[data-tab="tab-integration"]');

    await expect(window2.locator('#notif-paused-toggle')).toBeChecked();
    await expect(window2.locator('#notif-paused-threshold')).toHaveValue('15');
    await expect(window2.locator('#notif-paused-sound-mode')).toHaveValue('os');
    await expect(window2.locator('#notif-paused-repeat')).toHaveValue('repeat');
    await expect(window2.locator('#hotkeys-enabled-toggle')).not.toBeChecked();

    await window2.click('.tab-btn[data-tab="tab-advanced"]');
    await expect(window2.locator('#auto-pause-toggle')).toBeChecked();
    await expect(window2.locator('#auto-pause-minutes')).toHaveValue('10');
  } finally {
    if (electronApp) await electronApp.close();
    if (electronApp2) await electronApp2.close();
  }
});
