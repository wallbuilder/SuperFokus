const { test, expect, _electron: electron } = require('@playwright/test');

const modes = ['light', 'dark', 'cyber-green', 'cyber-white', 'cyber-lightblue', 'cyber-blue'];
let app, page;
test.beforeEach(async () => {
    app = await electron.launch({ args: ['src/main/main.js', '--no-single-instance'] });
    page = await app.firstWindow();
    await expect(page.locator('#startup-screen')).toBeHidden();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
});
test.afterEach(async () => { await app?.close(); });

// Sample the painted header on either side of the reveal. DOM colors alone
// already show the final theme while Chromium is compositing the transition.
async function paintedColors() {
    const image = await page.screenshot({ clip: { x: 0, y: 60, width: 800, height: 1 } });
    return page.evaluate(async encoded => {
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))], { type: 'image/png' }));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = 1;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(bitmap, 0, 0);
        return [150, 750].map(x => Array.from(ctx.getImageData(x, 0, 1, 1).data));
    }, image.toString('base64'));
}

test('The header switch reveals one complete palette across the dashboard', async () => {
    await page.setViewportSize({ width: 900, height: 700 });
    const before = await paintedColors();
    await page.evaluate(async () => {
        document.getElementById('theme-toggle').click();
        await document.activeViewTransition.ready;
        const animation = document.getAnimations().find(a => a.animationName === 'reveal-theme');
        animation.pause();
        animation.currentTime = animation.effect.getTiming().duration / 2;
    });
    const middle = await paintedColors();
    await page.evaluate(async () => {
        const transition = document.activeViewTransition;
        document.getAnimations().find(a => a.animationName === 'reveal-theme').play();
        await transition.finished;
    });
    const after = await paintedColors();
    expect(before[0]).not.toEqual(after[0]);
    expect(before[1]).not.toEqual(after[1]);
    expect(middle).toEqual([after[0], before[1]]);
    await page.evaluate(async () => {
        document.getElementById('theme-toggle').click();
        await document.activeViewTransition.finished;
    });
});

test('Every theme pair shares one transition and preserves a paused session', async () => {
    test.setTimeout(60000);
    await page.click('#quick-start');
    await expect(page.locator('#quick-mode')).toHaveText('Pomo Style');
    await page.click('#quick-pause');
    await expect(page.locator('#quick-state')).toHaveText('Paused');
    const clock = await page.locator('#quick-clock').textContent();
    const results = await page.evaluate(async modes => {
        const engine = await import('./src/renderer/ui/theme/theme-engine.js');
        async function change(mode) {
            engine.setCurrentThemeMode(mode);
            await engine.applyTheme();
        }
        const failures = [];
        for (const from of modes) {
            for (const to of modes) {
                if (from === to) continue;
                await change(from);
                engine.setCurrentThemeMode(to);
                const finished = engine.applyTheme();
                await document.activeViewTransition.ready;
                const joined = document.getAnimations().some(a => a.animationName === 'reveal-theme');
                const independent = document.getAnimations().filter(a => a instanceof CSSTransition &&
                    ['color', 'background-color', 'border-top-color', 'box-shadow'].includes(a.transitionProperty));
                if (!joined || independent.length) failures.push({ from, to, independent: independent.map(a => a.transitionProperty) });
                await finished;
            }
        }
        await change('light');
        return failures;
    }, modes);
    expect(results).toEqual([]);
    await expect(page.locator('#quick-clock')).toHaveText(clock);
    await expect(page.locator('#quick-state')).toHaveText('Paused');
});

test('Rapid theme switches keep the latest selection and reduced motion skips the animation', async () => {
    const results = await page.evaluate(async () => {
        const engine = await import('./src/renderer/ui/theme/theme-engine.js');
        function change(mode) {
            engine.setCurrentThemeMode(mode);
            return engine.applyTheme();
        }
        const first = change('dark');
        await document.activeViewTransition.ready;
        await Promise.all([first, change('cyber-green'), change('cyber-white'), change('cyber-blue')]);
        return [document.body.classList.contains('cyber-blue-mode'), document.getElementById('theme-toggle').textContent];
    });
    expect(results[0]).toBe(true);
    expect(results[1]).toContain('Cyber - Blue');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.click('#theme-toggle');
    expect(await page.evaluate(() => ({
        transition: Boolean(document.activeViewTransition),
        cyber: document.body.classList.contains('cyber-mode'),
        pending: document.documentElement.classList.contains('applying-theme')
    }))).toEqual({ transition: false, cyber: false, pending: false });
});


test('Theme previews update timer and reminder windows in every palette', async () => {
    const opened = app.waitForEvent('window');
    await page.click('#quick-start');
    const mini = await opened;
    await expect(mini).toHaveTitle('Pomo Timer');
    const timerId = await (await app.browserWindow(mini)).evaluate(win => win.id);
    await page.click('#menu-toggle');
    await page.click('[data-modal="modal-customization"]');
    const inks = ['rgb(44, 62, 80)', 'rgb(224, 224, 224)', 'rgb(0, 255, 102)', 'rgb(255, 255, 255)', 'rgb(173, 216, 230)', 'rgb(0, 102, 255)'];

    // Reuse the managed mini-window to exercise the actual popup documents and
    // IPC broadcast without opening a blocking, fullscreen reminder on the host.
    for (const file of ['timer-window', 'popup', 'fullscreen-popup']) {
        if (file !== 'timer-window') {
            await app.evaluate(async ({ BrowserWindow }, { timerId, file }) => {
                const win = BrowserWindow.fromId(timerId);
                await win.loadURL(new URL(file + '.html', win.webContents.getURL()).href);
            }, { timerId, file });
        }
        for (const [index, mode] of modes.entries()) {
            await page.locator('#theme-radio-' + mode).check();
            if (mode !== 'light') await expect(mini.locator('body')).toHaveClass(new RegExp('(?:^| )' + mode + '-mode(?: |$)'));
            if (mode.startsWith('cyber-') || file === 'timer-window') {
                const text = file === 'popup' ? '#message-title' : file === 'fullscreen-popup' ? '#title' : '#timer';
                await expect(mini.locator(text)).toHaveCSS('color', inks[index]);
            }
        }
    }
});

