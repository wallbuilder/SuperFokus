const { test, expect, _electron: electron } = require('@playwright/test');
const fs = require('node:fs/promises');
const path = require('node:path');

test('first launch, skip, replay, practice and everyday preview', async ({}, info) => {
    test.setTimeout(60000);
    const profile = info.outputPath('profile');
    await fs.mkdir(profile, { recursive: true });
    const launch = () => electron.launch({ args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + profile] });
    let app = await launch();
    try {
        let page = await app.firstWindow();
        await expect(page.locator('#tour-name')).toHaveText('Getting started with SuperFokus');
        await page.click('#skip-tour');
        await app.close();
        app = await launch();
        page = await app.firstWindow();
        await page.click('.home-btn[data-mode="repeating-reminders"]');
        await expect(page.locator('#tour-invitation')).toBeHidden();
        await page.selectOption('#repeating-presets', 'concentration');
        await page.fill('#reminder-message', 'Unsaved message');
        await page.fill('#reminder-interval', '1');
        await expect(page.locator('#reminder-summary')).toContainText('1 minute 30 seconds');
        await page.click('#header-title');
        await page.click('#change-quick-start');
        const pin = await page.locator('#quick-start-preset').inputValue();
        await page.click('#settings-tab-advanced');
        await page.click('#replay-tour');
        await page.click('#replay-confirm [value=cancel]');
        await expect(page.locator('#replay-tour')).toBeFocused();
        await page.click('#replay-tour');
        await expect(page.locator('#replay-confirm .action-btn')).not.toHaveCSS('background-image', 'none');
        await page.click('#replay-confirm [value=start]');
        const step = page.locator('#tour-step');
        await expect(step).toContainText('Step 1 of 4');
        await expect(page.locator('body')).toHaveClass(/tour-active/);
        await expect(page.locator('#tour-footer')).toBeHidden();
        await expect(page.locator('#tour-exit')).toHaveCSS('background-image', 'none');
        await expect(page.locator('.home-btn[data-mode="pomo-style"]')).toHaveCSS('opacity', '0.28');
        const tile = page.locator('.home-btn[data-mode="repeating-reminders"]');
        await expect(tile).toHaveCSS('opacity', '1');
        await tile.focus();
        await page.keyboard.press('Enter');
        await expect(step).toContainText('Step 2 of 4');
        await expect(page.locator('#tour-footer')).toBeVisible();
        await expect(page.locator('#tour-next')).not.toHaveCSS('background-image', 'none');
        await expect(page.locator('#preview-round')).not.toHaveCSS('background-image', 'none');
        await expect(page.locator('#reminder-popup-size')).toHaveValue('medium');
        await expect(page.locator('#reminder-summary')).toContainText('1 popup each time');
        await page.click('#reminder-popups-count label:last-child');
        await page.click('#tour-next');
        await page.click('#tour-back');
        await expect(page.locator('#reminder-popups-count input:checked')).toHaveValue('5');
        await page.click('#tour-next');
        await page.click('#preview-round');
        const previewCount = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(w => w.getTitle() === 'Reminder preview').length);
        await expect.poll(previewCount).toBe(5);
        const sample = app.windows().find(w => w.url().endsWith('/popup.html'));
        await sample.getByRole('button', { name: 'Dismiss preview' }).click();
        await expect.poll(previewCount).toBe(0);
        await expect(page.locator('#preview-round')).toBeFocused();
        await page.click('#tour-next');
        await expect(step).toContainText('Step 4 of 4');
        await expect(page.locator('#quick-start-tile')).toHaveCSS('opacity', '1');
        await expect(page.locator('.home-btn[data-mode="pomo-style"]')).toHaveCSS('opacity', '0.28');
        await page.click('#tour-next');
        await expect(page.locator('#tour-guide')).toBeHidden();
        await expect(page.locator('body')).not.toHaveClass(/tour-active/);
        await expect(page.locator('#quick-start-preset')).toHaveValue(pin);
        await page.click('#modal-customization .modal-close');
        await tile.click();
        await expect(page.locator('#reminder-message')).toHaveValue('Unsaved message');
        await expect(page.locator('#reminder-interval')).toHaveValue('1');
        await page.locator('label').filter({ has: page.locator('#infinite-rounds') }).click();
        await expect(page.locator('#reminder-summary')).toContainText('Until stopped');
        await page.fill('#reminder-interval', '0');
        await page.fill('#reminder-interval-seconds', '0');
        await expect(page.locator('#preview-round')).toBeDisabled();
        await page.fill('#reminder-interval-seconds', '10');
        await page.click('#repeating-options summary');
        await page.selectOption('#reminder-popup-size', 'large');
        await page.evaluate(() => window.electronAPI.send('show-popup', {type: 'Repeating Reminder', message:'Real reminder', closeDelay:60000}));
        await page.click('#preview-round');
        await expect.poll(previewCount).toBe(1);
        await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().find(w => w.getTitle() === 'Reminder preview').close());
        await expect.poll(previewCount).toBe(0);
        expect(await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().filter(w => w.isRepeatingReminder).length)).toBe(1);
    } finally { await app.close(); }
});

test('existing profiles can replay, exit and restart an interrupted tour', async ({}, info) => {
    const profile = info.outputPath('existing');
    await fs.mkdir(profile, { recursive: true });
    await fs.writeFile(path.join(profile,'config.json'), JSON.stringify({ migratedToElectronStore:true, startupSplashSeconds:0 }));
    const app = await electron.launch({ args:['src/main/main.js','--no-single-instance','--test-profile=' + profile] });
    try {
        const page = await app.firstWindow();
        await page.click('#change-quick-start');
        await expect(page.locator('#tour-invitation')).toBeHidden();
        await page.click('#settings-tab-advanced');
        await page.click('#replay-tour');
        await page.click('#replay-confirm [value=start]');
        await expect(page.locator('#tour-step')).toBeFocused();
        await page.keyboard.press('Escape');
        await page.click('#modal-customization .modal-close');
        await expect(page.locator('#tour-guide')).toBeHidden();
        await page.click('#change-quick-start');
        await page.click('#settings-tab-advanced');
        await page.click('#replay-tour');
        await page.click('#replay-confirm [value=start]');
        await page.reload();
        await expect(page.locator('#startup-screen')).toBeHidden();
        await page.click('#change-quick-start');
        await expect(page.locator('#tour-guide')).toBeHidden();
        await page.click('#settings-tab-advanced');
        await page.click('#replay-tour');
        await page.click('#replay-confirm [value=start]');
        await expect(page.locator('#tour-step')).toContainText('Step 1 of 4');
    } finally { await app.close(); }
});

test('accept the first-launch tour and keep an active reminder running during replay', async ({}, info) => {
    const app = await electron.launch({ args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + info.outputPath('profile')] });
    try {
        const page = await app.firstWindow();
        await page.click('#take-tour');
        await expect(page.locator('#tour-step')).toContainText('Step 1 of 4');
        await page.click('#tour-exit');
        await page.click('.home-btn[data-mode="repeating-reminders"]');
        await page.selectOption('#repeating-presets', 'concentration');
        await page.click('#start-repeating-btn');
        await page.click('#header-title');
        await page.click('#change-quick-start');
        await page.click('#settings-tab-advanced');
        await page.click('#replay-tour');
        await expect(page.locator('#tour-busy')).toBeVisible();
        await expect(page.locator('#tour-guide')).toBeHidden();
        await page.click('#modal-customization .modal-close');
        await page.click('.home-btn[data-mode="repeating-reminders"]');
        await expect(page.locator('#repeating-timer-display')).toBeVisible();
    } finally { await app.close(); }
});

test('About offers keyboard guides and Credits opens separately', async ({}, info) => {
    const app = await electron.launch({ args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + info.outputPath('profile')] });
    try {
        const page = await app.firstWindow();
        await page.emulateMedia({ reducedMotion:'reduce' });
        await page.click('#menu-toggle');
        await page.click('[data-modal="modal-about"]');
        await expect(page.locator('#about-version')).toContainText(require('../../package.json').version);
        await expect(page.locator('#modal-about a')).toHaveAttribute('href','https://github.com/wallbuilder/superfokus');
        const guides = page.locator('#modal-about details:has(ol)');
        await expect(guides).toHaveCount(6);
        for (const guide of await guides.all()) {
            await guide.locator('summary').press('Enter');
            await expect(guide.locator('ol')).toBeVisible();
        }
        await page.click('#modal-about .modal-close');
        await page.click('#menu-toggle');
        await page.click('#credits-btn');
        await expect(page.locator('#modal-credits')).toBeVisible();
        await expect(page.locator('#modal-about')).toBeHidden();
    } finally { await app.close(); }
});
