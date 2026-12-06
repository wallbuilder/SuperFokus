import { migrateStore } from './utils/storage.js';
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
    document.getElementById('home-subtitle').hidden = false;
    document.getElementById('select-another-mode-btn').hidden = true;
}

// Initial Setup
const modalCloses = document.querySelectorAll('.modal-close');
modalCloses.forEach(close => {
    close.addEventListener('click', () => {
        close.closest('.modal-overlay').classList.remove('active');
    });
});

window.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-overlay')) {
        e.target.classList.remove('active');
    }
});

export function switchMode(mode) {
  if (homeMenu) homeMenu.style.display = 'none';
  Object.values(configSections).forEach(section => {
    if (section) section.classList.remove('active');
  });
  if (configSections[mode]) {
    configSections[mode].classList.add('active');
    const btn = document.querySelector(`.home-btn[data-mode="${mode}"]`);
    if (btn) {
      dashboardTitle.textContent = btn.querySelector('.mode-name').textContent;
    }
  }

  document.getElementById('home-subtitle').hidden = true;
  document.getElementById('select-another-mode-btn').hidden = false;
}

document.getElementById('select-another-mode-btn').addEventListener('click', () => {
    document.getElementById('choose-extra-mode').classList.add('active');
});

document.querySelectorAll('.home-btn[data-mode]').forEach(btn => {
  btn.addEventListener('click', () => {
    const mode = btn.getAttribute('data-mode');
    switchMode(mode);
  });
});

document.querySelectorAll('.extra-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-switch-mode');
        const modal = document.getElementById('choose-extra-mode');
        if (modal) modal.classList.remove('active');
        const targetHomeBtn = document.querySelector(`.home-btn[data-mode="${mode}"]`);
        if (targetHomeBtn) targetHomeBtn.click();
    });
});

if (headerTitle) {
    headerTitle.addEventListener('click', () => returnToHome(true));
}

// Startup Logic
(async () => {
    try {
        console.log('[Startup] Starting migration...');
        await migrateStore();
        await import('./features/quick-look.js');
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
            import('./features/site-blocker.js')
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
          if (startupScreen) {
              document.getElementById('startup-loading-bar').style.width = '100%';
              document.getElementById('startup-loading-text').textContent = 'Starting SuperFokus...';
          }
          initializeDomElements(workflows.setupWorkflowEventListeners, workflows.setupWorkflowPresetsEventListeners);
          await Promise.all([
              theme.initTheme(), stats.initStats(), audio.initAudio(), workflows.initWorkflows(),
              pomo.initPomo(), repeating.initRepeating(), sprint.initSprint(), flow.initFlow(),
              integration.setupIntegrationUI(), siteBlocker.initSiteBlocker()
          ]);
          initializeButtonListeners(repeating.initializeRepeatingButtonListeners);
          initializeCustomSoundpackListeners(audio.saveCustomSoundPack, audio.deleteCustomSoundPack);
          await stats.updateStatsUI();
          stats.renderChart();
          const { initDashboard } = await import('./features/dashboard.js');
          await initDashboard();
          if (startupScreen) {
              startupScreen.style.opacity = '0';
              setTimeout(() => { startupScreen.style.display = 'none'; }, 400);
          }
        };

        if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', initApp);
        else initApp();
    } catch (criticalError) {
        console.error('[Startup] FATAL ERROR:', criticalError);
        const startupScreen = document.getElementById('startup-screen');
        if (startupScreen) startupScreen.style.display = 'none';
        alert('SuperFokus encountered a problem during startup: ' + criticalError.message);
    }
})();
