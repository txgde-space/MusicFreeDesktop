import type { BrowserWindow } from 'electron';
import upstream from '../src/infra/windowDrag/main';
import { useWayland } from './linux-display.cjs';

// The compositor owns the move operation. Keep the toolbar, cover and controls
// outside the draggable regions so they continue to receive pointer events.
const dragRegions = `
    .l-lyric-shell.is-unlocked .lyric-text,
    .l-minimode {
        -webkit-app-region: drag;
    }
    .l-minimode__artwork,
    .l-minimode__controls {
        -webkit-app-region: no-drag;
    }
`;

const nativeDrag = {
    // No cursor polling or global coordinates on Wayland.
    setup() {},
    isDragging() {
        return false;
    },
    setWindowDraggable(win: BrowserWindow) {
        if (win.webContents.isOffscreen()) return;
        win.webContents.on('dom-ready', () => {
            win.webContents.insertCSS(dragRegions).catch((error) => {
                if (!win.isDestroyed()) console.warn('Could not enable Wayland dragging', error);
            });
        });
    },
};

export default useWayland ? nativeDrag : upstream;
