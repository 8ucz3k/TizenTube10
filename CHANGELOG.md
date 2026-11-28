# Changelog

## v2.2.0

This release has one file: **TizenTube-Tizen9-10.wgt**, for Samsung TVs with Tizen 9 and 10 (2025 and 2026). The Cobalt builds and the build for older TVs are no longer part of this fork's releases.

### Fixed
- TizenTube opens again after you leave it with Back and use another app. On Tizen 10, YouTube's `window.close()` froze the app until the TV restarted; TizenTube now closes the app through the TV's own API instead.
- TizenTube opens YouTube through its service's proxy on Tizen 9 and 10 and no longer relaunches itself in debug mode, which the TV often refused. Developer mode is no longer needed after installing.
- The service no longer gets stuck while connecting, and always closes its sdb connection, which could block Apps2Samsung until the TV restarted.

### Added
- The loading screen shows what TizenTube is doing, and the service log if starting takes long.
- If an older TizenTube service is still running after an update, the loading screen asks you to restart the TV.

### Notes
- After installing or updating, restart the TV once (hold the power button until you see the startup logo).
- Uninstall an older TizenTube (Cobalt build or TizenTube Starter) before installing.

## v2.1.3

### Fixed
- Standalone TizenTube now starts its service on Tizen 9 and Tizen 10 by itself, through `wrt:service`, the same way TizenBrew does. Install **TizenTube-Tizen9-10.wgt** on these TVs (the same build as TizenTubeOld.wgt, without Cobalt).

### Removed
- TizenTube Starter is no longer part of the release. If you installed it, uninstall it.

The Cobalt builds still can't start their proxy on Tizen 9 and 10, because the TV opens Cobalt directly and never runs TizenTube's own page.

## v2.1.2

### Fixed
- TizenTube on Tizen 9 and Tizen 10 (2025 and 2026 TVs). On these TVs also install **TizenTubeStarter.wgt** and always open **TizenTube Starter**: it starts the proxy service through `wrt:service`, waits for it and opens TizenTube.
- The proxy stays alive on Tizen 10 after other apps are used.
- TizenTube runs on its own Cobalt app, so a preloaded stock YouTube no longer opens in its place. You need to sign in to YouTube once more after updating.

### Tizen 10
Cobalt can't reach the default proxy address there. Use **TizenTubeCobaltTizenTubeProxyAddress.wgt** and make `tizentube` resolve to your TV's IP address, or build with your TV's address. See docs/README.md.

Based on the work of maxouxx, Luis Quezada and Kirill Chuprov. This build has not been tested on a TV yet.
