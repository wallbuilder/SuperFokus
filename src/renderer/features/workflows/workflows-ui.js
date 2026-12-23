import { store } from '../../utils/storage.js';
import { escapeHtml } from '../../utils/ui-helpers.js';
import { MODE_NAMES } from '../../utils/modes.js';
import { 
    workflowState,
    workflowBlocks, 
    workflowPresets, 
    workflowPresetsSelect, 
    getAvailablePresetsForType, 
    getPresetDetails, 
    calculateBlockDuration 
} from './workflows-state.js';

/**
 * Renders the entire workflow stack by creating and appending block elements.
 */
export async function renderWorkflowStack() {
    document.dispatchEvent(new Event('workflow-stack-changed'));
    try {
        if (!window.workflowStack) {
            console.error('[Startup] workflowStack element not found!');
            return;
        }
        
        const existingBlocks = window.workflowStack.querySelectorAll('.workflow-block');
        existingBlocks.forEach(b => b.remove());

        if (workflowBlocks.length === 0) {
            if (window.workflowStackPlaceholder) window.workflowStackPlaceholder.style.display = 'block';
            if (window.workflowTotalDurationEl) window.workflowTotalDurationEl.innerText = '0m';
            return;
        }

        if (window.workflowStackPlaceholder) window.workflowStackPlaceholder.style.display = 'none';

        const fragment = document.createDocumentFragment();

        // Fetch all necessary data in parallel
        const blockData = await Promise.all(workflowBlocks.map(async (block, index) => {
            const [dur, availablePresets, presetDetails] = await Promise.all([
                calculateBlockDuration(block),
                getAvailablePresetsForType(block.type),
                getPresetDetails(block.type, block.presetKey)
            ]);
            return { block, index, dur, availablePresets, presetDetails };
        }));

        for (const { block, index, dur, availablePresets, presetDetails } of blockData) {
            const blockEl = createWorkflowBlockElement(block, index, dur, availablePresets, presetDetails);
            fragment.appendChild(blockEl);
        }

        window.workflowStack.appendChild(fragment);
        await updateTotalDuration();
    } catch (error) {
        console.error('[Startup] Error rendering workflow stack:', error);
    }
}

/**
 * Creates a single workflow block DOM element.
 */
function createWorkflowBlockElement(block, index, dur, availablePresets, presetDetails) {
    const blockEl = document.createElement('div');
    blockEl.className = 'workflow-block';
    blockEl.draggable = true;
    
    // Setup Drag and Drop
    blockEl.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', `reorder:${index}`);
        e.dataTransfer.effectAllowed = 'move';
        window._draggedWorkflowItem = { type: null, index: index };
        setTimeout(() => blockEl.style.opacity = '0.5', 0);
    });
    blockEl.addEventListener('dragend', () => {
        blockEl.style.opacity = '1';
        window._draggedWorkflowItem = { type: null, index: null };
        const ph = document.getElementById('workflow-drop-placeholder');
        if (ph) ph.remove();
    });

    const config = getBlockTypeConfig(block.type);
    const presetDetailsHtml = getPresetDetailsHtml(block, presetDetails);
    const blockContentHtml = getBlockContentHtml(block, index, availablePresets, presetDetailsHtml);
    const cyclesHtml = getCyclesHtml(block, index, dur);

    blockEl.style.cssText = `
        background: var(--container-bg);
        border-radius: 12px;
        border: 2px solid ${config.color}40;
        box-shadow: 0 4px 12px rgba(0,0,0,0.08);
        transition: all 0.2s ease;
        overflow: hidden;
    `;

    blockEl.innerHTML = `
        <!-- Colored Header -->
        <div style="background: linear-gradient(135deg, ${config.color} 0%, ${config.color}dd 100%); padding: 12px 15px; color: white; display: flex; align-items: center; gap: 10px;">
            <div style="font-size: 1.2rem; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; background: rgba(255,255,255,0.2); border-radius: 6px;">${config.icon}</div>
            <div style="flex: 1; font-weight: 600; font-size: 0.95rem;">${config.label}</div>
            <button class="remove-block-btn" data-index="${index}" style="margin: 0; width: auto; padding: 4px 8px; background: rgba(255,255,255,0.2); color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: 500; font-size: 0.8rem; transition: all 0.2s;">×</button>
        </div>

        <!-- Block Content -->
        <div style="padding: 15px;">
            <div style="display: flex; flex-direction: column; gap: 12px;">
                ${blockContentHtml}
                ${cyclesHtml}
            </div>
        </div>
    `;

    return blockEl;
}

/**
 * Returns configuration for a specific block type.
 */
function getBlockTypeConfig(type) {
    const configs = {
        'pomo': { icon: '✓', color: '#6a11cb', label: MODE_NAMES.pomo },
        'sprint': { icon: '☑', color: '#3498db', label: MODE_NAMES.sprint },
        'repeating': { icon: '⟳', color: '#27ae60', label: MODE_NAMES.repeating },
        'break': { icon: '⛾', color: '#f1c40f', label: 'Break Block' }
    };
    return configs[type] || { icon: '', color: '#6a11cb', label: 'Block' };
}

/**
 * Generates HTML for the preset details sub-section.
 */
function getPresetDetailsHtml(block, presetDetails) {
    if (block.type === 'pomo' && presetDetails.sequence) {
        let html = '<div style="font-size: 0.85rem; color: var(--text-color); margin-top: 8px; padding: 8px; background: var(--timer-bg); border-radius: 6px; border: 1px solid var(--border-color);">';
        presetDetails.sequence.forEach(phase => {
            const phaseType = phase.type === 'work' ? 'Work' : 'Break';
            const phaseColor = phase.type === 'work' ? '#27ae60' : '#f39c12';
            const durVal = Math.max(1, Number(phase.duration) || 1);
            const phaseDuration = phase.unit === 'secs' ? `${durVal}s` : `${durVal}m`;
            html += `<div style="display: flex; justify-content: space-between; margin-bottom: 4px;"><span style="color: ${phaseColor};">${phaseType}:</span><span>${phaseDuration}</span></div>`;
        });
        return html + '</div>';
    } else if (block.type === 'sprint') {
        const sprintDur = Number(presetDetails.duration) || 0;
        return `<div style="font-size: 0.85rem; color: var(--text-color); margin-top: 8px; padding: 8px; background: var(--timer-bg); border-radius: 6px; border: 1px solid var(--border-color);"><div style="display: flex; justify-content: space-between;"><span>Duration:</span><span>${sprintDur}m</span></div></div>`;
    } else if (block.type === 'repeating') {
        const interval = presetDetails.interval || { mins: 0, secs: 0 };
        const mins = Number(interval.mins) || 0;
        const secs = Number(interval.secs) || 0;
        const rounds = Number(presetDetails.rounds) || 0;
        return `<div style="font-size: 0.85rem; color: var(--text-color); margin-top: 8px; padding: 8px; background: var(--timer-bg); border-radius: 6px; border: 1px solid var(--border-color);"><div style="display: flex; justify-content: space-between; margin-bottom: 4px;"><span>Interval:</span><span>${mins}m ${secs}s</span></div><div style="display: flex; justify-content: space-between;"><span>Rounds:</span><span>${rounds}</span></div></div>`;
    }
    return '';
}

/**
 * Generates HTML for the main content area of a block.
 */
function getBlockContentHtml(block, index, availablePresets, presetDetailsHtml) {
    if (block.type === 'break') {
        const breakDur = Math.max(1, Number(block.duration) || 5);
        return `
            <div style="display: flex; flex-direction: column; gap: 12px;">
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                    <div style="display: flex; flex-direction: column; gap: 6px;">
                        <label style="font-size: 0.75rem; color: var(--timer-subtext); text-transform: uppercase; font-weight: 500;">Duration (min)</label>
                        <input type="number" class="block-break-duration" data-index="${index}" value="${breakDur}" min="1" style="padding: 8px; text-align: center; border: 1px solid var(--input-border); border-radius: 6px; background: var(--input-bg); font-weight: 600; color: var(--heading-color);">
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 6px; justify-content: center; align-items: center; background: var(--timer-bg); border-radius: 6px; border: 1px solid var(--border-color);">
                        <label style="font-size: 0.75rem; color: var(--timer-subtext); text-transform: uppercase; font-weight: 500; cursor: pointer; display: flex; align-items: center; gap: 8px;">
                            <input type="checkbox" class="block-break-screen" data-index="${index}" ${block.blocksScreen ? 'checked' : ''} style="width: 16px; height: 16px; cursor: pointer;">
                            Block screen
                        </label>
                    </div>
                </div>
            </div>
        `;
    }

    let presetSelectHtml = `<select class="block-preset-input" data-index="${index}" style="flex: 1; padding: 6px; border: 1px solid var(--input-border); border-radius: 4px; background: var(--input-bg); color: var(--text-color); font-size: 0.9rem;">`;
    availablePresets.forEach(preset => {
        const selected = preset.key === block.presetKey ? 'selected' : '';
        presetSelectHtml += `<option value="${escapeHtml(preset.key)}" ${selected}>${escapeHtml(preset.label)}</option>`;
    });
    presetSelectHtml += '</select>';

    return `
        <div style="display: flex; flex-direction: column; gap: 4px;">
            <label style="font-size: 0.75rem; color: var(--timer-subtext); text-transform: uppercase; font-weight: 500;">Preset</label>
            ${presetSelectHtml}
        </div>
        ${presetDetailsHtml}
    `;
}

/**
 * Generates HTML for the cycles and duration section.
 */
function getCyclesHtml(block, index, dur) {
    const labelStyle = 'font-size: 0.75rem; color: var(--timer-subtext); text-transform: uppercase; font-weight: 500;';
    const displayStyle = 'padding: 8px; text-align: center; font-weight: 600; color: var(--accent-color); background: var(--timer-bg); border-radius: 6px; border: 1px solid var(--border-color);';
    const inputStyle = 'padding: 8px; text-align: center; border: 1px solid var(--input-border); border-radius: 6px; background: var(--input-bg); font-weight: 600; color: var(--heading-color);';
    const safeCycles = Math.max(1, Number(block.cycles) || 1);
    const safeDur = Number(dur) || 0;

    if (block.type !== 'break') {
        return `
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 4px;">
                <div style="display: flex; flex-direction: column; gap: 6px;">
                    <label style="${labelStyle}">Cycles</label>
                    <input type="number" class="block-cycles-input" value="${safeCycles}" min="1" data-index="${index}" style="${inputStyle}">
                </div>
                <div style="display: flex; flex-direction: column; gap: 6px;">
                    <label style="${labelStyle}">Total duration</label>
                    <div class="block-duration-display" style="${displayStyle}">${safeDur}m</div>
                </div>
            </div>
        `;
    }
    
    return `
        <div style="display: flex; flex-direction: column; gap: 6px; margin-top: 4px;">
            <label style="${labelStyle}">Total duration</label>
            <div class="block-duration-display" style="${displayStyle}">${safeDur}m</div>
        </div>
    `;
}

export async function updateTotalDuration() {
    let totalDuration = 0;
    for (const block of workflowBlocks) {
        totalDuration += await calculateBlockDuration(block);
    }
    
    const seconds = Math.round(totalDuration * 60);
    const durationText = [Math.floor(seconds/3600)+'h', Math.floor(seconds/60)%60+'m', seconds%60+'s']
        .filter(part => !part.startsWith('0')).join(' ') || '0m';
    if (window.workflowTotalDurationEl) window.workflowTotalDurationEl.innerText = durationText;
}

export async function updateBlockDurationDisplay(index) {
    const block = workflowBlocks[index];
    if (!block) return;
    const dur = await calculateBlockDuration(block);
    const blockEls = window.workflowStack.querySelectorAll('.workflow-block');
    if (blockEls[index]) {
        const durationEl = blockEls[index].querySelector('.block-duration-display');
        if (durationEl) durationEl.innerText = `${dur}m`;
    }
}

export function setupWorkflowEventListeners() {
    try {
        if (!window.workflowPaletteItems || !window.workflowStack) return;

        window._draggedWorkflowItem = { type: null, index: null };

        function getPlaceholder() {
            let ph = document.getElementById('workflow-drop-placeholder');
            if (!ph) {
                ph = document.createElement('div');
                ph.id = 'workflow-drop-placeholder';
                ph.style.border = '2px dashed var(--accent-color)';
                ph.style.borderRadius = '12px';
                ph.style.margin = '5px 0';
                ph.style.background = 'var(--timer-bg)';
                ph.style.pointerEvents = 'none';
                ph.style.opacity = '0.5';
                ph.style.minHeight = '60px';
                ph.style.padding = '12px';
            }
            return ph;
        }

        async function addPaletteBlock(type, targetIndex = workflowBlocks.length) {
            if (workflowState.isWorkflowRunning) return;
            if (!type || !['pomo', 'sprint', 'repeating', 'break'].includes(type)) return;
            let block;
            if (type === 'break') {
                block = {
                    id: 'block-' + Date.now(),
                    type: 'break',
                    name: 'Break Block',
                    cycles: 1,
                    duration: 5,
                    blocksScreen: false
                };
            } else {
                const availablePresets = await getAvailablePresetsForType(type);
                const defaultPresetKey = availablePresets.length > 0 ? availablePresets[0].key : 'custom';
                block = {
                    id: 'block-' + Date.now(),
                    type: type,
                    name: MODE_NAMES[type],
                    cycles: 1,
                    presetKey: defaultPresetKey
                };
            }
            workflowBlocks.splice(targetIndex, 0, block);
            await renderWorkflowStack();
        }

        window.workflowPaletteItems.forEach(item => {
            item.addEventListener('dragstart', (e) => {
                e.dataTransfer.setData('text/plain', item.dataset.type);
                item.style.opacity = '0.5';
                window._draggedWorkflowItem = { type: item.dataset.type, index: null };
            });
            item.addEventListener('dragend', () => {
                item.style.opacity = '1';
                window._draggedWorkflowItem = { type: null, index: null };
                const ph = document.getElementById('workflow-drop-placeholder');
                if (ph) ph.remove();
            });
            item.addEventListener('keydown', async (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    await addPaletteBlock(item.dataset.type);
                }
            });
        });

        window.workflowStack.addEventListener('dragenter', (e) => {
            if (!workflowState.isWorkflowRunning) e.preventDefault();
        });

        window.workflowStack.addEventListener('dragover', (e) => {
            if (workflowState.isWorkflowRunning) return;
            e.preventDefault(); // allow drop
            window.workflowStack.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';

            const ph = getPlaceholder();
            const isReorder = window._draggedWorkflowItem.index !== null;
            if (e.dataTransfer) e.dataTransfer.dropEffect = isReorder ? 'move' : 'copy';
            if (window._draggedWorkflowItem.type) {
                const labels = {
                    'pomo': MODE_NAMES.pomo,
                    'sprint': MODE_NAMES.sprint,
                    'repeating': MODE_NAMES.repeating,
                    'break': 'Break Block'
                };
                ph.style.border = '2px dashed var(--accent-color)';
                ph.style.background = 'var(--timer-bg)';
                ph.style.opacity = '0.5';
                ph.style.minHeight = '60px';
                ph.style.height = '';
                ph.style.padding = '12px';
                ph.innerHTML = `<div style="font-weight: 600; color: var(--heading-color);">${labels[window._draggedWorkflowItem.type] || 'Block'}</div><small style="color: var(--timer-subtext);">Drop to add</small>`;
            } else if (isReorder) {
                // Use a slim drop-line indicator during reorder so lower blocks never jump out from under the cursor.
                ph.style.border = 'none';
                ph.style.background = 'var(--accent-color)';
                ph.style.opacity = '0.9';
                ph.style.minHeight = '0';
                ph.style.height = '6px';
                ph.style.padding = '0';
                ph.innerHTML = '';
            }

            const allBlocks = Array.from(window.workflowStack.children).filter(c => c !== ph && c.classList.contains('workflow-block') && c.style.display !== 'none');
            const draggedEl = isReorder ? allBlocks[window._draggedWorkflowItem.index] : null;
            const targets = draggedEl ? allBlocks.filter(c => c !== draggedEl) : allBlocks;

            let inserted = false;
            for (let i = 0; i < targets.length; i++) {
                const child = targets[i];
                const rect = child.getBoundingClientRect();
                const childMidY = rect.top + rect.height / 2;
                if (e.clientY < childMidY) {
                    window.workflowStack.insertBefore(ph, child);
                    inserted = true;
                    break;
                }
            }
            if (!inserted) {
                window.workflowStack.appendChild(ph);
            }
        });

        window.workflowStack.addEventListener('dragleave', (e) => {
            if (e.target === window.workflowStack) {
                window.workflowStack.style.backgroundColor = '';
            }
        });

        window.workflowStack.addEventListener('drop', async (e) => {
            e.preventDefault();
            window.workflowStack.style.backgroundColor = '';
            const ph = document.getElementById('workflow-drop-placeholder');
            // The stack is locked while a workflow runs.
            if (workflowState.isWorkflowRunning) {
                ph?.remove();
                window._draggedWorkflowItem = { type: null, index: null };
                return;
            }
            const rawData = e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
            const dragged = window._draggedWorkflowItem || { type: null, index: null };
            const data = rawData || (dragged.index !== null ? `reorder:${dragged.index}` : (dragged.type || ''));

            if (data.startsWith('reorder:')) {
                const fromIndex = parseInt(data.split(':')[1], 10);
                let targetIndex = workflowBlocks.length - 1;
                if (ph && ph.parentNode === window.workflowStack) {
                    const allBlocks = Array.from(window.workflowStack.children).filter(c => c.classList.contains('workflow-block'));
                    const draggedEl = allBlocks[fromIndex];
                    const ordered = Array.from(window.workflowStack.children).filter(c =>
                        (c.classList.contains('workflow-block') && c !== draggedEl) || c === ph
                    );
                    targetIndex = ordered.indexOf(ph);
                    if (targetIndex < 0) targetIndex = workflowBlocks.length - 1;
                    ph.remove();
                }
                if (!isNaN(fromIndex) && fromIndex >= 0 && fromIndex < workflowBlocks.length) {
                    const [movedBlock] = workflowBlocks.splice(fromIndex, 1);
                    workflowBlocks.splice(targetIndex, 0, movedBlock);
                    await renderWorkflowStack();
                }
                window._draggedWorkflowItem = { type: null, index: null };
                return;
            }

            // Calculate index where the placeholder is for new palette blocks
            let targetIndex = workflowBlocks.length;
            if (ph && ph.parentNode === window.workflowStack) {
                const children = Array.from(window.workflowStack.children).filter(c => c.classList.contains('workflow-block') || c.id === 'workflow-drop-placeholder');
                targetIndex = children.indexOf(ph);
                if (targetIndex < 0) targetIndex = workflowBlocks.length;
                ph.remove();
            }

            const type = data;
            if (type && ['pomo', 'sprint', 'repeating', 'break'].includes(type)) {
                await addPaletteBlock(type, targetIndex);
            }
            window._draggedWorkflowItem = { type: null, index: null };
        });

        // Event delegation for workflow stack interactions
        window.workflowStack.addEventListener('click', async (e) => {
            if (workflowState.isWorkflowRunning) return;
            if (e.target.classList.contains('remove-block-btn')) {
                const index = parseInt(e.target.dataset.index, 10);
                if (!isNaN(index)) {
                    workflowBlocks.splice(index, 1);
                    await renderWorkflowStack();
                }
            }
        });

        window.workflowStack.addEventListener('change', async (e) => {
            const index = parseInt(e.target.dataset.index, 10);
            if (isNaN(index) || workflowState.isWorkflowRunning) return;

            if (e.target.classList.contains('block-preset-input')) {
                workflowBlocks[index].presetKey = e.target.value;
                await renderWorkflowStack(); // Re-render needed for preset details update
            } else if (e.target.classList.contains('block-cycles-input')) {
                workflowBlocks[index].cycles = Math.max(1, parseInt(e.target.value, 10) || 1);
                updateBlockDurationDisplay(index);
                await updateTotalDuration();
            } else if (e.target.classList.contains('block-break-duration')) {
                workflowBlocks[index].duration = Math.max(1, parseInt(e.target.value, 10) || 1);
                updateBlockDurationDisplay(index);
                await updateTotalDuration();
            } else if (e.target.classList.contains('block-break-screen')) {
                workflowBlocks[index].blocksScreen = e.target.checked;
            }
        });

    } catch (error) {
        console.error('[Startup] Error setting up workflow event listeners:', error);
    }
}

export function updateWorkflowCurrentPresetDisplay() {
    const presetDisplay = document.getElementById('workflow-current-preset');
    if (!presetDisplay) return;
    
    const val = workflowPresetsSelect.value;
    if (val === 'custom') {
        presetDisplay.textContent = 'Custom';
    } else if (val.startsWith('custom-preset-')) {
        const key = val.replace('custom-preset-', '');
        presetDisplay.textContent = key;
    } else {
        presetDisplay.textContent = 'Custom';
    }
}
