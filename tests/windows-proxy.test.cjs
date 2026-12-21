const test = require('node:test');
const assert = require('node:assert/strict');
const proxy = require('../src/main/services/windows-proxy');

function fixture(initial = {}) {
    const state = { ProxyEnable:'0', ...initial };
    const store = new Map();
    function registry(action, key, flag, name, type, kind, data, value) {
        if (action === 'query') return Object.entries(state).map(([k,v]) =>
            k + (k === 'ProxyEnable' ? ' REG_DWORD 0x' : ' REG_SZ ') + v).join('\n');
        if (action === 'delete') delete state[name];
        else state[name] = value;
    }
    return { state, service: () => proxy(store, registry) };
}
test('restore disabled proxy after restart and leave externally changed servers alone', () => {
    const {state, service} = fixture({ProxyServer:'corp:80'});
    service().enable();
    assert.equal(state.ProxyEnable, '1');
    assert.equal(state.ProxyServer, '127.0.0.1:8080');
    assert.equal(service().restore(), true);
    assert.deepEqual(state, {ProxyEnable:'0', ProxyServer:'corp:80'});
    service().enable();
    state.ProxyServer = 'another:80';
    assert.equal(service().restore(), false);
    assert.equal(state.ProxyEnable, '1');
    assert.equal(state.ProxyServer, 'another:80');
});
test('refuse an active proxy or automatic configuration', () => {
    for (const settings of [{ProxyEnable:'1',ProxyServer:'corp:80'},{AutoConfigURL:'https://example.test/config'}]) {
        const {state, service} = fixture(settings);
        assert.throws(() => service().enable(), /already uses/);
        assert.deepEqual(state, {ProxyEnable:'0',...settings});
    }
});
test('recover from a failed activation', () => {
    const {state, service} = fixture();
    service().enable();
    state.ProxyEnable = '0';
    assert.equal(service().restore(),true);
    assert.deepEqual(state,{ProxyEnable:'0'});
});

test('empty proxy fields do not capture the following registry value', () => {
    const {state, service} = fixture({AutoConfigURL:'', ProxyServer:'', Other:'setting'});
    service().enable();
    service().restore();
    assert.equal(state.Other, 'setting');
    assert.equal(state.ProxyServer, undefined);
});
