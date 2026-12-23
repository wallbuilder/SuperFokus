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
        // Verify palette drop and downward/upward drag reordering in Workflows.
        await page.locator('.workflow-palette-item[data-type="pomo"]').dragTo(page.locator('#workflow-stack'));
        await page.locator('.workflow-palette-item[data-type="sprint"]').dragTo(page.locator('#workflow-stack'));
        const blocks = page.locator('#workflow-stack .workflow-block');
        await expect(blocks).toHaveCount(2);
        await expect(blocks.nth(0)).toContainText('Pomo Style');
        await expect(blocks.nth(1)).toContainText('Micro-Task Sprint');
        // Drag top block below bottom block's midpoint (from its header so inputs don't capture the drag).
        const secondBox = await blocks.nth(1).boundingBox();
        await blocks.nth(0).dragTo(blocks.nth(1), {
            sourcePosition: { x: 24, y: 24 },
            targetPosition: { x: secondBox.width / 2, y: secondBox.height * 0.8 }
        });
        await expect(blocks.nth(0)).toContainText('Micro-Task Sprint');
        await expect(blocks.nth(1)).toContainText('Pomo Style');
        // Drag bottom block back above top block's midpoint.
        const firstBox = await blocks.nth(0).boundingBox();
        await blocks.nth(1).dragTo(blocks.nth(0), {
            sourcePosition: { x: 24, y: 24 },
            targetPosition: { x: firstBox.width / 2, y: firstBox.height * 0.2 }
        });
        await expect(blocks.nth(0)).toContainText('Pomo Style');
        await expect(blocks.nth(1)).toContainText('Micro-Task Sprint');
    } finally {await app.close();}
});
