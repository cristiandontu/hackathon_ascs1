// Build a compact GeoJSON of OSM building footprints within 10 km of Tekwill.
// Only the footprint + building type are kept; coordinates rounded to ~1 m.
import { readFileSync, writeFileSync } from "node:fs";

const IN = "osm-buildings-10km.json";
const OUT = "buildings-10km.geojson";

const raw = JSON.parse(readFileSync(IN, "utf8"));
const features = [];
const counts = {};

for (const w of raw.elements || []) {
  const t = w.tags && w.tags.building;
  const g = w.geometry || [];
  if (!t || g.length < 3) continue;

  const ring = g.map((p) => [+p.lon.toFixed(5), +p.lat.toFixed(5)]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) ring.push(first);

  // drop consecutive duplicate points (OSM ways sometimes repeat nodes)
  const clean = [ring[0]];
  for (let i = 1; i < ring.length; i++) {
    const a = clean[clean.length - 1];
    const b = ring[i];
    if (a[0] !== b[0] || a[1] !== b[1]) clean.push(b);
  }
  if (clean.length < 4) continue;

  const props = { b: t };
  if (w.tags.name) props.n = w.tags.name;
  const addr = [w.tags["addr:street"], w.tags["addr:housenumber"]].filter(Boolean).join(" ");
  if (addr) props.a = addr;

  counts[t] = (counts[t] || 0) + 1;
  features.push({
    type: "Feature",
    properties: props,
    geometry: { type: "Polygon", coordinates: [clean] },
  });
}

const fc = {
  type: "FeatureCollection",
  name: "buildings-10km",
  metadata: {
    description:
      "OpenStreetMap building footprints within 10 km of Str. Studenților 9/11 (Tekwill), Chișinău.",
    generated: new Date().toISOString().slice(0, 10),
    count: features.length,
    license: "Geometry (c) OpenStreetMap contributors, ODbL 1.0",
  },
  features,
};

writeFileSync(OUT, JSON.stringify(fc), "utf8");
console.error(
  `wrote ${OUT}\n  buildings: ${features.length}\n  top types: ` +
    Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([k, v]) => `${k}=${v}`).join(", ")
);
