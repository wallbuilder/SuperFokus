const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const { execFile, exec } = require('child_process');

const DOMAIN_REGEX = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z0-9][a-zA-Z0-9-]{0,61}[a-zA-Z0-9]$/;
const IP_REGEX = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$|^((([0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4})|(([0-9A-Fa-f]{1,4}:){6}:[0-9A-Fa-f]{1,4})|(([0-9A-Fa-f]{1,4}:){5}:([0-9A-Fa-f]{1,4}:)?)[0-9A-Fa-f]{1,4}|(([0-9A-Fa-f]{1,4}:){4}:([0-9A-Fa-f]{1,4}:){0,2})[0-9A-Fa-f]{1,4}|(([0-9A-Fa-f]{1,4}:){3}:([0-9A-Fa-f]{1,4}:){0,3})[0-9A-Fa-f]{1,4}|(([0-9A-Fa-f]{1,4}:){2}:([0-9A-Fa-f]{1,4}:){0,4})[0-9A-Fa-f]{1,4}|(([0-9A-Fa-f]{1,4}:){1}:([0-9A-Fa-f]{1,4}:){0,5})[0-9A-Fa-f]{1,4}|(::([0-9A-Fa-f]{1,4}:){0,6}[0-9A-Fa-f]{1,4})|(::[0-9A-Fa-f]{1,4})|([0-9A-Fa-f]{1,4}::)|(::))(\/([0-9]|[1-9][0-9]|1[0-1][0-9]|12[0-8]))?$/;

const MAX_DOMAINS_FILE_BYTES = 256 * 1024; // 256 KB cap
const SAFE_SERVICE_RE = /^[a-zA-Z0-9 _.-]+$/;

// Determine hosts file path based on platform
function getHostsFilePath() {
  if (process.platform === 'darwin') return '/etc/hosts';
  if (process.platform === 'win32') {
    const sysRoot = process.env.SystemRoot || 'C:\\Windows';
    const sysNative = path.join(sysRoot, 'Sysnative\\drivers\\etc\\hosts');
    const system32 = path.join(sysRoot, 'System32\\drivers\\etc\\hosts');
    if (fsSync.existsSync(sysNative)) return sysNative;
    return system32;
  }
  return '/etc/hosts';
}

const HOSTS_FILE = getHostsFilePath();
const START_MARKER = '# --- SuperFokus Block Start ---';
const END_MARKER = '# --- SuperFokus Block End ---';

function validateDomain(domain) {
    if (!domain || typeof domain !== 'string') return false;
    const d = domain.trim().toLowerCase();
    if (!d || d.length > 253) return false;
    return DOMAIN_REGEX.test(d) || IP_REGEX.test(d);
}

function flushDnsCache() {
    return new Promise((resolve) => {
        const platform = process.platform;
        if (platform === 'darwin') {
            execFile('dscacheutil', ['-flushcache'], () => {
                execFile('killall', ['-HUP', 'mDNSResponder'], () => resolve());
            });
        } else if (platform === 'win32') {
            execFile('ipconfig', ['/flushdns'], () => resolve());
        } else {
            exec('systemd-resolve --flush-caches || resolvectl flush-caches || service nscd restart || true', () => resolve());
        }
    });
}

async function backupHostsFile(hostsPath = HOSTS_FILE) {
    try {
        await fs.copyFile(hostsPath, hostsPath + '.fokus.bak', fsSync.constants.COPYFILE_EXCL);
    } catch (error) {
        if (error.code !== 'EEXIST') throw error;
    }
}

function runNetworkSetupAsync(args) {
    return new Promise((resolve, reject) => {
        execFile('networksetup', args, (error) => {
            if (error) reject(error);
            else resolve();
        });
    });
}

async function setMacProxyAsync(enable, service = 'Wi-Fi', restoreEntry = null) {
    if (!SAFE_SERVICE_RE.test(service)) throw new Error('Invalid network service name');
    if (enable) {
        await runNetworkSetupAsync(['-setwebproxy', service, '127.0.0.1', '8080']);
        await runNetworkSetupAsync(['-setwebproxystate', service, 'on']);
        await runNetworkSetupAsync(['-setsecurewebproxy', service, '127.0.0.1', '8080']);
        await runNetworkSetupAsync(['-setsecurewebproxystate', service, 'on']);
    } else {
        await runNetworkSetupAsync(['-setwebproxystate', service, 'off']);
        await runNetworkSetupAsync(['-setsecurewebproxystate', service, 'off']);
        if (restoreEntry && typeof restoreEntry === 'object') {
            const webServer = typeof restoreEntry.web?.server === 'string' ? restoreEntry.web.server.trim() : '';
            const webPort = String(Number(restoreEntry.web?.port) || 0);
            if (webServer && /^[a-zA-Z0-9._:-]+$/.test(webServer) && Number(webPort) > 0 && Number(webPort) <= 65535) {
                await runNetworkSetupAsync(['-setwebproxy', service, webServer, webPort]);
                await runNetworkSetupAsync(['-setwebproxystate', service, 'off']);
            }
            const secServer = typeof restoreEntry.secure?.server === 'string' ? restoreEntry.secure.server.trim() : '';
            const secPort = String(Number(restoreEntry.secure?.port) || 0);
            if (secServer && /^[a-zA-Z0-9._:-]+$/.test(secServer) && Number(secPort) > 0 && Number(secPort) <= 65535) {
                await runNetworkSetupAsync(['-setsecurewebproxy', service, secServer, secPort]);
                await runNetworkSetupAsync(['-setsecurewebproxystate', service, 'off']);
            }
        }
    }
}

// Preserve unrelated lines, including comments, blank lines and line endings.
function updateHosts(original, domains) {
    const lines = original.split(/(?<=\n)/);
    let inside = false;
    let content = '';
    for (const line of lines) {
        const text = line.trim();
        if (text === START_MARKER && !inside) inside = true;
        else if (text === END_MARKER && inside) inside = false;
        else if (text === START_MARKER || text === END_MARKER) throw Error('Invalid SuperFokus markers');
        else if (!inside) content += line;
    }
    if (inside) throw Error('Missing SuperFokus end marker');
    if (!domains.length) return content;
    const nl = content.includes('\r\n') ? '\r\n' : '\n';
    if (content && !content.endsWith('\n')) content += nl;
    const entries = domains.flatMap(d => ['127.0.0.1 ' + d, '0.0.0.0 ' + d, '::1 ' + d]);
    return content + [START_MARKER, ...entries, END_MARKER, ''].join(nl);
}

async function writeHostsAtomic(hostsPath, content) {
    const dir = path.dirname(hostsPath);
    const tempPath = path.join(dir, `.hosts.superfokus.${process.pid}.${Date.now()}.tmp`);
    await fs.writeFile(tempPath, content, { encoding: 'latin1', mode: 0o644 });
    try {
        await fs.rename(tempPath, hostsPath);
    } catch (err) {
        await fs.unlink(tempPath).catch(() => {});
        if (err && (err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'EACCES' || err.code === 'EXDEV')) {
            await fs.writeFile(hostsPath, content, 'latin1');
        } else {
            throw err;
        }
    }
}

async function readDomainsFile(rawPath) {
    const filePath = path.resolve(String(rawPath || ''));
    let stat;
    try {
        stat = await fs.lstat(filePath);
    } catch {
        throw new Error('Domain list file not found');
    }
    if (stat.isSymbolicLink() || !stat.isFile()) {
        throw new Error('Invalid domain list file');
    }
    if (stat.size > MAX_DOMAINS_FILE_BYTES) {
        throw new Error('Domain list file exceeds maximum size');
    }
    const raw = await fs.readFile(filePath, 'utf-8');
    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch {
        throw new Error('Invalid domain list JSON');
    }
    if (!Array.isArray(parsed)) {
        throw new Error('Invalid domain list format');
    }
    return parsed;
}

async function applyBlocksAsync(domains, retries = 3) {
    const domainSet = new Set();
    if (Array.isArray(domains)) {
        domains.forEach(raw => {
            if (!raw || typeof raw !== 'string') return;
            const host = raw.trim().toLowerCase();
            if (validateDomain(host) && host !== 'localhost' && host !== '127.0.0.1' && host !== '0.0.0.0' && host !== '::1') {
                domainSet.add(host);
                if (host.startsWith('www.')) domainSet.add(host.replace(/^www\./, ''));
                else domainSet.add('www.' + host);
            }
        });
    }
    const validatedDomains = Array.from(domainSet).filter(d => validateDomain(d));

    let attempts = 0;
    while (attempts < retries) {
        try {
            if (!fsSync.existsSync(HOSTS_FILE)) throw new Error('Hosts file not found');
            // Latin-1 is a byte-preserving mapping. Generated rules are ASCII.
            const original = await fs.readFile(HOSTS_FILE, 'latin1');
            const content = updateHosts(original, validatedDomains);
            if (content !== original) {
                await backupHostsFile(HOSTS_FILE);
                if (await fs.readFile(HOSTS_FILE, 'latin1') !== original) throw Error('Hosts file changed');
                await writeHostsAtomic(HOSTS_FILE, content);
            }
            await flushDnsCache();
            return { success: true, count: validatedDomains.length };
        } catch (e) {
            attempts++;
            if (attempts >= retries) throw e;
            await new Promise(r => setTimeout(r, 100 * attempts));
        }
    }
}

module.exports = { updateHosts, readDomainsFile, writeHostsAtomic, MAX_DOMAINS_FILE_BYTES };
if (require.main === module) (async () => {
    // Immediately write to stdout so @vscode/sudo-prompt on Windows detects an active stdout file on cold start
    process.stdout.write('SuperFokus Helper Ready\n');
    const action = process.argv[2];
    const base64Data = process.argv[3];
    let commandArgs = [];
    if (base64Data) {
        try {
            const decoded = Buffer.from(base64Data, 'base64').toString();
            commandArgs = JSON.parse(decoded);
            if (!Array.isArray(commandArgs)) commandArgs = [commandArgs];
        } catch (e) { commandArgs = [base64Data]; }
    }
    try {
        if (action === 'clear') { await applyBlocksAsync([]); }
        else if (action === 'apply') {
            const list = Array.isArray(commandArgs[0])
                ? commandArgs[0]
                : (typeof commandArgs[0] === 'string' ? commandArgs[0].split(',').filter(Boolean) : []);
            await applyBlocksAsync(list);
        }
        else if (action === 'apply-file') {
            const domains = await readDomainsFile(commandArgs[0]);
            await applyBlocksAsync(domains);
        }
        else if (action === 'set-mac-proxy') {
            const { enable, services, restore } = commandArgs[0] || {};
            if (Array.isArray(services)) {
                for (const service of services) {
                    if (typeof service === 'string' && SAFE_SERVICE_RE.test(service)) {
                        const restoreEntry = restore && typeof restore === 'object' ? restore[service] : null;
                        await setMacProxyAsync(Boolean(enable), service, restoreEntry);
                    }
                }
            }
        }
        process.stdout.write('OK\n');
        process.exit(0);
    } catch (e) {
        console.error(e.message);
        process.exit(1);
    }
})();
