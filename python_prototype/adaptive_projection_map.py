"""Adaptive projection map (prototype).

Search a place (or type "lat, lon"); the map recentres and picks a projection
from the latitude band and your priority (preserve shape vs. preserve area).

    pip install cartopy matplotlib
    python adaptive_projection_map.py

Controls: search box, radio buttons, click-drag to pan, scroll wheel (or +/-) to zoom,
arrow keys also pan. The view stays a flat, edge-to-edge 2D map: no globe outline.
Natural Earth data downloads automatically on first run (needs internet once).
"""
import re
import matplotlib.pyplot as plt
from matplotlib.widgets import TextBox, RadioButtons
import cartopy.crs as ccrs
import cartopy.feature as cfeature

PLACES = {
    "reykjavik": (64.1, -21.9), "anchorage": (61.2, -149.9), "murmansk": (69.0, 33.1),
    "svalbard": (78.2, 15.6), "greenland": (72.0, -40.0), "north pole": (89.0, 0.0),
    "antarctica": (-82.0, 0.0), "ushuaia": (-54.8, -68.3), "mcmurdo": (-77.8, 166.7),
    "london": (51.5, -0.1), "paris": (48.9, 2.35), "moscow": (55.75, 37.6),
    "rome": (41.9, 12.5), "new york": (40.7, -74.0), "san diego": (32.7, -117.2),
    "chicago": (41.9, -87.6), "mexico city": (19.4, -99.1), "beijing": (39.9, 116.4),
    "tokyo": (35.7, 139.7), "delhi": (28.6, 77.2), "sydney": (-33.9, 151.2),
    "cape town": (-33.9, 18.4), "buenos aires": (-34.6, -58.4), "auckland": (-36.85, 174.8),
    "singapore": (1.35, 103.8), "nairobi": (-1.3, 36.8), "quito": (-0.2, -78.5),
    "lagos": (6.5, 3.4), "jakarta": (-6.2, 106.8), "manaus": (-3.1, -60.0),
    "honolulu": (21.3, -157.9), "cairo": (30.0, 31.2),
}


def band(lat):
    a = abs(lat)
    return "polar" if a >= 62 else "mid" if a >= 25 else "tropic"


def choose_projection(mode, lat, lon):
    """Return (cartopy CRS, name) for a centre point and priority."""
    b, south = band(lat), lat < 0
    if b == "polar":
        if mode == "shape":
            crs = (ccrs.SouthPolarStereo if south else ccrs.NorthPolarStereo)(central_longitude=lon)
            return crs, "Polar stereographic (conformal)"
        return (ccrs.LambertAzimuthalEqualArea(central_longitude=lon, central_latitude=-90 if south else 90),
                "Polar Lambert azimuthal (equal-area)")
    if b == "mid":
        par = (max(-80, lat - 8), min(80, lat + 8))
        if mode == "shape":
            return (ccrs.LambertConformal(central_longitude=lon, central_latitude=lat, standard_parallels=par),
                    "Lambert conformal conic (conformal)")
        return (ccrs.AlbersEqualArea(central_longitude=lon, central_latitude=lat, standard_parallels=par),
                "Albers conic (equal-area)")
    if mode == "shape":
        return ccrs.Mercator(central_longitude=lon), "Mercator (conformal)"
    return ccrs.LambertCylindrical(central_longitude=lon), "Lambert cylindrical (equal-area)"


class AdaptiveMap:
    def __init__(self):
        self.lat, self.lon, self.zoom, self.mode = 35.0, 10.0, 1.0, "shape"
        self.show_tissot = True
        self.fig = plt.figure(figsize=(11, 7.5))
        self.fig.canvas.manager.set_window_title("Adaptive projection map")
        self.ax = None

        box = TextBox(self.fig.add_axes([0.12, 0.02, 0.35, 0.05]), "Search ", initial="")
        box.on_submit(self.on_search)
        self.box = box  # keep a reference
        rax = self.fig.add_axes([0.55, 0.005, 0.2, 0.09], frame_on=False)
        self.radio = RadioButtons(rax, ("shape", "area"))
        self.radio.on_clicked(self.on_mode)
        self.fig.text(0.76, 0.05, "Preserve shape / area", va="center", fontsize=9)
        self.fig.canvas.mpl_connect("scroll_event", lambda e: self.set_zoom(1.2 if e.button == "up" else 1 / 1.2))
        self.fig.canvas.mpl_connect("key_press_event", self.on_key)
        self.drag = None
        self.fig.canvas.mpl_connect("button_press_event", self.on_press)
        self.fig.canvas.mpl_connect("motion_notify_event", self.on_motion)
        self.fig.canvas.mpl_connect("button_release_event", self.on_release)
        self.draw()

    # --- events -----------------------------------------------------------
    def on_search(self, text):
        text = text.strip().lower()
        m = re.match(r"^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$", text)
        hit = None
        if m and abs(float(m[1])) <= 90 and abs(float(m[2])) <= 180:
            hit = (float(m[1]), float(m[2]))
        elif text:
            key = next((k for k in PLACES if k == text), None) \
                or next((k for k in PLACES if k.startswith(text)), None) \
                or next((k for k in PLACES if text in k), None)
            hit = PLACES.get(key)
        if hit:
            self.lat, self.lon = max(-89, min(89, hit[0])), hit[1]
            self.draw()
        else:
            self.fig.suptitle("No match. Try a listed city or 'lat, lon'.", color="firebrick")
            self.fig.canvas.draw_idle()

    def on_mode(self, label):
        self.mode = label
        self.draw()

    # Click-drag pans the flat map. The view slides live; on release the new
    # centre is read back as lat/lon and the projection is re-chosen.
    def on_press(self, e):
        if e.inaxes is self.ax and e.button == 1:
            self.drag = (e.x, e.y, self.ax.get_xlim(), self.ax.get_ylim())

    def on_motion(self, e):
        if not self.drag:
            return
        x0, y0, xl, yl = self.drag
        sx = (xl[1] - xl[0]) / self.ax.bbox.width
        sy = (yl[1] - yl[0]) / self.ax.bbox.height
        dx, dy = (e.x - x0) * sx, (e.y - y0) * sy
        self.ax.set_xlim(xl[0] - dx, xl[1] - dx)
        self.ax.set_ylim(yl[0] - dy, yl[1] - dy)
        self.fig.canvas.draw_idle()

    def on_release(self, e):
        if not self.drag:
            return
        self.drag = None
        xl, yl = self.ax.get_xlim(), self.ax.get_ylim()
        cx, cy = (xl[0] + xl[1]) / 2, (yl[0] + yl[1]) / 2
        lon, lat = ccrs.PlateCarree().transform_point(cx, cy, self.ax.projection)
        if lat == lat and lon == lon:  # skip NaN (dragged off the map)
            self.lat, self.lon = max(-89, min(89, lat)), (lon + 180) % 360 - 180
        self.draw()

    def set_zoom(self, factor):
        self.zoom = max(0.5, min(12, self.zoom * factor))
        self.draw()

    def on_key(self, e):
        step = 10 / self.zoom
        if e.key in ("+", "="): self.set_zoom(1.4); return
        if e.key == "-": self.set_zoom(1 / 1.4); return
        moves = {"left": (0, -step), "right": (0, step), "up": (step, 0), "down": (-step, 0)}
        if e.key in moves:
            dlat, dlon = moves[e.key]
            self.lat = max(-89, min(89, self.lat + dlat))
            self.lon = (self.lon + dlon + 180) % 360 - 180
            self.draw()
        elif e.key == "t":
            self.show_tissot = not self.show_tissot
            self.draw()

    # --- drawing ----------------------------------------------------------
    def draw(self):
        if self.ax is not None:
            self.fig.delaxes(self.ax)
        crs, name = choose_projection(self.mode, self.lat, self.lon)
        ax = self.fig.add_axes([0.02, 0.12, 0.96, 0.82], projection=crs)
        self.ax = ax

        # Frame the view in projected coordinates: works the same for polar,
        # conic and cylindrical projections.
        x, y = crs.transform_point(self.lon, self.lat, ccrs.PlateCarree())
        half = 3.5e6 / self.zoom
        if isinstance(crs, ccrs.LambertCylindrical):  # cartopy reports this one in degree-sized units
            half /= 111319.49
        aspect = 0.82 * 7.5 / (0.96 * 11)
        ax.set_extent([x - half, x + half, y - half * aspect, y + half * aspect], crs=crs)

        ax.set_facecolor("#dfe9ec")
        try:  # no outline: the map should read as a flat sheet, not a globe
            ax.spines["geo"].set_visible(False)
        except KeyError:
            pass
        ax.add_feature(cfeature.LAND.with_scale("110m"), facecolor="#f7f5ee", edgecolor="none")
        ax.add_feature(cfeature.COASTLINE.with_scale("110m"), linewidth=0.6, edgecolor="#6f878c")
        ax.add_feature(cfeature.BORDERS.with_scale("110m"), linewidth=0.4, edgecolor="#8a9a9f")
        ax.gridlines(linewidth=0.5, color="#8aa0a5", alpha=0.6)

        if self.show_tissot:  # equal-size circles reveal each projection's distortion
            ax.tissot(rad_km=300, lons=range(-180, 180, 20), lats=range(-75, 90, 15),
                      n_samples=36, facecolor="#c4542a", edgecolor="#c4542a", alpha=0.35, linewidth=0.6)

        ns, ew = "S" if self.lat < 0 else "N", "W" if self.lon < 0 else "E"
        self.fig.suptitle(f"{name}  |  centre {abs(self.lat):.1f}°{ns} {abs(self.lon):.1f}°{ew}  |  "
                          f"{band(self.lat)} band", fontsize=11)
        self.fig.canvas.draw_idle()


if __name__ == "__main__":
    AdaptiveMap()
    plt.show()
