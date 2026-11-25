// Fetch OSM highways + buildings within 2 km of Str. Studenților 9/11 (Tekwill).
import { writeFileSync } from "node:fs";

const CENTER = { lat: 47.0635, lon: 28.8675 };
const RADIUS = 2000;
const OUT = "osm-2km-911.json";

const query = `[out:json][timeout:300];
(
  way(around:${RADIUS},${CENTER.lat},${CENTER.lon})["highway"~"^(trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|pedestrian|track)$"];
  way(around:${RADIUS},${CENTER.lat},${CENTER.lon})["building"];
  way(around:${RADIUS},${CENTER.lat},${CENTER.lon})["man_made"="storage_tank"];
);
out geom;`;

const endpoints = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

for (const ep of endpoints) {
  try {
    console.error("trying", ep);
    const res = await fetch(ep, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "opencode-research/1.0",
        Accept: "application/json",
      },
      body: "data=" + encodeURIComponent(query),
    });
    const text = await res.text();
    if (!res.ok) {
      console.error("  status", res.status, text.slice(0, 100).replace(/\s+/g, " "));
      continue;
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      console.error("  not json:", text.slice(0, 100));
      continue;
    }
    const els = data.elements || [];
    const ways = els.filter((e) => e.type === "way" && e.geometry);
    if (!ways.length) {
      console.error("  empty");
      continue;
    }
    const hw = ways.filter((w) => w.tags.highway);
    const bld = ways.filter((w) => w.tags.building);
    writeFileSync(OUT, JSON.stringify({ elements: ways }), "utf8");
    console.error(`OK: ${ways.length} ways (highway ${hw.length}, building ${bld.length}) from ${ep}`);
    process.exit(0);
  } catch (e) {
    console.error("  error:", e.message);
  }
}
console.error("all endpoints failed");
process.exit(1);
