const { _electron: electron } = require('@playwright/test');
const { test, expect } = require('@playwright/test');

test.describe('Preset Update E2E Tests', () => {
  let electronApp;
  let window;

  test.beforeEach(async () => {
    electronApp = await electron.launch({ args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + test.info().outputPath('profile')] });
    window = await electronApp.firstWindow();
  });

  test.afterEach(async () => {
    await electronApp.close();
  });

  test('Pomo, Micro Sprint, and Repeating Reminders preset update flows', async () => {
    // Pomo Timer
    await window.click('.home-btn[data-mode="pomo-style"]');
    await window.selectOption('#pomo-presets', 'deep-work');
    const pomoSaveBtn = window.locator('#save-pomo-preset-btn');
    await expect(pomoSaveBtn).not.toHaveClass(/update-mode/);
    await window.fill('#pomo-sequence-list input[data-index="0"]', '51');
    await window.dispatchEvent('#pomo-sequence-list input[data-index="0"]', 'change');
    const pomoUpdate = window.locator('#update-pomo-preset-btn');
    await expect(pomoUpdate).toBeHidden();
    await expect(pomoSaveBtn).toHaveText('Save New Preset');
    await pomoSaveBtn.click();
    const pomoInput = window.locator('#preset-name-input');
    const pomoConfirm = window.locator('#confirm-save-preset-btn');
    const pomoSelected = window.locator('#pomo-presets');
    const pomoBuiltin = await pomoSelected.locator('option:checked').innerText();
    await pomoInput.fill(' ' + pomoBuiltin.toUpperCase() + ' ');
    await pomoConfirm.click();
    await expect(pomoInput).toBeVisible();
    await pomoInput.fill(' Study ');
    await pomoConfirm.click();
    await expect(pomoSelected).toHaveValue('custom-preset-Study');
    await expect(pomoUpdate).toBeHidden();
    await window.fill('#pomo-repeats', '3');
    await pomoUpdate.click();
    await expect(pomoUpdate).toBeHidden();
    await pomoSaveBtn.click();
    await pomoInput.fill(' study ');
    await pomoConfirm.click();
    await expect(pomoInput).toBeVisible();
    await window.click('#cancel-save-preset-btn');
    await window.click('#header-title');

    // Micro Sprint
    await window.click('.home-btn[data-mode="micro-sprint"]');
    await window.selectOption('#sprint-presets', 'quick-chores');
    const sprintSaveBtn = window.locator('#save-sprint-preset-btn');
    await expect(sprintSaveBtn).not.toHaveClass(/update-mode/);
    await window.fill('#sprint-tasks', 'Clean desk\nCheck email\nStretch\nDrink water');
    await window.dispatchEvent('#sprint-tasks', 'input');
    const sprintUpdate = window.locator('#update-sprint-preset-btn');
    await expect(sprintUpdate).toBeHidden();
    await expect(sprintSaveBtn).toHaveText('Save New Preset');
    await sprintSaveBtn.click();
    const sprintInput = window.locator('#sprint-preset-name-input');
    const sprintConfirm = window.locator('#confirm-save-sprint-preset-btn');
    const sprintSelected = window.locator('#sprint-presets');
    const sprintBuiltin = await sprintSelected.locator('option:checked').innerText();
    await sprintInput.fill(' ' + sprintBuiltin.toUpperCase() + ' ');
    await sprintConfirm.click();
    await expect(sprintInput).toBeVisible();
    await sprintInput.fill(' Study ');
    await sprintConfirm.click();
    await expect(sprintSelected).toHaveValue('custom-preset-Study');
    await expect(sprintUpdate).toBeHidden();
    await window.fill('#sprint-tasks', 'one more');
    await sprintUpdate.click();
    await expect(sprintUpdate).toBeHidden();
    await sprintSaveBtn.click();
    await sprintInput.fill(' study ');
    await sprintConfirm.click();
    await expect(sprintInput).toBeVisible();
    await window.click('#cancel-save-sprint-preset-btn');
    await window.click('#header-title');

    // Repeating Reminders
    await window.click('.home-btn[data-mode="repeating-reminders"]');
    await window.selectOption('#repeating-presets', 'concentration');
    const repeatingSaveBtn = window.locator('#save-repeating-preset-btn');
    await expect(repeatingSaveBtn).not.toHaveClass(/update-mode/);
    await window.fill('#reminder-interval-seconds', '31');
    await window.dispatchEvent('#reminder-interval-seconds', 'input');
    const repeatingUpdate = window.locator('#update-repeating-preset-btn');
    await expect(repeatingUpdate).toBeHidden();
    await expect(repeatingSaveBtn).toHaveText('Save New Preset');
    await repeatingSaveBtn.click();
    const repeatingInput = window.locator('#repeating-preset-name-input');
    const repeatingConfirm = window.locator('#confirm-save-repeating-preset-btn');
    const repeatingSelected = window.locator('#repeating-presets');
    const repeatingBuiltin = await repeatingSelected.locator('option:checked').innerText();
    await repeatingInput.fill(' ' + repeatingBuiltin.toUpperCase() + ' ');
    await repeatingConfirm.click();
    await expect(repeatingInput).toBeVisible();
    await repeatingInput.fill(' Study ');
    await repeatingConfirm.click();
    await expect(repeatingSelected).toHaveValue('custom-preset-Study');
    await expect(repeatingUpdate).toBeHidden();
    await window.fill('#reminder-interval-seconds', '32');
    await repeatingUpdate.click();
    await expect(repeatingUpdate).toBeHidden();
    await repeatingSaveBtn.click();
    await repeatingInput.fill(' study ');
    await repeatingConfirm.click();
    await expect(repeatingInput).toBeVisible();
    await window.click('#cancel-save-repeating-preset-btn');
  });
});
