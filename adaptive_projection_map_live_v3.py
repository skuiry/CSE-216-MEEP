"""Adaptive projection map (prototype, optimized).

Pick a city from the dropdown, search for one, or type "lat, lon". The map

recentres continuously as you drag and chooses from 13 projections using latitude, zoom scale, and your priority

(preserve shape vs. preserve area).

    pip install cartopy matplotlib

    python adaptive_projection_map_v2.py

Controls: dropdown / search box, radio buttons, click-drag to pan, scroll wheel

(or +/-) to zoom, arrow keys to pan, "t" toggles distortion circles.

Natural Earth data downloads automatically on first run (internet needed once).

Performance notes

- Land/coast/border geometry is loaded once at start-up.

- Each projection is drawn once and cached (LRU of axes). Panning within a cached projection changes axis limits only; changing scale bands may switch projections.

- Projection parameters are quantized (15 deg longitude, 10 deg latitude for

  conics) so the cache is hit often.

- Borders, graticule and distortion circles are hidden while dragging.

- The map re-evaluates the projection throughout the drag, not just on release.

- Hysteresis avoids projection flicker near latitude/longitude boundaries.

"""

import re

import math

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

def closest_city(lat, lon):

    """Find the listed city closest to the visible map centre (great-circle distance)."""

    phi1 = math.radians(lat)

    best_name, best_distance = None, float("inf")

    for name, (city_lat, city_lon) in PLACES.items():

        phi2 = math.radians(city_lat)

        delta_lat = phi2 - phi1

        delta_lon = math.radians((city_lon - lon + 180) % 360 - 180)

        a = (math.sin(delta_lat / 2) ** 2 +

             math.cos(phi1) * math.cos(phi2) * math.sin(delta_lon / 2) ** 2)

        distance = 2 * 6371.0 * math.asin(min(1.0, math.sqrt(a)))

        if distance < best_distance:

            best_name, best_distance = name, distance

    return best_name, best_distance

UNIT_FIX = 111319.49  # cartopy reports LambertCylindrical in degree-sized units

def band(lat):
    """Latitude zone, evaluated at the geographical center of the viewport."""
    a = abs(lat)
    return "polar" if a >= 62 else "mid" if a >= 25 else "tropic"


def zoom_level(zoom):
    """Which class of map is appropriate for the current viewport scale."""
    if zoom <= 0.62:
        return "world"
    if zoom <= 0.90:
        return "overview"
    if zoom >= 4.0:
        return "local"
    return "regional"


def proj_key(mode, lat, lon, zoom=1.0, region=None, level=None):
    """Quantized CRS key; stable keys reuse cached axes and geometry."""
    region = region or band(lat)
    level = level or zoom_level(zoom)
    lon_q = (round(lon / 15) * 15 + 180) % 360 - 180
    # More precise latitude centering for local azimuthal projections.
    if level == "local":
        lat_q = max(-85, min(85, round(lat / 5) * 5))
    elif region == "mid":
        lat_q = max(30, min(60, round(abs(lat) / 10) * 10)) * (-1 if lat < 0 else 1)
    else:
        lat_q = 0
    return (mode, region, level, lon_q, lat_q, lat < 0)


def adaptive_key(mode, lat, lon, zoom=1.0, previous=None):
    """Adaptive projection with 3-degree latitude and zoom hysteresis.

    The projected surface changes only when the user crosses a geographic
    zone or a scale threshold. This reduces redraws during an active drag.
    """
    if previous is None or previous[0] != mode:
        return proj_key(mode, lat, lon, zoom)

    _, old_region, old_level, old_lon, old_lat, old_south = previous
    a = abs(lat)
    if old_region == "tropic":
        region = "mid" if a >= 28 else "tropic"
    elif old_region == "mid":
        region = "tropic" if a < 22 else "polar" if a >= 65 else "mid"
    else:
        region = "mid" if a < 59 else "polar"

    # Scale hysteresis: retain the existing projection near a threshold.
    if old_level == "world":
        level = "overview" if zoom > 0.70 else "world"
    elif old_level == "overview":
        level = "world" if zoom < 0.56 else "regional" if zoom > 0.98 else "overview"
    elif old_level == "regional":
        level = "overview" if zoom < 0.82 else "local" if zoom > 4.45 else "regional"
    else:
        level = "regional" if zoom < 3.55 else "local"

    if region != old_region or level != old_level or (lat < 0) != old_south:
        return proj_key(mode, lat, lon, zoom, region=region, level=level)

    delta = (lon - old_lon + 180) % 360 - 180
    longitude = old_lon if abs(delta) <= 20 else proj_key(mode, lat, lon, zoom)[3]
    latitude = old_lat
    if level == "local" and abs(lat - old_lat) >= 7:
        latitude = proj_key(mode, lat, lon, zoom)[4]
    elif region == "mid" and abs(lat - old_lat) >= 12:
        latitude = proj_key(mode, lat, lon, zoom)[4]
    return (mode, region, level, longitude, latitude, old_south)


def make_projection(key):
    """Return a Cartopy projection and a human-readable name.

    Shape priority uses conformal projections for regional/local views.
    World-scale choices are explicitly marked as compromise projections.
    Area priority always chooses equal-area projections.
    """
    mode, region, level, lon, lat_q, south = key

    if level == "world":
        if mode == "shape":
            return ccrs.Robinson(central_longitude=lon), "Robinson (compromise)"
        return ccrs.EqualEarth(central_longitude=lon), "Equal Earth (equal-area)"

    if level == "overview":
        if mode == "shape":
            return ccrs.Miller(central_longitude=lon), "Miller cylindrical (compromise)"
        return ccrs.Mollweide(central_longitude=lon), "Mollweide (equal-area)"

    if level == "local":
        if mode == "shape":
            if region == "tropic":
                return (ccrs.TransverseMercator(central_longitude=lon, central_latitude=lat_q),
                        "Transverse Mercator (conformal)")
            return (ccrs.Stereographic(central_longitude=lon, central_latitude=lat_q),
                    "Stereographic (conformal)")
        return (ccrs.LambertAzimuthalEqualArea(central_longitude=lon, central_latitude=lat_q),
                "Local Lambert azimuthal (equal-area)")

    if region == "polar":
        if mode == "shape":
            crs = (ccrs.SouthPolarStereo if south else ccrs.NorthPolarStereo)(central_longitude=lon)
            return crs, "Polar stereographic (conformal)"
        return (ccrs.LambertAzimuthalEqualArea(
            central_longitude=lon, central_latitude=-90 if south else 90),
            "Polar Lambert azimuthal (equal-area)")

    if region == "mid":
        par = (lat_q - 8, lat_q + 8)
        if mode == "shape":
            return (ccrs.LambertConformal(central_longitude=lon, central_latitude=lat_q,
                                         standard_parallels=par),
                    "Lambert conformal conic (conformal)")
        return (ccrs.AlbersEqualArea(central_longitude=lon, central_latitude=lat_q,
                                     standard_parallels=par),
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

    def update_location(self, lat, lon):

        """Reflect the current map centre even when it was reached by dragging."""

        name, distance_km = closest_city(lat, lon)

        # Avoid claiming the map is IN a city when it may be far away.

        prefix = "Near" if distance_km <= 150 else "Closest"

        label = f"{prefix}: {name}  ▾"

        if self.btn.label.get_text() != label:

            self.btn.label.set_text(label)

            self.btn_ax.figure.canvas.draw_idle()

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

            self.close()

            self.on_pick(name)

class ProjectionDropdown:

    """Projection selector whose label always displays the active projection.

    Choosing a row sets the desired distortion priority; the map still

    automatically selects the best latitude-band projection as the user pans.

    """

    def __init__(self, fig, on_pick):

        self.on_pick = on_pick

        self.open = False

        self.mode = "shape"

        self.btn_ax = fig.add_axes([0.20, 0.025, 0.28, 0.05])

        self.btn = Button(self.btn_ax, "Projection: loading...")

        self.btn.label.set_fontsize(9)

        self.btn.on_clicked(lambda _e: self.toggle())

        self.list_ax = fig.add_axes([0.20, 0.08, 0.28, 0.115])

        self.list_ax.set_zorder(30)

        self.list_ax.set_xlim(0, 1)

        self.list_ax.set_ylim(2, 0)

        self.list_ax.set_xticks([])

        self.list_ax.set_yticks([])

        self.rows = [self.list_ax.text(0.04, i + 0.5, "", va="center", fontsize=9)

                     for i in range(2)]

        self.list_ax.set_visible(False)

    def set_projection(self, view):

        """Synchronize current projection name and selectable alternatives."""

        self.mode = view.key[0]

        self.btn.label.set_text(f"Projection: {view.name}  ▾")

        self.btn.label.set_fontsize(8)

        for i, mode in enumerate(("shape", "area")):

            key = list(view.key)

            key[0] = mode

            _, name = make_projection(tuple(key))

            self.rows[i].set_text(("● " if mode == self.mode else "   ") + name)

            self.rows[i].set_fontweight("bold" if mode == self.mode else "normal")

        self.btn_ax.figure.canvas.draw_idle()

    def toggle(self):

        self.open = not self.open

        self.list_ax.set_visible(self.open)

        self.btn_ax.figure.canvas.draw_idle()

    def close(self):

        if self.open:

            self.toggle()

    def click(self, ydata):

        if ydata is None:

            return

        idx = int(ydata)

        if 0 <= idx < 2:

            self.close()

            self.on_pick(("shape", "area")[idx])

class AdaptiveMap:

    CACHE_SIZE = 12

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

        self.projection_dropdown = ProjectionDropdown(self.fig, self.set_projection_mode)

        self.box = TextBox(self.fig.add_axes([0.54, 0.025, 0.18, 0.05]), "Search ", initial="")

        self.box.on_submit(self.on_search)

        rax = self.fig.add_axes([0.77, 0.005, 0.10, 0.09], frame_on=False)

        self.radio = RadioButtons(rax, ("shape", "area"))

        self.radio.on_clicked(self.on_mode)

        self.fig.text(0.88, 0.05, "Shape / area", va="center", fontsize=9)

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

        key = adaptive_key(self.mode, self.lat, self.lon, self.zoom, self.view.key if self.view else None)

        if self.view is None or key != self.view.key:

            new = self.get_view(key)

            if self.view is not None:

                self.view.ax.set_visible(False)

            self.view = new

            self.view.ax.set_visible(True)

        v = self.view

        self.projection_dropdown.set_projection(v)

        self.dropdown.update_location(self.lat, self.lon)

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

        self.update_title()

        self.fig.canvas.draw_idle()

    def update_title(self):

        ns, ew = "S" if self.lat < 0 else "N", "W" if self.lon < 0 else "E"

        self.title.set_color("black")

        self.title.set_text(

            f"{self.view.name} | centre {abs(self.lat):.1f}°{ns} "

            f"{abs(self.lon):.1f}°{ew} | {self.view.key[1]} band | {self.view.key[2]} scale"

        )

    # --- actions -----------------------------------------------------------

    def go_to(self, lat, lon):

        self.lat, self.lon = max(-89, min(89, lat)), (lon + 180) % 360 - 180

        self.refresh_view()

    def go_to_city(self, name):

        self.go_to(*PLACES[name])

    def on_search(self, text):

        text = text.strip().lower()

        m = re.fullmatch(r"\s*(-?\d+(?:**\.**\d+)?)\s*[, ]\s*(-?\d+(?:**\.**\d+)?)\s*", text)

        if m and abs(float(m[1])) <= 90 and abs(float(m[2])) <= 180:

            return self.go_to(float(m[1]), float(m[2]))

        low = {n.lower(): n for n in PLACES}

        key = (low.get(text) or next((n for k, n in low.items() if k.startswith(text)), None)

               or next((n for k, n in low.items() if text in k), None))

        if text and key:

            return self.go_to_city(key)

        self.title.set_color("firebrick")

        self.title.set_text("No match. Pick a city from the dropdown or enter 'lat, lon'.")

        self.fig.canvas.draw_idle()

    def set_projection_mode(self, mode):

        """Called by the projection menu; keep radio buttons synchronized."""

        index = 0 if mode == "shape" else 1

        if self.radio.value_selected != mode:

            self.radio.set_active(index)  # Fires on_mode.

        else:

            self.on_mode(mode)

    def on_mode(self, label):

        self.mode = label

        self.refresh_view()

    def set_zoom(self, factor):

        self.zoom = max(0.5, min(12, self.zoom * factor))

        self.refresh_view()

    # --- events ------------------------------------------------------------

    def on_scroll(self, e):

        if e.inaxes is self.projection_dropdown.list_ax:

            return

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

        pd = self.projection_dropdown

        if pd.open and e.inaxes is pd.list_ax:

            return pd.click(e.ydata)

        if pd.open and e.inaxes is not pd.btn_ax:

            pd.close()

            # Continue to process this click if it falls on the map.

        dd = self.dropdown

        if dd.open and e.inaxes is dd.list_ax:

            return dd.click(e.ydata)

        if dd.open and e.inaxes is not dd.btn_ax:

            dd.close()

            return

        if e.inaxes is self.view.ax and e.button == 1:

            # Store the last mouse position. Each move uses the current CRS,

            # so the drag remains continuous after a projection switch.

            self.drag = (e.x, e.y)

            set_vis(self.view.detail, False)

            set_vis(self.view.tissot, False)

    def on_motion(self, e):

        if self.drag is None:

            return

        x0, y0 = self.drag

        if e.x is None or e.y is None:

            return

        ax = self.view.ax

        xl, yl = ax.get_xlim(), ax.get_ylim()

        if not ax.bbox.width or not ax.bbox.height:

            return

        dx = (e.x - x0) * (xl[1] - xl[0]) / ax.bbox.width

        dy = (e.y - y0) * (yl[1] - yl[0]) / ax.bbox.height

        new_x = (xl[0] + xl[1]) / 2 - dx

        new_y = (yl[0] + yl[1]) / 2 - dy

        lon, lat = ccrs.PlateCarree().transform_point(new_x, new_y, self.view.crs)

        if not (math.isfinite(lat) and math.isfinite(lon)):

            # When the cursor pans beyond the valid projected surface,

            # keep the last valid centre rather than making the map vanish.

            return

        self.lat = max(-89.0, min(89.0, lat))

        self.lon = (lon + 180) % 360 - 180

        self.drag = (e.x, e.y)

        next_key = adaptive_key(self.mode, self.lat, self.lon, self.zoom, self.view.key)

        if next_key != self.view.key:

            # This reprojects the map during the active gesture.

            # It uses the SAME geographic centre and zoom level.

            self.refresh_view()

        else:

            # Fast path: translate the axes in the existing projection.

            ax.set_xlim(xl[0] - dx, xl[1] - dx)

            ax.set_ylim(yl[0] - dy, yl[1] - dy)

            self.update_title()

            self.dropdown.update_location(self.lat, self.lon)

            self.fig.canvas.draw_idle()

    def on_release(self, e):

        if self.drag is None:

            return

        # Apply the final mouse position, even if no final motion event fired.

        if e.x is not None and e.y is not None:

            self.on_motion(e)

        self.drag = None

        self.refresh_view()

if __name__ == "__main__":

    AdaptiveMap()

    plt.show()
