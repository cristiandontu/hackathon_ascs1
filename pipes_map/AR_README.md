# AR Pipes — Chișinău (UTM campus)

Web-based AR overlay that draws the synthetic utility network from this repo on top of the device camera.

## Data
- `utm-sewer-200m.geojson` — illustrative sewer network (21 segments) around UTM campus.
- Additional layers (storm sewer, water, gas, telecom, connections) are **generated client-side** from the sewer geometry for demo purposes.
- All utility attributes are SYNTHETIC. Geometry follows real OpenStreetMap street centrelines (ODbL 1.0). Not for digging/design.

## Run (any phone on the same network)

### Option A — npm / Node
```bash
# from repo root
npm install   # optional, no deps
npm run cert  # generates certs/key.pem + certs/cert.pem (needs openssl)
npm start     # HTTPS on 0.0.0.0:8080
# then open https://<your-pc-ip>:8080/ar-pipes.html on the phone
# (accept the self-signed cert warning once)
```
Without certs it falls back to HTTP, but phone browsers block camera/motion on insecure origins.

### Option B — Docker
```bash
docker compose up --build
# open https://<your-pc-ip>:8080/ar-pipes.html on the phone
```
The image generates a self-signed HTTPS cert at build time, so camera/motion work on phones.
Camera and motion sensors require a secure context (HTTPS or localhost) and user permission.

## Hardcoded paths / coordinates
- Origin defaults to UTM campus: lat 47.062171, lon 28.868165.
- "Use GPS" re-anchors the scene to the device's current location (useful only if you are on-site).
- The GeoJSON is fetched relative to the page (`utm-sewer-200m.geojson`).

## Notes
- Desktop: pseudo-AR (camera feed + device orientation). True WebXR immersive-ar is attempted via "Enter AR (WebXR)" on supported devices.
- For production, replace synthetic data with real utility records and add proper geo-anchoring (ARCore Geospatial / ARKit).