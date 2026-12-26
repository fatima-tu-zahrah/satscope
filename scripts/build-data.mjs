// Downloads the latest satellite data from CelesTrak and writes data/gp.json.
// Runs automatically on GitHub (see .github/workflows/deploy.yml).
// You can also run it yourself:  node scripts/build-data.mjs
//
// Sources (public, free):
//   Orbits  : https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=csv
//   Catalog : https://celestrak.org/pub/satcat.csv

import { writeFile, mkdir } from "node:fs/promises";
import orbit from "../js/orbit.js";
const { OMM_FIELDS } = orbit;

// CSV (an OMM format), not TLE: CelesTrak has no TLE for satellites numbered 100000 and up.
const ORBITS_URL = "https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=csv";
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

// One object per satellite. "el" follows OMM_FIELDS in js/orbit.js.
function parseOrbits(text) {
  const rows = parseCSV(text);
  const h = rows[0].map((s) => s.trim());
  const col = (n) => { const i = h.indexOf(n); if (i < 0) throw new Error(`Orbit data has no ${n} column`); return i; };
  const name = col("OBJECT_NAME"), id = col("NORAD_CAT_ID"), intl = col("OBJECT_ID"), fields = OMM_FIELDS.map(col);
  return rows.slice(1).filter((r) => r.length === h.length).map((r) => ({
    name: r[name].trim(), id: +r[id], intl: r[intl],
    el: fields.map((c, i) => (OMM_FIELDS[i] === "EPOCH" ? r[c] : +r[c])),
  })).filter((o) => o.id > 0 && o.el[0] && o.el.slice(1).every(Number.isFinite));
}

const num = (v) => (v === "" || v == null || isNaN(+v) ? null : +v);

console.log("Downloading orbits…");
const orbits = parseOrbits(await get(ORBITS_URL));
console.log(`  ${orbits.length} active satellites, highest catalog number ${orbits.reduce((m, o) => Math.max(m, o.id), 0)}`);
if (orbits.length < 1000) throw new Error("Too few satellites, refusing to publish (source may be down).");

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
// [name, noradId, elements, intlDesignator, objectType, opsStatus, owner,
//  launchDate, launchSite, periodMin, inclinationDeg, apogeeKm, perigeeKm, rcsM2]
const sats = orbits.map(({ name, id, intl, el }) => {
  const c = cat(id) || [intl];
  return [name, id, el, ...c];
});

await mkdir(new URL("../data/", import.meta.url), { recursive: true });
const out = { updated: new Date().toISOString(), source: "CelesTrak", count: sats.length, sats };
await writeFile(new URL("../data/gp.json", import.meta.url), JSON.stringify(out));
console.log(`Wrote data/gp.json (${sats.length} satellites)`);
