import { ipcRenderer } from '../utils/ipc.js';

export function initDeleteAllData() {
    const openBtn = document.getElementById('delete-all-data-btn');
    const dialog = document.getElementById('delete-data-confirm');
    const input = document.getElementById('delete-data-input');
    const confirmBtn = document.getElementById('delete-data-confirm-btn');
    const cancelBtn = document.getElementById('delete-data-cancel');
    const status = document.getElementById('delete-data-status');
    const form = dialog?.querySelector('form');

    if (!openBtn || !dialog || !input || !confirmBtn || !form) return;

    const resetDialog = () => {
        input.value = '';
        input.disabled = false;
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Delete everything';
        if (cancelBtn) cancelBtn.disabled = false;
        if (status) status.textContent = '';
    };

    openBtn.addEventListener('click', () => {
        resetDialog();
        dialog.showModal();
        input.focus();
    });

    input.addEventListener('input', () => {
        confirmBtn.disabled = input.value.trim() !== 'DELETE';
    });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (event.submitter?.value !== 'delete') {
            dialog.close();
            return;
        }
        if (input.value.trim() !== 'DELETE') return;

        input.disabled = true;
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Deleting…';
        if (cancelBtn) cancelBtn.disabled = true;
        if (status) status.textContent = 'Clearing all saved data…';

        try {
            const result = await ipcRenderer.invoke('delete-all-data');
            if (!result?.ok) {
                throw new Error(result?.error || 'Could not delete data.');
            }
            if (status) status.textContent = 'Data deleted. Reloading…';
        } catch (err) {
            input.disabled = false;
            confirmBtn.disabled = input.value.trim() !== 'DELETE';
            confirmBtn.textContent = 'Delete everything';
            if (cancelBtn) cancelBtn.disabled = false;
            if (status) status.textContent = err.message || 'Could not delete data.';
        }
    });
}
