# AR Pipes — Chișinău sewer network (Web AR)

Web-based AR overlay that draws a synthetic utility network (sanitary + storm sewer, service lines,
buildings) on top of the phone camera, 10 km around Tekwill (Chișinău).

All pipe data is **SYNTHETIC** (routes follow real OpenStreetMap streets; diameters, depths and
connections are generated). GPS is off 3–10 m and the compass 10–20°. Not for digging or design.

## Requirements

- A phone and a PC on the **same Wi-Fi** network.
- Camera, motion sensors and GPS only work in a **secure context (HTTPS)** on a phone, so the server
  must be served over HTTPS (the Docker/Node setups below do this with a self-signed certificate).
- Internet on the phone is needed only to load Three.js from the jsDelivr CDN.

## Run with Docker (recommended)

Everything (tiles + HTTPS certificate) is built into the image.

1. Find your PC's LAN IP:
   - Windows: `ipconfig` → "IPv4 Address" (e.g. `192.168.1.20`)
   - Mac/Linux: `ifconfig` / `ip a`

2. Build & run on the PC (in the project folder):
   ```bash
   CERT_IP=192.168.1.20 docker compose up --build
   ```
   Leave `CERT_IP` out if you don't mind a browser warning on the phone.

3. On the phone open:
   ```
   https://192.168.1.20:8080/
   ```
   Accept the self-signed certificate once ("Advanced → proceed" if warned).

4. Tap **Start AR**, allow camera / motion / location.

Stop with `Ctrl+C` or `docker compose down`.

## Run with Node (no Docker)

```bash
npm install          # optional, no runtime deps
npm run cert         # generate certs/key.pem + certs/cert.pem (needs openssl)
npm run tiles        # cut the map into 500 m tiles (needs Python 3)
npm start            # prints https://<your-pc-ip>:8080/
```

Open that address on the phone and accept the certificate warning once.
Without certs the server falls back to HTTP and phones block camera/motion/GPS.

## Using it

1. Press **Start AR** and allow motion, camera and location (iOS asks for motion first).
2. Hold the phone upright and look around. The top bar shows the nearest pipe
   (type, size, depth, distance, direction).
3. If pipes are rotated against the street, move **Corecție busolă** until they line up.
   If they move too fast/slow when you turn, change **FOV cameră**.
   **Adâncime ×** exaggerates depth, **Grosime ×** pipe width, **Rază vizibilă** how far you see.
4. **Hartă** opens the 2D map in a new tab.

Settings are saved in the browser (`localStorage`) and restored on reload.

## Project layout

```
server.js              static HTTPS server (gzip, tile caching, /healthz)
Dockerfile             Docker image (tiles + self-signed cert built in)
docker-compose.yml     one-service compose file
scripts/
  make-ar-tiles.py     cuts the 27 MB map into 500 m tiles
  gen-cert.js          self-signed certificate (npm run cert)
pipes_map/
  ar-pipes.html        the AR page
  utm-sewer-911-10km-v4.html   the 2D map (opened by "Hartă")
  tiles/               generated tiles (gitignored, built by Docker or npm run tiles)
```

## Updating the data

Rebuild the 2D map with `make-services-911.py`, copy the new `utm-sewer-911-10km-v4.html` into
`pipes_map/`, then `npm run tiles` (needs Python 3). Hand-drawn blocks stored in the map file are
included in the tiles.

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

## Limits

- Coverage: 10 km around Str. Studenților 9/11. Outside it the page says so.
- Real geo-anchored AR (ARCore Geospatial / ARKit) would be more stable; browsers expose no WebXR
  compass heading, so the old WebXR button was removed.
- Three.js is loaded from the jsDelivr CDN: the phone needs internet unless you vendor the library.
- All utility attributes are SYNTHETIC. Not for digging or design.
