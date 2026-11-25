// Builds an ILLUSTRATIVE (synthetic) sewer network around UTM campus, Chișinău.
// Geometry: OpenStreetMap street centrelines, clipped to a 200 m radius.
// Attributes: generated, NOT survey data.
import { writeFileSync } from "node:fs";

const CENTER = { lat: 47.0465, lon: 28.8559 }; // UTM campus, str. Studenților / Florilor
const RADIUS = 200; // metres
const OUT = "utm-sewer-200m.geojson";

const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
function dist(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
const lerp = (a, b, t) => ({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t });

const dLat = RADIUS / 111320;
const dLon = RADIUS / (111320 * Math.cos(rad(CENTER.lat)));
const bbox = [
  CENTER.lon - dLon * 1.1,
  CENTER.lat - dLat * 1.1,
  CENTER.lon + dLon * 1.1,
  CENTER.lat + dLat * 1.1,
].map((v) => v.toFixed(6)).join(",");

const url = `https://api.openstreetmap.org/api/0.6/map?bbox=${bbox}`;
console.error("fetching", url);
const res = await fetch(url, { headers: { "User-Agent": "opencode-research/1.0" } });
if (!res.ok) throw new Error("OSM " + res.status);
const xml = await res.text();

// --- parse OSM XML ---
const nodes = new Map();
for (const m of xml.matchAll(/<node id="(-?\d+)"[^>]*lat="([-\d.]+)"[^>]*lon="([-\d.]+)"/g)) {
  nodes.set(m[1], { lat: +m[2], lon: +m[3] });
}
const ways = [];
for (const m of xml.matchAll(/<way id="(-?\d+)"[^>]*>([\s\S]*?)<\/way>/g)) {
  const id = m[1];
  const body = m[2];
  const refs = [...body.matchAll(/<nd ref="(-?\d+)"/g)].map((x) => x[1]);
  const tags = {};
  for (const t of body.matchAll(/<tag k="([^"]+)" v="([^"]*)"/g)) tags[t[1]] = t[2];
  const coords = refs.map((r) => nodes.get(r)).filter(Boolean);
  if (coords.length >= 2) ways.push({ id, tags, coords });
}

const KEEP = new Set([
  "residential", "service", "unclassified", "tertiary", "secondary",
  "primary", "living_street", "pedestrian", "track",
]);

// --- clip a polyline to the circle, returning inside runs ---
function clip(coords) {
  const pts = [];
  for (let i = 0; i < coords.length; i++) {
    const p = coords[i];
    const inside = dist(CENTER, p) <= RADIUS;
    if (i === 0) pts.push({ p, inside });
    const prev = coords[i - 1];
    if (prev) {
      const dPrev = dist(CENTER, prev);
      const dCur = dist(CENTER, p);
      const wasIn = dPrev <= RADIUS;
      if (wasIn !== inside) {
        const t = (RADIUS - dPrev) / (dCur - dPrev) || 0.5;
        pts.push({ p: lerp(prev, p, t), inside: true });
      }
    }
    if (i > 0) pts.push({ p, inside });
  }
  const runs = [];
  let cur = [];
  for (const q of pts) {
    if (q.inside) cur.push(q.p);
    else {
      if (cur.length >= 2) runs.push(cur);
      cur = [];
    }
  }
  if (cur.length >= 2) runs.push(cur);
  return runs;
}

function length(coords) {
  let s = 0;
  for (let i = 1; i < coords.length; i++) s += dist(coords[i - 1], coords[i]);
  return s;
}

const buildings = ways.filter((w) => w.tags.building && w.coords.length >= 3);
const segs = [];
for (const w of ways) {
  const hw = w.tags.highway;
  if (!KEEP.has(hw)) continue;
  for (const run of clip(w.coords)) {
    const len = length(run);
    if (len < 5) continue;
    segs.push({
      osm: w.id,
      name: w.tags.name || w.tags["addr:street"] || "",
      highway: hw,
      coords: run,
      len,
    });
  }
}

// --- classify: longest = main, medium = lateral, short = branch ---
segs.sort((a, b) => b.len - a.len);
const mains = new Set(segs.slice(0, Math.max(1, Math.min(3, Math.round(segs.length * 0.15)))).map((s) => s.osm + "@" + s.len));
const today = new Date().toISOString().slice(0, 10);

const features = segs.map((s, i) => {
  const isMain = mains.has(s.osm + "@" + s.len);
  const role = isMain ? "main" : s.len >= 35 ? "lateral" : "branch";
  const spec =
    role === "main"
      ? { d: 300, mat: "concrete", depth: 2.6, slope: 0.6 }
      : role === "lateral"
      ? { d: 200, mat: "PVC", depth: 1.8, slope: 0.9 }
      : { d: 150, mat: "PVC", depth: 1.4, slope: 1.2 };
  const prefix = role === "main" ? "SW-M" : role === "lateral" ? "SW-L" : "SW-B";
  return {
    type: "Feature",
    properties: {
      id: `${prefix}-${String(i + 1).padStart(3, "0")}`,
      utility: "sewer",
      role,
      diameter_mm: spec.d,
      material: spec.mat,
      depth_m: spec.depth,
      slope_pct: spec.slope,
      length_m: +s.len.toFixed(1),
      street: s.name,
      highway: s.highway,
      osm_way: s.osm,
      data_quality: "SYNTHETIC - illustrative only, NOT survey data",
      source: "geometry: OpenStreetMap street centrelines; sewer attributes: generated",
      generated: today,
    },
    geometry: {
      type: "LineString",
      coordinates: s.coords.map((p) => [+p.lon.toFixed(6), +p.lat.toFixed(6)]),
    },
  };
});

const fc = {
  type: "FeatureCollection",
  name: "utm-sewer-200m",
  metadata: {
    description:
      "Illustrative sewer network within 200 m of UTM campus, Chișinău. Synthetic: not derived from utility records.",
    center: [CENTER.lon, CENTER.lat],
    radius_m: RADIUS,
    generated: today,
    license: "Geometry (c) OpenStreetMap contributors, ODbL 1.0",
    warning: "Do not use for digging, design or any engineering purpose.",
  },
  features,
};

writeFileSync(OUT, JSON.stringify(fc, null, 1), "utf8");
const total = features.reduce((a, f) => a + f.properties.length_m, 0);
console.error(
  `wrote ${OUT}: ${features.length} features, ${total.toFixed(0)} m total, ` +
    `${features.filter((f) => f.properties.role === "main").length} main`
);
