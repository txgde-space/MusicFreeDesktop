// Scoped to the window manager by webpack. Other Electron imports stay untouched.
import {
    app,
    BrowserWindow as Window,
    screen,
    type BrowserWindowConstructorOptions,
} from 'electron';
import { useWayland } from './linux-display.cjs';

export { app, screen, Menu, nativeImage, MessagePortMain } from 'electron';

let available = useWayland && !app.commandLine.hasSwitch('disable-layer-shell');
export function disableLayers() {
    available = false;
}

export function wantsLayer(pinned: boolean) {
    return available && pinned;
}

// Offscreen rendering is a creation-time option. Keep the normal window for
// unpinned lyrics, the main UI, X11 and systems without the helper.
export const BrowserWindow = new Proxy(Window, {
    construct(target, [options]: [BrowserWindowConstructorOptions]) {
        if (options?.transparent && options.skipTaskbar && wantsLayer(!!options.alwaysOnTop)) {
            options = {
                ...options,
                show: false,
                webPreferences: {
                    ...options.webPreferences,
                    backgroundThrottling: false,
                    offscreen: { deviceScaleFactor: screen.getPrimaryDisplay().scaleFactor },
                },
            };
        }
        return new target(options);
    },
});
