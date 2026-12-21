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

  test('Pomo Timer Preset update flow', async () => {
    await window.click('.home-btn[data-mode="pomo-style"]');
    
    // Select built-in deep-work preset
    await window.selectOption('#pomo-presets', 'deep-work');
    
    const saveBtn = window.locator('#save-pomo-preset-btn');
    await expect(saveBtn).not.toHaveClass(/update-mode/);
    
    // Modify work duration to trigger deviation
    await window.fill('#pomo-sequence-list input[data-index="0"]', '51');
    await window.dispatchEvent('#pomo-sequence-list input[data-index="0"]', 'change');
    
    const update = window.locator('#update-pomo-preset-btn');
    await expect(update).toBeHidden();
    await expect(saveBtn).toHaveText('Save New Preset');
    await saveBtn.click();
    const input = window.locator('#preset-name-input');
    const confirm = window.locator('#confirm-save-preset-btn');
    const selected = window.locator('#pomo-presets');
    const builtin = await selected.locator('option:checked').innerText();
    await input.fill(' ' + builtin.toUpperCase() + ' ');
    await confirm.click();
    await expect(input).toBeVisible();
    await input.fill(' Study ');
    await confirm.click();
    await expect(selected).toHaveValue('custom-preset-Study');
    await expect(update).toBeHidden();
    await window.fill('#pomo-repeats','3');
    await update.click();
    await expect(update).toBeHidden();
    await saveBtn.click();
    await input.fill(' study ');
    await confirm.click();
    await expect(input).toBeVisible();
  });

  test('Micro Sprint Preset update flow', async () => {
    await window.click('.home-btn[data-mode="micro-sprint"]');
    
    // Select quick-chores
    await window.selectOption('#sprint-presets', 'quick-chores');
    
    const saveBtn = window.locator('#save-sprint-preset-btn');
    await expect(saveBtn).not.toHaveClass(/update-mode/);
    
    // Modify tasks to trigger deviation
    await window.fill('#sprint-tasks', 'Clean desk\nCheck email\nStretch\nDrink water');
    await window.dispatchEvent('#sprint-tasks', 'input');
    
    const update = window.locator('#update-sprint-preset-btn');
    await expect(update).toBeHidden();
    await expect(saveBtn).toHaveText('Save New Preset');
    await saveBtn.click();
    const input = window.locator('#sprint-preset-name-input');
    const confirm = window.locator('#confirm-save-sprint-preset-btn');
    const selected = window.locator('#sprint-presets');
    const builtin = await selected.locator('option:checked').innerText();
    await input.fill(' ' + builtin.toUpperCase() + ' ');
    await confirm.click();
    await expect(input).toBeVisible();
    await input.fill(' Study ');
    await confirm.click();
    await expect(selected).toHaveValue('custom-preset-Study');
    await expect(update).toBeHidden();
    await window.fill('#sprint-tasks','one more');
    await update.click();
    await expect(update).toBeHidden();
    await saveBtn.click();
    await input.fill(' study ');
    await confirm.click();
    await expect(input).toBeVisible();
  });

  test('Repeating Reminders Preset update flow', async () => {
    await window.click('.home-btn[data-mode="repeating-reminders"]');
    
    // Select concentration
    await window.selectOption('#repeating-presets', 'concentration');
    
    const saveBtn = window.locator('#save-repeating-preset-btn');
    await expect(saveBtn).not.toHaveClass(/update-mode/);
    
    // Modify seconds to trigger deviation
    await window.fill('#reminder-interval-seconds', '31');
    await window.dispatchEvent('#reminder-interval-seconds', 'input');
    
    const update = window.locator('#update-repeating-preset-btn');
    await expect(update).toBeHidden();
    await expect(saveBtn).toHaveText('Save New Preset');
    await saveBtn.click();
    const input = window.locator('#repeating-preset-name-input');
    const confirm = window.locator('#confirm-save-repeating-preset-btn');
    const selected = window.locator('#repeating-presets');
    const builtin = await selected.locator('option:checked').innerText();
    await input.fill(' ' + builtin.toUpperCase() + ' ');
    await confirm.click();
    await expect(input).toBeVisible();
    await input.fill(' Study ');
    await confirm.click();
    await expect(selected).toHaveValue('custom-preset-Study');
    await expect(update).toBeHidden();
    await window.fill('#reminder-interval-seconds','32');
    await update.click();
    await expect(update).toBeHidden();
    await saveBtn.click();
    await input.fill(' study ');
    await confirm.click();
    await expect(input).toBeVisible();
  });
});
