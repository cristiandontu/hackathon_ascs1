// Fetch OSM building footprints within 10 km of Str. Studenților 9/11 (Tekwill), Chișinău.
import { writeFileSync } from "node:fs";

const CENTER = { lat: 47.0635, lon: 28.8675 };
const RADIUS = 10000;
const OUT = "osm-buildings-10km.json";

const query = `[out:json][timeout:600];
(
  way(around:${RADIUS},${CENTER.lat},${CENTER.lon})["building"];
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
      console.error("  status", res.status, text.slice(0, 120).replace(/\s+/g, " "));
      continue;
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      console.error("  not json:", text.slice(0, 120));
      continue;
    }
    const ways = (data.elements || []).filter((e) => e.type === "way" && e.geometry);
    if (!ways.length) {
      console.error("  empty");
      continue;
    }
    writeFileSync(OUT, JSON.stringify({ elements: ways }), "utf8");
    console.error(`OK: ${ways.length} building ways from ${ep}`);
    process.exit(0);
  } catch (e) {
    console.error("  error:", e.message);
  }
}
console.error("all endpoints failed");
process.exit(1);
