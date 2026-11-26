#!/usr/bin/env python3
"""Rebuilds the service connections of utm-sewer-911-2km.geojson.
Every building gets a sanitary line and a storm line drawn from its footprint edge
straight to the NEAREST POINT ON a street pipe (snapped to the pipe line, not to a vertex).
Large buildings get a second outlet. Street pipes are kept as they were.
All attributes are synthetic. Needs: utm-sewer-911-2km.geojson + osm-2km-911.json."""
import json, math, random, sys, os
# usage: python3 make-services-911.py [in.geojson in.osm.json out.geojson out.html]
A = sys.argv[1:]
IN_GJ, IN_OSM, OUT_GJ, OUT_HTML = A if len(A) == 4 else (
    "utm-sewer-911-2km.geojson", "osm-2km-911.json", "utm-sewer-911-2km-v2.geojson", "utm-sewer-911-2km-v2.html")
TPL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tpl-911.html")
LAT0, LON0 = 47.0635, 28.8675
KX = 111320 * math.cos(math.radians(LAT0)); KY = 111320
loc = lambda lon, lat: ((lon - LON0) * KX, (lat - LAT0) * KY)
geo = lambda x, y: (round(LON0 + x / KX, 6), round(LAT0 + y / KY, 6))
random.seed(911)

FAR = "utm-sewer-911-10km.geojson"; BLD10 = "osm-buildings-10km.json"; BLDGJ = "buildings-10km.geojson"
MODE10 = os.path.exists(FAR) and (os.path.exists(BLDGJ) or os.path.exists(BLD10))
if MODE10: OUT_HTML = "utm-sewer-911-10km-v4.html"; OUT_GJ = "utm-sewer-911-10km-v4.geojson"   # whole-city mode: house lines for every building of the 10 km map
gj = json.load(open(FAR if MODE10 else IN_GJ))
if MODE10 and os.path.exists(BLDGJ):   # building footprints as GeoJSON: props b = type, n = name, a = address
    osm = {"elements": [{"id": i, "tags": {"building": x["properties"].get("b", "yes"), "name": x["properties"].get("n", ""),
            "addr:street": x["properties"].get("a", "")}, "geometry": [{"lon": c[0], "lat": c[1]} for c in x["geometry"]["coordinates"][0]]}
            for i, x in enumerate(json.load(open(BLDGJ))["features"]) if x["geometry"]["type"] == "Polygon"]}
else:
    osm = json.load(open(BLD10 if MODE10 else IN_OSM))
RADIUS = gj["metadata"].get("radius_m", 2000)
STREET = {"main", "lateral", "branch", "storm_main", "storm_lateral"}
pipes = [f for f in gj["features"] if f["properties"]["role"] in STREET]
W_SAN = {"main": .6, "lateral": .8, "branch": 1.0}
W_STORM = {"storm_main": .8, "storm_lateral": 1.0}

CELL = 60
def build_index(roles):
    g = {}
    for i, f in enumerate(pipes):
        r = f["properties"]["role"]
        if r not in roles: continue
        pts = [loc(*c) for c in f["geometry"]["coordinates"]]
        for a, b in zip(pts, pts[1:]):
            x0, x1 = sorted((a[0], b[0])); y0, y1 = sorted((a[1], b[1]))
            for cx in range(int(x0 // CELL), int(x1 // CELL) + 1):
                for cy in range(int(y0 // CELL), int(y1 // CELL) + 1):
                    g.setdefault((cx, cy), []).append((a, b, i))
    return g
IDX_SAN, IDX_ST = build_index(W_SAN), build_index(W_STORM)

def snap(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]; l2 = dx * dx + dy * dy
    t = 0 if not l2 else max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2))
    return (a[0] + t * dx, a[1] + t * dy)

def nearest(p, idx, weights, maxd=160, exclude=()):
    best = None; r = int(maxd // CELL) + 1
    cx, cy = int(p[0] // CELL), int(p[1] // CELL)
    for i in range(cx - r, cx + r + 1):
        for j in range(cy - r, cy + r + 1):
            for a, b, fi in idx.get((i, j), ()):
                if fi in exclude: continue
                q = snap(p, a, b); d = math.hypot(q[0] - p[0], q[1] - p[1])
                if d > maxd: continue
                s = d * weights[pipes[fi]["properties"]["role"]]
                if best is None or s < best[0]: best = (s, d, q, fi)
    return best

def boundary_point(poly, target):
    best = None
    for k in range(len(poly) - 1):
        q = snap(target, poly[k], poly[k + 1]); d = math.hypot(q[0] - target[0], q[1] - target[1])
        if best is None or d < best[0]:
            tx, ty = poly[k + 1][0] - poly[k][0], poly[k + 1][1] - poly[k][1]; l = math.hypot(tx, ty) or 1
            best = (d, q, (tx / l, ty / l), k)
    return best[1], best[2], best[3]

SKIP = {"garage", "garages", "shed", "roof", "carport", "greenhouse", "hut", "kiosk", "tent", "container", "ruins", "construction"}
blds = []
for w in osm["elements"]:
    t = w.get("tags", {})
    if "building" not in t or t["building"] in SKIP or len(w.get("geometry", [])) < 3: continue
    poly = [loc(g["lon"], g["lat"]) for g in w["geometry"]]
    if poly[0] != poly[-1]: poly.append(poly[0])
    a = sum(poly[k][0] * poly[k + 1][1] - poly[k + 1][0] * poly[k][1] for k in range(len(poly) - 1)) / 2
    n = len(poly) - 1
    c = (sum(p[0] for p in poly[:-1]) / n, sum(p[1] for p in poly[:-1]) / n)
    if math.hypot(*c) > RADIUS + 60: continue
    addr = " ".join(x for x in (t.get("addr:street"), t.get("addr:housenumber")) if x)
    blds.append(dict(id=w["id"], poly=poly, area=abs(a), c=c, type=t["building"], addr=addr, name=t.get("name", "")))

services, skipped = [], 0
cnt = {"connection": 0, "storm_connection": 0}
def add(b, bi, role, S, T, fi, big):
    cnt[role] += 1; n = cnt[role]; tgt = pipes[fi]["properties"]
    ln = math.hypot(T[0] - S[0], T[1] - S[1])
    if ln < 0.8: return
    san = role == "connection"
    dia = random.choice([160, 200] if big else [110, 125]) if san else random.choice([200, 250] if big else [160, 200])
    dep = round(min(random.uniform(.8, 1.4), tgt["depth_m"] - .1), 2)
    services.append({"type": "Feature", "properties": {
        "id": f"{'CN' if san else 'CS'}-{n:05d}", "utility": "sewer_connection", "role": role,
        "diameter_mm": dia, "material": "PVC", "depth_m": dep,
        "slope_pct": round(random.uniform(1.5, 3.0), 2), "length_m": round(ln, 1),
        "addr": b["addr"], "building": b["name"], "building_type": b["type"], "osm_way": b["id"],
        "target_id": tgt["id"], "target_role": tgt["role"],
        "data_quality": "SYNTHETIC - illustrative only, NOT survey data",
        "source": "geometry: OpenStreetMap; attributes: generated"},
        "geometry": {"type": "LineString", "coordinates": [list(geo(*S)), list(geo(*T))]}, "_b": bi})

for bi, b in enumerate(blds):
    n1 = nearest(b["c"], IDX_SAN, W_SAN)
    if not n1: skipped += 1; continue
    big = b["area"] > 600
    S, tan, k = boundary_point(b["poly"], n1[2])
    n1 = nearest(S, IDX_SAN, W_SAN) or n1
    add(b, bi, "connection", S, n1[2], n1[3], big); used = [S]
    S2 = (S[0] + tan[0] * 1.6, S[1] + tan[1] * 1.6)
    s1 = nearest(S2, IDX_ST, W_STORM, 90)
    if s1: add(b, bi, "storm_connection", S2, s1[2], s1[3], b["area"] > 1000)
    if big:   # second sanitary outlet: nearest OTHER street pipe, else another side of the building
        n2 = nearest(b["c"], IDX_SAN, W_SAN, 120, exclude={n1[3]})
        if n2: S3, _, _ = boundary_point(b["poly"], n2[2]); n3 = nearest(S3, IDX_SAN, W_SAN, 120, exclude={n1[3]}) or n2
        else:
            poly = b["poly"]; e = max((j for j in range(len(poly) - 1) if j != k),
                                      key=lambda j: math.hypot(poly[j + 1][0] - poly[j][0], poly[j + 1][1] - poly[j][1]))
            S3 = ((poly[e][0] + poly[e + 1][0]) / 2, (poly[e][1] + poly[e + 1][1]) / 2); n3 = nearest(S3, IDX_SAN, W_SAN)
        if n3 and math.hypot(S3[0] - S[0], S3[1] - S[1]) > 3: add(b, bi, "connection", S3, n3[2], n3[3], big); used.append(S3)
    if b["area"] > 1000 and s1:
        S4 = boundary_point(b["poly"], (b["c"][0] * 2 - s1[2][0], b["c"][1] * 2 - s1[2][1]))[0]   # opposite side
        s4 = nearest(S4, IDX_ST, W_STORM, 90)
        if s4 and math.hypot(S4[0] - S2[0], S4[1] - S2[1]) > 3: add(b, bi, "storm_connection", S4, s4[2], s4[3], True)
    if b["area"] > 1500:   # apartment blocks: one more sanitary outlet per long facade (up to 4 in total)
        P = b["poly"]
        for j in sorted(range(len(P) - 1), key=lambda j: -math.hypot(P[j + 1][0] - P[j][0], P[j + 1][1] - P[j][1])):
            if len(used) >= 4: break
            S5 = ((P[j][0] + P[j + 1][0]) / 2, (P[j][1] + P[j + 1][1]) / 2)
            if any(math.hypot(S5[0] - u[0], S5[1] - u[1]) < 6 for u in used): continue
            n5 = nearest(S5, IDX_SAN, W_SAN, 120)
            if n5: add(b, bi, "connection", S5, n5[2], n5[3], True); used.append(S5)

bi_map = [s.pop("_b") for s in services]
meta = dict(gj["metadata"]); meta["description"] = (f"Illustrative sanitary + storm sewer network within {RADIUS/1000:g} km of Str. Studenților 9/11 "
    "(Tekwill), Chișinău. v2: service lines snapped from each building edge to the nearest street pipe. Synthetic attributes, OSM-derived geometry.")
meta["counts"] = {**{k: v for k, v in meta["counts"].items() if k in ("sanitary_main", "sanitary_lateral", "sanitary_branch", "storm")},
                  "connections": cnt["connection"], "storm_connections": cnt["storm_connection"], "buildings_skipped": skipped}
json.dump({**gj, "metadata": meta, "features": pipes + services}, open(OUT_GJ, "w"), separators=(",", ":"), ensure_ascii=False)

# ---- self-contained HTML (data embedded so it opens by double-click) ----
R = ["main", "lateral", "branch", "storm_main", "storm_lateral", "connection", "storm_connection"]
f = []
for p in pipes:
    q = p["properties"]
    if q["role"] == "aux_connection": continue
    f.append([R.index(q["role"]), q["depth_m"], q["diameter_mm"], q["length_m"], q.get("street", "") if q["role"] != "branch" else "",
              [v for c in p["geometry"]["coordinates"] for v in c]])
for s, b in zip(services, bi_map):
    q = s["properties"]
    f.append([R.index(q["role"]), q["depth_m"], q["diameter_mm"], q["length_m"], q["addr"],
              [v for c in s["geometry"]["coordinates"] for v in c], b])
R_OUT = RADIUS
if os.path.exists(FAR) and not MODE10:   # street pipes of the 10 km city map, used outside the detailed 2 km zone
    far = json.load(open(FAR)); R_OUT = far["metadata"].get("radius_m", 10000)
    for x in far["features"]:
        q = x["properties"]; c = x["geometry"]["coordinates"]
        if math.hypot(*loc(*c[0])) <= RADIUS or q["role"] not in R: continue
        f.append([R.index(q["role"]), q["depth_m"], q["diameter_mm"], q["length_m"],
                  q.get("street", "") if q["role"] != "branch" else "", [round(v, 6) for pt in c for v in pt]])
    OUT_HTML = "utm-sewer-911-10km-v3.html"
B = [[b["type"], b["addr"] or b["name"], [v for p in b["poly"] for v in geo(*p)]] for b in blds]
html = open(TPL).read().replace("__DATA__", json.dumps({"f": f, "b": B, "r": R_OUT, "r2": RADIUS, "c": [LAT0, LON0]}, separators=(",", ":"), ensure_ascii=False))
open(OUT_HTML, "w").write(html)
print(cnt, "buildings", len(blds), "skipped", skipped, "services", len(services))
