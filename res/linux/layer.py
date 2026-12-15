"""Optional Wayland surface for an Electron auxiliary window, over private stdio."""
import ctypes
import os
import sys

try:
    # Layer Shell must load before GTK to register the Wayland surface hooks.
    library = "libgtk4-layer-shell.so.0"
    local = os.path.join(os.path.dirname(__file__), "gtk4-layer-shell")
    if os.path.isfile(os.path.join(local, library)):
        os.environ["GI_TYPELIB_PATH"] = local
        library = os.path.join(local, library)
    ctypes.CDLL(library, mode=ctypes.RTLD_GLOBAL)
    import cairo
    import gi
    gi.require_version("Gtk4LayerShell", "1.0")
    gi.require_version("Gtk", "4.0")
    gi.require_version("Gdk", "4.0")
    from gi.repository import Gtk4LayerShell as Layer, Gdk, GLib, Gtk
except (OSError, ImportError, ValueError):
    sys.exit(0)

if not Gtk.init_check() or not Layer.is_supported():
    sys.exit(0)


def notify(*message):
    print(*message, flush=True)


class Overlay:
    def __init__(self, kind, x, y):
        self.kind = kind
        self.x, self.y = x, y
        self.width = self.height = 0
        self.press = None
        self.moving = self.locked = False
        self.buffer = bytearray()
        self.frame = None
        self.loop = GLib.MainLoop()
        win = self.win = Gtk.Window()
        win.set_decorated(False)
        win.set_resizable(False)
        win.connect("close-request", lambda *_: self.loop.quit())
        css = Gtk.CssProvider()
        css.load_from_data(b"window { background: transparent; box-shadow: none; }")
        Gtk.StyleContext.add_provider_for_display(
            win.get_display(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        Layer.init_for_window(win)
        Layer.set_namespace(win, "musicfree-" + kind)
        Layer.set_layer(win, Layer.Layer.TOP)
        Layer.set_keyboard_mode(win, Layer.KeyboardMode.NONE)
        Layer.set_anchor(win, Layer.Edge.TOP, True)
        Layer.set_anchor(win, Layer.Edge.LEFT, True)
        self.monitor = win.get_display().get_monitors().get_item(0)
        Layer.set_monitor(win, self.monitor)
        self.monitor.connect("notify::geometry", lambda *_: self.place(self.x, self.y))
        self.picture = Gtk.Picture()
        self.picture.set_can_shrink(True)
        self.picture.set_content_fit(Gtk.ContentFit.FILL)
        win.set_child(self.picture)
        win.connect("map", self.mapped)
        motion = Gtk.EventControllerMotion()
        motion.connect("enter", self.motion)
        motion.connect("motion", self.motion)
        motion.connect("leave", lambda *_: notify("leave", -1, -1))
        win.add_controller(motion)
        gesture = Gtk.GestureClick()
        gesture.set_button(1)
        gesture.connect("pressed", self.pressed)
        gesture.connect("released", self.released)
        win.add_controller(gesture)

    def mapped(self, *_):
        self.input_region()
        notify("mapped")

    def input_region(self):
        surface = self.win.get_surface()
        if surface:
            surface.set_input_region(cairo.Region() if self.locked else None)

    def place(self, x, y):
        screen = self.monitor.get_geometry()
        if self.x < 0:
            x = (screen.width - self.width) // 2
        if self.y < 0:
            y = screen.height - self.height - 60 if self.kind == "lyric" else 60
        self.x = max(0, min(x, screen.width - self.width))
        self.y = max(0, min(y, screen.height - self.height))
        Layer.set_margin(self.win, Layer.Edge.LEFT, self.x)
        Layer.set_margin(self.win, Layer.Edge.TOP, self.y)

    def pressed(self, gesture, count, x, y):
        self.press = (x, y, self.x, self.y)
        self.moving = False

    def motion(self, controller, x, y):
        if self.press:
            dx, dy = round(x - self.press[0]), round(y - self.press[1])
            if self.moving or abs(dx) + abs(dy) >= 5:
                self.moving = True
                self.place(self.press[2] + dx, self.press[3] + dy)
                return
        notify("move", int(x), int(y))

    def released(self, gesture, count, x, y):
        if self.press and self.moving:
            notify("position", self.x, self.y)
        elif self.press:
            notify("click", int(x), int(y))
        self.press = None

    def draw(self, width, height, pw, ph, pixels):
        if (width, height) != (self.width, self.height):
            self.width, self.height = width, height
            self.win.set_default_size(width, height)
            self.place(self.x, self.y)
        self.picture.set_paintable(Gdk.MemoryTexture.new(
            pw, ph, Gdk.MemoryFormat.B8G8R8A8_PREMULTIPLIED, GLib.Bytes.new(pixels), pw * 4))
        if not self.win.get_visible():
            self.win.set_visible(True)
        notify("ack")

    def read(self, fd, flags):
        chunk = os.read(fd, 256 * 1024)
        if not chunk:
            self.loop.quit()
            return False
        self.buffer.extend(chunk)
        while True:
            if self.frame:
                w, h, pw, ph = self.frame
                length = pw * ph * 4
                if len(self.buffer) < length:
                    break
                self.draw(w, h, pw, ph, bytes(self.buffer[:length]))
                del self.buffer[:length]
                self.frame = None
            else:
                end = self.buffer.find(b"\n")
                if end == -1:
                    break
                cmd, *args = self.buffer[:end].split()
                del self.buffer[:end + 1]
                if cmd == b"frame":
                    self.frame = tuple(map(int, args))
                elif cmd == b"lock":
                    self.locked = args[0] == b"1"
                    self.input_region()
                elif cmd == b"center":
                    self.place((self.monitor.get_geometry().width - self.width) // 2, self.y)
                    notify("position", self.x, self.y)
        return True

    def run(self):
        GLib.io_add_watch(0, GLib.PRIORITY_DEFAULT, GLib.IO_IN | GLib.IO_HUP, self.read)
        notify("ready")
        self.loop.run()


if __name__ == "__main__":
    Overlay(sys.argv[1], int(sys.argv[2]), int(sys.argv[3])).run()
