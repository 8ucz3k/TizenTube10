// Short in-memory log of what the service did. The loading screen shows it (GET /tizentube/log)
// when starting takes long, since there is no other way to see it on the TV.
const lines = [];
const startedAt = Date.now();
let version = 'unknown';
try { version = tizen.application.getAppInfo().version; } catch (e) { }

function log(msg) {
    lines.push(`[+${((Date.now() - startedAt) / 1000).toFixed(1)}s] ${msg}`);
    if (lines.length > 40) lines.shift();
}

log('service started, version ' + version);

module.exports = { log, lines, version };
