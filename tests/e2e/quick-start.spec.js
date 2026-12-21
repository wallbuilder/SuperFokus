const { test, expect, _electron: electron } = require('@playwright/test');

test('Quick Start lists reminders first, remembers the pin and starts the chosen timer', async ({}, info) => {
    const launch = () => electron.launch({ args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + info.outputPath('profile')] });
    let app = await launch();
    try {
        let page = await app.firstWindow();
        await page.click('#change-quick-start');
        const selector = page.locator('#quick-start-preset');
        await expect(selector.locator('optgroup').first()).toHaveAttribute('label', 'Repeating Reminders');
        await selector.selectOption('repeating/concentration');
        await page.click('#modal-customization .modal-close');
        await expect(page.locator('#quick-start-name')).toContainText('Concentration');
        await app.close();
        app = await launch();
        page = await app.firstWindow();
        await expect(page.locator('#quick-start-name')).toContainText('Concentration');
        await page.click('#quick-start');
        await expect(page.locator('#quick-start')).toBeDisabled();
        await expect(page.locator('#repeating-time-left')).toHaveText(/00:(30|29)/);
    } finally {
        await app.close();
    }
});
