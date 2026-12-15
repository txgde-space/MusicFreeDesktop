// Run before the upstream main entry for both Forge and packaged builds.
let useWayland = false;
if (process.platform === 'linux') {
    const { commandLine } = require('electron').app;
    const platform = commandLine.getSwitchValue('ozone-platform');
    const session = process.env.XDG_SESSION_TYPE?.toLowerCase();
    const waylandSession = session === 'wayland' || (!session && process.env.WAYLAND_DISPLAY);
    useWayland = platform === 'wayland' || ((!platform || platform === 'auto') && waylandSession);

    if (useWayland) {
        if (!platform) commandLine.appendSwitch('ozone-platform', 'wayland');

        // Niri exposes Fcitx5 (including Rime) through text-input-v3.
        if (!commandLine.hasSwitch('disable-wayland-ime')) {
            if (!commandLine.hasSwitch('enable-wayland-ime')) {
                commandLine.appendSwitch('enable-wayland-ime');
            }
            if (!commandLine.hasSwitch('wayland-text-input-version')) {
                commandLine.appendSwitch('wayland-text-input-version', '3');
            }
        }
    }
}

module.exports = { useWayland };
