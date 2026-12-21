// HTTPS CONNECT exposes only the host. Page rules apply to plain HTTP.
module.exports = function permits(mode, hosts, pages, host, pathname) {
    const listed = hosts.has(host) || hosts.has('www.' + host);
    const local = ['localhost','127.0.0.1','[::1]'].includes(host);
    const page = pathname != null && pages.some(rule =>
        rule.hostname === host && pathname.startsWith(rule.pathname));
    return mode === 'allow' ? local || listed || page : !(listed || page);
};
