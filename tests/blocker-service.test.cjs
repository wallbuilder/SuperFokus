const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const net = require('node:net');
const permits = require('../src/main/services/proxy-rules');
const { updateHosts, readDomainsFile, writeHostsAtomic, MAX_DOMAINS_FILE_BYTES } = require('../src/main/fokus-sb-helper');
const { createFilteringProxyServer, parseConnectAuthority, parseHostHeader, isSelfProxyTarget } = require('../src/main/services/BlockerService');

for (const mode of ['allow', 'block']) {
    test(mode + ' domains, HTTP paths, www variants, and path boundaries', () => {
        const check = (host, pathname) => permits(
            mode,
            new Set(['a.test']),
            [new URL('http://b.test/news'), new URL('http://www.c.test/app')],
            host,
            pathname
        );
        const yes = mode === 'allow';
        assert.equal(check('a.test'), yes);
        assert.equal(check('www.a.test'), yes);
        assert.equal(check('a.test', '/'), yes);
        assert.equal(check('b.test', '/news'), yes);
        assert.equal(check('b.test', '/news/'), yes);
        assert.equal(check('b.test', '/news/1'), yes);
        assert.equal(check('www.b.test', '/news/1'), yes);
        // Path boundary: /news must NOT match /newsletter, and /app must NOT match /apple
        assert.equal(check('b.test', '/newsletter'), !yes);
        assert.equal(check('c.test', '/app'), yes);
        assert.equal(check('c.test', '/app/settings'), yes);
        assert.equal(check('c.test', '/apple'), !yes);
        assert.equal(check('b.test', '/other'), !yes);
        assert.equal(check('b.test'), !yes);
        assert.equal(check('other.test', '/news'), !yes);
    });
}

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

test('writeHostsAtomic atomically replaces target file without leaving temp files', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-hosts-'));
    try {
        const target = path.join(dir, 'hosts');
        await fs.writeFile(target, '127.0.0.1 localhost\r\n', 'latin1');
        const updated = updateHosts('127.0.0.1 localhost\r\n', ['example.com']);
        await writeHostsAtomic(target, updated);
        assert.equal(await fs.readFile(target, 'latin1'), updated);
        const files = await fs.readdir(dir);
        assert.deepEqual(files, ['hosts']);
    } finally {
        await fs.rm(dir, { recursive: true, force: true });
    }
});

test('readDomainsFile enforces regular-file, size cap, and non-leaking JSON errors', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sf-domains-'));
    try {
        const validFile = path.join(dir, 'valid.json');
        await fs.writeFile(validFile, JSON.stringify(['example.com', 'test.org']));
        assert.deepEqual(await readDomainsFile(validFile), ['example.com', 'test.org']);

        // Secret content in non-JSON file must never leak in error.message
        const secretFile = path.join(dir, 'secret.txt');
        await fs.writeFile(secretFile, 'SUPER_SECRET_TOKEN_VALUE_12345');
        await assert.rejects(
            () => readDomainsFile(secretFile),
            (err) => {
                assert.equal(err.message, 'Invalid domain list JSON');
                assert.ok(!err.message.includes('SUPER_SECRET'));
                return true;
            }
        );

        // Oversized file > 256 KB rejected
        const bigFile = path.join(dir, 'big.json');
        await fs.writeFile(bigFile, 'x'.repeat(MAX_DOMAINS_FILE_BYTES + 10));
        await assert.rejects(() => readDomainsFile(bigFile), /exceeds maximum size/);

        // Directory rejected
        await assert.rejects(() => readDomainsFile(dir), /Invalid domain list file/);

        // Symlink rejected (when OS permits creating symlinks without elevation)
        const linkPath = path.join(dir, 'link.json');
        let createdLink = false;
        try {
            await fs.symlink(validFile, linkPath);
            createdLink = true;
        } catch (e) {
            if (e.code !== 'EPERM') throw e;
        }
        if (createdLink) {
            await assert.rejects(() => readDomainsFile(linkPath), /Invalid domain list file/);
        }
    } finally {
        await fs.rm(dir, { recursive: true, force: true });
    }
});

test('parseConnectAuthority and parseHostHeader handle IPv6, explicit ports, and self-proxy detection', () => {
    assert.deepEqual(parseConnectAuthority('example.com:443'), { host: 'example.com', port: 443 });
    assert.deepEqual(parseConnectAuthority('Example.COM'), { host: 'example.com', port: 443 });
    assert.deepEqual(parseConnectAuthority('[::1]:443'), { host: '[::1]', port: 443 });
    assert.deepEqual(parseConnectAuthority('[::1]:8080'), { host: '[::1]', port: 8080 });
    // Explicit :80 must NOT normalize to default 443
    assert.deepEqual(parseConnectAuthority('example.com:80'), { host: 'example.com', port: 80 });
    assert.equal(parseConnectAuthority('user:pass@example.com:443'), null);

    assert.deepEqual(parseHostHeader('[::1]:8080'), { host: '[::1]', port: 8080 });
    assert.deepEqual(parseHostHeader('example.com'), { host: 'example.com', port: 80 });

    assert.equal(isSelfProxyTarget('127.0.0.1', 8080), true);
    assert.equal(isSelfProxyTarget('localhost', 8080), true);
    assert.equal(isSelfProxyTarget('[::1]', 8080), true);
    assert.equal(isSelfProxyTarget('127.0.0.1', 443), false);
    assert.equal(isSelfProxyTarget('example.com', 8080), false);
});

test('filtering proxy rejects CONNECT self-tunneling and non-443 ports', async () => {
    const server = createFilteringProxyServer(new Set(['allowed.test']), [], 'allow');
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
        const tryConnect = (target) => new Promise((resolve) => {
            const socket = net.connect(port, '127.0.0.1', () => {
                socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`);
            });
            let data = '';
            socket.on('data', chunk => { data += chunk.toString(); });
            socket.on('end', () => resolve(data));
            socket.on('close', () => resolve(data));
            socket.on('error', () => resolve(data));
        });

        assert.equal(await tryConnect('127.0.0.1:8080'), '');
        assert.equal(await tryConnect('localhost:8080'), '');
        assert.equal(await tryConnect('[::1]:8080'), '');
        assert.equal(await tryConnect('allowed.test:22'), '');
        assert.equal(await tryConnect('allowed.test:80'), '');

        // HTTP self-proxy request to 127.0.0.1:8080 rejected with 400
        const status = await new Promise((resolve, reject) => {
            const req = http.request({
                host: '127.0.0.1',
                port,
                method: 'GET',
                path: 'http://127.0.0.1:8080/health',
                headers: { Host: '127.0.0.1:8080' }
            }, res => {
                res.resume();
                resolve(res.statusCode);
            });
            req.on('error', reject);
            req.end();
        });
        assert.equal(status, 400);
    } finally {
        server.disconnectClients();
        await new Promise(resolve => server.close(resolve));
    }
});
