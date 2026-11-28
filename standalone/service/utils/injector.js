// The TizenBrew-way of TizenTube. Uses CDP and SDB to inject the userscript.

const adbhost = require('adbhost');
const CDP = require('chrome-remote-interface');
const fetch = require('node-fetch');
const { log } = require('./log.js');


var isConnecting = false;
// Set when attaching failed, so the page opens YouTube through the proxy instead of relaunching again.
var debuggerFailed = false;

// The app as the TV sees it, through the TV's REST API (the same API the TV uses to close apps).
function appId() {
    return tizen.application.getAppInfo().packageId + '.TizenTubeStandalone';
}
function appState() {
    return fetch('http://127.0.0.1:8001/api/v2/applications/' + appId(), { timeout: 2000 })
        .then(r => r.json()).then(j => ({ running: !!j.running, visible: !!j.visible }))
        .catch(() => ({ running: null, visible: null }));
}
function closeApp() {
    return fetch('http://127.0.0.1:8001/api/v2/applications/' + appId(), { method: 'DELETE', timeout: 3000 })
        .then(r => log('app: closed through the REST API (' + r.status + ')'))
        .catch(e => log('app: REST close failed: ' + (e && e.message || e)));
}
function waitUntilClosed(ms) {
    const until = Date.now() + ms;
    const check = () => appState().then(s => {
        if (s.running === false || s.running === null) return s;
        if (Date.now() >= until) return s;
        return new Promise(r => setTimeout(r, 300)).then(check);
    });
    return check();
}
// On Tizen 10 an exited page can stay "running, not visible": then the TV refuses the debug launch
// and won't open the app either. Make sure it is really gone before relaunching it.
function ensureClosed() {
    return waitUntilClosed(3000).then(s => {
        if (s.running !== true) return;
        log('app: still running after exit (visible: ' + s.visible + '), closing it');
        return closeApp().then(() => waitUntilClosed(5000)).then(s2 => {
            if (s2.running === true) log('app: still running after REST close');
        });
    });
}
const isTizen3 = tizen.systeminfo.getCapability('http://tizen.org/feature/platform.version').startsWith('3.0');

// Attaches to the app that was relaunched in debug mode and opens YouTube TV with the userscript.
// Like TizenBrew, retry the attach (up to 15 times, 750 ms apart): right after the relaunch the
// debugger often isn't ready yet, and without an error handler a failed attach left the service
// "connecting" forever.
function connectToDebugger(host, port, args, attempts = 1) {
    const retry = (why) => {
        log(`debugger: attach ${attempts}/15 to ${host}:${port} failed: ${why}`);
        if (attempts >= 15) { isConnecting = false; debuggerFailed = true; return log('debugger: giving up'); }
        setTimeout(() => connectToDebugger(host, port, args, attempts + 1), 750);
    };
    try {
        CDP({ host, port, local: true }, client => {
            // Stay "connecting" until YouTube has opened: the relaunched app runs the start page
            // again, and if it saw isConnecting=false it would ask for another relaunch and exit.
            log('debugger: attached on port ' + port);
            const doneConnecting = setTimeout(() => {
                if (isConnecting) { isConnecting = false; log('debugger: YouTube did not open within 30 s'); }
            }, 30000);
            client.Runtime.enable().catch(e => log('cdp: ' + e.message));
            client.Page.enable().catch(e => log('cdp: ' + e.message));

            client.on('Runtime.executionContextCreated', m => {
                fetch('https://cdn.jsdelivr.net/npm/@foxreis/tizentube/dist/userScript.js').then(res => res.text()).then(modFile => {
                    return client.Runtime.evaluate({ expression: modFile, contextId: m.context.id });
                }).catch(e => {
                    log('userscript: failed: ' + (e && e.message || e));
                    client.Runtime.evaluate({ expression: 'alert("Failed to request to JSDelivr CDN.")', contextId: m.context.id }).catch(() => { });
                });
            });

            client.on('disconnect', () => {
                log('debugger: disconnected');
                // Lost before YouTube opened: don't relaunch again, let the page open it without the debugger.
                if (isConnecting) { isConnecting = false; debuggerFailed = true; clearTimeout(doneConnecting); }
            });

            client.on('Page.frameNavigated', m => {
                if (m.frame.parentId) return;
                log('page: navigated to ' + m.frame.url.slice(0, 120));
                if (m.frame.url.indexOf('youtube.com') !== -1 && isConnecting) {
                    isConnecting = false;
                    clearTimeout(doneConnecting);
                }
            });
            client.Page.setBypassCSP({ enabled: true }).catch(e => log('cdp: ' + e.message));
            client.Page.navigate({ url: `https://youtube.com/tv?additionalDataUrl=http%3A%2F%2Flocalhost%3A8085%2Fdial%2Fapps%2FYouTube${args ? `&${args}` : ''}` })
                .then(() => log('page: navigate to YouTube sent'))
                .catch(e => log('cdp navigate: ' + e.message));
        }).on('error', err => retry(err && err.message || err));
    } catch (e) {
        retry(e && e.message || e);
    }
}

// Retries a few times (the TV's REST API can be slow right after boot), then gives up instead of
// retrying forever and leaving the page's request hanging.
function canConnectToDaemon(tries = 10) {
    return fetch('http://127.0.0.1:8001/api/v2/', { timeout: 3000 }).then(res => res.json())
        .then(json => {
            return { canConnectToDaemon: (json.device.developerIP === '127.0.0.1' || json.device.developerIP === '1.0.0.127') && json.device.developerMode === '1', ip: json.device.ip, isConnecting, debuggerFailed }
        }).catch(e => {
            if (tries <= 1) {
                log('REST API 8001 not answering: ' + (e && e.message || e));
                return { canConnectToDaemon: false, ip: null, isConnecting, debuggerFailed, restApiFailed: true };
            }
            return new Promise(resolve => setTimeout(resolve, 500)).then(() => canConnectToDaemon(tries - 1));
        });
}

function startDebugger(args) {
    return canConnectToDaemon().then(res => {
        if (!res.canConnectToDaemon) return false;
        return ensureClosed().then(() => launchInDebug(res, args));
    });
}

function launchInDebug(res, args) {
    {
        const client = adbhost.createConnection({ host: '127.0.0.1', port: 26101 });

        // Always close the sdb connection when done. It used to be closed only after a successful
        // launch; after "launch failed" it stayed open and blocked sdb for other tools (Apps2Samsung
        // then reported developer mode as off) until the TV was restarted.
        let closed = false;
        const closeSdb = () => {
            if (closed) return;
            closed = true;
            try { client._stream.end(); } catch (e) { }
            setTimeout(() => { try { client._stream.destroy(); } catch (e) { } }, 2000);
        };

        // Don't stay "connecting" forever if the relaunch never reports a debug port.
        const giveUp = setTimeout(() => {
            closeSdb();
            if (isConnecting) { isConnecting = false; debuggerFailed = true; log('debugger: no debug port after 20 s'); }
        }, 20000);
        client._stream.on('error', e => { isConnecting = false; debuggerFailed = true; clearTimeout(giveUp); closeSdb(); log('sdb: ' + (e && e.message || e)); });
        client._stream.on('connect', () => {
            log('sdb: connected, launching app in debug mode');
            const packageId = tizen.application.getAppInfo().packageId;
            isConnecting = true;
            const shellCmd = client.createStream(`shell:0 debug ${packageId}.TizenTubeStandalone${isTizen3 ? ' 0' : ''}`);
            shellCmd.on('data', (data) => {
                const dataString = data.toString();
                log('sdb: ' + dataString.trim().slice(0, 120));
                if (dataString.includes('debug')) {
                    clearTimeout(giveUp);
                    const port = Number(dataString.substr(dataString.indexOf(':') + 1, 6).replace(' ', ''));
                    connectToDebugger(res.ip, port, args);
                    setTimeout(closeSdb, 1000);
                } else if (/fail/i.test(dataString)) {
                    // The TV refused the debug launch; open YouTube without the debugger instead.
                    clearTimeout(giveUp);
                    isConnecting = false;
                    debuggerFailed = true;
                    closeSdb();
                }
            });
        });

        return true;
    }
}

module.exports = {
    startDebugger,
    canConnectToDaemon,
    appState,
    closeApp
};