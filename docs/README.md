# TizenTube Installation Guide (Tizen 9 and 10)

This fork releases one file, **TizenTube-Tizen9-10.wgt**, for Samsung TVs with Tizen 9 and 10 (2025 and 2026 models). For older TVs use the original [TizenTube](https://github.com/reisxd/TizenTube) releases.

On Tizen 9 and 10 the TV doesn't start TizenTube's service at boot, so the Cobalt builds show "A network error has occured". TizenTube-Tizen9-10.wgt is a web app instead: when you open it, it starts its own service through `wrt:service` and opens YouTube TV with TizenTube through the service's proxy. It doesn't need developer mode once it is installed.

## Installation

### Using Apps2Samsung

1. Download **TizenTube-Tizen9-10.wgt** from the latest release.
2. Download the latest release of Apps2Samsung from [here](https://github.com/Apps2Samsung/Apps2Samsung/releases) and install it on your computer or Android phone.
3. Set the developer mode Host PC IP to your PC's or phone's IP:
    - Open **Apps** on your Samsung TV and enter `12345` using your remote control.
    - Switch **Developer mode** to **On**, and under **Host PC IP** enter your PC's or phone's IP.
    - Click **OK** and restart the TV by holding the power button on your remote until you see the startup logo.
4. If you have an older TizenTube installed (a Cobalt build or TizenTube Starter), uninstall it first.
5. Open Apps2Samsung and select your TV. In the settings (gear icon) enable "Force Samsung Certificate" and "Partner Signing" (on Android: Certificate → Partner, and "Force Samsung Certificate").
6. In the Release dropdown choose "Custom WGT File", select TizenTube-Tizen9-10.wgt and click **Install**.
7. Restart the TV once more (hold the power button). This makes sure the new TizenTube service runs.

### Updating

Install the new TizenTube-Tizen9-10.wgt the same way and **restart the TV afterwards**. The TV keeps the old TizenTube service running until it restarts; TizenTube tells you so on its loading screen if that happens.

## Troubleshooting

- **"An old TizenTube service … is still running"**: restart the TV by holding the power button until you see the startup logo.
- **The loading screen stays for long**: the service log is shown under the progress bar after a few seconds. Restart the TV and try again; if it keeps happening, report it with a photo of that screen.
- **Installation fails with a certificate error**: uninstall the TizenTube that is on the TV, then install again.
- You're not connected to the internet.
