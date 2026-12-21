const { _electron: electron } = require('@playwright/test');
const { test, expect } = require('@playwright/test');

test.describe('Site Blocker E2E Tests', () => {
  let electronApp;
  let window;

  test.beforeEach(async () => {
    electronApp = await electron.launch({ args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + test.info().outputPath('profile')] });
    window = await electronApp.firstWindow();
  });

  test.afterEach(async () => {
    if (electronApp) {
      await electronApp.close();
      electronApp = null;
    }
  });

  test('wait for confirmation and show a denial without claiming success', async () => {
    await electronApp.evaluate(({ipcMain}) => ipcMain.removeAllListeners('update-blocker-rules'));
    await window.click('#menu-toggle');
    await window.click('[data-modal="modal-site-blocker"]');
    await window.click('#save-blocker-btn');
    await expect(window.locator('#save-blocker-btn')).toBeDisabled();
    await electronApp.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].webContents.send('blocker-error', 'Permission denied'));
    await expect(window.locator('#blocker-status-display')).toHaveText('Permission denied');
    await expect(window.locator('#save-blocker-btn')).toBeEnabled();
  });

  test('Site Blocker activates without errors on first turn-on after app start', async () => {
    // Open the sidebar
    await window.click('#menu-toggle');

    // Navigate to the site blocker section
    await window.click('[data-modal="modal-site-blocker"]');

    // Ensure the site blocker switch starts unchecked on fresh app launch (when alwaysRun is false)
    const checkbox = window.locator('#site-blocker-enabled');
    await expect(checkbox).not.toBeChecked();

    // Turn on the site blocker switch for the first time
    await window.click('label.toggle-switch:has(#site-blocker-enabled) .slider');
    await expect(checkbox).toBeChecked();

    // Add a domain to the block list
    await window.fill('#domain-list', 'example.com');

    // Click the save button
    await window.click('#save-blocker-btn');

    // Assertion that the status display contains 'Domains blocked'
    const statusDisplay = window.locator('#blocker-status-display');
    await expect(statusDisplay).toContainText('Domains blocked');
  });

  test('Site Blocker works on first turn-on after app restart even if previously active without alwaysRun', async () => {
    // Restart app after previous test left blocker active (with alwaysRun = false)
    await electronApp.close();
    electronApp = await electron.launch({ args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + test.info().outputPath('profile')] });
    window = await electronApp.firstWindow();

    await window.click('#menu-toggle');
    await window.click('[data-modal="modal-site-blocker"]');

    const checkbox = window.locator('#site-blocker-enabled');
    // Must reset to unchecked on startup since alwaysRun was false
    await expect(checkbox).not.toBeChecked();

    // Turn on the site blocker for the first time upon starting the app
    await window.click('label.toggle-switch:has(#site-blocker-enabled) .slider');
    await expect(checkbox).toBeChecked();

    await window.fill('#domain-list', 'example.com\nyoutube.com');
    await window.click('#save-blocker-btn');

    const statusDisplay = window.locator('#blocker-status-display');
    await expect(statusDisplay).toContainText('Domains blocked');
  });
});

test('collections, bulk edits, confirmation, off and clear', async ({},info) => {
    const app = await electron.launch({args:['src/main/main.js','--no-single-instance','--test-profile='+info.outputPath('profile')]});
    try {
        const p = await app.firstWindow();
        await p.click('#quick-blocker');
        await p.click('#collections summary');
        await expect(p.locator('#domain-editor li')).toHaveCount(0);
        await p.click('#collection-add');
        await p.click('#collection-add');
        await expect(p.locator('#domain-editor li')).toHaveCount(3);
        await p.fill('#collection-name','Work');
        await p.click('#collection-save');
        await p.fill('#domain-list','www.example.org\nhttps://sample.com/');
        await p.click('#domain-editor .sb-add');
        await expect(p.locator('#domain-editor li')).toHaveCount(5);
        await p.locator('#domain-editor li button').first().click();
        await p.fill('#domain-list','edited.example');
        await p.press('#domain-list','Enter');
        await p.fill('#domain-editor input','edited');
        await expect(p.locator('#domain-editor li')).toHaveCount(1);
        await p.fill('#domain-editor input','');
        await p.click('label.toggle-switch:has(#site-blocker-enabled) .slider');
        await p.check('[name=site-mode][value=allow]');
        p.once('dialog', dialog=>dialog.dismiss());
        await p.click('#save-blocker-btn');
        await expect(p.locator('#blocker-confirmed')).toHaveText('Inactive');
        p.once('dialog', dialog=>dialog.accept());
        await p.click('#save-blocker-btn');
        await expect(p.locator('#site-card-state')).toContainText('5 allowed');
        await p.click('#blocker-off');
        await expect(p.locator('#blocker-confirmed')).toHaveText('Inactive');
        await expect(p.locator('#domain-editor li')).toHaveCount(5);
        p.once('dialog',dialog=>dialog.dismiss());
        await p.click('#clear-blocker-btn');
        await expect(p.locator('#domain-editor li')).toHaveCount(5);
        p.once('dialog',dialog=>dialog.accept());
        await p.click('#clear-blocker-btn');
        await expect(p.locator('#domain-editor li')).toHaveCount(0);
        await p.reload();
        await p.click('#quick-blocker');
        await expect(p.locator('#domain-editor li')).toHaveCount(0);
        await expect(p.locator('#collection-list')).toContainText('Work');
    } finally { await app.close(); }
});
