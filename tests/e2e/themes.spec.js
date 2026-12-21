const { _electron, test, expect } = require('@playwright/test');
test('theme preview, discard, transitions and saved header choices', async ({}, info) => {
    const app = await _electron.launch({ args: ['src/main/main.js','--no-single-instance','--test-profile='+info.outputPath('profile')] });
    try {
        const page = await app.firstWindow();
        const open = async () => {
            await page.click('#menu-toggle');
            await page.click('[data-modal="modal-customization"]');
        };
        await page.setViewportSize({width:720,height:820});
        await open();
        for (const [motion,theme] of [['left','dark'],['right','minimalist'],['fade','light'],['none','ice']]) {
            await page.selectOption('#theme-transition',motion);
            await page.click('#theme-radio-'+theme);
            await expect(page.locator('html')).toHaveAttribute('data-motion',motion);
            if (theme !== 'light') await expect(page.locator('body')).toHaveClass(new RegExp(theme+'-mode'));
        }
        await page.selectOption('#custom-toggle-state-1','ice');
        await page.selectOption('#custom-toggle-state-2','minimalist');
        await page.click('#save-theme-settings-btn');
        await page.click('#theme-radio-dark');
        await page.click('#modal-customization .modal-close');
        await expect(page.locator('body')).toHaveClass(/ice-mode/);
        await page.click('#theme-toggle');
        await expect(page.locator('body')).toHaveClass(/minimalist-mode/);
        await open();
        await page.emulateMedia({reducedMotion:'reduce'});
        await page.selectOption('#theme-transition','right');
        await page.click('#theme-radio-ice');
        await page.click('#theme-close');
        await expect(page.locator('#modal-customization')).toBeHidden();
        await expect(page.locator('body')).toHaveClass(/ice-mode/);
    } finally { await app.close(); }
});
