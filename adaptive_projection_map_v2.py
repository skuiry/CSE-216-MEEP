"""Adaptive projection map (prototype, optimized).

Pick a city from the dropdown, search for one, or type "lat, lon". The map
recentres and chooses a projection from the latitude band and your priority
(preserve shape vs. preserve area).

    pip install cartopy matplotlib
    python adaptive_projection_map_v2.py

Controls: dropdown / search box, radio buttons, click-drag to pan, scroll wheel
(or +/-) to zoom, arrow keys to pan, "t" toggles distortion circles.
Natural Earth data downloads automatically on first run (internet needed once).

Performance notes
- Land/coast/border geometry is loaded once at start-up.
- Each projection is drawn once and cached (LRU of axes). Panning and zooming
  inside a cached projection only change the axis limits: no re-projection.
- Projection parameters are quantized (15 deg longitude, 10 deg latitude for
  conics) so the cache is hit often.
- Borders, graticule and distortion circles are hidden while dragging.
"""
import re
from collections import OrderedDict

import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle
from matplotlib.widgets import Button, RadioButtons, TextBox
import cartopy.crs as ccrs
import cartopy.feature as cfeature

PLACES = {
    "Reykjavik": (64.1, -21.9), "Anchorage": (61.2, -149.9), "Murmansk": (69.0, 33.1),
    "Svalbard": (78.2, 15.6), "Greenland": (72.0, -40.0), "North Pole": (89.0, 0.0),
    "Antarctica": (-82.0, 0.0), "Ushuaia": (-54.8, -68.3), "McMurdo Station": (-77.8, 166.7),
    "London": (51.5, -0.1), "Paris": (48.9, 2.35), "Moscow": (55.75, 37.6),
    "Rome": (41.9, 12.5), "New York": (40.7, -74.0), "San Diego": (32.7, -117.2),
    "Chicago": (41.9, -87.6), "Mexico City": (19.4, -99.1), "Beijing": (39.9, 116.4),
    "Tokyo": (35.7, 139.7), "Delhi": (28.6, 77.2), "Sydney": (-33.9, 151.2),
    "Cape Town": (-33.9, 18.4), "Buenos Aires": (-34.6, -58.4), "Auckland": (-36.85, 174.8),
    "Singapore": (1.35, 103.8), "Nairobi": (-1.3, 36.8), "Quito": (-0.2, -78.5),
    "Lagos": (6.5, 3.4), "Jakarta": (-6.2, 106.8), "Manaus": (-3.1, -60.0),
    "Honolulu": (21.3, -157.9), "Cairo": (30.0, 31.2),
}
CITY_NAMES = sorted(PLACES)
UNIT_FIX = 111319.49  # cartopy reports LambertCylindrical in degree-sized units


def band(lat):
    a = abs(lat)
    return "polar" if a >= 62 else "mid" if a >= 25 else "tropic"


def proj_key(mode, lat, lon):
    """Quantized projection parameters: nearby views share one cached axes."""
    b = band(lat)
    lon_q = (round(lon / 15) * 15 + 180) % 360 - 180
    lat_q = None
    if b == "mid":
        lat_q = int(round(abs(lat) / 10) * 10)
        lat_q = max(30, min(60, lat_q)) * (-1 if lat < 0 else 1)
    return (mode, b, lon_q, lat_q, lat < 0)


def make_projection(key):
    """Return (CRS, name) for a quantized key."""
    mode, b, lon, lat_q, south = key
    if b == "polar":
        if mode == "shape":
            crs = (ccrs.SouthPolarStereo if south else ccrs.NorthPolarStereo)(central_longitude=lon)
            return crs, "Polar stereographic (conformal)"
        return (ccrs.LambertAzimuthalEqualArea(central_longitude=lon, central_latitude=-90 if south else 90),
                "Polar Lambert azimuthal (equal-area)")
    if b == "mid":
        par = (lat_q - 8, lat_q + 8)
        if mode == "shape":
            return (ccrs.LambertConformal(central_longitude=lon, central_latitude=lat_q, standard_parallels=par),
                    "Lambert conformal conic (conformal)")
        return (ccrs.AlbersEqualArea(central_longitude=lon, central_latitude=lat_q, standard_parallels=par),
                "Albers conic (equal-area)")
    if mode == "shape":
        return ccrs.Mercator(central_longitude=lon), "Mercator (conformal)"
    return ccrs.LambertCylindrical(central_longitude=lon), "Lambert cylindrical (equal-area)"


def set_vis(artists, visible):
    if artists is None:
        return
    if not isinstance(artists, (list, tuple)):
        artists = [artists]
    for a in artists:
        try:
            a.set_visible(visible)
        except AttributeError:
            pass


class View:
    """One cached projection: its axes plus the artists that are costly to draw."""
    def __init__(self, fig, rect, key, geoms):
        self.key = key
        self.crs, self.name = make_projection(key)
        self.scale = UNIT_FIX if isinstance(self.crs, ccrs.LambertCylindrical) else 1.0
        ax = self.ax = fig.add_axes(rect, projection=self.crs)
        ax.set_facecolor("#dfe9ec")
        try:  # no outline: the map should read as a flat sheet, not a globe
            ax.spines["geo"].set_visible(False)
        except KeyError:
            pass
        pc = ccrs.PlateCarree()
        ax.add_geometries(geoms["land"], pc, facecolor="#f7f5ee", edgecolor="none")
        ax.add_geometries(geoms["coast"], pc, facecolor="none", edgecolor="#6f878c", linewidth=0.6)
        self.detail = []
        b = ax.add_geometries(geoms["borders"], pc, facecolor="none", edgecolor="#8a9a9f", linewidth=0.4)
        self.detail += [b]
        self.detail += [ax.gridlines(linewidth=0.5, color="#8aa0a5", alpha=0.6)]
        self.tissot = None
        ax.set_visible(False)

    def ensure_tissot(self):
        if self.tissot is None:  # built lazily, then just toggled
            self.tissot = self.ax.tissot(rad_km=300, lons=range(-180, 180, 30), lats=range(-75, 90, 25),
                                         n_samples=24, facecolor="#c4542a", edgecolor="#c4542a",
                                         alpha=0.35, linewidth=0.6)


class CityDropdown:
    """A small scrollable dropdown built from matplotlib axes (no GUI toolkit needed)."""
    ROWS = 10

    def __init__(self, fig, on_pick):
        self.on_pick, self.open, self.offset = on_pick, False, 0
        self.btn_ax = fig.add_axes([0.02, 0.025, 0.17, 0.05])
        self.btn = Button(self.btn_ax, "Choose a city  \u25be")
        self.btn.on_clicked(lambda _e: self.toggle())
        self.list_ax = fig.add_axes([0.02, 0.08, 0.17, 0.36])
        self.list_ax.set_zorder(20)
        self.list_ax.set_xlim(0, 1)
        self.list_ax.set_ylim(self.ROWS, 0)
        self.list_ax.set_xticks([]); self.list_ax.set_yticks([])
        self.texts = [self.list_ax.text(0.05, i + 0.5, "", va="center", fontsize=9) for i in range(self.ROWS)]
        self.bar = Rectangle((0.96, 0), 0.03, 1, color="0.6")
        self.list_ax.add_patch(self.bar)
        self.list_ax.set_visible(False)

    def toggle(self):
        self.open = not self.open
        self.list_ax.set_visible(self.open)
        if self.open:
            self.refresh()
        self.btn_ax.figure.canvas.draw_idle()

    def close(self):
        if self.open:
            self.toggle()

    def refresh(self):
        n = len(CITY_NAMES)
        for i, t in enumerate(self.texts):
            idx = self.offset + i
            t.set_text(CITY_NAMES[idx] if idx < n else "")
        span = self.ROWS / n
        self.bar.set_y(self.offset / n * self.ROWS)
        self.bar.set_height(span * self.ROWS)

    def scroll(self, step):
        self.offset = max(0, min(len(CITY_NAMES) - self.ROWS, self.offset + step))
        self.refresh()
        self.btn_ax.figure.canvas.draw_idle()

    def click(self, ydata):
        idx = self.offset + int(ydata)
        if 0 <= idx < len(CITY_NAMES):
            name = CITY_NAMES[idx]
            self.btn.label.set_text(name + "  \u25be")
            self.close()
            self.on_pick(name)


class AdaptiveMap:
    CACHE_SIZE = 10
    RECT = [0.02, 0.12, 0.96, 0.82]

    def __init__(self):
        print("Loading map data (first run downloads Natural Earth)...")
        self.geoms = {
            "land": list(cfeature.LAND.with_scale("110m").geometries()),
            "coast": list(cfeature.COASTLINE.with_scale("110m").geometries()),
            "borders": list(cfeature.BORDERS.with_scale("110m").geometries()),
        }
        self.lat, self.lon, self.zoom, self.mode = 35.0, 10.0, 1.0, "shape"
        self.show_tissot = True
        self.cache = OrderedDict()
        self.view = None
        self.drag = None

        self.fig = plt.figure(figsize=(11, 7.5))
        self.fig.canvas.manager.set_window_title("Adaptive projection map")
        self.title = self.fig.text(0.5, 0.965, "", ha="center", fontsize=11)

        self.dropdown = CityDropdown(self.fig, self.go_to_city)
        self.box = TextBox(self.fig.add_axes([0.30, 0.025, 0.24, 0.05]), "Search ", initial="")
        self.box.on_submit(self.on_search)
        rax = self.fig.add_axes([0.60, 0.005, 0.14, 0.09], frame_on=False)
        self.radio = RadioButtons(rax, ("shape", "area"))
        self.radio.on_clicked(self.on_mode)
        self.fig.text(0.75, 0.05, "Preserve shape / area", va="center", fontsize=9)

        c = self.fig.canvas
        c.mpl_connect("scroll_event", self.on_scroll)
        c.mpl_connect("key_press_event", self.on_key)
        c.mpl_connect("button_press_event", self.on_press)
        c.mpl_connect("motion_notify_event", self.on_motion)
        c.mpl_connect("button_release_event", self.on_release)
        self.refresh_view()

    # --- view management ---------------------------------------------------
    def get_view(self, key):
        v = self.cache.get(key)
        if v is None:
            v = View(self.fig, self.RECT, key, self.geoms)
            self.cache[key] = v
            while len(self.cache) > self.CACHE_SIZE:
                _, old = self.cache.popitem(last=False)
                if old is not self.view:
                    self.fig.delaxes(old.ax)
        self.cache.move_to_end(key)
        return v

    def refresh_view(self):
        """Pick (or reuse) the projection for the current centre, then frame it."""
        key = proj_key(self.mode, self.lat, self.lon)
        if self.view is None or key != self.view.key:
            new = self.get_view(key)
            if self.view is not None:
                self.view.ax.set_visible(False)
            self.view = new
            self.view.ax.set_visible(True)
        v = self.view
        if self.show_tissot:
            v.ensure_tissot()
        set_vis(v.tissot, self.show_tissot)
        self.frame()

    def frame(self):
        """Pan/zoom only: set the axis limits around the current centre."""
        v = self.view
        x, y = v.crs.transform_point(self.lon, self.lat, ccrs.PlateCarree())
        half = 3.5e6 / self.zoom / v.scale
        pos = v.ax.get_position()
        aspect = (pos.height * self.fig.get_figheight()) / (pos.width * self.fig.get_figwidth())
        v.ax.set_extent([x - half, x + half, y - half * aspect, y + half * aspect], crs=v.crs)
        ns, ew = "S" if self.lat < 0 else "N", "W" if self.lon < 0 else "E"
        self.title.set_color("black")
        self.title.set_text(f"{v.name}  |  centre {abs(self.lat):.1f}\u00b0{ns} {abs(self.lon):.1f}\u00b0{ew}"
                            f"  |  {band(self.lat)} band")
        self.fig.canvas.draw_idle()

    # --- actions -----------------------------------------------------------
    def go_to(self, lat, lon):
        self.lat, self.lon = max(-89, min(89, lat)), (lon + 180) % 360 - 180
        self.refresh_view()

    def go_to_city(self, name):
        self.go_to(*PLACES[name])

    def on_search(self, text):
        text = text.strip().lower()
        m = re.match(r"^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$", text)
        if m and abs(float(m[1])) <= 90 and abs(float(m[2])) <= 180:
            return self.go_to(float(m[1]), float(m[2]))
        low = {n.lower(): n for n in PLACES}
        key = low.get(text) or next((n for k, n in low.items() if k.startswith(text)), None) \
            or next((n for k, n in low.items() if text in k), None)
        if text and key:
            self.dropdown.btn.label.set_text(key + "  \u25be")
            return self.go_to_city(key)
        self.title.set_color("firebrick")
        self.title.set_text("No match. Pick a city from the dropdown or enter 'lat, lon'.")
        self.fig.canvas.draw_idle()

    def on_mode(self, label):
        self.mode = label
        self.refresh_view()

    def set_zoom(self, factor):
        self.zoom = max(0.5, min(12, self.zoom * factor))
        self.frame()

    # --- events ------------------------------------------------------------
    def on_scroll(self, e):
        if e.inaxes is self.dropdown.list_ax:
            self.dropdown.scroll(-1 if e.button == "up" else 1)
        elif e.inaxes is not None and e.inaxes is self.view.ax:
            self.set_zoom(1.2 if e.button == "up" else 1 / 1.2)

    def on_key(self, e):
        step = 10 / self.zoom
        if e.key in ("+", "="):
            return self.set_zoom(1.4)
        if e.key == "-":
            return self.set_zoom(1 / 1.4)
        if e.key == "t":
            self.show_tissot = not self.show_tissot
            return self.refresh_view()
        moves = {"left": (0, -step), "right": (0, step), "up": (step, 0), "down": (-step, 0)}
        if e.key in moves:
            dlat, dlon = moves[e.key]
            self.go_to(self.lat + dlat, self.lon + dlon)

    def on_press(self, e):
        dd = self.dropdown
        if dd.open and e.inaxes is dd.list_ax:
            return dd.click(e.ydata)
        if dd.open and e.inaxes is not dd.btn_ax:
            dd.close()
            return
        if e.inaxes is self.view.ax and e.button == 1:
            v = self.view
            self.drag = (e.x, e.y, v.ax.get_xlim(), v.ax.get_ylim())
            set_vis(v.detail, False)
            set_vis(v.tissot, False)  # light redraws while dragging

    def on_motion(self, e):
        if not self.drag:
            return
        x0, y0, xl, yl = self.drag
        ax = self.view.ax
        dx = (e.x - x0) * (xl[1] - xl[0]) / ax.bbox.width
        dy = (e.y - y0) * (yl[1] - yl[0]) / ax.bbox.height
        ax.set_xlim(xl[0] - dx, xl[1] - dx)
        ax.set_ylim(yl[0] - dy, yl[1] - dy)
        self.fig.canvas.draw_idle()

    def on_release(self, e):
        if not self.drag:
            return
        self.drag = None
        v = self.view
        xl, yl = v.ax.get_xlim(), v.ax.get_ylim()
        lon, lat = ccrs.PlateCarree().transform_point(sum(xl) / 2, sum(yl) / 2, v.crs)
        set_vis(v.detail, True)
        if lat == lat and lon == lon:  # skip NaN (dragged off the map)
            self.lat, self.lon = max(-89, min(89, lat)), (lon + 180) % 360 - 180
        self.refresh_view()


if __name__ == "__main__":
    AdaptiveMap()
    plt.show()
