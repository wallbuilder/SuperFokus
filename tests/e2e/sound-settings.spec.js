const { _electron: electron } = require('@playwright/test');
const { test, expect } = require('@playwright/test');
const path = require('path');

test.describe('Sound Settings E2E Tests', () => {
  let electronApp = null;
  let window = null;

  test.beforeEach(async () => {
    // Launch the Electron app using Playwright
    electronApp = await electron.launch({ args: ['src/main/main.js', '--no-single-instance'] });
    window = await electronApp.firstWindow();
  });

  test.afterEach(async () => {
    // Ensure the Electron app is closed cleanly to prevent zombie processes
    if (electronApp) {
      try {
        await electronApp.close();
      } catch (err) {
        console.error('Error closing Electron app:', err);
      }
    }
  });

  test('Sound Settings and Custom Upload Flow', async () => {
    // 1. Open the customization modal: click #menu-toggle, then click [data-modal="modal-customization"]
    await window.click('#menu-toggle');
    await window.click('[data-modal="modal-customization"]');

    // 2. Go to the "Sounds" tab: click .tab-btn[data-tab="tab-sounds"]
    await window.click('.tab-btn[data-tab="tab-sounds"]');

    await window.getByText('Add your own sound', { exact: true }).click();

    // Robust clean up: delete any existing custom notifications that might have persisted from previous runs
    const deleteButtons = window.locator('#custom-notifs-container button');
    const count = await deleteButtons.count();
    for (let i = 0; i < count; i++) {
      await window.locator('#custom-notifs-container button').first().click();
      await window.waitForTimeout(200);
    }

    // 3. Verify switching sound packs updates configurations:
    // - Check #sound-pack-selector value (it should default to "classic" or similar)
    const soundPackSelector = window.locator('#sound-pack-selector');
    await expect(soundPackSelector).toBeVisible();
    await expect(soundPackSelector).toHaveValue('classic');

    // - Change the selected sound pack (e.g. select "nature")
    await window.selectOption('#sound-pack-selector', 'nature');

    // - Verify #notification-sound-selector options update (e.g. contain nature options)
    const notifSelector = window.locator('#notification-sound-selector');
    await expect(notifSelector).toBeVisible();
    const natureOption = notifSelector.locator('option[value="nature-notif-1"]');
    await expect(natureOption).toBeAttached();
    await expect(natureOption).toHaveText('Water splash');

    // - Switch back to "classic" sound pack
    await window.selectOption('#sound-pack-selector', 'classic');
    const classicOption = notifSelector.locator('option[value="classic-notif-1"]');
    await expect(classicOption).toBeAttached();
    await expect(classicOption).toHaveText('Rising chime');

    // 4. Test custom chime upload:
    // - Determine the path to a test audio file, such as assets/sounds/nature-notif-1.mp3 in the workspace
    const filePath = path.resolve(__dirname, '../../assets/sounds/nature-notif-1.mp3');

    // - Setup a file chooser listener in Playwright:
    const fileChooserPromise = window.waitForEvent('filechooser');

    // - Click the upload button #upload-chime-btn
    await window.click('#upload-chime-btn');

    // - Wait for the file chooser and set the file path to assets/sounds/nature-notif-1.mp3
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(filePath);

    // - Verify the newly uploaded chime is successfully added to the custom notifications list (e.g. check that #custom-notifs-container contains the uploaded filename)
    const customContainer = window.locator('#custom-notifs-container');
    await expect(customContainer).toContainText('nature-notif-1.mp3');

    // - Verify that the notification selector #notification-sound-selector option is set to custom-notif-0 (or the last custom notif index)
    await expect(notifSelector).toHaveValue('custom-notif-0');

    // 5. Clean up:
    // - Click the "Delete" button inside #custom-notifs-container next to the custom notification to remove it
    await window.click('#custom-notifs-container button');

    // - Verify it was removed
    await expect(customContainer).not.toContainText('nature-notif-1.mp3');

    // - Close the customization modal and close the Electron app cleanly
    await window.click('#modal-customization .modal-close');
    await electronApp.close();
    electronApp = null; // Set to null so afterEach does not try to close it again
  });
});

test('Custom packs play their uploaded tracks, preserve drafts and keep management separate', async () => {
  const app = await electron.launch({ args: ['src/main/main.js', '--no-single-instance'] });
  try {
    const page = await app.firstWindow();
    await openSounds(page);
    await page.locator('#sound-library summary').click();
    const pack = page.locator('#sound-pack-selector');
    const target = page.locator('#custom-packs-selector');
    const name = page.locator('#custom-pack-name');
    const save = page.locator('#save-custom-pack-btn');
    const remove = page.locator('#delete-custom-pack-btn');
    const chime = page.locator('#notification-sound-selector');
    const ambient = page.locator('#ambient-noise-selector');
    const feedback = page.locator('#pack-feedback');
    const chimeFile = 'nature-notif-2.mp3';
    const ambientFile = 'nature-bg-2.mp3';

    // Observe real media playback, including the detached looping background player.
    await page.evaluate(() => {
      window.playedSources = [];
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        this.addEventListener('playing', () => window.playedSources.push(this.currentSrc), { once: true });
        return play.call(this);
      };
    });
    await page.locator('#custom-notif-upload').setInputFiles(path.resolve('assets/sounds', chimeFile));
    await page.locator('#custom-ambient-upload').setInputFiles(path.resolve('assets/sounds', ambientFile));
    await name.fill('classic');
    await save.click();
    await expect(feedback).toContainText('already exists');
    await expect(name).toHaveValue('classic');
    await expect(page.locator('#custom-ambient-preview')).toContainText(ambientFile);
    await name.fill('Studio');
    await save.click();
    await expect(pack).toHaveValue('Studio');
    await expect(chime.locator('option:checked')).toHaveText(chimeFile);
    await page.click('#test-chime-btn');
    await ambient.selectOption({ label: ambientFile });
    const savedPacks = await page.evaluate(() => window.electronAPI.store.get('customSoundPacks'));
    const uploaded = savedPacks.Studio;
    const { pathToFileURL, fileURLToPath } = require('node:url');
    for (const track of [uploaded.notifs[0], uploaded.ambient[0]]) {
      const url = pathToFileURL(fileURLToPath(track.src)).href;
      await expect.poll(() => page.evaluate(() => window.playedSources)).toContain(url);
    }
    await pack.selectOption('nature');
    await target.selectOption('Studio');
    await expect(pack).toHaveValue('nature');
    await expect(target).toHaveValue('Studio');
    page.once('dialog', dialog => dialog.dismiss());
    await remove.click();
    await expect(target).toHaveValue('Studio');
    page.once('dialog', dialog => dialog.accept());
    await remove.click();
    await expect(pack).toHaveValue('nature');
    await expect(target).toBeDisabled();
    await expect(remove).toBeDisabled();
    await expect(pack.locator('option[value="Studio"]')).toHaveCount(0);

    await name.fill('Ambient only');
    await page.locator('#custom-ambient-upload').setInputFiles(path.resolve('assets/sounds', ambientFile));
    await save.click();
    await expect(pack).toHaveValue('Ambient only');
    await expect(page.locator('#test-chime-btn')).toBeDisabled();
    await ambient.selectOption({ label: ambientFile });
    await target.selectOption('Ambient only');
    page.once('dialog', dialog => dialog.accept());
    await remove.click();
    await expect(pack).toHaveValue('classic');
    await expect(ambient).toHaveValue('none');
  } finally { await app.close(); }
});

async function openSounds(page) {
  await page.click('#menu-toggle');
  await page.click('[data-modal="modal-customization"]');
  await page.click('.tab-btn[data-tab="tab-sounds"]');
  await expect(page.locator('#sound-pack-selector option[value="nature"]')).toHaveText('Nature (Zen)');
  await expect(page.locator('#notification-sound-selector option').first()).toBeAttached();
}

test('Playback preferences and custom pack selections survive an application restart', async () => {
  const launch = () => electron.launch({ args: ['src/main/main.js', '--no-single-instance'] });
  let app = await launch();
  try {
    let page = await app.firstWindow();
    await openSounds(page);
    await page.locator('#sound-library summary').click();
    await page.fill('#custom-pack-name', 'Reading');
    await page.locator('#custom-notif-upload').setInputFiles(['nature-notif-1', 'nature-notif-2'].map(name => path.resolve('assets/sounds', name + '.mp3')));
    await page.locator('#custom-ambient-upload').setInputFiles(path.resolve('assets/sounds/nature-bg-1.mp3'));
    await page.click('#save-custom-pack-btn');
    await expect(page.locator('#sound-pack-selector')).toHaveValue('Reading');
    await page.selectOption('#notification-sound-selector', { label: 'nature-notif-2.mp3' });
    await page.selectOption('#ambient-noise-selector', { label: 'nature-bg-1.mp3' });
    await page.locator('#chime-volume').fill('0');
    await page.locator('#ambient-volume').fill('0.3');
    for (const id of ['alert-session-start', 'alert-break-start', 'alert-session-complete']) await page.uncheck('#' + id);
    await app.close();
    app = await launch();
    page = await app.firstWindow();
    await openSounds(page);
    await expect(page.locator('#sound-library')).not.toHaveAttribute('open', '');
    await expect(page.locator('#sound-pack-selector')).toHaveValue('Reading');
    await expect(page.locator('#notification-sound-selector option:checked')).toHaveText('nature-notif-2.mp3');
    await expect(page.locator('#ambient-noise-selector option:checked')).toHaveText('nature-bg-1.mp3');
    await expect(page.locator('#chime-volume')).toHaveValue('0');
    await expect(page.locator('#ambient-volume')).toHaveValue('0.3');
    for (const id of ['alert-session-start', 'alert-break-start', 'alert-session-complete']) await expect(page.locator('#' + id)).not.toBeChecked();
    await page.locator('#sound-library summary').click();
    await page.selectOption('#custom-packs-selector', 'Reading');
    page.once('dialog', dialog => dialog.accept());
    await page.click('#delete-custom-pack-btn');
    await expect(page.locator('#sound-pack-selector')).toHaveValue('classic');
    await page.evaluate(() => window.electronAPI.store.delete('soundPreferences'));
  } finally { await app.close(); }
});

test('Failed imports keep the whole draft and discard partially copied files', async () => {
  const app = await electron.launch({ args: ['src/main/main.js', '--no-single-instance'] });
  try {
    const page = await app.firstWindow();
    await openSounds(page);
    await page.locator('#sound-library summary').click();
    await page.fill('#custom-pack-name', 'Retry');
    const fs = require('node:fs/promises');
    const sounds = path.join(await app.evaluate(({ app }) => app.getPath('userData')), 'sounds');
    const readFiles = () => fs.readdir(sounds).catch(error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const originalFiles = await readFiles();
    await page.locator('#custom-notif-upload').setInputFiles(path.resolve('assets/sounds/nature-notif-1.mp3'));
    await page.locator('#custom-ambient-upload').setInputFiles({ name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('invalid') });
    await page.click('#save-custom-pack-btn');
    await expect(page.locator('#pack-feedback')).toContainText('Could not import');
    await expect(page.locator('#custom-pack-name')).toHaveValue('Retry');
    await expect(page.locator('#custom-notif-preview')).toContainText('nature-notif-1.mp3');
    await expect(page.locator('#custom-ambient-preview')).toContainText('invalid.txt');
    await expect(page.locator('#sound-pack-selector option[value="Retry"]')).toHaveCount(0);
    expect(await readFiles()).toEqual(originalFiles);
    await page.getByRole('button', { name: 'Remove invalid.txt' }).click();
    await page.click('#save-custom-pack-btn');
    await expect(page.locator('#sound-pack-selector')).toHaveValue('Retry');
    await page.selectOption('#custom-packs-selector', 'Retry');
    page.once('dialog', dialog => dialog.accept());
    await page.click('#delete-custom-pack-btn');
    await expect(page.locator('#pack-feedback')).toContainText('Deleted Retry');
    expect(await readFiles()).toEqual(originalFiles);
  } finally { await app.close(); }
});

test('Previously saved packs and individual sound uploads still play', async () => {
  const app = await electron.launch({ args: ['src/main/main.js', '--no-single-instance'] });
  try {
    const page = await app.firstWindow();
    const mp3 = await require('node:fs/promises').readFile(path.resolve('assets/sounds/nature-notif-2.mp3'));
    // Older versions stored both file URLs and data URLs, with pack-prefixed track IDs.
    const data = 'data:audio/mpeg;base64,' + mp3.toString('base64');
    const src = require('node:url').pathToFileURL(path.resolve('assets/sounds/nature-notif-2.mp3')).href;
    await page.evaluate(async ({ data, src }) => {
      const settings = window.electronAPI.store;
      await settings.setConfirmed('customSoundPacks', {
        Vintage: { label: 'Vintage', notifs: [{ id: 'Vintage-notif-0', label: 'Notification 1', src }], ambient: [] }
      });
      await settings.setConfirmed('customNotifsData', [data]);
      await settings.setConfirmed('customAmbientData', data);
    }, { data, src });
    await page.reload();
    await openSounds(page);
    await page.selectOption('#sound-pack-selector', 'Vintage');
    const chime = page.locator('#chime-audio');
    await page.click('#test-chime-btn');
    await expect.poll(() => chime.evaluate(el => el.currentTime > 0 && !el.error && el.currentSrc.endsWith('nature-notif-2.mp3'))).toBe(true);
    await page.selectOption('#notification-sound-selector', 'custom-notif-0');
    await page.click('#test-chime-btn');
    await expect.poll(() => chime.evaluate(el => el.currentTime > 0 && !el.error && el.currentSrc.startsWith('data:audio/'))).toBe(true);
    await page.selectOption('#ambient-noise-selector', 'custom-ambient');
    await expect(page.locator('#ambient-noise-selector')).toHaveValue('custom-ambient');
    await page.evaluate(() => {
      for (const key of ['customSoundPacks','customNotifsData','customAmbientData','soundPreferences']) window.electronAPI.store.delete(key);
    });
  } finally { await app.close(); }
});
