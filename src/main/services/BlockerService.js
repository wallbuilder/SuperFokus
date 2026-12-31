const windowsProxy = require('./windows-proxy');
const macProxy = require('./mac-proxy');
const permits = require('./proxy-rules');
const { ipcMain, app } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const net = require('net');
const sudo = require('@vscode/sudo-prompt');
const { execFile } = require('child_process');
const windowManager = require('./WindowManager');
const { normalizeHost } = require('../../utils/url-utils');

const START_MARKER = '# --- SuperFokus Block Start ---';
const END_MARKER = '# --- SuperFokus Block End ---';
const PROXY_HOST = '127.0.0.1';
const PROXY_PORT = 8080;
const SELF_PROXY_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1', '0.0.0.0', '[::]', '::']);
const ALLOWED_CONNECT_PORTS = new Set([443]);
const INLINE_APPLY_CHAR_LIMIT = 4096;

let blockerRules = {
    mode: 'block',
    domains: [],
    urls: [],
    active: false,
    alwaysRun: false
};

let store = null;
let storeInitPromise = null;
let proxyServer = null;
let elevationQueue = Promise.resolve();
let handlersRegistered = false;

const helperPath = app?.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'src', 'main', 'fokus-sb-helper.js')
    : path.join(__dirname, '../fokus-sb-helper.js');
let blocksApplied = false;
let macProxyApplied = false;
let blockerStatus = 'Off';
let pendingRules = null;
const testMode = process.argv.includes('--no-single-instance');

function parseHostHeader(rawHost) {
    if (!rawHost || typeof rawHost !== 'string') return null;
    try {
        const parsed = new URL('http://' + rawHost.trim());
        if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return null;
        const host = parsed.hostname.toLowerCase();
        const port = parsed.port ? Number(parsed.port) : 80;
        if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return null;
        return { host, port };
    } catch {
        return null;
    }
}

function parseConnectAuthority(rawAuthority) {
    if (!rawAuthority || typeof rawAuthority !== 'string') return null;
    try {
        // Non-HTTP scheme preserves explicit ports like ':80' instead of normalizing them to ''.
        const parsed = new URL('connect://' + rawAuthority.trim());
        if (parsed.username || parsed.password || (parsed.pathname && parsed.pathname !== '/') || parsed.search || parsed.hash) {
            return null;
        }
        const host = parsed.hostname.toLowerCase();
        const port = parsed.port ? Number(parsed.port) : 443;
        if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return null;
        return { host, port };
    } catch {
        return null;
    }
}

function isSelfProxyTarget(host, port) {
    return port === PROXY_PORT && SELF_PROXY_HOSTS.has(String(host || '').toLowerCase());
}

function reportBlockerStatus(status, message) {
    if (pendingRules && status !== 'Failed') {
        blockerRules = pendingRules;
        store?.set('blocker-rules', blockerRules);
    }
    pendingRules = null;
    blockerStatus = status;
    if (windowManager.mainWindow && !windowManager.mainWindow.isDestroyed()) {
        const channel = status === 'Failed' ? 'blocker-error' : 'blocker-status';
        windowManager.mainWindow.webContents.send(channel, message);
        windowManager.mainWindow.webContents.send('quick-look-changed');
    }
}

function getHostsFilePath() {
    if (process.platform === 'darwin') return '/etc/hosts';
    if (process.platform === 'win32') {
        const sysRoot = process.env.SystemRoot || 'C:\\Windows';
        const sysNative = path.join(sysRoot, 'Sysnative\\drivers\\etc\\hosts');
        const system32 = path.join(sysRoot, 'System32\\drivers\\etc\\hosts');
        if (fs.existsSync(sysNative)) return sysNative;
        return system32;
    }
    return '/etc/hosts';
}

function hasActiveHostsBlocks() {
    if (testMode) return false;
    try {
        const hostsPath = getHostsFilePath();
        if (!fs.existsSync(hostsPath)) return false;
        const content = fs.readFileSync(hostsPath, 'utf-8');
        return content.includes(START_MARKER) || content.includes(END_MARKER);
    } catch (e) {
        return false;
    }
}

function hasActiveMacProxy() {
    if (testMode || process.platform !== 'darwin') return false;
    try {
        return macProxy(store).hasOrphanedProxy();
    } catch (e) {
        return false;
    }
}

async function ensureStore() {
    if (store) return store;
    if (!storeInitPromise) {
        storeInitPromise = (async () => {
            try {
                await fs.promises.mkdir(app.getPath('userData'), { recursive: true });
                const { default: Store } = await import('electron-store');
                store = new Store();
                return store;
            } catch (e) {
                console.error('[BlockerService] Store init failed', e);
                return null;
            }
        })();
    }
    return storeInitPromise;
}

function runElevated(command, commandArgs, callback) {
    const allowedCommands = ['clear', 'apply', 'apply-file', 'set-mac-proxy'];
    if (!allowedCommands.includes(command)) {
        if (callback) callback(new Error('Unauthorized command'));
        return;
    }

    elevationQueue = elevationQueue.then(() => new Promise((resolve) => {
        const finish = (err, stdout, stderr) => {
            try {
                if (callback) callback(err, stdout, stderr);
            } finally {
                resolve();
            }
        };

        const isTestMode = process.argv.includes('--no-single-instance');
        if (isTestMode) {
            console.log(`[BlockerService] Mocking runElevated in test mode for command: ${command}`);
            const mockFail = process.env.SUPERFOKUS_MOCK_ELEVATION_FAILURE;
            const shouldFail = mockFail === command || (command === 'apply' && mockFail === 'apply-file');
            const error = shouldFail ? new Error('Mock elevation failed') : null;
            setTimeout(() => finish(error, 'Mock Success', ''), 50);
            return;
        }

        const base64Args = Buffer.from(JSON.stringify(commandArgs)).toString('base64');
        const nodePath = process.execPath;
        let fullCommand;
        const options = { name: 'SuperFokus' };
        if (process.platform === 'win32') {
            fullCommand = `"${nodePath}" "${helperPath}" ${command} ${base64Args}`;
            options.env = {
                'ELECTRON_RUN_AS_NODE': '1',
                'NODE_OPTIONS': ''
            };
        } else {
            fullCommand = `ELECTRON_RUN_AS_NODE=1 NODE_OPTIONS="" "${nodePath}" "${helperPath}" ${command} ${base64Args}`;
        }
        sudo.exec(fullCommand, options, (error, stdout, stderr) => {
            finish(error, stdout, stderr);
        });
    })).catch((err) => {
        console.error('[BlockerService] Elevation queue error:', err);
    });
}

function refreshWindowsProxy() {
    if (process.platform === 'win32') {
        const psScript = `Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class WinInet { [DllImport("wininet.dll", SetLastError = true)] public static extern bool InternetSetOption(IntPtr hInternet, int dwOption, IntPtr lpBuffer, int dwBufferLength); }'; [WinInet]::InternetSetOption([IntPtr]::Zero, 39, [IntPtr]::Zero, 0); [WinInet]::InternetSetOption([IntPtr]::Zero, 37, [IntPtr]::Zero, 0);`;
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], { windowsHide: true }, (err) => {
            if (err) console.error('[Proxy] Failed to refresh Windows proxy:', err);
        });
    }
}

function closeExistingProxy() {
    return new Promise((resolve) => {
        if (!proxyServer) return resolve();
        const oldServer = proxyServer;
        oldServer.disconnectClients();
        proxyServer = null;
        try {
            oldServer.close(() => resolve());
        } catch (e) {
            resolve();
        }
    });
}

function createFilteringProxyServer(targetHosts, targetUrls, mode, onServerError) {
    const parsedUrls = [];
    if (targetUrls) {
        targetUrls.forEach(urlStr => {
            try {
                let formatted = urlStr;
                if (!/^https?:\/\//i.test(formatted)) formatted = 'https://' + formatted;
                parsedUrls.push(new URL(formatted));
            } catch (e) {}
        });
    }

    const server = http.createServer((req, res) => {
        const hostInfo = parseHostHeader(req.headers.host);
        if (!hostInfo) {
            res.writeHead(400);
            res.end();
            return;
        }
        const { host } = hostInfo;
        let requested;
        try {
            const baseHost = hostInfo.port !== 80 ? `${host}:${hostInfo.port}` : host;
            const dest = new URL(req.url, 'http://' + baseHost);
            if (dest.protocol !== 'http:' || dest.hostname.toLowerCase() !== host) throw Error();
            requested = dest;
        } catch {
            res.writeHead(400);
            res.end();
            return;
        }

        const targetPort = Number(requested.port || hostInfo.port || 80);
        if (!Number.isInteger(targetPort) || targetPort < 1 || targetPort > 65535 || isSelfProxyTarget(host, targetPort)) {
            res.writeHead(400);
            res.end();
            return;
        }

        const allowed = permits(mode, targetHosts, parsedUrls, host, requested.pathname);
        if (!allowed) {
            res.writeHead(403, { 'Content-Type': 'text/plain' });
            return res.end('Blocked by SuperFokus');
        }

        const connectHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
        const proxyReq = http.request({
            hostname: connectHost,
            port: targetPort,
            path: requested.pathname + requested.search,
            method: req.method,
            headers: req.headers
        }, proxyRes => {
            res.writeHead(proxyRes.statusCode, proxyRes.headers);
            proxyRes.pipe(res);
        });
        proxyReq.on('error', () => { res.writeHead(502); res.end(); });
        req.pipe(proxyReq);
    });

    const clients = new Set();
    server.on('connection', socket => {
        clients.add(socket);
        socket.once('close', () => clients.delete(socket));
    });
    server.disconnectClients = () => { for (const socket of clients) socket.destroy(); };
    if (onServerError) server.on('error', onServerError);

    server.on('connect', (req, clientSocket, head) => {
        const authority = parseConnectAuthority(req.url);
        if (!authority) return clientSocket.end();
        const { host, port } = authority;
        if (!ALLOWED_CONNECT_PORTS.has(port) || isSelfProxyTarget(host, port)) {
            return clientSocket.end();
        }

        const allowConnection = permits(mode, targetHosts, parsedUrls, host);
        if (allowConnection) {
            const connectHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
            const serverSocket = net.connect(port, connectHost, () => {
                clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
                if (head && head.length) serverSocket.write(head);
                serverSocket.pipe(clientSocket);
                clientSocket.pipe(serverSocket);
            });
            serverSocket.on('error', () => {
                try { clientSocket.end(); } catch (e) {}
            });
            clientSocket.on('error', () => {
                try { serverSocket.end(); } catch (e) {}
            });
        } else {
            clientSocket.end();
        }
    });

    return server;
}

function startProxy(targetHosts, targetUrls, mode) {
    const ready = () => setMacProxy(true, error => {
        if (error) {
            stopProxy();
            return reportBlockerStatus('Failed', error.message);
        }
        reportBlockerStatus('On', mode === 'allow' ? 'Allow only · Proxy active' : 'Domains and HTTP page rules active');
    });
    if (testMode) return setTimeout(ready, 50);
    closeExistingProxy().then(() => {
        const server = createFilteringProxyServer(targetHosts, targetUrls, mode, (err) => {
            if (server === proxyServer) {
                proxyServer = null;
                stopProxy();
                reportBlockerStatus('Failed', err.message);
            }
        });
        proxyServer = server;
        server.listen(PROXY_PORT, PROXY_HOST, () => {
            if (process.platform !== 'win32') return ready();
            try {
                if (!store) throw Error('Cannot save proxy recovery information.');
                windowsProxy(store).enable();
                refreshWindowsProxy();
                ready();
            } catch (error) {
                server.close();
                proxyServer = null;
                reportBlockerStatus('Failed', error.message);
            }
        });
    });
}

function stopProxy() {
    if (!testMode && store && process.platform === 'win32') {
        try {
            if (windowsProxy(store).restore()) refreshWindowsProxy();
        } catch (error) {
            reportBlockerStatus('Failed', 'Check Windows proxy settings. ' + error.message);
            return false;
        }
    }
    if (proxyServer) {
        proxyServer.disconnectClients();
        proxyServer.close();
        proxyServer = null;
    }
    return true;
}

function setMacProxy(enable, callback) {
    if (process.platform !== 'darwin') {
        if (callback) callback();
        return;
    }
    if (testMode) {
        if (!enable && !macProxyApplied) {
            if (callback) callback();
            return;
        }
        runElevated('set-mac-proxy', [{ enable, services: ['Wi-Fi'] }], (error) => {
            if (!error) macProxyApplied = Boolean(enable);
            if (callback) callback(error);
        });
        return;
    }

    let payload;
    try {
        const helper = macProxy(store);
        if (enable) {
            payload = helper.prepareEnable();
        } else {
            payload = helper.prepareDisable();
            if (!payload) {
                macProxyApplied = false;
                if (callback) callback();
                return;
            }
        }
    } catch (err) {
        if (callback) callback(err);
        return;
    }

    runElevated('set-mac-proxy', [payload], (error) => {
        if (error) {
            console.error('[BlockerService] Mac proxy elevation failed:', error.message);
        } else {
            macProxyApplied = Boolean(enable);
            if (!enable) {
                try { macProxy(store).clearBackup(); } catch (e) {}
            }
        }
        if (callback) callback(error);
    });
}

function applyDomainBlocks(domains, callback) {
    const inlineList = domains.join(',');
    if (inlineList.length <= INLINE_APPLY_CHAR_LIMIT) {
        runElevated('apply', [inlineList], callback);
        return;
    }

    const userDataDir = app.getPath('userData');
    const tempPath = path.join(userDataDir, `fokus_domains_${process.pid}_${Date.now()}.json`);
    fs.promises.mkdir(userDataDir, { recursive: true })
        .then(() => fs.promises.writeFile(tempPath, JSON.stringify(domains), { encoding: 'utf-8', mode: 0o600 }))
        .then(() => {
            runElevated('apply-file', [tempPath], (error) => {
                fs.promises.unlink(tempPath).catch(() => {});
                callback(error);
            });
        })
        .catch(err => callback(err));
}

function sanitizeRules(rules) {
    if (!rules || typeof rules !== 'object') {
        return {
            mode: 'block',
            domains: [],
            urls: [],
            rawDomains: [],
            rawUrls: [],
            active: false,
            alwaysRun: false
        };
    }

    const mode = rules.mode === 'allow' ? 'allow' : 'block';
    const active = Boolean(rules.active);
    const alwaysRun = Boolean(rules.alwaysRun);

    const domainSet = new Set();
    if (Array.isArray(rules.domains)) {
        for (const d of rules.domains.slice(0, 1000)) {
            if (typeof d !== 'string') continue;
            const host = normalizeHost(d);
            if (host) {
                domainSet.add(host);
                if (!host.startsWith('www.')) domainSet.add('www.' + host);
                else domainSet.add(host.replace(/^www\./, ''));
            }
        }
    }

    const urlList = [];
    if (Array.isArray(rules.urls)) {
        for (const u of rules.urls.slice(0, 1000)) {
            if (typeof u !== 'string') continue;
            let trimmed = u.trim();
            if (!trimmed || trimmed.length > 2048) continue;
            if (!/^https?:\/\//i.test(trimmed)) trimmed = 'https://' + trimmed;
            try {
                const parsed = new URL(trimmed);
                if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                    urlList.push(parsed.href);
                }
            } catch (e) {}
        }
    }

    const rawDomains = Array.isArray(rules.rawDomains)
        ? rules.rawDomains.filter(s => typeof s === 'string').slice(0, 1000)
        : [];
    const rawUrls = Array.isArray(rules.rawUrls)
        ? rules.rawUrls.filter(s => typeof s === 'string').slice(0, 1000)
        : [];

    return {
        mode,
        active,
        alwaysRun,
        domains: Array.from(domainSet).sort(),
        urls: urlList,
        rawDomains,
        rawUrls
    };
}

function toWebRequestPattern(urlStr) {
    try {
        const parsed = new URL(urlStr);
        const pathPart = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '/';
        const pattern = `${parsed.protocol}//${parsed.hostname}${pathPart}`;
        return pattern.endsWith('*') ? pattern : pattern + '*';
    } catch (e) {
        return null;
    }
}

function registerIpcHandlers() {
    if (handlersRegistered) return;
    handlersRegistered = true;

    ipcMain.on('update-blocker-rules', async (event, rules) => {
        if (!windowManager.isOriginSafe(event)) return;
        if (pendingRules || event.sender !== windowManager.mainWindow?.webContents) return;
        pendingRules = sanitizeRules(rules);
        await ensureStore();
        updateRules(pendingRules);
    });

    ipcMain.on('clear-all-blocks', async event => {
        if (!windowManager.isOriginSafe(event) || event.sender !== windowManager.mainWindow?.webContents || pendingRules) return;
        pendingRules = sanitizeRules({ mode: 'block', active: false, domains: [], urls: [] });
        updateRules(pendingRules);
    });

    ipcMain.on('blocker-start', (event, data) => {
        if (!windowManager.isOriginSafe(event)) return;
        windowManager.createPopupWindow(typeof data === 'string' ? data : data?.message, 10000, null, true);
    });

    ipcMain.on('blocker-stop', (event) => {
        if (!windowManager.isOriginSafe(event)) return;
        windowManager.forceKillFullscreen();
        if (windowManager.popupWindow && !windowManager.popupWindow.isDestroyed()) windowManager.popupWindow.close();
    });
}

async function init() {
    // Register IPC handlers synchronously so renderer messages are never missed on startup
    registerIpcHandlers();

    const activeStore = await ensureStore();
    if (activeStore) {
        if (!stopProxy()) return;
        const saved = activeStore.get('blocker-rules');
        if (saved && typeof saved === 'object') {
            blockerRules = sanitizeRules(saved);
        }
    }

    // Handle startup state & cleanup without unnecessary UAC prompts or race conditions
    if (blockerRules.active && blockerRules.alwaysRun && (blockerRules.domains.length > 0 || blockerRules.urls.length > 0)) {
        console.log('[BlockerService] Applying always-run rules on startup');
        pendingRules = blockerRules;
        updateRules(blockerRules);
    } else {
        // Ensure active state is reset to false on fresh start when alwaysRun is not enabled
        if (blockerRules.active) {
            blockerRules.active = false;
            if (activeStore) activeStore.set('blocker-rules', blockerRules);
        }
        // Recover orphaned macOS system proxy settings left behind by a prior crash or force-quit
        if (hasActiveMacProxy()) {
            console.log('[BlockerService] Startup cleanup: clearing leftover macOS system proxy');
            macProxyApplied = true;
            setMacProxy(false, (error) => {
                if (error) reportBlockerStatus('Failed', error.message);
            });
        }
        // Only run elevated clear on startup if leftover SuperFokus markers actually exist in hosts file
        if (hasActiveHostsBlocks()) {
            console.log('[BlockerService] Startup cleanup: removing leftover hosts file blocks');
            runElevated('clear', [], (error) => {
                if (error) {
                    blocksApplied = true;
                    reportBlockerStatus('Failed', error.message);
                } else {
                    blocksApplied = false;
                }
            });
        } else {
            blocksApplied = false;
        }
    }
}

function updateRules(rules) {
    const allHosts = new Set();
    const allUrls = new Set();

    if (Array.isArray(rules.domains)) {
        rules.domains.forEach(domain => {
            if (domain && typeof domain === 'string') allHosts.add(domain.trim().toLowerCase());
        });
    }

    if (Array.isArray(rules.urls)) {
        rules.urls.forEach(url => {
            if (url && typeof url === 'string') allUrls.add(url.trim());
        });
    }

    if (rules.active && !allHosts.size && !allUrls.size) {
        return reportBlockerStatus('Failed', 'Add a valid website or page before applying.');
    }
    if (!testMode && rules.active && (rules.mode === 'allow' || allUrls.size)) {
        try {
            if (!store) throw Error('Cannot save proxy recovery information.');
            if (process.platform === 'win32') windowsProxy(store).check();
            else if (process.platform === 'darwin') macProxy(store).check();
        } catch (error) {
            return reportBlockerStatus('Failed', error.message);
        }
    }
    // Electron internal Request interception
    const { session } = require('electron');
    if (session && session.defaultSession) {
        try {
            session.defaultSession.webRequest.onBeforeRequest(null);
        } catch (e) {
            console.error('[WebRequest Reset Error]', e);
        }
    }

    if (rules.mode === 'allow' && rules.active && (allHosts.size > 0 || allUrls.size > 0)) {
        const finishAllowMode = () => {
            startProxy(allHosts, allUrls, 'allow');
        };
        if (blocksApplied || hasActiveHostsBlocks()) {
            runElevated('clear', [], error => {
                if (error) return reportBlockerStatus('Failed', error.message);
                blocksApplied = false;
                finishAllowMode();
            });
        } else {
            finishAllowMode();
        }
    } else if (rules.mode === 'block' && rules.active && (allHosts.size > 0 || allUrls.size > 0)) {
        if (allUrls.size > 0 && session && session.defaultSession) {
            const urlFilters = Array.from(allUrls)
                .map(toWebRequestPattern)
                .filter(Boolean);
            if (urlFilters.length > 0) {
                try {
                    session.defaultSession.webRequest.onBeforeRequest({ urls: urlFilters }, (details, callback) => {
                        callback({ cancel: true });
                    });
                } catch (e) {
                    console.error('[WebRequest Apply Error]', e);
                }
            }
        }

        const domains = Array.from(allHosts);
        if (domains.length === 0 && !blocksApplied && !hasActiveHostsBlocks()) {
            // Only URL blocking requested, no hosts file modification needed
            startProxy(allHosts, allUrls, 'block');
            return;
        }

        applyDomainBlocks(domains, (error) => {
            if (error) {
                console.error('[BlockerService] apply domain blocks failed:', error);
                reportBlockerStatus('Failed', 'Failed to apply changes');
                return;
            }

            blocksApplied = domains.length > 0;

            if (allUrls.size > 0) {
                startProxy(allHosts, allUrls, 'block');
            } else {
                if (!stopProxy()) return;
                setMacProxy(false, error => {
                    if (error) return reportBlockerStatus('Failed', error.message);
                    reportBlockerStatus('On', 'Domains blocked successfully');
                });
            }
        });
    } else {
        if (!stopProxy()) return;
        setMacProxy(false, error => {
            if (error) return reportBlockerStatus('Failed', error.message);
            if (blocksApplied || hasActiveHostsBlocks()) {
                runElevated('clear', [], (error) => {
                    if (error) return reportBlockerStatus('Failed', error.message);
                    blocksApplied = false;
                    reportBlockerStatus('Off', 'Blocks cleared');
                });
            } else {
                reportBlockerStatus('Off', 'Blocks cleared');
            }
        });
    }
}

function needsAsyncCleanup() {
    if (blocksApplied || hasActiveHostsBlocks()) return true;
    if (process.platform === 'darwin' && (macProxyApplied || hasActiveMacProxy())) return true;
    return false;
}

function emergencyCleanupSync() {
    try { stopProxy(); } catch (e) {}
    if (!testMode && process.platform === 'darwin' && (macProxyApplied || hasActiveMacProxy())) {
        try { macProxy(store).emergencyDisableSync(); } catch (e) {}
    }
}

function cleanup(callback) {
    if (blockerRules.active && !blockerRules.alwaysRun) {
        blockerRules.active = false;
        if (store) {
            try { store.set('blocker-rules', blockerRules); } catch (e) {}
        }
    }
    stopProxy();
    setMacProxy(false, () => {
        if (blocksApplied || hasActiveHostsBlocks()) {
            runElevated('clear', [], () => {
                blocksApplied = false;
                if (callback) callback();
            });
            return true;
        }
        if (callback) callback();
        return false;
    });
    return true;
}

// Used by "Delete all data": forget every rule and undo any hosts/proxy changes.
function resetAll(callback) {
    blockerRules = sanitizeRules({ mode: 'block', active: false, alwaysRun: false, domains: [], urls: [] });
    pendingRules = null;
    cleanup(() => {
        blockerStatus = 'Off';
        if (callback) callback();
    });
}

async function toggleActive() {
    if (pendingRules) return { toggled: false, reason: 'pending' };
    const nextActive = !blockerRules.active;
    if (nextActive && blockerRules.domains.length === 0 && blockerRules.urls.length === 0) {
        return { toggled: false, reason: 'empty' };
    }
    await ensureStore();
    pendingRules = sanitizeRules({ ...blockerRules, active: nextActive });
    updateRules(pendingRules);
    return { toggled: true, active: nextActive };
}

module.exports = {
    init,
    cleanup,
    resetAll,
    toggleActive,
    runElevated,
    stopProxy,
    setMacProxy,
    needsAsyncCleanup,
    emergencyCleanupSync,
    createFilteringProxyServer,
    parseConnectAuthority,
    parseHostHeader,
    isSelfProxyTarget,
    getBlocksApplied: () => blocksApplied,
    getStatus: () => pendingRules ? 'Pending' : blockerStatus
};
