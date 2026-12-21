const prefix = 'custom-preset-';
const normalize = name => name.trim().toLowerCase();

export function validPresetName(input, select, updating = false) {
    const name = normalize(input.value);
    const duplicate = Array.from(select.options).some(option => {
        if (updating && option.selected) return false;
        const label = option.value.startsWith(prefix) ? option.value.slice(prefix.length) : option.label;
        return normalize(label) === name;
    });
    if (name && name !== '__proto__' && !duplicate) return true;
    input.setCustomValidity(duplicate ? 'This preset name is already in use. Choose another name.' : 'Enter a valid preset name.');
    input.reportValidity();
    input.oninput = () => input.setCustomValidity('');
    return false;
}

// Keep Save New Preset available even when an existing preset is edited.
export function presetActions(select, save, input, confirm, onUpdate) {
    save.textContent = 'Save New Preset';
    const update = save.cloneNode(false);
    update.id = save.id.replace('save-', 'update-');
    update.textContent = 'Update';
    update.style.display = 'none';
    save.before(update);
    save.parentElement.style.flexWrap = 'wrap';
    select.style.minWidth = '9rem';
    update.onclick = () => {
        if (!select.value.startsWith(prefix)) return;
        const name = select.value.slice(prefix.length);
        input.value = name;
        if (validPresetName(input, select, true)) onUpdate(name);
        else save.click();
    };
    confirm.addEventListener('click', event => {
        if (!validPresetName(input, select)) event.stopImmediatePropagation();
    }, true);
    return changed => {
        update.style.display = changed && select.value.startsWith(prefix) ? 'inline-flex' : 'none';
        update.disabled = save.disabled;
    };
}
