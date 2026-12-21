const { execFileSync } = require('node:child_process');
const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
const endpoint = '127.0.0.1:8080';
const backup = 'superFokusProxyBackup';
function registry(...args) {
    return execFileSync('reg.exe', args, { windowsHide:true, timeout:4000, encoding:'utf8' });
}

// Keep a recovery record across crashes. Never replace an active proxy or PAC.
module.exports = function windowsProxy(store, run = registry) {
    function read() {
        const values = run('query', key);
        const server = values.match(/^\s*ProxyServer[ \t]+REG_SZ[ \t]+(.*)$/mi);
        return {
            server: server?.[1].trim() || '',
            enabled: /^\s*ProxyEnable\s+REG_DWORD\s+0x0*1\s*$/mi.test(values),
            auto: /^\s*AutoConfigURL[ \t]+REG_SZ[ \t]+\S/mi.test(values)
        };
    }
    const write = (name, type, value) => run('add', key, '/v', name, '/t', type, '/d', value, '/f');
    function restore() {
        const saved = store.get(backup);
        if (!saved || typeof saved.server !== 'string') return false;
        const current = read();
        if (current.server === endpoint) {
            if (current.enabled) write('ProxyEnable','REG_DWORD','0');
            if (saved.server) write('ProxyServer','REG_SZ',saved.server);
            else run('delete', key, '/v','ProxyServer','/f');
        }
        store.delete(backup);
        return current.server === endpoint;
    }
    function check() {
        const current = read();
        if (current.enabled && current.server === endpoint && store.get(backup)) return null;
        if (current.enabled || current.auto) throw Error('Windows already uses a proxy. Check your network settings before using page rules or Allow only.');
        return current;
    }
    function enable() {
        const current = check();
        if (!current) return;
        store.set(backup, { server:current.server });
        try {
            write('ProxyServer','REG_SZ',endpoint);
            write('ProxyEnable','REG_DWORD','1');
        } catch (error) {
            restore();
            throw error;
        }
    }
    return { check, restore, enable };
};
