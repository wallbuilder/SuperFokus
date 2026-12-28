// HTTPS CONNECT exposes only the host. Page rules apply to plain HTTP.
function bareHost(value) {
    return String(value || '').toLowerCase().replace(/^www\./, '');
}

function matchesPathPrefix(pathname, rulePathname) {
    const rulePath = rulePathname || '/';
    if (pathname === rulePath) return true;
    const prefix = rulePath.endsWith('/') ? rulePath : rulePath + '/';
    return pathname.startsWith(prefix);
}

module.exports = function permits(mode, hosts, pages, host, pathname) {
    const normalized = String(host || '').toLowerCase();
    const bare = bareHost(normalized);
    const listed = hosts.has(normalized) || hosts.has(bare) || hosts.has('www.' + bare);
    const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(normalized);
    const page = pathname != null && pages.some(rule =>
        bareHost(rule.hostname) === bare && matchesPathPrefix(pathname, rule.pathname));
    return mode === 'allow' ? local || listed || page : !local && !(listed || page);
};
