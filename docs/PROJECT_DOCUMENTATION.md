# AR Pipes — Chișinău: Project Documentation

> Course: **Software Requirements Analysis and Specification (ASCS)**, UTM · FCIM · F.O.013
> Author: student project (team), branch `demo3`

---

## 1. Project overview

**AR Pipes** is a web-based Augmented Reality overlay that draws a synthetic utility network
(sanitary sewer, storm sewer, service lines and building outlines) on top of the phone camera,
covering ~10 km around Tekwill (Chișinău, Moldova).

The user holds the phone upright, looks around, and sees the pipes **through the ground** in 3D,
anchored to real-world GPS coordinates. A 2D map view is also available.

**All utility data is synthetic.** Pipe routes follow real OpenStreetMap street centrelines
(ODbL 1.0); diameters, depths and connections are generated. The page states this clearly and
warns that it is not for digging or design.

## 2. How it works

### 2.1 Data pipeline

1. **Source data** lives in `pipes_map/utm-sewer-911-10km-v4.html` as a JSON object `D`:
   - `D.f` — 190 393 pipe features `[role, depth(m), diameter(mm), label, [lon,lat,...]]`
   - `D.b` — 65 488 building polygons
   - `D.c` — map centre `[lat, lon]`, `D.r` — radius (10 000 m)
   - `D.ub` — hand-drawn building blocks that generate extra service lines
2. **Tiling** (`scripts/make-ar-tiles.py`) cuts the 27 MB map into ~1 056 tiles of 500 m,
   storing coordinates in decimetres to keep each tile ~0.1–0.2 MB (gzipped).
3. **AR page** (`pipes_map/ar-pipes.html`) loads only the tiles around the user's GPS position.

### 2.2 Runtime (AR page)

- **Position** comes from `navigator.geolocation` (high accuracy), smoothed to avoid jitter.
- **Heading** comes from the absolute compass (`deviceorientationabsolute` on Android,
  `webkitCompassHeading` on iOS).
- **Rendering** uses Three.js (`LineSegments2`): pipes are drawn relative to the user's
  local metre coordinates; the camera is anchored so pipes stay static while the user moves
  below a configurable threshold ("Prag mișcare", 10–200 m, default 60 m).
- **Tiles** are fetched on demand; the scene re-anchors only when the user moves beyond the
  threshold or new tiles load.
- **GPS** is paused when the tab is hidden and resumed only if permission is already granted,
  so the browser does not ask again.
- **Settings** (visible range, depth exaggeration, line width, eye height, FOV, compass trim,
  movement threshold) are persisted in `localStorage`.

### 2.3 Server

`server.js` is a small static HTTPS server (Node 20+):

- Serves files from `pipes_map/` (default route `/` → `ar-pipes.html`).
- HTTPS when `certs/key.pem` + `certs/cert.pem` exist (required for phone camera/motion/GPS);
  falls back to HTTP otherwise.
- Gzip compression, ETag/304 caching, HEAD support, `/healthz` endpoint.
- Docker image builds the tiles and a self-signed certificate during build, so the phone
  works out of the box on the same Wi-Fi (`CERT_IP=<lan-ip> docker compose up --build`).

### 2.4 Importing GIS/CAD data

`scripts/import_geojson.py` converts a GeoJSON file (LineStrings + Polygons) into the project's
map format, mapping properties (`role`, `depth`, `diameter`, `name`). DWG/DXF/SHP/GeoPackage
files are first converted to GeoJSON with GDAL (`ogr2ogr`) or QGIS; DWG needs the ODA File
Converter. See `README.md` → "Importing from GIS / CAD formats".

## 3. Languages and technologies

| Layer | Technology |
|-------|------------|
| AR client | HTML5, CSS3, JavaScript (ES modules) |
| 3D rendering | Three.js 0.160 (via jsDelivr CDN) |
| Server | Node.js 20 (built-in `http`/`https`, `zlib`, `fs`) |
| Tiling/import scripts | Python 3 (`make-ar-tiles.py`, `import_geojson.py`) |
| Certificate | OpenSSL (self-signed, SAN includes LAN IP) |
| Container | Docker + Docker Compose (node:20-alpine) |
| Data format | JSON embedded in HTML; GeoJSON for import |
| Source data | OpenStreetMap (ODbL 1.0) |

No database, no build step for the client (pure static files). The only runtime dependency is
Node.js; Python is needed only to (re)generate tiles.

## 4. Future improvements

- **Real geo-anchoring**: use ARCore Geospatial / ARKit for stable, drift-free placement
  instead of compass + GPS smoothing.
- **Offline support**: vendor Three.js and tiles so the phone works without internet.
- **Richer data**: real utility records (depth, diameter, material) instead of synthetic values;
  per-pipe metadata pop-ups in AR.
- **Multi-layer support**: water, gas, telecom, electricity (currently only sewer).
- **Accuracy**: sub-metre positioning via RTK GPS or visual-inertial odometry.
- **Performance**: LOD (level of detail) for pipes, Web Workers for tile parsing.
- **UX**: onboarding, calibration wizard, better error states, accessibility.
- **Security/privacy**: clearer consent for location/camera, no desktop sharing by default.
- **Testing**: automated checks for tile generation and AR page smoke tests.

## 5. ASCS — Software Requirements Analysis and Specification

This section maps the project to the ASCS course concepts (based on Wiegers & Beatty,
*Software Requirements*, and the UTM FCIM lecture notes).

### 5.1 Vision and scope

- **Business objective (business requirement)**: let a phone user see the underground utility
  network around them in AR, 10 km around Tekwill, using only a browser (no app install).
- **User requirement**: "As a field technician / student, I want to see pipes through the ground
  on my phone camera so I can understand where utilities are."
- **Scope**: AR viewing + 2D map + (optional) importing GIS/CAD data. Out of scope: editing
  pipes, real-time collaboration, native mobile app.
- **Out-of-scope ideas** (rejected unless budget/schedule/staff change): native iOS/Android
  app, real-time multi-user, full CAD editor.

### 5.2 User classes

| Class | Description | Favored? |
|-------|-------------|----------|
| Field technician / surveyor | Walks on site, needs pipe location & depth | Yes |
| Student / researcher | Explores the synthetic network for learning | Yes |
| Developer / maintainer | Updates data, runs server, imports GIS files | No |
| Indirect (Health & Safety, planners) | Reads reports/maps, never runs AR | Indirect |

One person can belong to several classes (e.g. a developer who also tests on site).

### 5.3 Elicitation techniques used

- **Interview** with the course supervisor / domain owner (depth, diameter, radius).
- **Document analysis** of OpenStreetMap data and existing map files.
- **Observation** of how users hold the phone and look around (compass calibration).
- **Prototyping** the AR page early to discover usability issues (FOV, depth slider).

### 5.4 Requirements (EARS style)

- **Ubiquitous**: "The system shall render pipes relative to the user's local metre coordinates."
- **Event-driven**: "When a GPS fix arrives, the system shall update the user position and
  reload tiles if the user left the loaded area."
- **Unwanted behaviour**: "If GPS permission is denied, then the system shall show the Tekwill
  centre area and a message explaining how to enable location."
- **Quality attribute**: "The AR page shall load the first tiles within 5 seconds on a 4G
  connection."
- **Business rule (domain assumption)**: "All utility attributes are synthetic; the page shall
  display a warning that it is not for digging or design."

### 5.5 Known / unknown (requirements discovery)

- **Known · declared**: tile size 500 m, radius 10 km, 190 393 pipes.
- **Known · undeclared** (written now): phone needs HTTPS; GPS smoothing factor; movement
  threshold for re-anchoring.
- **Unknown · declared (TBD)**: optimal depth exaggeration default; whether to add a ground
  plane (resolved: added faint grid).
- **Unknown · undeclared**: how users actually hold the phone in the field — to be discovered
  by observation.

### 5.6 Defect cost awareness

Per Wiegers & Beatty, a defect found in operation costs 100×+ more than one found while
writing requirements. This project mitigates that by:

- Stating assumptions explicitly (synthetic data, GPS accuracy).
- Validating the data pipeline with a test (GeoJSON → HTML → tiles) before shipping.
- Keeping requirements traceable to commits (each change references the feature).

### 5.7 Standards

The SRS structure follows ISO/IEC/IEEE 29148 (2018): stakeholder, system and software
requirements, each complete, consistent, unambiguous, verifiable, feasible, traceable and
necessary. IEEE 830-1998 is withdrawn and is not used.

---

*Document prepared for the ASCS course. Concepts adapted from Wiegers & Beatty,
"Software Requirements", and UTM FCIM lecture notes (Chapters 1, 2, 5, 6, 7, 11).*
