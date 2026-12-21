const test = require('node:test');
const assert = require('node:assert/strict');
const permits = require('../src/main/services/proxy-rules');
for (const mode of ['allow','block']) {
    test(mode + ' domains, HTTP paths and HTTPS tunnels', () => {
        const check = (host, path) => permits(mode, new Set(['a.test']), [new URL('http://b.test/news')], host, path);
        const yes = mode === 'allow';
        assert.equal(check('a.test'), yes);
        assert.equal(check('a.test','/'), yes);
        assert.equal(check('b.test','/news/1'), yes);
        assert.equal(check('b.test','/other'), !yes);
        assert.equal(check('b.test'), !yes);
        assert.equal(check('other.test','/news'), !yes);
    });
}

const { updateHosts } = require('../src/main/fokus-sb-helper');
test('replace and clear only managed blocks in a Windows hosts fixture', () => {
    const original = '# Existing comment  \r\n\r\n127.0.0.1 intranet\r\n';
    const extra = '# Added afterwards\r\n';
    const first = updateHosts(original, ['one.test']);
    assert.ok(first.includes('127.0.0.1 one.test'));
    const second = updateHosts(first + extra, ['two.test']);
    assert.ok(!second.includes('one.test'));
    assert.equal(updateHosts(second, []), original + extra);
    assert.equal(updateHosts(original, []), original);
    assert.throws(() => updateHosts(first.split('# --- SuperFokus Block End')[0], []), /Missing/);
});
