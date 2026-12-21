const {test, expect, _electron:electron} = require('@playwright/test');

test('clock, accessible reordering, live summaries and motion settings', async ({}, info) => {
    const profile = info.outputPath('profile');
    const launch = () => electron.launch({args:['src/main/main.js','--no-single-instance','--test-profile='+profile]});
    let app = await launch();
    try {
        let page = await app.firstWindow();
        await expect(page.locator('.mode-description')).toHaveCount(6);
        await page.click('#change-quick-start');
        await page.check('#show-clock');
        await page.click('#modal-customization .modal-close');
        await app.close();
        app = await launch();
        page = await app.firstWindow();
        await expect(page.locator('#clock-time')).toBeVisible({timeout:10000});
        const mode = async id => page.click('.home-btn[data-mode="'+id+'"]');
        await mode('pomo-style');
        const grip = page.locator('.phase-grip').first();
        await grip.press('ArrowDown');
        await expect(page.locator('.sequence-item').first()).toHaveAttribute('data-kind','break');
        await grip.dragTo(page.locator('.sequence-item').last());
        await expect(page.locator('.sequence-item').first()).toHaveAttribute('data-kind','work');
        await page.fill('#pomo-repeats','2');
        await expect(page.locator('#config-pomo-style .mode-summary')).toContainText('1h total');
        await page.click('#header-title');
        await mode('micro-sprint');
        await page.fill('#sprint-tasks','One\nTwo');
        await expect(page.locator('#config-micro-sprint .mode-summary')).toContainText('2 tasks');
        await page.click('#header-title');
        await mode('flow-state');
        await page.fill('#flow-chime-interval','3');
        await expect(page.locator('#config-flow-state .mode-summary')).toContainText('3m');
        await page.click('#header-title');
        await mode('health-mode');
        await page.emulateMedia({reducedMotion:'reduce'});
        await expect(page.locator('.gaze')).toHaveCSS('animation-name','none');
        await expect(page.locator('#config-health-mode .mode-summary')).toContainText('45 minutes');
        await page.click('#header-title');
        await mode('workflows');
        await expect(page.locator('#config-workflows .mode-summary')).toContainText('Add a mode');
    } finally {await app.close();}
});
