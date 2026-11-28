"use strict";

// TizenTube Standalone service

const express = require('express');
const app = express();
const PORT = 8100;
const fetch = require('node-fetch');
const cobaltSetup = require('./utils/cobaltSetup.js');
const startServer = require('./utils/cobaltProxyServer.js');
const URL = require('url');
const injector = require('./utils/injector.js');
const { log, lines: logLines, version: serviceVersion } = require('./utils/log.js');

app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, PATCH, DELETE');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }
    next();
});

// Version only, without asking the TV about developer mode (used on Tizen 9 and 10).
app.get('/tizentube/version', (req, res) => {
    res.json({ serviceVersion });
});

app.get('/tizentube/getState', (req, res) => {
    injector.canConnectToDaemon().then(r => {
        r.serviceVersion = serviceVersion;
        res.json(r);
    });
});

// YouTube is closing the app. The proxied page has no tizen API, so YouTube calls window.close(),
// and on Tizen 10 that can freeze the app (still running, on screen or hidden) until the TV
// restarts. The page hook doesn't call window.close(); the app is closed here through the TV's
// REST API instead, the same way the TV closes apps itself.
let closing = false;
app.get('/tizentube/exiting', (req, res) => {
    res.end();
    log('page: YouTube is closing the app (' + String(req.query.how || '?').slice(0, 40) + ')');
    if (closing) return;
    closing = true;
    setTimeout(() => {
        injector.closeApp()
            .then(() => new Promise(r => setTimeout(r, 1500)))
            .then(() => injector.appState())
            .then(s => log('app after close: running ' + s.running + ', visible ' + s.visible))
            .catch(() => { })
            .then(() => { closing = false; });
    }, 200);
});

app.get('/tizentube/log', (req, res) => {
    res.json(logLines);
});

// The page asks for this and then exits. Like TizenBrew, wait a moment for it to close and then
// relaunch it in debug mode. The old code polled getAppsContext every 50 ms until the app was gone,
// which may never happen on Tizen 10 (a closed app can stay listed) and kept the service busy.
let debuggerPending = false;
app.get('/tizentube/debugger', (req, res) => {
    const args = req.originalUrl.split('?')[1] || '';
    res.json({ ok: !debuggerPending });
    if (debuggerPending) return log('debugger: already pending, ignored');
    debuggerPending = true;
    log('debugger: page asked for debug relaunch');
    setTimeout(() => {
        injector.startDebugger(args).then(started => {
            log('debugger: ' + (started ? 'relaunch requested' : 'developer mode not usable'));
        }).catch(e => log('debugger: failed: ' + (e && e.message || e)))
          .then(() => setTimeout(() => { debuggerPending = false; }, 15000));
    }, 1000);
});

// Added to the proxied YouTube page: tells the service when YouTube closes the app (window.close,
// or exit/hide of the Tizen application if tizen is available on the page).
const pageHooks = `<script>(function () {
    function exiting(how) {
        try { var x = new XMLHttpRequest(); x.open('GET', '/tizentube/exiting?how=' + encodeURIComponent(how), false); x.send(); } catch (e) { }
    }
    // Don't call the real window.close(): it can freeze the app on Tizen 10. The service closes it.
    window.close = function () { exiting('window.close'); };
    function hook() {
        if (typeof tizen === 'undefined' || !tizen.application) return false;
        try {
            var A = tizen.application.getCurrentApplication(), P = Object.getPrototypeOf(A);
            ['exit', 'hide'].forEach(function (n) {
                var o = P[n] || A[n];
                if (typeof o !== 'function') return;
                var w = function () { exiting('app.' + n); return o.apply(this, arguments); };
                try { P[n] = w; } catch (e) { }
                try { A[n] = w; } catch (e) { }
            });
        } catch (e) { }
        return true;
    }
    if (!hook()) {
        var t = setInterval(function () { if (hook()) clearInterval(t); }, 500);
        setTimeout(function () { clearInterval(t); }, 20000);
    }
})();</script>`;

app.all('*', (req, res) => {
    const isCorsBypass = req.path.indexOf('/cors-bypass/') === 0;

    let targetUrl;
    if (isCorsBypass) {
        const rawTarget = req.url.substring('/cors-bypass/'.length);
        targetUrl = rawTarget.indexOf('http') === 0 ? rawTarget : `https://${rawTarget}`;
    } else {
        targetUrl = `https://www.youtube.com${req.url}`;
    }

    const headers = {};
    for (const key in req.headers) {
        if (Object.prototype.hasOwnProperty.call(req.headers, key)) {
            if (key === 'cookie') {
                headers[key] = req.headers[key]
                    .replace(/__LocalSecure-/g, '__Secure-')
                    .replace(/__LocalHost-/g, '__Host-');
                continue;
            }
            headers[key] = req.headers[key]
        }
    }

    try {
        const parsedUrl = URL.parse(targetUrl);
        headers['host'] = parsedUrl.host;
    } catch (e) {
        headers['host'] = isCorsBypass ? 'www.youtube.com' : 'www.youtube.com';
    }

    headers['origin'] = 'https://www.youtube.com';
    if (headers['referer']) {
        headers['referer'] = 'https://www.youtube.com/tv';
    }

    headers['accept-encoding'] = 'gzip, deflate';

    const hasBody = ['POST', 'PUT', 'PATCH'].indexOf(req.method) !== -1;
    const fetchOptions = {
        method: req.method,
        headers: headers,
        body: hasBody ? req : undefined,
        redirect: 'manual'
    };

    fetch(targetUrl, fetchOptions)
        .then((response) => {
            if (req.method === 'OPTIONS') {
                res.status(200);
            } else {
                res.status(response.status);
            }

            const headerKeys = response.headers.raw();
            for (const key in headerKeys) {
                if (Object.prototype.hasOwnProperty.call(headerKeys, key)) {
                    const lowerKey = key.toLowerCase();
                    const skipHeaders = ['content-encoding', 'content-length', 'transfer-encoding', 'content-security-policy', 'alt-svc'];
                    if (isCorsBypass) skipHeaders.push('access-control-allow-origin');

                    if (skipHeaders.indexOf(lowerKey) !== -1) continue;

                    const value = response.headers.get(key);
                    if (lowerKey === 'set-cookie') {
                        const rawCookies = headerKeys[key];
                        if (Array.isArray(rawCookies)) {
                            const modifiedCookies = rawCookies.map(cookieStr => {
                                return cookieStr
                                    .replace(/^__Secure-/i, '__LocalSecure-')
                                    .replace(/^__Host-/i, '__LocalHost-')
                                    .replace(/Domain=[^;]+/i, 'Domain=localhost')
                                    .replace(/;\s*Secure/i, '')
                                    .replace(/;\s*SameSite=None/i, '')
                                    .replace(/;\s*;/g, ';')
                                    .replace(/;\s*$/, '');
                            });
                            res.setHeader('Set-Cookie', modifiedCookies);
                            continue;
                        }
                    }

                    res.setHeader(key, value);
                }
            }

            res.setHeader('Access-Control-Allow-Origin', '*');

            const contentType = response.headers.get('content-type') || '';

            if (contentType.indexOf('text/html') !== -1 ||
                contentType.indexOf('application/json') !== -1 ||
                contentType.indexOf('javascript') !== -1 ||
                contentType.indexOf('text/css') !== -1) {

                return response.text().then((text) => {
                    if (req.url.indexOf('/tv') === 0 && req.url.indexOf('/tv_config') === -1) {
                        log('proxy: served ' + req.url.split('?')[0] + ' with the userscript');
                        // Insert the userscript for TizenTube
                        text += pageHooks;
                        text += `<script src="https://cdn.jsdelivr.net/npm/@foxreis/tizentube/dist/userScript.js?ver=${Date.now()}"></script>`;
                    }

                    const proxyPrefix = `http://localhost:${PORT}/cors-bypass/`;

                    // Rewrite rules for replacing URLs so CORS and presumably YT is happy.
                    text = text.replace(/https:\/\/([a-zA-Z0-9-.]+)\.googlevideo\.com/g, `${proxyPrefix}https://$1.googlevideo.com`);
                    text = text.replace(/https:\\\/\\\/([a-zA-Z0-9-.]+)\.googlevideo\.com/g, `http:\\\/\\\/localhost:${PORT}\\\/cors-bypass\\\/https:\\\/\\\/$1.googlevideo.com`);
                    text = text.replace(/"\/\/([a-zA-Z0-9-.]+)\.googlevideo\.com/g, `"${proxyPrefix}https://$1.googlevideo.com`);

                    text = text.replace(/https:\/\/www\.gstatic\.com/g, `${proxyPrefix}https://www.gstatic.com`);
                    text = text.replace(/http:\/\/www\.gstatic\.com/g, `${proxyPrefix}https://www.gstatic.com`);
                    text = text.replace(/"\/\/www\.gstatic\.com/g, `"${proxyPrefix}https://www.gstatic.com`);
                    text = text.replace(/\(\/\/www\.gstatic\.com/g, `(${proxyPrefix}https://www.gstatic.com`);

                    text = text.replace(/https:\/\/yt3\.ggpht\.com/g, `${proxyPrefix}https://yt3.ggpht.com`);

                    text = text.replace(/https:\/\/clients1\.google\.com/g, `${proxyPrefix}https://clients1.google.com`);
                    text = text.replace(/http:\/\/clients1\.google\.com/g, `${proxyPrefix}https://clients1.google.com`);
                    text = text.replace(/"\/\/clients1\.google\.com/g, `"${proxyPrefix}https://clients1.google.com`);

                    text = text.replace('Set(["www.youtube.com","accounts.google.com"]);', 'Set(["www.youtube.com", "accounts.google.com", "localhost"]);');
                    text = text.replace(/:document\.location\.toString\(\)/g, ':document.location.toString().replace("http://localhost:${PORT}", "https://www.youtube.com")');
                    text = text.replace(/euri:[^,]+,/g, 'euri:document.location.toString().replace("http://localhost:${PORT}", "https://www.youtube.com"),')
                    text = text.replace(/https:\/\/s\.youtube\.com/g, `${proxyPrefix}https://s.youtube.com`);
                    text = text.replace(/redirector.googlevideo.com/g, `${proxyPrefix}https://redirector.googlevideo.com`);
                    text = text.replace(/this.scheme="https"/, 'this.scheme="http"');
                    text = text.replace(/https\:\/\/jnn-pa.googleapis.com/g, `${proxyPrefix}https://jnn-pa.googleapis.com`);
                    text = text.replace(/https:\/\/yt3\.googleusercontent\.com/g, `${proxyPrefix}https://yt3.googleusercontent.com`);
                    text = text.replace(/"\/\/yt3\.googleusercontent\.com/g, `"${proxyPrefix}https://yt3.googleusercontent.com`);

                    // In order to fix history not working
                    text = text.replace(/=window\.location\.href;/, '=window.location.href.replace("http://localhost:${PORT}", "https://www.youtube.com");')
                    text = text.replace(/=document\.location\.href/, '=document.location.href.replace("http://localhost:${PORT}", "https://www.youtube.com")')

                    res.send(text);
                });
            } else {
                if (response.body) {
                    response.body.pipe(res);
                } else {
                    res.end();
                }
            }
        })
        .catch((error) => {
            console.error(`Proxy Error for [${targetUrl}]: ${error}`);
            log('proxy error: ' + String(targetUrl).slice(0, 100) + ': ' + error);
            console.error(error.stack)
            if (!res.headersSent) {
                res.status(500).send('Proxy Connection Broken');
            }
        });
});

app.listen(PORT, '127.0.0.1', () => log('listening on ' + PORT));

process.on('uncaughtException', e => log('uncaught: ' + (e && e.stack || e)));


// The build without Cobalt (TizenTubeOld / TizenTube-Tizen9-10) has no nativeID metadata. It never
// opens Cobalt, so don't copy Cobalt's content or run the Cobalt proxy on 8101 there.
function isCobaltBuild() {
    try {
        const appId = tizen.application.getAppInfo().packageId + '.TizenTubeStandalone';
        return tizen.application.getAppMetaData(appId)
            .some(m => m.key === 'http://samsung.com/tv/metadata/nativeID');
    } catch (e) {
        log('metadata check failed, assuming Cobalt build: ' + (e && e.message || e));
        return true;
    }
}

try {
    const cobaltBuild = isCobaltBuild();
    log(cobaltBuild ? 'Cobalt build' : 'build without Cobalt, skipping Cobalt setup');
    if (cobaltBuild && cobaltSetup()) {
        log('cobalt content ready, starting proxy on 8101');
        startServer();
    } else {
        // The DIAL server (../../../dist/service.js) is built outside standalone/ and never ends up
        // in the .wgt, and the bundler baked the build machine's absolute path into this require,
        // so it could never load. Leave it out instead of failing on it.
        log('Cobalt not used; DIAL server is not part of the standalone build');
    }
} catch (e) {
    log('setup failed: ' + (e && e.message || e));
}

// To avoid issues on newer versions of Tizen.
module.exports = {
    onStart: () => {},
    onRequest: () => {},
    onStop: () => {}
};