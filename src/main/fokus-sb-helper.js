const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const os = require('os');
const { execFile, exec } = require('child_process');

const DOMAIN_REGEX = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z0-9][a-zA-Z0-9-]{0,61}[a-zA-Z0-9]$/;
const IP_REGEX = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$|^((([0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4})|(([0-9A-Fa-f]{1,4}:){6}:[0-9A-Fa-f]{1,4})|(([0-9A-Fa-f]{1,4}:){5}:([0-9A-Fa-f]{1,4}:)?)[0-9A-Fa-f]{1,4}|(([0-9A-Fa-f]{1,4}:){4}:([0-9A-Fa-f]{1,4}:){0,2})[0-9A-Fa-f]{1,4}|(([0-9A-Fa-f]{1,4}:){3}:([0-9A-Fa-f]{1,4}:){0,3})[0-9A-Fa-f]{1,4}|(([0-9A-Fa-f]{1,4}:){2}:([0-9A-Fa-f]{1,4}:){0,4})[0-9A-Fa-f]{1,4}|(([0-9A-Fa-f]{1,4}:){1}:([0-9A-Fa-f]{1,4}:){0,5})[0-9A-Fa-f]{1,4}|(::([0-9A-Fa-f]{1,4}:){0,6}[0-9A-Fa-f]{1,4})|(::[0-9A-Fa-f]{1,4})|([0-9A-Fa-f]{1,4}::)|(::))(\/([0-9]|[1-9][0-9]|1[0-1][0-9]|12[0-8]))?$/;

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
            execFile('dscacheutil', ['-flushcache'], (err) => {
                execFile('killall', ['-HUP', 'mDNSResponder'], () => resolve());
            });
        } else if (platform === 'win32') {
            execFile('ipconfig', ['/flushdns'], () => resolve());
        } else {
            exec('systemd-resolve --flush-caches || resolvectl flush-caches || service nscd restart || true', () => resolve());
        }
    });
}

async function backupHostsFile() {
    try {
        await fs.copyFile(HOSTS_FILE, HOSTS_FILE + '.fokus.bak', fsSync.constants.COPYFILE_EXCL);
    } catch (error) {
        if (error.code !== 'EEXIST') throw error;
    }
}

async function setMacProxyAsync(enable, service = 'Wi-Fi') {
    return new Promise((resolve, reject) => {
        const cmd = enable 
            ? `networksetup -setwebproxy "${service}" 127.0.0.1 8080 && networksetup -setwebproxystate "${service}" on && networksetup -setsecurewebproxy "${service}" 127.0.0.1 8080 && networksetup -setsecurewebproxystate "${service}" on`
            : `networksetup -setwebproxystate "${service}" off && networksetup -setsecurewebproxystate "${service}" off`;
        
        exec(cmd, (error) => {
            if (error) reject(error);
            else resolve();
        });
    });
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
                await backupHostsFile();
                if (await fs.readFile(HOSTS_FILE, 'latin1') !== original) throw Error('Hosts file changed');
                await fs.writeFile(HOSTS_FILE, content, 'latin1');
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

module.exports = { updateHosts };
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
        else if (action === 'apply') { await applyBlocksAsync(commandArgs[0]?.split(',').filter(Boolean) || []); }
        else if (action === 'apply-file') {
            const filePath = path.resolve(String(commandArgs[0] || ''));
            const domains = JSON.parse(await fs.readFile(filePath, 'utf-8'));
            await applyBlocksAsync(domains);
        }
        else if (action === 'set-mac-proxy') {
            const { enable, services } = commandArgs[0] || {};
            if (Array.isArray(services)) {
                for (const service of services) {
                    if (typeof service === 'string' && /^[a-zA-Z0-9 _-]+$/.test(service)) {
                        await setMacProxyAsync(Boolean(enable), service);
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
