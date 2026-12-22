const { test, expect, _electron } = require('@playwright/test');
const path = require('node:path');
const fs = require('node:fs');
const version = require('../package.json').version;

for (const upgrade of [false,true]) {
    test(upgrade ? 'upgrade profile at 150% and restart' : 'fresh launch at 100% and restart', async ({},info) => {
        const profile = info.outputPath('profile');
        fs.mkdirSync(profile,{ recursive:true });
        const saved = {
            migratedToElectronStore:true, startupSplashSeconds:0, totalFocusTime:91,
            dashboardQuickStart:'repeating/concentration', themeMode:'ice',
            workflowPresets:{ Short:[{ type:'break',duration:0.05,cycles:1 }] }
        };
        if (upgrade) fs.writeFileSync(path.join(profile,'config.json'),JSON.stringify(saved));
        for (const restart of [false,true]) {
            const scale = upgrade ? 1.5 : 1;
            const app = await _electron.launch({
                executablePath:path.resolve(process.env.SUPERFOKUS_PACKAGE_DIR || 'dist/win-unpacked','SuperFokus.exe'),
                args:['--no-single-instance','--test-profile='+profile,'--force-device-scale-factor='+scale]
            });
            try {
                const page = await app.firstWindow();
                await expect(page.locator('#about-version')).toHaveText('SuperFokus v'+version);
                expect(await page.evaluate(() => devicePixelRatio)).toBeCloseTo(scale,1);
                expect(await app.evaluate(({app}) => app.getPath('userData'))).toBe(profile);
                if (!upgrade && !restart) await page.click('#skip-tour');
                await expect(page.locator('#tour-invitation')).toBeHidden();
                if (upgrade) {
                    await expect(page.locator('body')).toHaveClass(/ice-mode/);
                    await expect(page.locator('#quick-start-name')).toContainText('Concentration');
                    const read = key => page.evaluate(k => window.electronAPI.store.get(k),key);
                    expect((await read('focusArchiveV1')).totalFocusTime).toBe(91);
                    expect(await read('workflowPresets')).toEqual(saved.workflowPresets);
                    if (!restart) {
                        await page.click('.home-btn[data-mode="workflows"]');
                        await page.selectOption('#workflow-presets','custom-preset-Short');
                        await page.click('#start-workflow-btn');
                        await expect(page.locator('#stop-workflow-btn')).toBeVisible();
                        await expect(page.locator('#stop-workflow-btn')).toBeHidden({timeout:12000});
                        await page.click('#custom-alert-ok');
                        await page.click('#header-title');
                        await page.click('#quick-start');
                        await expect(page.locator('#repeating-time-left')).toHaveText(/00:(30|29)/);
                    }
                    await expect.poll(async () => Object.values(await read('focusRunsV2') || {})
                        .some(run => run.mode === 'Workflow' && run.completed && run.seconds === 0)).toBe(true);
                }
            } finally { await app.close(); }
        }
    });
}

test('packaged app honors default 2s startup splash delay and zero-second instant setting', async ({}, info) => {
    const profile = info.outputPath('splash-profile');
    fs.mkdirSync(profile, { recursive: true });
    const executablePath = path.resolve(process.env.SUPERFOKUS_PACKAGE_DIR || 'dist/win-unpacked', 'SuperFokus.exe');
    const launchArgs = ['--no-single-instance', '--test-profile=' + profile];

    const measureSplash = async (page) => page.evaluate(async () => {
        const splash = document.getElementById('startup-screen');
        const observedAt = performance.now();
        const initiallyVisible = !!splash && getComputedStyle(splash).display !== 'none';
        let fadeStartedAt = null;
        while (splash && getComputedStyle(splash).display !== 'none' && performance.now() - observedAt < 8000) {
            if (fadeStartedAt === null && splash.style.opacity === '0') fadeStartedAt = performance.now();
            await new Promise(resolve => setTimeout(resolve, 20));
        }
        const hiddenAt = performance.now();
        const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null;
        return {
            initiallyVisible,
            observedAt,
            fcp,
            fadeStartedAt,
            hiddenAt,
            finalDisplay: splash ? getComputedStyle(splash).display : null,
            selectValue: document.getElementById('startup-splash-seconds')?.value ?? null,
            savedSetting: await window.electronAPI.store.get('startupSplashSeconds')
        };
    });

    // 1. Fresh profile: default 2-second visible splash delay.
    let app = await _electron.launch({ executablePath, args: launchArgs });
    try {
        const page = await app.firstWindow();
        const timing = await measureSplash(page);
        expect(timing.initiallyVisible).toBe(true);
        expect(timing.finalDisplay).toBe('none');
        expect(timing.selectValue).toBe('2');
        expect(timing.savedSetting).toBeUndefined();
        const visibleStart = timing.fcp ?? timing.observedAt;
        const fadeDelay = (timing.fadeStartedAt ?? timing.hiddenAt) - visibleStart;
        const totalDelay = timing.hiddenAt - visibleStart;
        expect(fadeDelay).toBeGreaterThanOrEqual(1800);
        expect(totalDelay).toBeGreaterThanOrEqual(2150);
        expect(totalDelay).toBeLessThan(6000);

        // Configure Instant (0 seconds) in Customization and verify persistence.
        await page.click('#skip-tour');
        await expect(page.locator('#tour-invitation')).toBeHidden();
        await page.click('#change-quick-start');
        await page.click('#settings-tab-advanced');
        await page.selectOption('#startup-splash-seconds', '0');
        await expect.poll(() => page.evaluate(() => window.electronAPI.store.get('startupSplashSeconds'))).toBe(0);
    } finally {
        await app.close();
    }

    // 2. Restart with 0-second setting: splash hides promptly without the 2-second hold.
    app = await _electron.launch({ executablePath, args: launchArgs });
    try {
        const page = await app.firstWindow();
        const timing = await measureSplash(page);
        expect(timing.finalDisplay).toBe('none');
        expect(timing.selectValue).toBe('0');
        expect(timing.savedSetting).toBe(0);
        expect(timing.fadeStartedAt).toBeNull();
        const visibleStart = timing.fcp ?? timing.observedAt;
        expect(timing.hiddenAt - visibleStart).toBeLessThan(1200);
    } finally {
        await app.close();
    }
});
