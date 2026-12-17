const { test, expect, _electron: electron } = require('@playwright/test');

let app, page;
const launch = async () => {
    app = await electron.launch({ args: ['src/main/main.js', '--no-single-instance'] });
    page = await app.firstWindow();
    await expect(page.locator('#quick-start')).toBeEnabled();
};
const closeSettings = () => page.click('#modal-customization .modal-close');
async function pin(value) {
    await page.click('#change-quick-start');
    await page.selectOption('#quick-start-preset', value);
    await closeSettings();
}

test.beforeEach(launch);
test.afterEach(async () => { await app?.close(); });

test('Launch the pinned preset once and remember dashboard choices across restarts', async () => {
    await expect(page.locator('#quick-start-name')).toContainText('Quick Study');
    await expect(page.locator('.mode-description:visible')).toHaveCount(6);
    await page.click('#quick-start');
    await expect(page.locator('#quick-mode')).toHaveText('Pomo Style');
    await expect(page.locator('#quick-clock')).toHaveText(/^(25:00|24:5\d)$/);
    await expect(page.locator('#quick-start')).toBeDisabled();
    await page.click('#quick-pause');
    await expect(page.locator('#quick-state')).toHaveText('Paused');
    await expect(page.locator('#quick-start')).toBeDisabled();
    await page.click('#quick-stop');
    await expect(page.locator('#quick-start')).toBeEnabled();
    await page.click('#change-quick-start');
    await expect(page.locator('#quick-start-preset')).toBeFocused();
    await expect(page.locator('#quick-start-preset optgroup').first()).toHaveAttribute('label', 'Repeating Reminders');
    await page.uncheck('#show-mode-descriptions');
    await page.selectOption('#quick-start-preset', 'sprint/quick-chores');
    await closeSettings();
    await expect(page.locator('.mode-description:visible')).toHaveCount(0);
    await app.close();
    await launch();
    await expect(page.locator('.mode-description:visible')).toHaveCount(0);
    await expect(page.locator('#quick-start-name')).toHaveText('Quick Chores');
    await page.locator('#quick-start').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#quick-detail')).toHaveText('Clean desk');
    await page.click('#quick-stop');
    await page.click('#change-quick-start');
    await page.check('#show-mode-descriptions');
    await page.selectOption('#quick-start-preset', 'pomo/quick-study');
    await closeSettings();
    await expect(page.locator('.mode-description:visible')).toHaveCount(6);
    await page.click('.home-btn[data-mode="health-mode"]');
    await expect(page.locator('#dashboard-title')).toHaveText('Health Mode');
    await expect(page.locator('#select-another-mode-btn')).toBeVisible();
});

test('Quick Start tracks saved presets, workflows and deletion', async () => {
    // Seed an existing profile through the app store, then exercise the normal UI.
    await page.evaluate(async () => {
        await window.electronAPI.store.setConfirmed('customPomoPresets', { Review: [{ type: 'work', duration: 3, unit: 'secs' }] });
        await window.electronAPI.store.setConfirmed('workflowPresets', { Reading: [{ type: 'pomo', presetKey: 'deep-work', cycles: 1 }] });
    });
    await page.reload();
    await pin('workflow/custom-preset-Reading');
    await page.click('#quick-start');
    await expect(page.locator('#quick-mode')).toHaveText('Workflows');
    await expect(page.locator('#quick-detail')).toContainText('Step 1 of 1');
    await page.click('#quick-stop');
    await pin('repeating/concentration');
    await page.click('#quick-start');
    await expect(page.locator('#quick-mode')).toHaveText('Repeating Reminders');
    await expect(page.locator('#reminder-rounds')).toHaveValue('5');
    await page.click('#quick-stop');
    await pin('pomo/custom-preset-Review');
    await page.click('#quick-start');
    await expect(page.locator('#quick-mode')).toHaveText('Pomo Style');
    await expect(page.locator('#quick-mode')).toHaveText('No active Fokus mode', { timeout: 10000 });
    await expect(page.locator('#home-progress')).toHaveText('Focus session completed today');
    await page.click('.home-btn[data-mode="pomo-style"]');
    page.once('dialog', dialog => dialog.accept());
    await page.click('#delete-pomo-preset-btn');
    await page.click('#header-title');
    await expect(page.locator('#quick-start-name')).toContainText('Quick Study');
    await page.evaluate(() => window.electronAPI.store.delete('workflowPresets'));
});

test('Home progress uses the local day, opens stats and rolls over at midnight', async () => {
    const now = new Date(2026, 5, 10, 23, 58);
    await page.clock.install({ time: now });
    await page.evaluate(async time => {
        const yesterday = new Date(time);
        yesterday.setDate(yesterday.getDate() - 1);
        await window.electronAPI.store.setConfirmed('sessionHistory', [
            { time: yesterday.toISOString(), duration: 90 }, { time: new Date(time).toISOString(), duration: 25 }
        ]);
        window.electronAPI.store.delete('dashboardFocusToday');
    }, now.getTime());
    await page.reload();
    await expect(page.locator('#home-progress')).toHaveText('25 minutes focused today');
    await page.click('#home-progress');
    await expect(page.locator('#modal-focus-stats')).toBeVisible();
    await page.click('#modal-focus-stats .modal-close');
    await page.evaluate(async () => (await import('./src/renderer/utils/stats.js')).recordFocusSession(1, 'Pomo Work'));
    await expect(page.locator('#home-progress')).toHaveText('26 minutes focused today');
    await page.reload();
    await expect(page.locator('#home-progress')).toHaveText('26 minutes focused today');
    await page.clock.fastForward('02:05');
    await expect(page.locator('#home-prompt')).toBeVisible();
    await expect(page.locator('#home-progress')).toBeHidden();
});
