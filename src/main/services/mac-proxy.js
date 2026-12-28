const { execFileSync } = require('node:child_process');

const HOST = '127.0.0.1';
const PORT = '8080';
const BACKUP_KEY = 'superFokusMacProxyBackup';
const DEFAULT_SERVICES = ['Wi-Fi', 'Ethernet', 'Thunderbolt Bridge'];
const SAFE_SERVICE_RE = /^[a-zA-Z0-9 _.-]+$/;

function runNetworkSetup(...args) {
    return execFileSync('networksetup', args, { timeout: 4000, encoding: 'utf8' });
}

function parseProxyOutput(output) {
    const enabled = /^\s*Enabled:\s*Yes\s*$/mi.test(output);
    const server = output.match(/^\s*Server:\s*(.*)$/mi)?.[1]?.trim() || '';
    const port = output.match(/^\s*Port:\s*(\d+)\s*$/mi)?.[1]?.trim() || '0';
    return {
        enabled,
        server,
        port,
        isOurs: enabled && server === HOST && port === PORT
    };
}

module.exports = function macProxy(store, run = runNetworkSetup) {
    function listServices() {
        try {
            const out = run('-listallnetworkservices');
            const parsed = out.split(/\r?\n/)
                .map(line => line.trim())
                .filter(line => line && !line.startsWith('An asterisk') && !line.startsWith('*') && SAFE_SERVICE_RE.test(line));
            if (parsed.length > 0) return parsed;
        } catch (e) {}
        return DEFAULT_SERVICES;
    }

    function readService(service) {
        try {
            const web = parseProxyOutput(run('-getwebproxy', service));
            const secure = parseProxyOutput(run('-getsecurewebproxy', service));
            return { exists: true, web, secure };
        } catch (e) {
            return { exists: false, web: null, secure: null };
        }
    }

    function readAll() {
        const snapshot = Object.create(null);
        for (const service of listServices()) {
            const state = readService(service);
            if (state.exists) snapshot[service] = { web: state.web, secure: state.secure };
        }
        return snapshot;
    }

    function hasOrphanedProxy() {
        const all = readAll();
        return Object.values(all).some(s => s.web.isOurs || s.secure.isOurs);
    }

    function check() {
        const all = readAll();
        const services = Object.keys(all);
        for (const service of services) {
            const { web, secure } = all[service];
            if ((web.enabled && !web.isOurs) || (secure.enabled && !secure.isOurs)) {
                throw new Error('macOS already uses a proxy. Check your network settings before using page rules or Allow only.');
            }
        }
        return all;
    }

    function prepareEnable() {
        const all = check();
        const services = Object.keys(all);
        if (!store?.get(BACKUP_KEY)) {
            const backup = {};
            for (const service of services) {
                const { web, secure } = all[service];
                backup[service] = {
                    web: { server: web.isOurs ? '' : web.server, port: web.isOurs ? '0' : web.port, enabled: false },
                    secure: { server: secure.isOurs ? '' : secure.server, port: secure.isOurs ? '0' : secure.port, enabled: false }
                };
            }
            store?.set(BACKUP_KEY, backup);
        }
        return { enable: true, services: services.length ? services : DEFAULT_SERVICES };
    }

    function prepareDisable() {
        const all = readAll();
        const saved = store?.get(BACKUP_KEY) || null;
        const activeServices = Object.keys(all).filter(service => all[service].web.isOurs || all[service].secure.isOurs);
        if (!activeServices.length) {
            store?.delete(BACKUP_KEY);
            return null;
        }
        const restore = {};
        if (saved && typeof saved === 'object') {
            for (const service of activeServices) {
                if (saved[service]) restore[service] = saved[service];
            }
        }
        return { enable: false, services: activeServices, restore };
    }

    function clearBackup() {
        store?.delete(BACKUP_KEY);
    }

    function emergencyDisableSync() {
        try {
            const all = readAll();
            let clearedAll = true;
            for (const [service, state] of Object.entries(all)) {
                if (state.web.isOurs) {
                    try { run('-setwebproxystate', service, 'off'); } catch { clearedAll = false; }
                }
                if (state.secure.isOurs) {
                    try { run('-setsecurewebproxystate', service, 'off'); } catch { clearedAll = false; }
                }
            }
            if (clearedAll && !hasOrphanedProxy()) clearBackup();
        } catch (e) {}
    }

    return {
        listServices,
        readAll,
        hasOrphanedProxy,
        check,
        prepareEnable,
        prepareDisable,
        clearBackup,
        emergencyDisableSync
    };
};
module.exports.BACKUP_KEY = BACKUP_KEY;
module.exports.parseProxyOutput = parseProxyOutput;
