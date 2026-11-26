// Builds an illustrative CITY-WIDE sewer network for Chișinău: sanitary
// mains/laterals/branches split manhole-to-manhole plus a parallel storm sewer,
// within 10 km of Str. Studenților 9/11 (Tekwill) — which covers the whole city.
// Geometry from OpenStreetMap. All attributes are GENERATED.
// Building connections are omitted at city scale (they would be invisible and
// would multiply the file size); the 2 km map keeps them.
import { readFileSync, writeFileSync } from "node:fs";

const CENTER = { lat: 47.0635, lon: 28.8675 }; // Str. Studenților 9/11
const RADIUS = 10000;
const IN = "osm-10km-911.json";
const OUT = "utm-sewer-911-10km.geojson";

const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
const cosLat = Math.cos(rad(CENTER.lat));

function dist(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
const lerp = (a, b, t) => ({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t });

// local metric frame (metres)
const toLocal = (p) => ({ x: (p.lon - CENTER.lon) * 111320 * cosLat, y: (p.lat - CENTER.lat) * 111320 });
const fromLocal = (p) => ({ lat: CENTER.lat + p.y / 111320, lon: CENTER.lon + p.x / (111320 * cosLat) });

function clipCircle(coords, radius) {
  const pts = [];
  for (let i = 0; i < coords.length; i++) {
    const p = coords[i];
    const inside = dist(CENTER, p) <= radius;
    if (i === 0) pts.push({ p, inside });
    const prev = coords[i - 1];
    if (prev) {
      const dPrev = dist(CENTER, prev);
      const dCur = dist(CENTER, p);
      if (dPrev <= radius !== inside) {
        const t = (radius - dPrev) / (dCur - dPrev) || 0.5;
        pts.push({ p: lerp(prev, p, t), inside: true });
      }
      pts.push({ p, inside });
    }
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

function simplify(coords, min = 2) {
  const out = [coords[0]];
  for (let i = 1; i < coords.length; i++) {
    if (dist(out[out.length - 1], coords[i]) >= min) out.push(coords[i]);
  }
  const last = coords[coords.length - 1];
  if (dist(out[out.length - 1], last) > 0.05) out.push(last);
  return out.length >= 2 ? out : coords;
}

function length(coords) {
  let s = 0;
  for (let i = 1; i < coords.length; i++) s += dist(coords[i - 1], coords[i]);
  return s;
}

// split a polyline into runs of at most `maxLen` metres (manhole spacing)
function splitByLength(coords, maxLen) {
  const out = [];
  let cur = [coords[0]];
  let acc = 0;
  for (let i = 1; i < coords.length; i++) {
    let a = cur[cur.length - 1];
    const b = coords[i];
    let d = dist(a, b);
    while (acc + d > maxLen) {
      const t = (maxLen - acc) / d;
      const p = lerp(a, b, t);
      cur.push(p);
      out.push(cur);
      cur = [p];
      a = p;
      d = dist(a, b);
      acc = 0;
    }
    cur.push(b);
    acc += d;
  }
  if (cur.length >= 2 && acc > 1) out.push(cur);
  return out;
}

// offset a polyline sideways by `m` metres (positive = right of travel direction)
function offsetLine(coords, m) {
  const pts = coords.map(toLocal);
  if (pts.length < 2) return null;
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[i - 1];
    const next = pts[i + 1];
    let nx = 0;
    let ny = 0;
    if (prev) {
      const dx = pts[i].x - prev.x;
      const dy = pts[i].y - prev.y;
      const l = Math.hypot(dx, dy) || 1;
      nx += dy / l;
      ny += -dx / l;
    }
    if (next) {
      const dx = next.x - pts[i].x;
      const dy = next.y - pts[i].y;
      const l = Math.hypot(dx, dy) || 1;
      nx += dy / l;
      ny += -dx / l;
    }
    const l = Math.hypot(nx, ny) || 1;
    out.push({ x: pts[i].x + (nx / l) * m, y: pts[i].y + (ny / l) * m });
  }
  return out.map(fromLocal);
}

function polyAreaCentroid(coords) {
  const pts = coords.map(toLocal);
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const cross = pts[i].x * pts[i + 1].y - pts[i + 1].x * pts[i].y;
    a += cross;
    cx += (pts[i].x + pts[i + 1].x) * cross;
    cy += (pts[i].y + pts[i + 1].y) * cross;
  }
  a *= 0.5;
  if (Math.abs(a) < 1) {
    const n = pts.length;
    const mx = pts.reduce((s, p) => s + p.x, 0) / n;
    const my = pts.reduce((s, p) => s + p.y, 0) / n;
    return fromLocal({ x: mx, y: my });
  }
  cx /= 6 * a;
  cy /= 6 * a;
  return fromLocal({ x: cx, y: cy });
}

// deterministic pseudo-random from an integer
function rnd(seed, i) {
  const x = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const raw = JSON.parse(readFileSync(IN, "utf8"));
const ways = (raw.elements || []).map((w) => ({
  id: w.id,
  tags: w.tags || {},
  coords: (w.geometry || []).map((g) => ({ lat: g.lat, lon: g.lon })),
}));

const SKIP_BUILDING = new Set([
  "garage", "garages", "shed", "roof", "carport", "greenhouse",
  "hut", "kiosk", "tent", "container", "ruins", "construction",
]);

const highways = [];
const buildings = [];
for (const w of ways) {
  if (w.tags.highway === "track") continue; // field/forest tracks: too much noise at city scale
  if (w.tags.highway && w.coords.length >= 2) highways.push(w);
  if (w.tags.building && w.coords.length >= 3 && !SKIP_BUILDING.has(w.tags.building)) buildings.push(w);
}

const CLASS = {
  trunk: "main", primary: "main", secondary: "main",
  tertiary: "lateral", unclassified: "lateral",
  residential: "lateral", living_street: "lateral",
  pedestrian: "branch", service: "branch",
};

const SPEC = {
  main: { d: [400, 500, 600], mat: "beton armat", depth: [2.6, 3.6], slope: [0.3, 0.7] },
  lateral: { d: [200, 250, 315], mat: "PVC", depth: [1.6, 2.4], slope: [0.6, 1.4] },
  branch: { d: [150, 160, 200], mat: "PVC", depth: [1.1, 1.8], slope: [1.0, 2.0] },
  storm: { d: [300, 400, 500], mat: "beton", depth: [1.0, 1.8], slope: [0.4, 0.9] },
  storm_lat: { d: [200, 250, 300], mat: "beton", depth: [0.9, 1.5], slope: [0.6, 1.2] },
  conn: { d: [110, 125, 160], mat: "PVC", depth: [0.8, 1.4], slope: [1.5, 3.0] },
  conn_storm: { d: [160, 200, 250], mat: "PVC", depth: [0.7, 1.3], slope: [1.2, 2.5] },
  conn_aux: { d: [90, 110, 125], mat: "PVC", depth: [0.9, 1.5], slope: [1.8, 3.5] },
};

let seq = { main: 0, lateral: 0, branch: 0, storm: 0, conn: 0 };
const features = [];
const sanitaryPoints = []; // { p, role } for nearest-neighbour search

function addFeature(props, coords, utility) {
  const id = props.id;
  features.push({
    type: "Feature",
    properties: {
      id,
      utility,
      ...props,
      data_quality: "SYNTHETIC - illustrative only, NOT survey data",
      source: "geometry: OpenStreetMap; sewer attributes: generated",
      generated: TODAY,
    },
    geometry: {
      type: "LineString",
      coordinates: coords.map((p) => [+p.lon.toFixed(5), +p.lat.toFixed(5)]),
    },
  });
}

const TODAY = new Date().toISOString().slice(0, 10);

// ---------- 1. street pipes, split manhole-to-manhole ----------
for (const w of highways) {
  const hw = w.tags.highway;
  const role = CLASS[hw] || "branch";
  const spec = SPEC[role];
  const seed = Number(w.id) || w.coords.length;

  for (const run of clipCircle(w.coords, RADIUS)) {
    const coords = simplify(run, 2);
    const total = length(coords);
    if (total < 6) continue;

    const maxSeg = role === "branch"
      ? 120 + Math.round(rnd(seed, 1) * 60)   // minor street pipes: 120..180 m
      : 90 + Math.round(rnd(seed, 1) * 40);   // mains/laterals: 90..130 m
    const pieces = splitByLength(coords, maxSeg);

    for (const piece of pieces) {
      const len = length(piece);
      if (len < 4) continue;
      seq[role] += 1;
      const k = seq[role];
      const d = spec.d[Math.floor(rnd(seed, k) * spec.d.length)];
      const depth = +(spec.depth[0] + rnd(seed, k + 7) * (spec.depth[1] - spec.depth[0])).toFixed(2);
      const slope = +(spec.slope[0] + rnd(seed, k + 13) * (spec.slope[1] - spec.slope[0])).toFixed(2);

      addFeature(
        {
          id: `SW-${role === "main" ? "M" : role === "lateral" ? "L" : "B"}-${String(k).padStart(5, "0")}`,
          role,
          diameter_mm: d,
          material: spec.mat,
          depth_m: depth,
          slope_pct: slope,
          length_m: +len.toFixed(1),
          street: w.tags.name || "",
          highway: hw,
          osm_way: w.id,
          segment: pieces.indexOf(piece) + 1,
        },
        piece,
        "sewer"
      );

      for (const p of piece) sanitaryPoints.push({ p, role });
    }
  }
}

// ---------- 2. parallel storm sewer (mains + laterals) ----------
let stormCount = 0;
for (const w of highways) {
  const hw = w.tags.highway;
  const base = CLASS[hw];
  if (base !== "main" && base !== "lateral") continue;
  const seed = Number(w.id) || 3;

  for (const run of clipCircle(w.coords, RADIUS)) {
    const coords = simplify(run, 2);
    if (length(coords) < 25) continue;
    const shifted = offsetLine(coords, 3.5 + rnd(seed, 5) * 2);
    if (!shifted) continue;
    for (const run2 of clipCircle(shifted, RADIUS)) {
      const c2 = simplify(run2, 2);
      if (length(c2) < 6) continue;
      const spec = base === "main" ? SPEC.storm : SPEC.storm_lat;
      for (const piece of splitByLength(c2, 120 + Math.round(rnd(seed, 9) * 40))) {
        const len = length(piece);
        if (len < 4) continue;
        stormCount += 1;
        const k = stormCount;
        addFeature(
          {
            id: `ST-${base === "main" ? "M" : "L"}-${String(k).padStart(5, "0")}`,
            role: base === "main" ? "storm_main" : "storm_lateral",
            diameter_mm: spec.d[Math.floor(rnd(seed, k) * spec.d.length)],
            material: spec.mat,
            depth_m: +(spec.depth[0] + rnd(seed, k + 3) * (spec.depth[1] - spec.depth[0])).toFixed(2),
            slope_pct: +(spec.slope[0] + rnd(seed, k + 11) * (spec.slope[1] - spec.slope[0])).toFixed(2),
            length_m: +len.toFixed(1),
            street: w.tags.name || "",
            highway: hw,
            osm_way: w.id,
          },
          piece,
          "storm_sewer"
        );
      }
    }
  }
}

const fc = {
  type: "FeatureCollection",
  name: "sewer-911-10km",
  metadata: {
    description:
      "Illustrative sanitary + storm sewer network within 10 km of Str. Studenților 9/11 (Tekwill), Chișinău — covers the whole city. Building connections omitted at this scale. Synthetic attributes, OSM-derived geometry.",
    center: [CENTER.lon, CENTER.lat],
    radius_m: RADIUS,
    generated: TODAY,
    counts: {
      sanitary_main: seq.main,
      sanitary_lateral: seq.lateral,
      sanitary_branch: seq.branch,
      storm: stormCount,
    },
    license: "Geometry (c) OpenStreetMap contributors, ODbL 1.0",
    warning: "Do not use for digging, design or any engineering purpose.",
  },
  features,
};

writeFileSync(OUT, JSON.stringify(fc), "utf8");
const total = features.reduce((a, f) => a + f.properties.length_m, 0);
console.error(
  `wrote ${OUT}\n` +
    `  features: ${features.length} (main ${seq.main}, lateral ${seq.lateral}, branch ${seq.branch}, storm ${stormCount})\n` +
    `  total length: ${(total / 1000).toFixed(1)} km`
);
