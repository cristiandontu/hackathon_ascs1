#!/usr/bin/env python3
"""Cuts the whole-city network of utm-sewer-911-10km-v4.html into small tiles for the AR page.
usage: python3 scripts/make-ar-tiles.py pipes_map/utm-sewer-911-10km-v4.html pipes_map/tiles
Tile = 500 m square in local metres (x east, y north) around the map centre; coordinates are stored in decimetres.
Hand-drawn blocks (D.ub in the map file) get their building outline and 3 sanitary + 2 storm lines here too,
with the same rules as the map page. All data is synthetic."""
import sys, re, json, math, os, shutil
src, out = sys.argv[1:3]
html = open(src, encoding="utf-8").read()
D = json.loads(re.search(r"let D = (\{.*?\});\nvar baseBlocks", html, re.S).group(1))
LAT0, LON0 = D["c"]; RADIUS = D.get("r", 10000); CELL = 500
KX = 111320 * math.cos(math.radians(LAT0)); KY = 111320
loc = lambda lon, lat: ((lon - LON0) * KX, (lat - LAT0) * KY)
flat = lambda cs: [v for i in range(0, len(cs), 2) for v in loc(cs[i], cs[i + 1])]

pipes = [[f[0], f[1], f[2], flat(f[5])] for f in D["f"]]          # [role, depth, diameter, local coords]
blds = [flat(b[2]) for b in D["b"]]

# ---- same block rules as the map page (genBlock) ----
GC = 60; grid = {}; WP = [.6, .8, 1, .8, 1]
for i, p in enumerate(pipes):
    if p[0] > 4: continue
    c = p[3]
    for k in range(0, len(c) - 2, 2):
        a, b = (c[k], c[k + 1]), (c[k + 2], c[k + 3])
        for cx in range(int(min(a[0], b[0]) // GC), int(max(a[0], b[0]) // GC) + 1):
            for cy in range(int(min(a[1], b[1]) // GC), int(max(a[1], b[1]) // GC) + 1):
                grid.setdefault((cx, cy), []).append((a, b, i))
def nearest(px, py, roles, maxd=300):
    best = None; r = int(maxd // GC) + 1; cx, cy = int(px // GC), int(py // GC)
    for i in range(cx - r, cx + r + 1):
        for j in range(cy - r, cy + r + 1):
            for a, b, fi in grid.get((i, j), ()):
                if pipes[fi][0] not in roles: continue
                dx, dy = b[0] - a[0], b[1] - a[1]; l2 = dx * dx + dy * dy
                t = 0 if not l2 else max(0, min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l2))
                qx, qy = a[0] + t * dx, a[1] + t * dy; d = math.hypot(qx - px, qy - py)
                if d > maxd: continue
                s = d * WP[pipes[fi][0]]
                if best is None or s < best[0]: best = (s, d, qx, qy, fi)
    return best
added = 0
for corners in D.get("ub", []):
    L = [loc(*c) for c in corners]; cx0 = sum(p[0] for p in L) / 4; cy0 = sum(p[1] for p in L) / 4
    blds.append([v for p in L for v in p])
    walls = sorted(((L[i], L[(i + 1) % 4]) for i in range(4)), key=lambda w: -math.hypot(w[1][0] - w[0][0], w[1][1] - w[0][1]))[:2]
    for role, roles, fr, dia in ((5, {0, 1, 2}, (1 / 6, 1 / 2, 5 / 6), 200), (6, {3, 4}, (1 / 3, 2 / 3), 250)):
        n0 = nearest(cx0, cy0, roles)
        if not n0: continue
        w = min(walls, key=lambda w: math.hypot((w[0][0] + w[1][0]) / 2 - n0[2], (w[0][1] + w[1][1]) / 2 - n0[3]))
        for t in fr:
            S = (w[0][0] + (w[1][0] - w[0][0]) * t, w[0][1] + (w[1][1] - w[0][1]) * t); T = nearest(S[0], S[1], roles)
            if T and T[1] >= .8: pipes.append([role, round(min(1.1, pipes[T[4]][1] - .1), 2), dia, [S[0], S[1], T[2], T[3]]]); added += 1

# ---- tiles ----
tiles = {}
def put(kind, idx, rec, c):
    xs, ys = c[0::2], c[1::2]
    for ix in range(math.floor(min(xs) / CELL), math.floor(max(xs) / CELL) + 1):
        for iy in range(math.floor(min(ys) / CELL), math.floor(max(ys) / CELL) + 1):
            tiles.setdefault((ix, iy), {"p": [], "b": []})[kind].append(rec)
dm = lambda c: [round(v * 10) for v in c]
for i, p in enumerate(pipes): put("p", i, [i, p[0], round(p[1], 1), p[2], dm(p[3])], p[3])
for j, c in enumerate(blds): put("b", j, [j, dm(c)], c)
if os.path.isdir(out): shutil.rmtree(out)
os.makedirs(out)
for (ix, iy), t in tiles.items():
    json.dump(t, open(os.path.join(out, f"{ix}_{iy}.json"), "w"), separators=(",", ":"))
json.dump({"lat0": LAT0, "lon0": LON0, "cell": CELL, "radius": RADIUS, "tiles": [f"{a}_{b}" for a, b in sorted(tiles)],
           "pipes": len(pipes), "buildings": len(blds)}, open(os.path.join(out, "index.json"), "w"), separators=(",", ":"))
tot = sum(os.path.getsize(os.path.join(out, f)) for f in os.listdir(out))
print(f"{len(pipes)} pipes, {len(blds)} buildings ({added} lines for hand-drawn blocks) -> {len(tiles)} tiles, {tot / 1e6:.1f} MB")
