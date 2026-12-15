/** Optional Layer Shell presentation for the existing auxiliary renderers. */
import type { BrowserWindow, NativeImage } from 'electron';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import path from 'node:path';
import windowManager from '@main/core/windowManager';
import appConfig from '@infra/appConfig/main';
import type { ConfigSource, IAppConfig } from '@appTypes/infra/appConfig';
import { disableLayers, wantsLayer } from './linux-window';

type Kind = 'lyric' | 'minimode';

if (wantsLayer(true)) {
    // Upstream uses visibility to decide whether it can exit mini mode.
    const isVisible = windowManager.isWindowVisible.bind(windowManager);
    windowManager.isWindowVisible = (kind) =>
        isVisible(kind) || !!windowManager.__getWindowUnsafe(kind)?.webContents.isOffscreen();

    windowManager.on('create', ({ windowType }) => {
        if (windowType === 'main') return;
        const win = windowManager.__getWindowUnsafe(windowType);
        if (win?.webContents.isOffscreen()) attachLayer(win, windowType);
    });

    appConfig.onConfigUpdated((patch) => {
        if (!('lyric.alwaysOnTop' in patch)) return;
        const win = windowManager.__getWindowUnsafe('lyric');
        if (
            win &&
            win.webContents.isOffscreen() !== wantsLayer(patch['lyric.alwaysOnTop'] !== false)
        ) {
            // Let this config update finish before swapping window types.
            setImmediate(() => reopen(win, 'lyric'));
        }
    });
}

function reopen(win: BrowserWindow, kind: Kind) {
    if (win.isDestroyed() || windowManager.__getWindowUnsafe(kind) !== win) return;
    win.destroy();
    windowManager.showWindow(kind);
}

function attachLayer(win: BrowserWindow, kind: Kind) {
    const lyric = kind === 'lyric';
    const key = lyric ? 'private.lyricWindowPosition' : 'private.minimodeWindowPosition';
    const view = win.webContents;
    const position = appConfig.getConfigByKey(key);
    const child = spawn(
        '/usr/bin/python3',
        [
            '-I',
            path.join(globalThis.globalContext.appPath.res, 'linux', 'layer.py'),
            kind,
            String(position?.x ?? -1),
            String(position?.y ?? -1),
        ],
        { env: { ...process.env, GDK_BACKEND: 'wayland' }, stdio: ['pipe', 'pipe', 'inherit'] },
    );
    const lines = createInterface({ input: child.stdout });
    let ended = false;
    let busy = false;
    let pending: NativeImage | undefined;
    const timeout = setTimeout(fallback, 5000);

    function finish() {
        ended = true;
        clearTimeout(timeout);
        lines.close();
        appConfig.offConfigUpdated(update);
        child.stdin.destroy();
        child.kill();
    }
    function fallback() {
        if (ended || win.isDestroyed()) return;
        disableLayers();
        reopen(win, kind);
    }
    win.once('closed', finish);
    child.once('error', fallback);
    child.once('exit', fallback);
    child.stdin.on('error', fallback);
    child.stdout.on('error', fallback);

    // Backpressure: one pixel buffer in flight and the newest pending frame.
    function frame(image: NativeImage) {
        if (ended || win.isDestroyed() || image.isEmpty()) return;
        if (busy) {
            pending = image;
            return;
        }
        const [w, h] = win.getContentSize();
        // Keep the original pixel density; input and layer margins use logical units.
        const scaleFactor = image.getScaleFactors()[0] ?? 1;
        const size = image.getSize(scaleFactor);
        const pixels = image.toBitmap({ scaleFactor });
        if (pixels.length !== size.width * size.height * 4) return;
        busy = true;
        child.stdin.write(`frame ${w} ${h} ${size.width} ${size.height}\n`);
        child.stdin.write(pixels);
    }

    function sendLock() {
        const locked = lyric && appConfig.getConfigByKey('lyric.lockLyric');
        child.stdin.write(locked ? 'lock 1\n' : 'lock 0\n');
    }
    function update(patch: IAppConfig, _: IAppConfig, source: ConfigSource) {
        if (ended || !lyric) return;
        if ('lyric.lockLyric' in patch) sendLock();
        // The toolbar writes this key after horizontal centering.
        if (source === 'renderer' && key in patch) child.stdin.write('center\n');
    }

    lines.on('line', (line) => {
        if (ended || win.isDestroyed() || view.isDestroyed()) return;
        const [event, a, b] = line.split(' ');
        if (event === 'ready') {
            sendLock();
            appConfig.onConfigUpdated(update);
            view.setFrameRate(30);
            view.on('paint', (_event, _dirty, image) => frame(image));
            view.invalidate();
        } else if (event === 'mapped') {
            clearTimeout(timeout);
        } else if (event === 'ack') {
            busy = false;
            if (pending) {
                const next = pending;
                pending = undefined;
                frame(next);
            }
        } else {
            const x = Number(a),
                y = Number(b);
            if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return;
            if (event === 'position') {
                void appConfig.setConfig({ [key]: { x, y } });
            } else if (event === 'move' || event === 'click' || event === 'leave') {
                view.sendInputEvent({ type: event === 'leave' ? 'mouseLeave' : 'mouseMove', x, y });
                if (event === 'click') {
                    for (const type of ['mouseDown', 'mouseUp'] as const) {
                        view.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 });
                    }
                }
            }
        }
    });
}
