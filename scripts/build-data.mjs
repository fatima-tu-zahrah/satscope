// Downloads the latest satellite data from CelesTrak and writes data/sats.json.
// Runs automatically on GitHub (see .github/workflows/deploy.yml).
// You can also run it yourself:  node scripts/build-data.mjs
//
// Sources (public, free):
//   Orbits  : https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=tle
//   Catalog : https://celestrak.org/pub/satcat.csv

import { writeFile, mkdir } from "node:fs/promises";

const TLE_URL = "https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=tle";
const SATCAT_URL = "https://celestrak.org/pub/satcat.csv";
const HEADERS = { "User-Agent": "sat-tracker-pwa (GitHub Actions data refresh)" };

async function get(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      console.warn(`  ${url} failed (attempt ${attempt}): ${e.message}`);
      if (attempt === 3) throw e;
      await new Promise((r) => setTimeout(r, 5000 * attempt));
    }
  }
}

function parseTLE(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean);
  const out = [];
  for (let i = 0; i + 2 < lines.length + 1; i++) {
    if (lines[i + 1]?.startsWith("1 ") && lines[i + 2]?.startsWith("2 ")) {
      out.push({ name: lines[i].trim(), l1: lines[i + 1], l2: lines[i + 2] });
      i += 2;
    }
  }
  return out;
}

// Small CSV parser that understands quoted fields.
function parseCSV(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const num = (v) => (v === "" || v == null || isNaN(+v) ? null : +v);

console.log("Downloading orbits…");
const tles = parseTLE(await get(TLE_URL));
console.log(`  ${tles.length} active satellites`);
if (tles.length < 1000) throw new Error("Too few satellites, refusing to publish (source may be down).");

let catalog = new Map();
try {
  console.log("Downloading satellite catalog…");
  const rows = parseCSV(await get(SATCAT_URL));
  const h = rows[0].map((s) => s.trim());
  const col = (n) => h.indexOf(n);
  const C = {
    id: col("NORAD_CAT_ID"), intl: col("OBJECT_ID"), type: col("OBJECT_TYPE"),
    ops: col("OPS_STATUS_CODE"), owner: col("OWNER"), launch: col("LAUNCH_DATE"),
    site: col("LAUNCH_SITE"), period: col("PERIOD"), inc: col("INCLINATION"),
    apo: col("APOGEE"), peri: col("PERIGEE"), rcs: col("RCS"),
  };
  for (const r of rows.slice(1)) {
    const id = +r[C.id];
    if (id) catalog.set(id, r);
  }
  var cat = (id) => {
    const r = catalog.get(id);
    if (!r) return null;
    return [r[C.intl], r[C.type], r[C.ops], r[C.owner], r[C.launch], r[C.site],
      num(r[C.period]), num(r[C.inc]), num(r[C.apo]), num(r[C.peri]), num(r[C.rcs])];
  };
  console.log(`  ${catalog.size} catalog entries`);
} catch (e) {
  console.warn("Catalog unavailable, publishing orbits only:", e.message);
  var cat = () => null;
}

// Compact format: one array per satellite
// [name, noradId, line1, line2, intlDesignator, objectType, opsStatus, owner,
//  launchDate, launchSite, periodMin, inclinationDeg, apogeeKm, perigeeKm, rcsM2]
const sats = tles.map(({ name, l1, l2 }) => {
  const id = parseInt(l1.slice(2, 7), 10) || 0;
  const c = cat(id) || [];
  return [name, id, l1, l2, ...c];
});

await mkdir(new URL("../data/", import.meta.url), { recursive: true });
const out = { updated: new Date().toISOString(), source: "CelesTrak", count: sats.length, sats };
await writeFile(new URL("../data/sats.json", import.meta.url), JSON.stringify(out));
console.log(`Wrote data/sats.json (${sats.length} satellites)`);
