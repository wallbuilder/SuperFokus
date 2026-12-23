import { store } from '../utils/storage.js';
import { workflowBlocks } from './workflows/workflows-state.js';
import { sprintState, sprintDurationError, sprintMinutes } from './micro-sprint.js';

const el = id => document.getElementById(id);
const num = id => Number(el(id).value) || 0;
const units = (n,word) => n + ' ' + word + (n === 1 ? '' : 's');
const time = n => [Math.floor(n/3600)+'h', Math.floor(n/60)%60+'m', n%60+'s'].filter(t=>!t.startsWith('0')).join(' ') || '0s';

function summary(mode, compute) {
    const button = el('start-'+mode+'-btn');
    const section = button.closest('.config-section');
    const node = document.createElement('div');
    node.className = 'mode-summary';
    node.setAttribute('role','status');
    button.parentElement.before(node);
    const update = () => { node.textContent = compute(); };
    section.addEventListener('input', update);
    section.addEventListener('change', update);
    const source = mode === 'pomo' ? el('pomo-sequence-list') : mode === 'workflow' ? el('workflow-total-duration') : null;
    if (source) new MutationObserver(update).observe(source,{childList:true,subtree:true,characterData:true});
    update();
}

export async function initModeGuides() {
    summary('pomo', () => {
        const rows = [...el('pomo-sequence-list').querySelectorAll('.sequence-item')];
        if (!rows.length) return 'Add a focus block or a break.';
        const infinite = el('pomo-infinite').checked;
        const cycles = infinite ? 1 : Math.max(1,num('pomo-repeats'));
        const seconds = rows.reduce((sum,row)=>sum+Number(row.querySelector('input').value)*(row.querySelector('select').value==='secs'?1:60),0);
        const work = rows.filter(row=>row.dataset.kind==='work').length;
        return units(work*cycles,'focus block')+' · '+units((rows.length-work)*cycles,'break')+' · '+time(seconds*cycles)+(infinite?' per cycle · Until stopped':' total');
    });
    summary('sprint', () => {
        const error = sprintDurationError();
        if (!sprintState.isSprintRunning) el('start-sprint-btn').disabled = Boolean(error);
        if (error) return error;
        const count = el('sprint-tasks').value.split('\n').filter(t=>t.trim()).length || 1;
        const minutes = sprintMinutes();
        return units(count,'task')+' · '+time(minutes*60)+' each · '+time(count*minutes*60)+' total';
    });
    summary('flow', () => {
        const seconds = num('flow-chime-interval')*60 + num('flow-chime-interval-seconds');
        return 'Track focus until you stop.'+(seconds?' Chime every '+time(seconds)+'.':' No chimes.');
    });
    summary('health', () => {
        const eye = el('health-eye-saver').checked, posture = el('health-posture-check').checked;
        el('start-health-btn').disabled = !eye && !posture;
        return [eye && 'Eye break every 20 minutes', posture && 'Posture check every 45 minutes'].filter(Boolean).join(' · ') || 'Choose at least one reminder.';
    });
    summary('workflow', () => {
        const breaks = workflowBlocks.filter(b=>b.type==='break').length;
        return workflowBlocks.length ? units(workflowBlocks.length-breaks,'mode block')+' · '+units(breaks,'break')+' · Estimated duration '+el('workflow-total-duration').textContent : 'Add a mode to build your workflow.';
    });
    const toggle = el('show-clock');
    toggle.checked = await store.get('showClock',false);
    const draw = () => {
        el('header-clock').hidden = !toggle.checked;
        if (!toggle.checked) return;
        const now = new Date();
        el('clock-date').textContent = now.toLocaleDateString(undefined,{month:'short',day:'numeric',weekday:'short'})+' · ';
        el('clock-time').textContent = now.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
    };
    toggle.onchange = () => { store.set('showClock',toggle.checked); draw(); };
    draw();
    setInterval(draw,1000);
}