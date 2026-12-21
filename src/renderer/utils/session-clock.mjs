// Intervals are stored as epoch seconds. Merge overlaps only for overall totals.
export function union(intervals) {
    const result = [];
    for (const [start, end] of intervals.slice().sort((a,b) => a[0] - b[0])) {
        if (end <= start) continue;
        const last = result.at(-1);
        if (last && last[1] >= start) last[1] = Math.max(last[1], end);
        else result.push([start, end]);
    }
    return result;
}

export const secondsIn = intervals => union(intervals).reduce((n, [a,b]) => n + b - a, 0);

export function createRun(id, mode, start) {
    return { id, mode, start, segments: [], stages: [] };
}

export function resume(run, now) {
    if (run && run.end == null) run.since ??= now;
}

export function pause(run, now) {
    if (run?.since == null) return;
    if (now > run.since) run.segments.push([run.since, now]);
    delete run.since;
}

export function finish(run, now, completed) {
    if (!run || run.end != null) return false;
    pause(run, now);
    run.end = now;
    run.completed = completed;
    run.seconds = secondsIn(run.segments);
    return true;
}

export const dayKey = date => [date.getFullYear(), date.getMonth()+1, date.getDate()].join('-');

export function byDay(intervals) {
    const totals = {};
    for (const [start, end] of union(intervals)) {
        let cursor = start;
        while (cursor < end) {
            const d = new Date(cursor * 1000);
            const key = dayKey(d);
            const next = Math.min(end, d.setHours(24,0,0,0)/1000);
            totals[key] = (totals[key] || 0) + next - cursor;
            cursor = next;
        }
    }
    return totals;
}

export async function archiveLegacy(store) {
    const existing = await store.get('focusArchiveV1', null);
    if (existing?.version === 1) return existing;
    const data = {};
    for (const key of ['totalFocusTime','completedRounds','dailyStats','sessionHistory']) {
        data[key] = await store.get(key, null);
    }
    if (Object.values(data).every(value => value == null)) return null;
    const archive = { version: 1, ...data };
    store.set('focusArchiveV1', archive);
    const verified = await store.get('focusArchiveV1', null);
    if (JSON.stringify(archive) !== JSON.stringify(verified)) throw Error('Archive verification failed');
    return verified;
}
