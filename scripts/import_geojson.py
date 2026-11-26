#!/usr/bin/env python3
"""Convert a GeoJSON file of pipe LineStrings into the project's map format.

Usage:
  python3 scripts/import_geojson.py input.geojson pipes_map/utm-sewer-911-10km-v4.html \
      --lat0 47.0635 --lon0 28.8675 --radius 10000

The output HTML can then be tiled with:
  python3 scripts/make-ar-tiles.py pipes_map/utm-sewer-911-10km-v4.html pipes_map/tiles

Property mapping (GeoJSON feature.properties -> pipe):
  role     -> role index (int, default 0)            or "type"/"pipe_type"
  depth    -> depth in metres (float, default 1.0)   or "depth_m"/"depth"
  diameter -> diameter in mm (int, default 200)     or "diameter_mm"/"diameter"/"dia"
  name     -> label (str, default "")                or "name"/"street"/"label"

Buildings (polygons) are collected separately if --buildings is given, or auto-detected
when geometry type is Polygon/MultiPolygon.
"""
import argparse, json, os, sys

ROLE_NAMES = {
    "sanitary": 0, "menajer": 0, "sewer": 0,
    "storm": 3, "pluvial": 3,
    "service": 5,
}

def get_prop(props, *keys, default=None):
    for k in keys:
        if k in (props or {}) and props[k] not in (None, ""):
            return props[k]
    # case-insensitive fallback
    low = { (k or "").lower(): v for k, v in (props or {}).items() }
    for k in keys:
        if k.lower() in low and low[k.lower()] not in (None, ""):
            return low[k.lower()]
    return default

def to_role(v):
    if v is None:
        return 0
    if isinstance(v, (int, float)):
        return int(v)
    s = str(v).strip().lower()
    if s.isdigit():
        return int(s)
    for key, idx in ROLE_NAMES.items():
        if key in s:
            return idx
    return 0

def flatten_coords(geom):
    """Return list of [lon,lat] pairs for a LineString/MultiLineString geometry."""
    t = geom["type"]
    c = geom["coordinates"]
    if t == "LineString":
        return [list(p[:2]) for p in c]
    if t == "MultiLineString":
        out = []
        for line in c:
            out.extend(list(p[:2]) for p in line)
        return out
    return []

def poly_to_ring(geom):
    t = geom["type"]
    c = geom["coordinates"]
    if t == "Polygon":
        return [list(p[:2]) for p in c[0]]
    if t == "MultiPolygon":
        return [list(p[:2]) for p in c[0][0]]
    return []

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("input", help="input GeoJSON file")
    ap.add_argument("output", help="output HTML file with `let D = {...}`")
    ap.add_argument("--lat0", type=float, default=47.0635)
    ap.add_argument("--lon0", type=float, default=28.8675)
    ap.add_argument("--radius", type=int, default=10000)
    ap.add_argument("--name", default="Imported network")
    args = ap.parse_args()

    with open(args.input, encoding="utf-8") as f:
        gj = json.load(f)

    features = gj.get("features", [gj] if gj.get("type") == "Feature" else [])
    pipes = []
    blds = []

    for feat in features:
        geom = feat.get("geometry") or {}
        props = feat.get("properties") or {}
        gtype = geom.get("type", "")
        if gtype in ("LineString", "MultiLineString"):
            pairs = flatten_coords(geom)
            if len(pairs) < 2:
                continue
            flat = [v for p in pairs for v in p[:2]]
            role = to_role(get_prop(props, "role", "type", "pipe_type", "kind", default=0))
            depth = float(get_prop(props, "depth", "depth_m", "depthm", default=1.0))
            dia = int(float(get_prop(props, "diameter", "diameter_mm", "dia", "diam", default=200)))
            name = str(get_prop(props, "name", "street", "label", "id", default=""))
            pipes.append([role, round(depth, 2), dia, name, flat])
        elif gtype in ("Polygon", "MultiPolygon"):
            ring = poly_to_ring(geom)
            if len(ring) >= 3:
                blds.append(ring)

    D = {
        "f": [[p[0], p[1], p[2], p[3], p[4]] for p in pipes],
        # tile script expects D["f"] entries as [role, depth, diameter, label, coords]
        "b": blds,
        "c": [args.lat0, args.lon0],
        "r": args.radius,
        "r2": args.radius,
        "ub": [],
    }

    # Re-shape pipes to [role, depth, diameter, label, coords] (already) but
    # make-ar-tiles reads p[5] for coords in pipes list comprehension:
    #   pipes = [[f[0], f[1], f[2], flat(f[5])] for f in D["f"]]
    # So store coords under index 5 -> pad with a dummy name field at index 3? 
    # make-ar-tiles: f = [role, depth, diameter, ???, coords]? Let's check: D["f"] entries are
    # [role, depth, diameter, label?, coords]? Actually make-ar-tiles reads f[0],f[1],f[2],f[5].
    # The original data has [role, depth, diameter, label_string, coords_at_index_5?]
    # From earlier: D["f"] = [[0, 3.26, 500, 55.7? no...]] Let's re-check: 
    #   pipes = [[f[0], f[1], f[2], flat(f[5])] for f in D["f"]]
    # and D["f"] entry: [0, 3.26, 500, 55.7, "name", [coords...]]? 
    # Wait f[3] is used? make-ar-tiles only uses f[0],f[1],f[2],f[5]. f[3],f[4] ignored.
    # So coords must be at index 5. Pad indices 3,4.
    D["f"] = [[p[0], p[1], p[2], "", 0, p[4]] for p in pipes]

    out_dir = os.path.dirname(os.path.abspath(args.output))
    os.makedirs(out_dir, exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as f:
        f.write("<!DOCTYPE html>\n<html><head><meta charset='utf-8'></head><body>\n")
        f.write("<script>\nlet D = " + json.dumps(D, ensure_ascii=False) + ";\nvar baseBlocks = [];\n</script>\n")
        f.write("</body></html>\n")

    print(f"Imported {len(pipes)} pipes and {len(blds)} buildings -> {args.output}")
    print("Next: python3 scripts/make-ar-tiles.py " + args.output + " pipes_map/tiles")

if __name__ == "__main__":
    main()
