import { ipcRenderer } from '../utils/ipc.js';
import { store } from '../utils/storage.js';
import { validPresetName } from '../utils/presets.js';

const el = id => document.getElementById(id);
const enabled = el('site-blocker-enabled');
const always = el('site-blocker-always-run');
const apply = el('save-blocker-btn');
const mode = () => document.querySelector('[name=site-mode]:checked').value;
const sets = { __proto__: null, 'Social media':['instagram.com','facebook.com','x.com'], Entertainment:['youtube.com','netflix.com'],
    Gaming:['twitch.tv','store.steampowered.com'], Shopping:['amazon.com','ebay.com'] };
let collections = {};
let confirmed, pending, dirty = false;
const editors = [];

function status(text, state) {
    el('blocker-status-display').textContent = text;
    el('blocker-status-display').dataset.state = state;
    el('site-card').dataset.state = state;
    el('site-card-state').textContent = state === 'pending' ? 'Applying changes…' :
        state === 'error' ? 'Couldn’t apply changes' : state === 'setup' ? 'Setup required' :
        state === 'dirty' ? 'Changes pending' : el('blocker-confirmed').textContent;
    el('quick-blocker-state').textContent = ['dirty','pending','setup','error'].includes(state)
        ? el('site-card-state').textContent : confirmed?.active ? 'On' : 'Off';
}

function normalize(input, page) {
    if (!input || input.length > 2048 || /\s/.test(input)) throw Error('Enter a valid website.');
    const url = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input);
    if (url.hostname.length > 253 || url.hostname.split('.').some(label => label.length > 63) ||
        url.hostname.split('.').at(-1).length < 2 && !/^\d+$/.test(url.hostname.split('.').at(-1)) ||
        !url.hostname.includes('.') || url.username || url.password || !/^https?:$/.test(url.protocol) ||
        !url.hostname.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label))) {
        throw Error('Check the address and remove any credentials.');
    }
    url.hash = '';
    return page ? url.href : url.hostname.replace(/^www\./,'');
}

function makeEditor(type) {
    const page = type === 'url';
    const root = el(type+'-editor');
    root.innerHTML = `<h3></h3>
      <div class="sb-row"><textarea rows="1" id="${type}-list" aria-label="Add ${page?'pages':'websites'}" placeholder="${page?'http://example.com/news':'example.com'}"></textarea>
      <button class="sb-add" aria-label="Add entry">+</button></div>
      <button class="sb-bulk">Add multiple ${page?'pages':'websites'}</button>
      <input type="search" placeholder="Search list" aria-label="Search ${type} list">
      <ul></ul>`;
    const input = el(type+'-list'), search = root.querySelector('input');
    let items = [], editing = -1;
    function render() {
        const list = root.querySelector('ul');
        list.replaceChildren();
        root.querySelector('h3').textContent = (mode()==='allow'?'Allowed ':'Blocked ')+(page?'pages':'websites')+' · '+items.length;
        items.forEach((item,index) => {
            if (!item.toLowerCase().includes(search.value.toLowerCase())) return;
            const row = document.createElement('li');
            row.className = 'sb-row';
            const label = document.createElement('span');
            label.textContent = item;
            row.append(label);
            for (const action of ['Edit','Remove']) {
                const button = document.createElement('button');
                button.textContent = action;
                button.onclick = () => {
                    if (action === 'Edit') {
                        if (input.value && !add()) return;
                        editing = index;
                        input.value = item;
                        input.focus();
                        input.select();
                    } else {
                        items.splice(index,1);
                        if (editing === index) { editing = -1; input.value = ''; }
                        if (editing > index) editing--;
                        changed();
                    }
                };
                row.append(button);
            }
            list.append(row);
        });
    }
    function add() {
        if (!input.value.trim()) return true;
        try {
            const next = items.filter((_,i)=>i!==editing);
            for (const line of input.value.trim().split(/[\n,]+/).filter(l=>l.trim())) {
                const value = normalize(line.trim(),page);
                if (next.includes(value)) throw Error('Already listed: ' + value);
                next.push(value);
            }
            if (next.length > 1000) throw Error('Use up to 1,000 entries.');
            items = next;
            editing = -1;
            input.value = search.value = '';
            changed();
            return true;
        } catch (error) {
            input.closest('details')?.setAttribute('open','');
            input.setCustomValidity(error.message);
            input.reportValidity();
            status(error.message,'setup');
            return false;
        }
    }
    input.oninput = () => { input.setCustomValidity(''); changed(); };
    input.onkeydown = e => {
        if (e.key==='Enter' && !e.shiftKey && input.rows===1) { e.preventDefault(); add(); }
    };
    root.querySelector('.sb-add').onclick = add;
    root.querySelector('.sb-bulk').onclick = () => {
        input.rows = input.rows===1 ? 4 : 1;
        input.placeholder = 'One address per line';
        input.focus();
    };
    search.oninput = render;
    const editor = {render,add,get items(){return items;},set(values) {
        items = [...new Set(values)]; editing = -1;
        input.value = search.value = '';
        input.setCustomValidity('');
        render();
    }};
    editors.push(editor);
    return editor;
}

const domains = makeEditor('domain'), pages = makeEditor('url');

// Sites other apps and the OS rely on; blocking them deserves a warning (siteblocker guidelines).
const ESSENTIAL_DOMAINS = ['google.com', 'gmail.com', 'microsoft.com', 'live.com', 'office.com',
    'windowsupdate.com', 'apple.com', 'icloud.com'];
export function essentialHosts(hosts) {
    return hosts.filter(host => ESSENTIAL_DOMAINS.some(domain => {
        const bare = String(host).toLowerCase().replace(/^\*\./, '').replace(/^www\./, '');
        return bare === domain || domain.endsWith('.' + bare);
    }));
}
function changed() {
    dirty = window.hasUnsavedChanges = true;
    status('Changes pending','dirty');
    refresh();
}
function refresh() {
    editors.forEach(editor=>editor.render());
    const n = domains.items.length, m = pages.items.length;
    const allow = mode()==='allow', proxy = allow || m>0;
    const count = n+' website'+(n===1?'':'s')+(m?' and '+m+' page rules':'');
    el('blocker-summary').textContent = !enabled.checked ? 'Blocking off. Keep '+count+'.' :
        !n && !m ? 'Add a website or page to start blocking.' :
        (allow?'Allow only '+count+'. Other websites will be blocked.':'Block '+count+'. Other sites stay available.') +
        (proxy?' Requires a browser using the local proxy. Page rules apply only to HTTP. For HTTPS, list the entire website.':'');
    el('setup-manual').hidden = !proxy;
    const listed = Boolean(n+m);
    el('setup-auto').textContent = (listed?'✓ List ready':'Add at least one entry')+
        (proxy?' · Local proxy needed':' · Your system may request administrator permission');
    el('setup-count').textContent = 'Setup requirements · '+(Number(listed)+Number(proxy && el('browser-confirmed').checked))+'/'+(proxy?2:1);
    el('setup-text').textContent = proxy ? 'Check that your browser uses the system proxy at 127.0.0.1:8080. Test a website after applying. HTTPS filtering works by website only.' :
        'Approve the system permission prompt to update the hosts file. If a blocked page still loads, restart the browser and review its DNS and cache settings.';
}

function load(rules) {
    enabled.checked = Boolean(rules.active);
    always.checked = Boolean(rules.alwaysRun);
    document.querySelector('[name=site-mode][value="'+(rules.mode==='allow'?'allow':'block')+'"]').checked = true;
    domains.set(rules.rawDomains || rules.domains || []);
    pages.set(rules.rawUrls || rules.urls || []);
    refresh();
}
function lock(value) {
    for (const id of ['blocker-editor','save-blocker-btn','site-blocker-enabled','blocker-off','clear-blocker-btn']) el(id).disabled = value;
    apply.textContent = value?'Applying changes…':'Save and Apply';
}
function showConfirmed() {
    el('site-card-state').classList.toggle('active-blocking',Boolean(confirmed.active));
    const n = (confirmed.rawDomains?.length || 0)+(confirmed.rawUrls?.length || 0);
    el('blocker-confirmed').textContent = confirmed.active?'Active · '+n+(confirmed.mode==='allow'?' allowed':' blocked'):'Inactive';
}
function submit(rules,clear=false) {
    pending = rules;
    lock(true);
    status('Applying changes…','pending');
    if (clear) ipcRenderer.send('clear-all-blocks');
    else ipcRenderer.send('update-blocker-rules', rules);
}

export async function initSiteBlocker() {
    ipcRenderer.on('blocker-status', async msg => {
        confirmed = pending || await store.get('blocker-rules',{});
        pending = null;
        lock(false);
        dirty = window.hasUnsavedChanges = false;
        showConfirmed();
        load(confirmed);
        status(msg,'ok');
    });
    ipcRenderer.on('blocker-error', msg => {
        pending = null; lock(false); dirty = window.hasUnsavedChanges = true;
        status(msg,'error');
    });
    enabled.onchange = always.onchange = changed;
    document.querySelectorAll('[name=site-mode]').forEach(r=>r.onchange=changed);
    el('browser-confirmed').onchange = refresh;
    apply.onclick = () => {
        if (!editors.every(e=>e.add())) return;
        const urls = pages.items, hosts = domains.items;
        if (enabled.checked && !urls.length && !hosts.length) {
            status('Add at least one entry.','setup'); return;
        }
        if (enabled.checked && mode()==='allow' && !confirm('Allow only listed sites? Other sites will be unavailable through the proxy.')) return;
        const essential = enabled.checked && mode()==='block' ? essentialHosts(hosts) : [];
        if (essential.length && !confirm('Blocking '+essential.join(', ')+' can break sign-in, updates or other apps. Block anyway?')) return;
        submit({active:enabled.checked,mode:mode(),alwaysRun:always.checked,domains:hosts,urls,rawDomains:hosts,rawUrls:urls});
    };
    el('blocker-off').onclick = () => submit({...confirmed,active:false});
    el('clear-blocker-btn').onclick = () => {
        if (confirm('Remove all SuperFokus website and page rules?')) submit({active:false,mode:'block',rawDomains:[],rawUrls:[]},true);
    };
    const modal = el('modal-site-blocker');
    modal.addEventListener('click',e=>{
        if (!dirty || (e.target!==modal && !e.target.matches('.modal-close'))) return;
        if (!confirm('Discard your unsaved changes?')) {e.stopPropagation();return;}
        dirty = window.hasUnsavedChanges = false;
        load(confirmed);
        status('','ok');
    },true);
    const list = el('collection-list'), name = el('collection-name');
    function showCollections() {
        list.replaceChildren(...Object.keys({...sets,...collections}).map(key=>new Option(key,key)));
        list.onchange();
    }
    list.onchange = () => el('collection-preview').textContent = (sets[list.value] || collections[list.value]).join(', ');
    el('collection-add').onclick = () => {
        if (!domains.add()) return;
        domains.set([...domains.items,...(sets[list.value] || collections[list.value])]);
        changed();
    };
    el('collection-save').onclick = () => {
        if (!domains.add() || !validPresetName(name,list)) return;
        if (!domains.items.length) return status('Add a website before saving a collection.','setup');
        collections[name.value.trim()] = [...domains.items];
        store.set('siteCollections',collections);
        showCollections();
        list.value = name.value.trim();
        list.onchange();
        name.value = '';
    };
    collections = await store.get('siteCollections',{});
    showCollections();
    confirmed = await store.get('blocker-rules',{});
    const snapshot = await ipcRenderer.invoke('quick-look-get');
    if (snapshot?.blocker === 'Pending') {
        lock(true);
        status('Applying changes…','pending');
        return;
    }
    confirmed.active = snapshot?.blocker === 'On';
    showConfirmed();
    if (!dirty) { load(confirmed); status(snapshot?.blocker==='Failed'?'Couldn’t apply changes':'',snapshot?.blocker==='Failed'?'error':'ok'); }
}