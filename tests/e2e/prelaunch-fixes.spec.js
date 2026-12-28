const { _electron: electron, test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

function buildSilentWav(bytePayloadSize) {
    const numSamples = Math.floor(bytePayloadSize / 2);
    const dataSize = numSamples * 2;
    const buf = Buffer.alloc(44 + dataSize);
    buf.write('RIFF', 0);
    buf.writeUInt32LE(36 + dataSize, 4);
    buf.write('WAVE', 8);
    buf.write('fmt ', 12);
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20); // PCM
    buf.writeUInt16LE(1, 22); // Mono
    buf.writeUInt32LE(44100, 24);
    buf.writeUInt32LE(88200, 28);
    buf.writeUInt16LE(2, 32);
    buf.writeUInt16LE(16, 34);
    buf.write('data', 36);
    buf.writeUInt32LE(dataSize, 40);
    return buf;
}

test('sound settings and >800KB custom ambient audio persist across app restart', async ({}, info) => {
    const profile = info.outputPath('sound-profile');
    const wavPath = info.outputPath('large-ambient.wav');
    fs.mkdirSync(profile, { recursive: true });
    // ~900 KB WAV (> 750 KB threshold that previously blew past the 1 MB base64 store limit)
    fs.writeFileSync(wavPath, buildSilentWav(900 * 1024));

    const launch = () => electron.launch({
        args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + profile]
    });

    let app = await launch();
    try {
        let page = await app.firstWindow();
        await page.click('#menu-toggle');
        await page.click('[data-modal="modal-customization"]');
        await page.click('#settings-tab-sounds');

        await page.selectOption('#sound-pack-selector', 'nature');
        await page.selectOption('#notification-sound-selector', 'nature-notif-2');
        await page.locator('#chime-volume').fill('0.3');
        await page.locator('#chime-volume').dispatchEvent('input');
        await page.locator('#ambient-volume').fill('0.7');
        await page.locator('#ambient-volume').dispatchEvent('input');
        await page.uncheck('#alert-session-start');
        await page.uncheck('#alert-break-start');

        const chooserPromise = page.waitForEvent('filechooser');
        await page.click('#upload-ambient-btn');
        const chooser = await chooserPromise;
        await chooser.setFiles(wavPath);

        await expect(page.locator('#custom-ambient-container')).toBeVisible();
        await expect(page.locator('#ambient-noise-selector')).toHaveValue('custom-ambient');

        const storedAmbient = await page.evaluate(() => window.electronAPI.store.get('customAmbientData'));
        expect(storedAmbient).toMatch(/^file:\/\//);

        await app.close();
        app = await launch();
        page = await app.firstWindow();

        await page.click('#menu-toggle');
        await page.click('[data-modal="modal-customization"]');
        await page.click('#settings-tab-sounds');

        await expect(page.locator('#sound-pack-selector')).toHaveValue('nature');
        await expect(page.locator('#notification-sound-selector')).toHaveValue('nature-notif-2');
        await expect(page.locator('#ambient-noise-selector')).toHaveValue('custom-ambient');
        await expect(page.locator('#chime-volume')).toHaveValue('0.3');
        await expect(page.locator('#ambient-volume')).toHaveValue('0.7');
        await expect(page.locator('#alert-session-start')).not.toBeChecked();
        await expect(page.locator('#alert-break-start')).not.toBeChecked();
        await expect(page.locator('#alert-session-complete')).toBeChecked();
        await expect(page.locator('#custom-ambient-container')).toBeVisible();

        // Deleting custom ambient removes disk file and resets selection
        await page.click('#delete-custom-ambient-btn');
        await expect(page.locator('#custom-ambient-container')).toBeHidden();
        await expect(page.locator('#ambient-noise-selector')).toHaveValue('none');

        // Switching back to classic updates notification options
        await page.selectOption('#sound-pack-selector', 'classic');
        const notifSelector = page.locator('#notification-sound-selector');
        await expect(notifSelector.locator('option[value="classic-notif-1"]')).toHaveText('Classic Notification 1');

        // Custom chime upload and deletion
        const chimePath = path.resolve(__dirname, '../../assets/sounds/nature-notif-1.mp3');
        const chimeChooserPromise = page.waitForEvent('filechooser');
        await page.click('#upload-chime-btn');
        const chimeChooser = await chimeChooserPromise;
        await chimeChooser.setFiles(chimePath);

        const customNotifs = page.locator('#custom-notifs-container');
        await expect(customNotifs).toContainText('Custom Notification 1');
        await expect(notifSelector).toHaveValue('custom-notif-0');

        await page.click('#custom-notifs-container button');
        await expect(customNotifs).not.toContainText('Custom Notification 1');
    } finally {
        await app.close();
    }
});

test('workflow finishes finite cycles on infinite Pomo presets and displays unescaped preset names', async ({}, info) => {
    const profile = info.outputPath('workflow-profile');
    const app = await electron.launch({
        args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + profile]
    });
    try {
        const page = await app.firstWindow();
        await page.click('#skip-tour');

        // Configure a 1-second infinite Pomo preset
        await page.click('.home-btn[data-mode="pomo-style"]');
        await page.locator('#pomo-sequence-list .remove-btn').nth(1).click();
        const durInput = page.locator('#pomo-sequence-list input[type="number"]');
        await durInput.fill('1');
        await durInput.dispatchEvent('change');
        const unitSelect = page.locator('#pomo-sequence-list select');
        await unitSelect.selectOption('secs');
        await unitSelect.dispatchEvent('change');
        await page.click('label.toggle-switch:has(#pomo-infinite) .slider');
        await expect(page.locator('#pomo-infinite')).toBeChecked();

        await page.click('#save-pomo-preset-btn');
        await page.fill('#preset-name-input', 'Infinite 1s');
        await page.click('#confirm-save-preset-btn');

        // Switch user builder back to deep-work so we can verify restoration after workflow
        await page.selectOption('#pomo-presets', 'deep-work');

        // Navigate to Workflows via keyboard on #header-title
        await page.locator('#header-title').focus();
        await page.keyboard.press('Enter');
        await page.click('.home-btn[data-mode="workflows"]');

        // Add Pomo block via keyboard Enter on palette item
        const pomoPalette = page.locator('.workflow-palette-item[data-type="pomo"]');
        await pomoPalette.focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('#workflow-stack .workflow-block')).toHaveCount(1);

        await page.selectOption('#workflow-stack .block-preset-input', 'custom-preset-Infinite 1s');

        // Save workflow preset with '&' to verify no HTML entity double-escaping
        await page.click('#save-workflow-preset-btn');
        await page.fill('#workflow-preset-name-input', 'Work & Break');
        await page.click('#confirm-save-workflow-preset-btn');
        await expect(page.locator('#workflow-current-preset')).toHaveText('Work & Break');

        // Run workflow and verify it terminates cleanly instead of looping forever
        await page.click('#start-workflow-btn');
        await expect(page.locator('#custom-alert-modal')).toHaveClass(/active/, { timeout: 10000 });
        await expect(page.locator('#custom-alert-message')).toHaveText('Workflow complete.');
        await page.click('#custom-alert-ok');
        await expect(page.locator('#start-workflow-btn')).toHaveText('▶ Start Workflow');

        // User's pre-workflow Pomo preset ('deep-work') was restored
        await page.click('#header-title');
        await page.click('.home-btn[data-mode="pomo-style"]');
        await expect(page.locator('#pomo-presets')).toHaveValue('deep-work');
    } finally {
        await app.close();
    }
});

test('modal focus management, Credits/Advanced cleanup, local CSP, and cyber-blue WCAG contrast', async ({}, info) => {
    const app = await electron.launch({
        args: ['src/main/main.js', '--no-single-instance', '--test-profile=' + info.outputPath('profile')]
    });
    try {
        const page = await app.firstWindow();
        await page.click('#skip-tour');

        // Local CSP has no external Google Fonts allowances
        const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
        expect(csp).not.toContain('fonts.googleapis.com');
        expect(csp).not.toContain('fonts.gstatic.com');

        // Dead github-browser-toggle is removed
        await expect(page.locator('#github-browser-toggle')).toHaveCount(0);

        // #focus-today opens Fokus Stats, sets background inert, and returns focus on Escape
        await page.click('#focus-today');
        await expect(page.locator('#modal-focus-stats')).toHaveClass(/active/);
        expect(await page.evaluate(() => document.querySelector('.container').inert)).toBe(true);
        await page.keyboard.press('Escape');
        await expect(page.locator('#modal-focus-stats')).not.toHaveClass(/active/);
        expect(await page.evaluate(() => document.querySelector('.container').inert)).toBe(false);
        await expect(page.locator('#focus-today')).toBeFocused();

        // Semantic <button id="select-another-mode-btn"> opens modal and restores focus on backdrop click
        await page.click('.home-btn[data-mode="flow-state"]');
        const anotherBtn = page.locator('button#select-another-mode-btn');
        await expect(anotherBtn).toBeVisible();
        await anotherBtn.click();
        await expect(page.locator('#choose-extra-mode')).toHaveClass(/active/);
        await page.locator('#choose-extra-mode').click({ position: { x: 10, y: 10 } });
        await expect(page.locator('#choose-extra-mode')).not.toHaveClass(/active/);
        await expect(anotherBtn).toBeFocused();

        // About modal shows version, repo link, and keyboard-accessible mode guides
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.click('#menu-toggle');
        await page.click('[data-modal="modal-about"]');
        await expect(page.locator('#about-version')).toContainText(require('../../package.json').version);
        await expect(page.locator('#modal-about a')).toHaveAttribute('href', 'https://github.com/wallbuilder/superfokus');
        const guides = page.locator('#modal-about details:has(ol)');
        await expect(guides).toHaveCount(6);
        for (const guide of await guides.all()) {
            await guide.locator('summary').press('Enter');
            await expect(guide.locator('ol')).toBeVisible();
        }
        await page.click('#modal-about .modal-close');

        // Credits opens separately and has no NoTesterYet placeholder
        await page.click('#menu-toggle');
        await page.click('#credits-btn');
        await expect(page.locator('#modal-credits')).toContainText('cat2d430');
        await expect(page.locator('#modal-credits')).not.toContainText('NoTesterYet');
        await expect(page.locator('#modal-about')).toBeHidden();
        await page.click('#modal-credits .modal-close');

        // Cyber-blue uses WCAG AA #699aff -> rgb(105, 154, 255)
        await page.click('#menu-toggle');
        await page.click('[data-modal="modal-customization"]');
        await page.click('#theme-radio-cyber-blue');
        await expect(page.locator('body')).toHaveClass(/cyber-blue-mode/);
        const color = await page.locator('#customization-title').evaluate(el => getComputedStyle(el).color);
        expect(color).toBe('rgb(105, 154, 255)');
    } finally {
        await app.close();
    }
});
