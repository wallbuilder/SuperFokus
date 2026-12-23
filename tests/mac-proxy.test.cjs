const test = require('node:test');
const assert = require('node:assert/strict');
const macProxy = require('../src/main/services/mac-proxy');

function createMacFixture(initialServices = {}) {
    const store = new Map();
    const state = {};
    for (const [name, cfg] of Object.entries(initialServices)) {
        state[name] = {
            web: { enabled: false, server: '', port: '0', ...cfg.web },
            secure: { enabled: false, server: '', port: '0', ...cfg.secure }
        };
    }

    function run(...args) {
        const [cmd, service, host, port] = args;
        if (cmd === '-listallnetworkservices') {
            return ['An asterisk (*) denotes that a network service is disabled.', ...Object.keys(state), '*Disabled Service'].join('\n');
        }
        const entry = state[service];
        if (!entry) throw new Error(`${service} is not a recognized network service.`);
        if (cmd === '-getwebproxy') {
            return `Enabled: ${entry.web.enabled ? 'Yes' : 'No'}\nServer: ${entry.web.server}\nPort: ${entry.web.port}\nAuthenticated Proxy Enabled: 0\n`;
        }
        if (cmd === '-getsecurewebproxy') {
            return `Enabled: ${entry.secure.enabled ? 'Yes' : 'No'}\nServer: ${entry.secure.server}\nPort: ${entry.secure.port}\nAuthenticated Proxy Enabled: 0\n`;
        }
        if (cmd === '-setwebproxy') {
            entry.web.server = host;
            entry.web.port = port;
            return '';
        }
        if (cmd === '-setsecurewebproxy') {
            entry.secure.server = host;
            entry.secure.port = port;
            return '';
        }
        if (cmd === '-setwebproxystate') {
            entry.web.enabled = host === 'on';
            return '';
        }
        if (cmd === '-setsecurewebproxystate') {
            entry.secure.enabled = host === 'on';
            return '';
        }
        throw new Error('Unexpected command: ' + args.join(' '));
    }

    return { store, state, service: () => macProxy(store, run) };
}

test('macProxy backs up prior inactive proxy, detects orphaned 127.0.0.1:8080, and prepares restore', () => {
    const { store, state, service } = createMacFixture({
        'Wi-Fi': { web: { enabled: false, server: 'corp.local', port: '3128' } },
        'Ethernet': {}
    });

    assert.equal(service().hasOrphanedProxy(), false);
    const enablePayload = service().prepareEnable();
    assert.deepEqual(enablePayload, { enable: true, services: ['Wi-Fi', 'Ethernet'] });
    assert.ok(store.has(macProxy.BACKUP_KEY));

    // Simulate helper enabling 127.0.0.1:8080
    for (const s of ['Wi-Fi', 'Ethernet']) {
        state[s].web = { enabled: true, server: '127.0.0.1', port: '8080' };
        state[s].secure = { enabled: true, server: '127.0.0.1', port: '8080' };
    }
    assert.equal(service().hasOrphanedProxy(), true);

    const disablePayload = service().prepareDisable();
    assert.equal(disablePayload.enable, false);
    assert.deepEqual(disablePayload.services, ['Wi-Fi', 'Ethernet']);
    assert.equal(disablePayload.restore['Wi-Fi'].web.server, 'corp.local');
    assert.equal(disablePayload.restore['Wi-Fi'].web.port, '3128');

    // Simulate crash recovery via emergencyDisableSync
    service().emergencyDisableSync();
    assert.equal(state['Wi-Fi'].web.enabled, false);
    assert.equal(state['Wi-Fi'].secure.enabled, false);
    assert.equal(service().hasOrphanedProxy(), false);
    assert.equal(store.has(macProxy.BACKUP_KEY), false);
});

test('macProxy refuses to overwrite an active third-party macOS proxy', () => {
    const { service } = createMacFixture({
        'Wi-Fi': { web: { enabled: true, server: 'corp.local', port: '8888' } }
    });
    assert.throws(() => service().prepareEnable(), /already uses a proxy/);
});
