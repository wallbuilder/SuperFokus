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
