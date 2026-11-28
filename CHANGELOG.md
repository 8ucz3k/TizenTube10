# Changelog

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
