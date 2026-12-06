/**
 * DOM Element Initialization Logic
 * Extracted from renderer.js to reduce file size.
 */

export function initializeDomElements(setupWorkflowEventListeners, setupWorkflowPresetsEventListeners) {
  try {
    // Workflow elements
    window.workflowStack = document.getElementById('workflow-stack');
    window.workflowStackPlaceholder = document.getElementById('workflow-stack-placeholder');
    window.workflowTotalDurationEl = document.getElementById('workflow-total-duration');
    
    // Other elements that might be accessed early
    window.workflowPaletteItems = document.querySelectorAll('.workflow-palette-item');
    
    // Dynamically inject the Break block into the palette if it hasn't been added to the HTML
    if (window.workflowPaletteItems && window.workflowPaletteItems.length > 0) {
        const paletteContainer = window.workflowPaletteItems[0].parentNode;
        const hasBreak = Array.from(window.workflowPaletteItems).some(el => el.dataset.type === 'break');
        if (!hasBreak && paletteContainer) {
            const breakItem = document.createElement('div');
            breakItem.className = 'workflow-palette-item';
            breakItem.dataset.type = 'break';
            breakItem.draggable = true;
            breakItem.innerHTML = '<strong>Break ⛾</strong><br><small>Drag to add</small>';
            paletteContainer.appendChild(breakItem);
            window.workflowPaletteItems = document.querySelectorAll('.workflow-palette-item');
        }
    }

    // Set up workflow event listeners
    if (typeof setupWorkflowEventListeners === 'function') {
        setupWorkflowEventListeners();
    }

    // Set up workflow presets event listeners
    if (typeof setupWorkflowPresetsEventListeners === 'function') {
        setupWorkflowPresetsEventListeners();
    }
  } catch (error) {
    console.error('[Startup] Error initializing DOM elements:', error);
  }
}

export function initializeButtonListeners(initializeRepeatingButtonListeners) {
  try {
    if (typeof initializeRepeatingButtonListeners === 'function') {
        initializeRepeatingButtonListeners();
    }
  } catch (error) {
    console.error('[Startup] Error initializing button listeners:', error);
  }
}

export function initializeCustomSoundpackListeners(savePack, deletePack) {
    const nameInput = document.getElementById('custom-pack-name');
    const editor = document.getElementById('pack-editor');
    const manager = document.getElementById('custom-packs-selector');
    const deleteButton = document.getElementById('delete-custom-pack-btn');
    const saveButton = document.getElementById('save-custom-pack-btn');
    const feedback = document.getElementById('pack-feedback');

    function setupDraft(kind) {
        const input = document.getElementById('custom-' + kind + '-upload');
        const list = document.getElementById('custom-' + kind + '-preview');
        const files = new Map();
        document.getElementById('custom-' + kind + '-upload-btn').addEventListener('click', () => input.click());
        input.addEventListener('change', () => {
            for (const file of input.files) {
                const player = new Audio(URL.createObjectURL(file));
                files.set(player, file);
                const row = document.createElement('div');
                const preview = document.createElement('button');
                preview.textContent = 'Play';
                preview.setAttribute('aria-label', 'Preview ' + file.name);
                preview.onclick = () => {
                    player.currentTime = 0;
                    player.play().catch(() => { feedback.textContent = 'Could not play ' + file.name; });
                };
                const remove = document.createElement('button');
                remove.textContent = 'Remove';
                remove.setAttribute('aria-label', 'Remove ' + file.name);
                remove.onclick = () => {
                    player.pause();
                    URL.revokeObjectURL(player.src);
                    files.delete(player);
                    row.remove();
                };
                row.append(file.name + ' ', preview, ' ', remove);
                list.append(row);
            }
            input.value = '';
        });
        return {
            files: () => [...files.values()],
            clear() {
                for (const player of files.keys()) {
                    player.pause();
                    URL.revokeObjectURL(player.src);
                }
                files.clear();
                list.replaceChildren();
            }
        };
    }

    const notifications = setupDraft('notif');
    const backgrounds = setupDraft('ambient');
    saveButton.addEventListener('click', async () => {
        const name = nameInput.value.trim();
        editor.disabled = true;
        manager.disabled = true;
        deleteButton.disabled = true;
        try {
            await savePack(name, notifications.files(), backgrounds.files());
            notifications.clear();
            backgrounds.clear();
            nameInput.value = '';
            feedback.textContent = 'Saved and selected ' + name + '.';
        } catch (error) {
            feedback.textContent = error.message;
        } finally {
            editor.disabled = false;
            manager.disabled = manager.options.length <= 1;
            deleteButton.disabled = !manager.value;
        }
    });
    manager.addEventListener('change', () => { deleteButton.disabled = !manager.value; });
    deleteButton.addEventListener('click', async () => {
        const name = manager.value;
        if (!name || !confirm(`Delete sound pack "${name}"?`)) return;
        editor.disabled = true;
        manager.disabled = true;
        deleteButton.disabled = true;
        try {
            await deletePack(name);
            feedback.textContent = 'Deleted ' + name + '.';
        } catch (error) {
            feedback.textContent = error.message;
        } finally {
            editor.disabled = false;
            manager.disabled = manager.options.length <= 1;
            deleteButton.disabled = !manager.value;
        }
    });
}
