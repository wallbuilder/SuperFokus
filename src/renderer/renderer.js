import { initGettingStarted } from './features/getting-started.js';
import { initDashboard } from './features/dashboard.js';
import { openModal, closeModal } from './ui/modals.js';
import { store, migrateStore } from './utils/storage.js';
import {
    DEFAULT_STARTUP_SPLASH_SECONDS,
    SPLASH_FADE_MS,
    normalizeStartupSplashSeconds,
    computeRemainingSplashMs,
    createSplashPaintTracker
} from './utils/startup-splash.mjs';
import { initializeDomElements, initializeButtonListeners, initializeCustomSoundpackListeners } from './dom-init.js';

// Modular Refactor of renderer.js
// --- Mode Switching Definitions ---
const homeMenu = document.getElementById('dashboard-layout');
const dashboardTitle = document.getElementById('dashboard-title');
const headerTitle = document.getElementById('header-title');

const configSections = {
  'repeating-reminders': document.getElementById('config-repeating-reminders'),
  'pomo-style': document.getElementById('config-pomo-style'),
  'micro-sprint': document.getElementById('config-micro-sprint'),
  'flow-state': document.getElementById('config-flow-state'),
  'health-mode': document.getElementById('config-health-mode'),
  'workflows': document.getElementById('config-workflows')
};

export function returnToHome(isManualUserAction = false) {
    Object.values(configSections).forEach(section => {
      if (section) section.classList.remove('active');
    });
    if (homeMenu) homeMenu.style.display = 'grid';
    if (dashboardTitle) dashboardTitle.innerText = 'Dashboard';
    const dashboardSubtitle = document.getElementById('dashboard-subtitle');
    if (dashboardSubtitle) {
        dashboardSubtitle.innerHTML = '<span style="color: var(--timer-subtext);">Select a Fokus Mode to get started</span>';
    }
}

export function switchMode(mode) {
  if (homeMenu) homeMenu.style.display = 'none';
  Object.values(configSections).forEach(section => {
    if (section) section.classList.remove('active');
  });
  if (configSections[mode]) {
    configSections[mode].classList.add('active');
    const btn = document.querySelector(`.home-btn[data-mode="${mode}"]`);
    if (btn) {
      const titleText = btn.dataset.title || btn.innerText.replace(/[\n\r]+|[\s]{2,}/g, ' ').trim();
      if (dashboardTitle) dashboardTitle.innerText = titleText.replace(/^[⟳✓☑⏱⚙❤️♡]\s*/, '');
    }
  }

  const dashboardSubtitle = document.getElementById('dashboard-subtitle');
  if (dashboardSubtitle) {
      dashboardSubtitle.innerHTML = '<button type="button" id="select-another-mode-btn" style="background: transparent; border: none; padding: 0; margin: 0; font: inherit; text-decoration: underline; cursor: pointer; color: var(--accent-color); box-shadow: none;">Select another Fokus Mode</button>';
      const selectAnotherBtn = document.getElementById('select-another-mode-btn');
      if (selectAnotherBtn) {
          selectAnotherBtn.addEventListener('click', () => {
              openModal('choose-extra-mode', selectAnotherBtn);
          });
      }
  }
}

document.querySelectorAll('.home-btn[data-mode]').forEach(btn => {
  btn.addEventListener('click', () => {
    const mode = btn.getAttribute('data-mode');
    switchMode(mode);
  });
});

document.querySelectorAll('.extra-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-switch-mode');
        closeModal('choose-extra-mode', { restoreFocus: false });
        const targetHomeBtn = document.querySelector(`.home-btn[data-mode="${mode}"]`);
        if (targetHomeBtn) targetHomeBtn.click();
    });
});

if (headerTitle) {
    headerTitle.addEventListener('click', () => returnToHome(true));
    headerTitle.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            returnToHome(true);
        }
    });
}

// Startup Logic
(async () => {
    const splashTracker = createSplashPaintTracker();
    try {
        console.log('[Startup] Starting migration...');
        await migrateStore();
        console.log('[Startup] Migration complete. Loading modules...');

        const [
            theme, stats, audio, workflows, pomo, repeating, sprint, flow, integration, siteBlocker
        ] = await Promise.all([
            import('./ui/theme.js'),
            import('./utils/stats.js'),
            import('./utils/audio.js'),
            import('./features/workflows.js'),
            import('./features/pomo-timer.js'),
            import('./features/repeating.js'),
            import('./features/micro-sprint.js'),
            import('./features/flow-state.js'),
            import('./ui/integration.js'),
            import('./features/site-blocker.js'),
            import('./features/health-mode.js')
        ]);


        const initApp = async () => {
          console.log('[Startup] Initializing App UI...');
          if (window.electronAPI && window.electronAPI.platform === 'darwin') {
              document.body.classList.add('platform-darwin');
              window.electronAPI.on('start-flow-state-from-dock', () => {
                  switchMode('flow-state');
                  if (!flow.flowState.isFlowRunning) flow.startFlowState();
              });
              window.electronAPI.on('pause-timer-from-dock', id => {
                  window.electronAPI.send('pause-timer', id);
              });
          }
          const startupScreen = document.getElementById('startup-screen');
          const loadingBar = document.getElementById('startup-loading-bar');
          const loadingText = document.getElementById('startup-loading-text');
          
          if (!startupScreen) {
            splashTracker.dispose();
            await runInitializationSteps(theme, stats, audio, workflows, pomo, repeating, sprint, flow, integration, siteBlocker);
            await initGettingStarted(returnToHome, switchMode);
            return;
          }
          
          const splashSelect = document.getElementById('startup-splash-seconds');
          const savedSeconds = await store.get('startupSplashSeconds', DEFAULT_STARTUP_SPLASH_SECONDS);
          const seconds = normalizeStartupSplashSeconds(savedSeconds);
          if (splashSelect) {
              splashSelect.value = String(seconds);
              splashSelect.addEventListener('change', () => store.set('startupSplashSeconds', Number(splashSelect.value)));
          }
          if (loadingBar) loadingBar.style.width = '100%';
          if (loadingText) loadingText.innerText = 'Starting SuperFokus...';

          await runInitializationSteps(theme, stats, audio, workflows, pomo, repeating, sprint, flow, integration, siteBlocker);
          await initGettingStarted(returnToHome, switchMode);
          if (seconds > 0) {
              const splashStart = await splashTracker.getSplashStart();
              const remaining = computeRemainingSplashMs(splashStart, seconds, performance.now());
              if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
              const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
              startupScreen.style.opacity = '0';
              if (!reduceMotion) await new Promise(resolve => setTimeout(resolve, SPLASH_FADE_MS));
          } else {
              splashTracker.dispose();
          }
          startupScreen.style.display = 'none';
        };

        const runInitializationSteps = async (theme, stats, audio, workflows, pomo, repeating, sprint, flow, integration, siteBlocker) => {
            initializeDomElements(workflows.setupWorkflowEventListeners, workflows.setupWorkflowPresetsEventListeners);
            await Promise.all([
                theme.initTheme(), stats.initStats(), audio.initAudio(), workflows.initWorkflows(),
                pomo.initPomo(), repeating.initRepeating(), sprint.initSprint(), flow.initFlow(),
                integration.setupIntegrationUI(), siteBlocker.initSiteBlocker()
            ]);
            await import('./features/quick-look.js');
            await initDashboard();
            const {initModeGuides} = await import('./features/mode-guides.js');
            await initModeGuides();
            const {initDeleteAllData} = await import('./features/delete-all-data.js');
            initDeleteAllData();
            initializeButtonListeners(repeating.initializeRepeatingButtonListeners);
            initializeCustomSoundpackListeners(
                audio.updateCustomNotifsUI, audio.updateCustomAmbientUI, audio.updateCustomPackUI, 
                audio.updateSoundSelectors, audio.loadFileAsDataURL, audio.saveCustomSoundPack, audio.deleteCustomSoundPack
            );
            const { ipcRenderer } = await import('./utils/ipc.js');
            if (ipcRenderer) {
                ipcRenderer.on('play-paused-reminder-sound', () => {
                    audio.playChime('complete');
                });
            }
            await stats.updateStatsUI();
            stats.renderChart();
        };

        if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', initApp);
        else initApp();
    } catch (criticalError) {
        splashTracker.dispose();
        console.error('[Startup] FATAL ERROR:', criticalError);
        const startupScreen = document.getElementById('startup-screen');
        if (startupScreen) startupScreen.style.display = 'none';
        alert('SuperFokus encountered a problem during startup: ' + criticalError.message);
    }
})();
