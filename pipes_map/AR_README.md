# AR Pipes — Chișinău (UTM campus)

Web-based AR overlay that draws the synthetic utility network from this repo on top of the device camera.

## Data
- `utm-sewer-200m.geojson` — illustrative sewer network (21 segments) around UTM campus.
- Additional layers (storm sewer, water, gas, telecom, connections) are **generated client-side** from the sewer geometry for demo purposes.
- All utility attributes are SYNTHETIC. Geometry follows real OpenStreetMap street centrelines (ODbL 1.0). Not for digging/design.

## Run
```bash
cd pipes_map
python -m http.server 8799
# open http://localhost:8799/ar-pipes.html on a phone (same network)
```
Camera and motion sensors require a secure context (HTTPS or localhost) and user permission.

## Hardcoded paths / coordinates
- Origin defaults to UTM campus: lat 47.0465, lon 28.8559.
- "Use GPS" re-anchors the scene to the device's current location (useful only if you are on-site).
- The GeoJSON is fetched relative to the page (`utm-sewer-200m.geojson`).

## Notes
- Desktop: pseudo-AR (camera feed + device orientation). True WebXR immersive-ar is attempted via "Enter AR (WebXR)" on supported devices.
- For production, replace synthetic data with real utility records and add proper geo-anchoring (ARCore Geospatial / ARKit).