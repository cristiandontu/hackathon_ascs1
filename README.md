# AR Pipes — Chișinău (10 km around Tekwill)

Web AR page that draws the sewer network of `utm-sewer-911-10km-v4.html` on the phone camera: you see, through the ground and walls,
the sanitary and storm pipes, the house lines and the building outlines around you.

**All pipe data is SYNTHETIC.** Routes follow real OpenStreetMap streets and buildings (ODbL 1.0); diameters, depths and connections are
generated. GPS is off by 3–10 m and the compass by 10–20°. Not for digging or design.

## Folder layout
```
server.js              static HTTPS server (gzip, tile caching, /healthz)
package.json           only dependency: selfsigned (for `npm run cert`)
scripts/gen-cert.js    self-signed certificate incl. your LAN IPs
scripts/make-ar-tiles.py   cuts the map file into AR tiles
pipes_map/
  ar-pipes.html        the AR page
  utm-sewer-911-10km-v4.html   the 2D map (the "Hartă" button opens it)
  tiles/               1,056 data tiles of 500 m + index.json (generated)
```

## Run
### Option A — Node (20+)
```bash
npm install
npm run cert      # certs/key.pem + certs/cert.pem (no openssl needed)
npm start         # prints https://<your-pc-ip>:8080/ for the phone
```
Open that address on the phone (same Wi-Fi) and accept the certificate warning once. Without certs the server falls back to HTTP,
and phones then block camera, motion and GPS.

### Option B — Docker
```bash
# Use your PC's LAN IP so the phone does not get a certificate warning:
CERT_IP=192.168.1.20 docker compose up --build
# then open https://192.168.1.20:8080/ on the phone and accept the cert once
```
The image generates a self-signed HTTPS certificate (phone camera/motion/GPS need HTTPS)
and builds the AR tiles from the map file during the build, so no other setup is required.
Without CERT_IP the cert only covers localhost; the phone still works after tapping
"Advanced -> proceed" on the browser warning.

## Using it
1. Press **Start AR** and allow motion, camera and location (iOS asks for motion first).
2. Hold the phone upright and look around. The top bar shows the nearest pipe (type, size, depth, distance, direction).
3. If the pipes are rotated against the street, move **Corecție busolă** until they line up. If they move too fast or too slowly when you turn,
   change **FOV cameră**. **Adâncime ×** exaggerates depth, **Grosime ×** the pipe width, **Rază vizibilă** how far you see.
   **Prag mișcare** sets how far you must walk before the scene re-anchors (pipes stay static below it).


## How it works
- The map file holds 190,000 pipe segments, too much for a phone. `make-ar-tiles.py` cuts it into 500 m tiles; the page loads only
  the tiles around you (about 0.1–0.2 MB each, gzipped) and draws the pipes within the chosen range.
- Position comes from GPS; heading from the absolute compass (`deviceorientationabsolute` on Android, `webkitCompassHeading` on iOS).
- The scene is rebuilt only when tiles load, a setting changes or you move about 30 m, not on every GPS fix.
- When the page is hidden (alt-tab, lock screen) GPS is paused and resumed only if the browser already remembers "allowed",
  so it does not ask again.

## Updating the data
Rebuild the 2D map with `make-services-911.py` (see that script), copy the new `utm-sewer-911-10km-v4.html` into `pipes_map/`, then
`npm run tiles` (needs Python 3). Hand-drawn blocks stored in the map file are included in the tiles.

## Limits
- Coverage: 10 km around Str. Studenților 9/11. Outside it the page says so.
- Real geo-anchored AR (ARCore Geospatial / ARKit) would be more stable; browsers give no WebXR compass heading, so the old WebXR button was removed.
- Three.js is loaded from the jsDelivr CDN: the phone needs internet unless you vendor the library.

## Importing from GIS / CAD formats

The project stores pipes as GeoJSON-friendly coordinates inside a small HTML/JSON file. To bring in
data from DWG, DXF, SHP, GeoPackage or any other GIS/CAD format, convert it to GeoJSON first, then
use the included importer.

**Step 1 — convert to GeoJSON** (pick one tool):

- **SHP / GeoPackage / GeoJSON / KML / GML / DXF** → use GDAL:
  ```bash
  ogr2ogr -f GeoJSON pipes.geojson input.shp
  ogr2ogr -f GeoJSON pipes.geojson input.gpkg
  ogr2ogr -f GeoJSON pipes.geojson input.dxf
  ```
- **DWG** → first convert to DXF with the free **ODA File Converter**
  (https://www.opendesign.com/guestfiles/oda_file_converter), then `ogr2ogr` as above.
- Or use **QGIS** (free): open the file, right-click layer → Export → Save Features As → GeoJSON.

**Step 2 — import into the project:**

```bash
python3 scripts/import_geojson.py pipes.geojson pipes_map/utm-sewer-911-10km-v4.html \
    --lat0 47.0635 --lon0 28.8675 --radius 10000
python3 scripts/make-ar-tiles.py pipes_map/utm-sewer-911-10km-v4.html pipes_map/tiles
```

Property mapping (GeoJSON feature.properties → pipe):

| Property (tried in order) | Meaning | Default |
|---------------------------|---------|---------|
| `role` / `type` / `pipe_type` / `kind` | role index (0 sanitary, 3 storm, 5 service) or keyword | 0 |
| `depth` / `depth_m` / `depthm` | depth in metres | 1.0 |
| `diameter` / `diameter_mm` / `dia` / `diam` | diameter in mm | 200 |
| `name` / `street` / `label` / `id` | label shown in the HUD | "" |

Polygons in the GeoJSON are imported as buildings. After importing, rebuild tiles and restart the
server (or rebuild the Docker image).
