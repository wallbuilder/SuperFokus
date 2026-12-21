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
