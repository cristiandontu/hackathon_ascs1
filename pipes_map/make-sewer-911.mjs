// Builds a DENSE illustrative sewer network around Str. Studenților 9/11 (Tekwill),
// Chișinău: sanitary mains/laterals/branches split manhole-to-manhole, a parallel
// storm sewer, and one service connection per building.
// Geometry from OpenStreetMap. All attributes are GENERATED.
import { readFileSync, writeFileSync } from "node:fs";

const CENTER = { lat: 47.0635, lon: 28.8675 }; // Str. Studenților 9/11
const RADIUS = 2000;
const IN = "osm-2km-911.json";
const OUT = "utm-sewer-911-2km.geojson";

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
  if (w.tags.highway && w.coords.length >= 2) highways.push(w);
  if (w.tags.building && w.coords.length >= 3 && !SKIP_BUILDING.has(w.tags.building)) buildings.push(w);
}

const CLASS = {
  trunk: "main", primary: "main", secondary: "main",
  tertiary: "lateral", unclassified: "lateral",
  residential: "lateral", living_street: "lateral",
  pedestrian: "branch", service: "branch", track: "branch",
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
      coordinates: coords.map((p) => [+p.lon.toFixed(6), +p.lat.toFixed(6)]),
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

    const maxSeg = 28 + Math.round(rnd(seed, 1) * 26); // 28..54 m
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
      for (const piece of splitByLength(c2, 34 + Math.round(rnd(seed, 9) * 22))) {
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

// ---------- 3. building connections to nearest sanitary point ----------
const CELL = 120;
const grid = new Map();
const key = (x, y) => `${Math.floor(x / CELL)}:${Math.floor(y / CELL)}`;
for (const q of sanitaryPoints) {
  const l = toLocal(q.p);
  const k = key(l.x, l.y);
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push({ p: q.p, role: q.role, x: l.x, y: l.y });
}

function priority(role) {
  return role === "main" ? 3 : role === "lateral" ? 2 : 1;
}

function nearestPoints(target, n) {
  const l = toLocal(target);
  const gx = Math.floor(l.x / CELL);
  const gy = Math.floor(l.y / CELL);
  const cand = [];
  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      const arr = grid.get(`${gx + dx}:${gy + dy}`);
      if (!arr) continue;
      for (const q of arr) {
        const d = Math.hypot(q.x - l.x, q.y - l.y);
        if (d <= 120) cand.push({ q, d });
      }
    }
  }
  if (!cand.length) return [];
  cand.sort((a, b) => {
    const pa = priority(a.q.role);
    const pb = priority(b.q.role);
    if (pb !== pa) return pb - pa;
    return a.d - b.d;
  });
  const out = [];
  const seen = new Set();
  for (const c of cand) {
    const keyp = c.q.p.lat.toFixed(6) + "," + c.q.p.lon.toFixed(6);
    if (seen.has(keyp)) continue;
    seen.add(keyp);
    out.push(c);
    if (out.length >= n) break;
  }
  return out;
}

let connCount = 0;
let stormConnCount = 0;
let auxConnCount = 0;
let skipped = 0;
for (const b of buildings) {
  const c = polyAreaCentroid(b.coords);
  if (dist(CENTER, c) > RADIUS + 60) continue;
  const nears = nearestPoints(c, 3);
  if (!nears.length) {
    skipped += 1;
    continue;
  }

  // 1) sanitary connection (main tray)
  connCount += 1;
  const k1 = connCount;
  const spec1 = SPEC.conn;
  addFeature(
    {
      id: `CN-${String(k1).padStart(5, "0")}`,
      role: "connection",
      diameter_mm: spec1.d[Math.floor(rnd(k1, 2) * spec1.d.length)],
      material: spec1.mat,
      depth_m: +(spec1.depth[0] + rnd(k1, 4) * (spec1.depth[1] - spec1.depth[0])).toFixed(2),
      slope_pct: +(spec1.slope[0] + rnd(k1, 6) * (spec1.slope[1] - spec1.slope[0])).toFixed(2),
      length_m: +nears[0].d.toFixed(1),
      building: b.tags.name || "",
      building_type: b.tags.building,
      addr: [b.tags["addr:street"], b.tags["addr:housenumber"]].filter(Boolean).join(" "),
      osm_way: b.id,
      conn_type: "sanitary",
      target_role: nears[0].q.role,
    },
    [c, nears[0].q.p],
    "sewer_connection"
  );

  // 2) storm connection
  const stormTarget = nears.length >= 2 ? nears[1] : nears[0];
  stormConnCount += 1;
  const k2 = stormConnCount;
  const spec2 = SPEC.conn_storm;
  addFeature(
    {
      id: `CN-ST-${String(k2).padStart(5, "0")}`,
      role: "storm_connection",
      diameter_mm: spec2.d[Math.floor(rnd(k2 + 100, 2) * spec2.d.length)],
      material: spec2.mat,
      depth_m: +(spec2.depth[0] + rnd(k2 + 100, 4) * (spec2.depth[1] - spec2.depth[0])).toFixed(2),
      slope_pct: +(spec2.slope[0] + rnd(k2 + 100, 6) * (spec2.slope[1] - spec2.slope[0])).toFixed(2),
      length_m: +stormTarget.d.toFixed(1),
      building: b.tags.name || "",
      building_type: b.tags.building,
      addr: [b.tags["addr:street"], b.tags["addr:housenumber"]].filter(Boolean).join(" "),
      osm_way: b.id,
      conn_type: "storm",
      target_role: stormTarget.q.role,
    },
    [c, stormTarget.q.p],
    "storm_connection"
  );

  // 3) auxiliary connection (only if a third distinct point exists)
  if (nears.length >= 3) {
    const auxTarget = nears[2];
    auxConnCount += 1;
    const k3 = auxConnCount;
    const spec3 = SPEC.conn_aux;
    addFeature(
      {
        id: `CN-AU-${String(k3).padStart(5, "0")}`,
        role: "aux_connection",
        diameter_mm: spec3.d[Math.floor(rnd(k3 + 200, 2) * spec3.d.length)],
        material: spec3.mat,
        depth_m: +(spec3.depth[0] + rnd(k3 + 200, 4) * (spec3.depth[1] - spec3.depth[0])).toFixed(2),
        slope_pct: +(spec3.slope[0] + rnd(k3 + 200, 6) * (spec3.slope[1] - spec3.slope[0])).toFixed(2),
        length_m: +auxTarget.d.toFixed(1),
        building: b.tags.name || "",
        building_type: b.tags.building,
        addr: [b.tags["addr:street"], b.tags["addr:housenumber"]].filter(Boolean).join(" "),
        osm_way: b.id,
        conn_type: "auxiliary",
        target_role: auxTarget.q.role,
      },
      [c, auxTarget.q.p],
      "aux_connection"
    );
  }
}

const fc = {
  type: "FeatureCollection",
  name: "sewer-911-2km",
  metadata: {
    description:
      "Illustrative sanitary + storm sewer network within 2 km of Str. Studenților 9/11 (Tekwill), Chișinău. Multiple service connections per building. Synthetic attributes, OSM-derived geometry.",
    center: [CENTER.lon, CENTER.lat],
    radius_m: RADIUS,
    generated: TODAY,
    counts: {
      sanitary_main: seq.main,
      sanitary_lateral: seq.lateral,
      sanitary_branch: seq.branch,
      storm: stormCount,
      connections: connCount,
      storm_connections: stormConnCount,
      aux_connections: auxConnCount,
      buildings_skipped: skipped,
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
    `  features: ${features.length} (main ${seq.main}, lateral ${seq.lateral}, branch ${seq.branch}, storm ${stormCount}, conn ${connCount}, storm_conn ${stormConnCount}, aux ${auxConnCount})\n` +
    `  skipped buildings: ${skipped}\n` +
    `  total length: ${(total / 1000).toFixed(1)} km`
);
