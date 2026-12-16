"use strict";
/* SatScope: live satellite tracker that works offline.
   Positions are calculated on the device (SGP4 via satellite.js) from orbit data
   that is cached by the service worker. */

const $ = (id) => document.getElementById(id);
const RAD = Math.PI / 180, DEG = 180 / Math.PI, RE = 6371;
const CELESTRAK_TLE = "https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=tle";

const canvas = $("map");
const ctx = canvas.getContext("2d");
let W = 0, H = 0, DPR = 1;

// ---------- state ----------
const saved = (() => { try { return JSON.parse(localStorage.getItem("satscope") || "{}"); } catch { return {}; } })();
const S = {
  sats: [], pos: null, info: null, vis: null, sx: null, sy: null, order: null,
  visibleCount: 0, updated: null, source: "",
  view: saved.view || "3d",
  center: saved.center || { lon: 70, lat: 25 },
  zoom: saved.zoom || 1,
  sel: -1, follow: false, showPath: true, track: null, trackAt: 0,
  observer: saved.observer || null,
  f: {
    groupsOff: new Set(saved.f?.groupsOff || []),
    orbitsOff: new Set(saved.f?.orbitsOff || []),
    owner: saved.f?.owner || "",
    aboveMe: !!saved.f?.aboveMe,
  },
};
function persist() {
  try {
    localStorage.setItem("satscope", JSON.stringify({
      view: S.view, center: S.center, zoom: S.zoom, observer: S.observer,
      f: { groupsOff: [...S.f.groupsOff], orbitsOff: [...S.f.orbitsOff], owner: S.f.owner, aboveMe: S.f.aboveMe },
    }));
  } catch {}
}

// ---------- world map ----------
let land, borders, countries = [];
async function loadWorld() {
  const world = await (await fetch("lib/countries-110m.json")).json();
  land = topojson.feature(world, world.objects.land);
  borders = topojson.mesh(world, world.objects.countries, (a, b) => a !== b);
  countries = topojson.feature(world, world.objects.countries).features.map((f) => ({
    name: f.properties.name, f, b: d3.geoBounds(f),
  }));
}
function placeName(lon, lat) {
  for (const c of countries) {
    const [[x0, y0], [x1, y1]] = c.b;
    if (lat < y0 || lat > y1) continue;
    if (x0 <= x1 ? lon < x0 || lon > x1 : lon < x0 && lon > x1) continue;
    if (d3.geoContains(c.f, [lon, lat])) return c.name;
  }
  if (lat > 66) return "Arctic Ocean";
  if (lat < -58) return "Southern Ocean";
  if (lon > 20 && lon < 120 && lat < 28) return lat > 8 && lon > 95 ? "South China Sea / Pacific" : "Indian Ocean";
  if (lon > -70 && lon <= 20 && !(lat > 30 && lon > -6)) return "Atlantic Ocean";
  if (lon > -100 && lon <= -70 && lat > 8) return "Atlantic Ocean";
  if (lat > 30 && lon > -6 && lon < 37) return "Mediterranean Sea";
  return "Pacific Ocean";
}

// ---------- data ----------
async function fetchData(fresh) {
  const q = fresh ? "?fresh=" + Date.now() : "";
  try {
    const r = await fetch("data/sats.json" + q);
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    return { updated: j.updated, source: "CelesTrak (via this app)", rows: j.sats };
  } catch (e) {
    // No bundled data (e.g. running locally): try CelesTrak directly.
    const r = await fetch(CELESTRAK_TLE + (fresh ? "&_=" + Date.now() : ""));
    if (!r.ok) throw new Error("No satellite data available");
    const lines = (await r.text()).split(/\r?\n/).filter((l) => l.trim());
    const rows = [];
    for (let i = 0; i + 2 < lines.length + 1; i++) {
      if (lines[i + 1]?.startsWith("1 ") && lines[i + 2]?.startsWith("2 ")) {
        rows.push([lines[i].trim(), parseInt(lines[i + 1].slice(2, 7), 10), lines[i + 1], lines[i + 2]]);
        i += 2;
      }
    }
    return { updated: r.headers.get("date") || new Date().toISOString(), source: "CelesTrak (direct)", rows };
  }
}

function toSat(r) {
  const [name, id, l1, l2, intl, type, ops, owner, launch, site, period, inc, apo, peri, rcs] = r;
  return { name, id, l1, l2, intl, type, ops, owner, launch, site, period, inc, apo, peri, rcs, group: groupOf(name), orbit: "LEO" };
}

let worker, ready = false, busy = false;
function startWorker() {
  return new Promise((resolve) => {
    if (worker) worker.terminate();
    ready = false; busy = false;
    worker = new Worker("js/worker.js");
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === "ready") {
        S.info = m.info;
        S.sats.forEach((s, i) => {
          const per = m.info[i * 4], ecc = m.info[i * 4 + 1];
          s.periodCalc = per; s.ecc = ecc; s.incCalc = m.info[i * 4 + 2]; s.epoch = m.info[i * 4 + 3] * 1e6;
          s.orbit = ecc >= 0.25 || per > 1500 ? "HEO" : per < 128 ? "LEO" : per > 1380 ? "GEO" : "MEO";
        });
        ready = true;
        sendObserver();
        resolve();
      } else if (m.type === "positions") {
        busy = false;
        S.pos = m.out;
        S.posTime = m.time;
        onPositions();
      }
    };
    worker.postMessage({ type: "init", tles: S.sats.map((s) => [s.l1, s.l2]) });
  });
}
function sendObserver() { worker?.postMessage({ type: "observer", observer: S.observer }); }
function tick() {
  if (!ready || busy) return;
  busy = true;
  worker.postMessage({ type: "tick", time: Date.now() });
}

async function loadAll(fresh) {
  const d = await fetchData(fresh);
  const keepId = S.sel >= 0 ? S.sats[S.sel]?.id : null;
  S.sats = d.rows.map(toSat);
  S.updated = d.updated; S.source = d.source;
  const n = S.sats.length;
  S.vis = new Uint8Array(n); S.sx = new Float32Array(n); S.sy = new Float32Array(n);
  // Draw order: big constellations first, interesting stuff on top.
  const prio = { starlink: 0, oneweb: 1, mega: 2, other: 3, comms: 4, earth: 5, weather: 6, nav: 7, science: 8, station: 9 };
  S.order = Uint32Array.from(S.sats.keys()).sort((a, b) => prio[S.sats[a].group.id] - prio[S.sats[b].group.id]);
  S.pos = null; S.sel = -1;
  await startWorker();
  buildFilterUI();
  tick();
  if (keepId != null) { const i = S.sats.findIndex((s) => s.id === keepId); if (i >= 0) { S.pendingSel = i; S.pendingCenter = false; } }
}

// ---------- filters ----------
function applyFilters() {
  const { groupsOff, orbitsOff, owner, aboveMe } = S.f;
  const useEl = aboveMe && S.observer && S.pos;
  let c = 0;
  for (let i = 0; i < S.sats.length; i++) {
    const s = S.sats[i];
    let v = !groupsOff.has(s.group.id) && !orbitsOff.has(s.orbit) && (!owner || s.owner === owner);
    if (v && useEl) v = S.pos[i * 5 + 4] > 0;
    S.vis[i] = v ? 1 : 0;
    c += v;
  }
  S.visibleCount = c;
  const active = groupsOff.size + orbitsOff.size + (owner ? 1 : 0) + (aboveMe ? 1 : 0);
  $("filterBadge").hidden = !active;
  $("filterBadge").textContent = active;
  $("showing").textContent = `Showing ${c.toLocaleString()} of ${S.sats.length.toLocaleString()} satellites`;
  updateStatus();
}

function buildFilterUI() {
  const counts = {}, orbitCounts = {}, ownerCounts = {};
  for (const s of S.sats) {
    counts[s.group.id] = (counts[s.group.id] || 0) + 1;
    orbitCounts[s.orbit] = (orbitCounts[s.orbit] || 0) + 1;
    if (s.owner) ownerCounts[s.owner] = (ownerCounts[s.owner] || 0) + 1;
  }
  const gc = $("groupChips"); gc.innerHTML = "";
  for (const g of [...GROUPS, OTHER_GROUP]) {
    if (!counts[g.id]) continue;
    const b = document.createElement("button");
    b.className = "chip" + (S.f.groupsOff.has(g.id) ? " off" : "");
    b.innerHTML = `<i style="background:${g.color}"></i>${g.label} <small>${counts[g.id].toLocaleString()}</small>`;
    b.onclick = () => { toggleSet(S.f.groupsOff, g.id); b.classList.toggle("off"); changed(); };
    gc.appendChild(b);
  }
  const oc = $("orbitChips"); oc.innerHTML = "";
  for (const [k, o] of Object.entries(ORBITS)) {
    if (!orbitCounts[k]) continue;
    const b = document.createElement("button");
    b.className = "chip" + (S.f.orbitsOff.has(k) ? " off" : "");
    b.innerHTML = `${k} <small>${orbitCounts[k].toLocaleString()}</small>`;
    b.title = o.label;
    b.onclick = () => { toggleSet(S.f.orbitsOff, k); b.classList.toggle("off"); changed(); };
    oc.appendChild(b);
  }
  const sel = $("ownerSel");
  const owners = Object.entries(ownerCounts).sort((a, b) => b[1] - a[1]);
  sel.innerHTML = `<option value="">All countries & operators</option>` + owners.map(([k, n]) => {
    const o = ownerInfo(k);
    return `<option value="${k}">${o.flag} ${esc(o.name)} (${n.toLocaleString()})</option>`;
  }).join("");
  if (!owners.length) sel.innerHTML = `<option value="">Country info arrives with the next data update</option>`;
  sel.value = S.f.owner;
  $("aboveMe").checked = S.f.aboveMe;
  applyFilters();
}
function toggleSet(set, k) { set.has(k) ? set.delete(k) : set.add(k); }
function changed() { applyFilters(); persist(); requestDraw(); }

$("ownerSel").onchange = (e) => { S.f.owner = e.target.value; changed(); };
$("aboveMe").onchange = async (e) => {
  S.f.aboveMe = e.target.checked;
  if (S.f.aboveMe && !S.observer) {
    const ok = await locate();
    if (!ok) { S.f.aboveMe = false; e.target.checked = false; }
  }
  changed();
};
$("resetFilters").onclick = () => {
  S.f.groupsOff.clear(); S.f.orbitsOff.clear(); S.f.owner = ""; S.f.aboveMe = false;
  buildFilterUI(); persist(); requestDraw();
};

// ---------- projections ----------
function geoProjection() {
  if (S.view === "3d") {
    return d3.geoOrthographic().rotate([-S.center.lon, -S.center.lat]).scale(globeR())
      .translate([box().cx, box().cy]).clipAngle(90).precision(0.6);
  }
  const k = flatK();
  return d3.geoEquirectangular().rotate([-S.center.lon, 0]).scale(k)
    .translate([box().cx, box().cy + S.center.lat * RAD * k]).precision(0.6);
}
// Free area of the screen (not covered by the top bar or an open panel).
function box() {
  const top = 64;
  let bottom = H - 34, right = W;
  for (const id of ["details", "filters"]) {
    const el = $(id);
    if (el.hidden) continue;
    if (W < 760) bottom = Math.min(bottom, H - el.offsetHeight);
    else right = Math.min(right, W - 396);
  }
  return { cx: right / 2, cy: (top + bottom) / 2, w: right, h: bottom - top };
}
const globeR = () => { const b = box(); return Math.min(b.w * 0.46, b.h * 0.46) * S.zoom; };
const flatBase = () => Math.max(W / (2 * Math.PI), (H - 110) / Math.PI);
const flatK = () => flatBase() * S.zoom;
function clampCenter() {
  S.center.lon = ((((S.center.lon + 180) % 360) + 360) % 360) - 180;
  if (S.view === "3d") S.center.lat = Math.max(-89, Math.min(89, S.center.lat));
  else {
    const k = flatK();
    const halfDeg = (box().h / 2 / k) * DEG;
    const lim = Math.max(0, 90 - halfDeg);
    S.center.lat = Math.max(-lim, Math.min(lim, S.center.lat));
  }
}

// Projects every satellite to the screen (fast path, no d3).
function projectAll() {
  const n = S.sats.length, pos = S.pos, sx = S.sx, sy = S.sy;
  const { cx, cy } = box();
  if (S.view === "3d") {
    const R = globeR(), lc = S.center.lon * RAD, pc = S.center.lat * RAD;
    const sp = Math.sin(pc), cp = Math.cos(pc);
    for (let i = 0; i < n; i++) {
      const la = pos[i * 5] * RAD, dl = pos[i * 5 + 1] * RAD - lc;
      const cl = Math.cos(la), sl = Math.sin(la), cd = Math.cos(dl);
      if (!(sp * sl + cp * cl * cd > 0)) { sx[i] = NaN; continue; }
      sx[i] = cx + R * cl * Math.sin(dl);
      sy[i] = cy - R * (cp * sl - sp * cl * cd);
    }
  } else {
    const k = flatK(), ty = cy + S.center.lat * RAD * k;
    for (let i = 0; i < n; i++) {
      let dl = pos[i * 5 + 1] - S.center.lon;
      dl = dl >= 180 ? dl - 360 : dl < -180 ? dl + 360 : dl;
      sx[i] = cx + k * dl * RAD;
      sy[i] = ty - k * pos[i * 5] * RAD;
    }
  }
}

// ---------- drawing ----------
let stars;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = W * DPR; canvas.height = H * DPR;
  stars = document.createElement("canvas");
  stars.width = W * DPR; stars.height = H * DPR;
  const sc = stars.getContext("2d");
  sc.scale(DPR, DPR);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < (W * H) / 2200; i++) {
    sc.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.6})`;
    const r = rnd() < 0.93 ? 0.6 : 1.1;
    sc.fillRect(rnd() * W, rnd() * H, r, r);
  }
  clampCenter();
  requestDraw();
}

let drawQueued = false;
function requestDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => { drawQueued = false; draw(); });
}

function subsolar(date) {
  const d = (date - Date.UTC(2000, 0, 1, 12)) / 864e5;
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) * DEG;
  const gmst = 280.46061837 + 360.98564736629 * d;
  let lon = (ra - gmst) % 360;
  if (lon > 180) lon -= 360; if (lon < -180) lon += 360;
  return [lon, dec * DEG];
}

function draw() {
  if (!W) return;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = "#05070d";
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(stars, 0, 0, W, H);

  const proj = geoProjection();
  const path = d3.geoPath(proj, ctx);
  const is3d = S.view === "3d";

  const { cx: bx, cy: by } = box();
  if (is3d) {
    const R = globeR();
    const glow = ctx.createRadialGradient(bx, by, R * 0.95, bx, by, R * 1.18);
    glow.addColorStop(0, "rgba(77,171,247,0.35)");
    glow.addColorStop(1, "rgba(77,171,247,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(bx, by, R * 1.18, 0, 7); ctx.fill();
    const ocean = ctx.createRadialGradient(bx - R * 0.35, by - R * 0.35, R * 0.1, bx, by, R);
    ocean.addColorStop(0, "#14365c"); ocean.addColorStop(1, "#081a2e");
    ctx.fillStyle = ocean;
  } else ctx.fillStyle = "#0a2038";
  ctx.beginPath(); path({ type: "Sphere" }); ctx.fill();

  ctx.beginPath(); path(d3.geoGraticule10());
  ctx.strokeStyle = "rgba(255,255,255,0.06)"; ctx.lineWidth = 0.6; ctx.stroke();

  if (land) {
    ctx.beginPath(); path(land); ctx.fillStyle = "#2a4a3c"; ctx.fill();
    ctx.beginPath(); path(borders); ctx.strokeStyle = "rgba(255,255,255,0.22)"; ctx.lineWidth = 0.6; ctx.stroke();
  }

  // Night side
  const sun = subsolar(Date.now());
  const anti = [sun[0] > 0 ? sun[0] - 180 : sun[0] + 180, -sun[1]];
  ctx.fillStyle = "rgba(0,0,10,0.22)";
  ctx.beginPath(); path(d3.geoCircle().center(anti).radius(96)()); ctx.fill();
  ctx.beginPath(); path(d3.geoCircle().center(anti).radius(90)()); ctx.fill();

  if (is3d) {
    ctx.beginPath(); path({ type: "Sphere" });
    ctx.strokeStyle = "rgba(120,180,255,0.35)"; ctx.lineWidth = 1; ctx.stroke();
  }

  // Selected satellite: coverage circle + orbit path
  const sel = S.sel;
  if (sel >= 0 && S.pos) {
    const lat = S.pos[sel * 5], lon = S.pos[sel * 5 + 1], alt = S.pos[sel * 5 + 2];
    if (!isNaN(lat)) {
      const r = Math.acos(RE / (RE + alt)) * DEG;
      ctx.beginPath(); path(d3.geoCircle().center([lon, lat]).radius(r)());
      ctx.fillStyle = "rgba(255,209,102,0.08)"; ctx.fill();
      ctx.strokeStyle = "rgba(255,209,102,0.45)"; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
    }
    if (S.showPath && S.track) {
      ctx.beginPath(); path(S.track.past);
      ctx.strokeStyle = "rgba(255,209,102,0.35)"; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath(); path(S.track.future);
      ctx.strokeStyle = "rgba(255,209,102,0.9)"; ctx.lineWidth = 1.8; ctx.stroke();
    }
  }

  // Observer
  if (S.observer) {
    const p = proj([S.observer.lon, S.observer.lat]);
    const visible = !is3d || d3.geoDistance([S.observer.lon, S.observer.lat], [S.center.lon, S.center.lat]) < Math.PI / 2;
    if (p && visible) {
      ctx.beginPath(); ctx.arc(p[0], p[1], 9, 0, 7); ctx.fillStyle = "rgba(77,171,247,0.25)"; ctx.fill();
      ctx.beginPath(); ctx.arc(p[0], p[1], 4.5, 0, 7); ctx.fillStyle = "#4dabf7"; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = "#fff"; ctx.stroke();
    }
  }

  if (!S.pos) return;
  projectAll();

  // Satellites
  const zoomBoost = Math.min(1 + (S.zoom - 1) * 0.18, 2.2);
  const order = S.order, sx = S.sx, sy = S.sy, vis = S.vis;
  let lastColor = null;
  const labels = [];
  for (let j = 0; j < order.length; j++) {
    const i = order[j];
    if (!vis[i] || i === sel) continue;
    const x = sx[i], y = sy[i];
    if (!(x > -5 && x < W + 5 && y > -5 && y < H + 5)) continue;
    const g = S.sats[i].group;
    if (g.color !== lastColor) { ctx.fillStyle = lastColor = g.color; }
    const s = (g.id === "starlink" ? 1.5 : g.id === "station" ? 5 : 2.2) * zoomBoost;
    ctx.fillRect(x - s / 2, y - s / 2, s, s);
    if (g.id === "station") labels.push(i);
  }
  ctx.font = "600 12px system-ui, sans-serif";
  for (const i of labels) {
    const n = S.sats[i].name;
    const short = /ZARYA/.test(n) ? "ISS" : /TIANHE/.test(n) ? "Tiangong" : null;
    if (short) label(sx[i], sy[i], short, "#ffd166");
  }
  if (sel >= 0 && !isNaN(sx[sel])) {
    const x = sx[sel], y = sy[sel];
    ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fillStyle = "#ffd166"; ctx.fill();
    label(x, y - 6, S.sats[sel].name, "#ffd166");
  }
}
function label(x, y, text, color) {
  const w = ctx.measureText(text).width + 12;
  ctx.fillStyle = "rgba(5,7,13,0.78)";
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x + 10, y - 22, w, 20, 6) : ctx.rect(x + 10, y - 22, w, 20); ctx.fill();
  ctx.fillStyle = color; ctx.fillText(text, x + 16, y - 8);
}

// ---------- interaction ----------
const ptrs = new Map();
let gesture = null;
canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) gesture = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
  else if (gesture) gesture.moved = true;
  $("results").hidden = true;
  $("search").blur();
});
canvas.addEventListener("pointermove", (e) => {
  const p = ptrs.get(e.pointerId);
  if (!p) return;
  if (ptrs.size === 1) {
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (gesture && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 6) gesture.moved = true;
    if (gesture?.moved) pan(dx, dy);
  } else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    const before = Math.hypot(a.x - b.x, a.y - b.y);
    p.x = e.clientX; p.y = e.clientY;
    const [c, d] = [...ptrs.values()];
    const after = Math.hypot(c.x - d.x, c.y - d.y);
    if (before > 0) zoomBy(after / before);
    return;
  }
  p.x = e.clientX; p.y = e.clientY;
});
const endPtr = (e) => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (ptrs.size === 0 && gesture && !gesture.moved && performance.now() - gesture.t < 450) tap(e.clientX, e.clientY);
  if (ptrs.size === 0) { gesture = null; persist(); }
};
canvas.addEventListener("pointerup", endPtr);
canvas.addEventListener("pointercancel", endPtr);
canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.0015)); persist(); }, { passive: false });

function pan(dx, dy) {
  if (S.follow) setFollow(false);
  const k = S.view === "3d" ? globeR() : flatK();
  S.center.lon -= (dx / k) * DEG;
  S.center.lat += (dy / k) * DEG;
  clampCenter();
  requestDraw();
}
function zoomBy(f) {
  const [lo, hi] = S.view === "3d" ? [0.6, 14] : [Math.min(1, W / (2 * Math.PI) / flatBase()), 24];
  S.zoom = Math.max(lo, Math.min(hi, S.zoom * f));
  clampCenter();
  requestDraw();
}
function tap(x, y) {
  if (!S.pos) return;
  let best = -1, bd = 22 * 22;
  for (let i = 0; i < S.sats.length; i++) {
    if (!S.vis[i] && i !== S.sel) continue;
    const dx = S.sx[i] - x, dy = S.sy[i] - y, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = i; }
  }
  if (best >= 0) select(best);
  else closeSheets();
}

// ---------- selection & details ----------
function select(i, center) {
  S.sel = i;
  S.track = null; S.trackAt = 0;
  $("filters").hidden = true;
  history.replaceState(null, "", "#sat=" + S.sats[i].id);
  renderDetails();
  $("details").hidden = false;
  if (center && S.pos && !isNaN(S.pos[i * 5])) {
    S.center = { lon: S.pos[i * 5 + 1], lat: S.pos[i * 5] };
    clampCenter();
  }
  updateTrack(true);
  requestDraw();
  setTimeout(computePasses, 30);
}
function deselect() {
  S.sel = -1; S.track = null; setFollow(false);
  history.replaceState(null, "", location.pathname + location.search);
  requestDraw();
}
function closeSheets() {
  if (!$("details").hidden) { $("details").hidden = true; deselect(); }
  $("filters").hidden = true;
}
document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => {
  $(b.dataset.close).hidden = true;
  if (b.dataset.close === "details") deselect();
}));

function setFollow(on) {
  S.follow = on;
  $("btnFollow").textContent = on ? "Following" : "Follow";
  $("btnFollow").classList.toggle("on", on);
  if (on) followNow();
}
function followNow() {
  if (S.sel < 0 || !S.pos) return;
  const lat = S.pos[S.sel * 5], lon = S.pos[S.sel * 5 + 1];
  if (isNaN(lat)) return;
  S.center = { lon, lat: S.view === "3d" ? lat : lat };
  clampCenter();
  requestDraw();
}
$("btnFollow").onclick = () => setFollow(!S.follow);
$("btnPath").onclick = () => {
  S.showPath = !S.showPath;
  $("btnPath").classList.toggle("on", S.showPath);
  requestDraw();
};

let selRec = null, selRecId = null;
function recFor(i) {
  const s = S.sats[i];
  if (selRecId !== s.id) { selRec = satellite.twoline2satrec(s.l1, s.l2); selRecId = s.id; }
  return selRec;
}
function geoAt(rec, date) {
  const pv = satellite.propagate(rec, date);
  if (!pv || !pv.position || isNaN(pv.position.x)) return null;
  const gmst = satellite.gstime(date);
  const g = satellite.eciToGeodetic(pv.position, gmst);
  return { lat: g.latitude * DEG, lon: g.longitude * DEG, alt: g.height, eci: pv.position, gmst };
}
function updateTrack(force) {
  if (S.sel < 0) return;
  const now = Date.now();
  if (!force && now - S.trackAt < 30000) return;
  S.trackAt = now;
  const s = S.sats[S.sel], rec = recFor(S.sel);
  const per = Math.min(s.periodCalc || 95, 1440) * 60000;
  const steps = 160, past = [], future = [];
  for (let k = -steps; k <= steps; k++) {
    const g = geoAt(rec, new Date(now + (k / steps) * per));
    if (!g) continue;
    (k <= 0 ? past : future).push([g.lon, g.lat]);
    if (k === 0) future.push([g.lon, g.lat]);
  }
  S.track = { past: { type: "LineString", coordinates: past }, future: { type: "LineString", coordinates: future } };
}

function computePasses() {
  const el = $("dPasses");
  if (!el || S.sel < 0) return;
  if (!S.observer) {
    el.innerHTML = `<div>Passes over you</div><div><button class="btn ghost" id="btnLocPass">Use my location</button></div>`;
    $("btnLocPass").onclick = async () => { if (await locate()) computePasses(); };
    return;
  }
  const s = S.sats[S.sel], rec = recFor(S.sel);
  const obs = { latitude: S.observer.lat * RAD, longitude: S.observer.lon * RAD, height: (S.observer.alt || 0) / 1000 };
  const elev = (t) => {
    const date = new Date(t);
    const pv = satellite.propagate(rec, date);
    if (!pv || !pv.position || isNaN(pv.position.x)) return -90;
    const look = satellite.ecfToLookAngles(obs, satellite.eciToEcf(pv.position, satellite.gstime(date)));
    return look.elevation * DEG;
  };
  const now = Date.now();
  if ((s.periodCalc || 0) > 600) {
    const e = elev(now);
    el.innerHTML = `<div>Seen from you</div><div>${e > 0 ? `Above your horizon (${e.toFixed(0)}° up)` : "Below your horizon right now"}</div>`;
    return;
  }
  const step = 20000, end = now + 48 * 3600000, passes = [];
  let prev = elev(now), rise = prev > 0 ? now : null, maxE = prev, maxT = now;
  for (let t = now + step; t < end && passes.length < 3; t += step) {
    const e = elev(t);
    if (e > 0 && prev <= 0) { rise = t; maxE = e; maxT = t; }
    if (e > 0 && e > maxE) { maxE = e; maxT = t; }
    if (e <= 0 && prev > 0 && rise != null) {
      if (maxE >= 10) passes.push({ rise, set: t, maxE, maxT });
      rise = null; maxE = -90;
    }
    prev = e;
  }
  const fmt = (t) => new Date(t).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
  el.innerHTML = `<div>Next passes over you<br><small class="muted">higher than 10°</small></div><div>${
    passes.length
      ? passes.map((p) => `${fmt(p.rise)} · up to ${p.maxE.toFixed(0)}° · ${Math.round((p.set - p.rise) / 60000)} min`).join("<br>")
      : "None in the next 48 hours"
  }</div>`;
}

function renderDetails() {
  const i = S.sel, s = S.sats[i];
  const o = ownerInfo(s.owner);
  $("dName").textContent = s.name;
  $("dSub").innerHTML = `<span style="color:${s.group.color}">●</span> ${esc(s.group.label)} · NORAD ${s.id}`;
  $("lnkMore").href = `https://www.n2yo.com/satellite/?s=${s.id}`;
  const intl = s.intl || intlFromTLE(s.l1);
  const ip = /^(\d{4})-(\d{3})(\w+)$/.exec(intl || "");
  const launchYear = ip ? ip[1] : null;
  const per = s.period || s.periodCalc;
  const ob = ORBITS[s.orbit];
  const rcs = s.rcs == null ? null : s.rcs < 0.1 ? "Small" : s.rcs < 1 ? "Medium" : "Large";
  const age = (Date.now() - s.epoch) / 86400000;

  const rows = (pairs) => pairs.filter((p) => p[1] != null && p[1] !== "").map(([k, v]) => `<div>${k}</div><div>${v}</div>`).join("");
  $("dBody").innerHTML = `
    <div class="card"><h4>Right now</h4><div class="kv">
      <div>Over</div><div class="big" id="lvOver">…</div>
      <div>Position</div><div id="lvPos">…</div>
      <div>Altitude</div><div class="big" id="lvAlt">…</div>
      <div>Speed</div><div id="lvSpd">…</div>
      ${S.observer ? `<div>From you</div><div id="lvEl">…</div>` : ""}
      <span id="dPasses" style="display:contents"></span>
    </div></div>

    <div class="card"><h4>Launch & ownership</h4><div class="kv">${rows([
      ["Launched", s.launch ? `${fmtDate(s.launch)}<br><small class="muted">${ago(s.launch)}</small>` : launchYear ? `In ${launchYear}` : "Unknown"],
      ["Launch site", s.site ? esc(SITES[s.site] || s.site) : null],
      ["Country / owner", s.owner ? `${o.flag} ${esc(o.name)}` : null],
      ["Launch ID", ip ? `${intl}<br><small class="muted">launch no. ${+ip[2]} of ${ip[1]}, piece ${ip[3]}</small>` : intl],
      ["Object", s.type ? OBJECT_TYPES[s.type] || s.type : null],
      ["Status", s.ops ? OPS[s.ops] || s.ops : null],
    ])}</div></div>

    <div class="card"><h4>Orbit</h4><div class="kv">${rows([
      ["Orbit type", ob ? `${ob.label}<br><small class="muted">${ob.desc}</small>` : s.orbit],
      ["Height range", s.peri != null ? `${fmtN(s.peri)} – ${fmtN(s.apo)} km` : null],
      ["One orbit takes", per ? `${fmtDur(per)}<br><small class="muted">${(1440 / per).toFixed(per > 300 ? 2 : 1)} orbits per day</small>` : null],
      ["Inclination", `${(s.inc ?? s.incCalc).toFixed(1)}°<br><small class="muted">${incText(s.inc ?? s.incCalc)}</small>`],
      ["Size (radar)", rcs ? `${rcs} <small class="muted">(${s.rcs} m²)</small>` : null],
    ])}</div></div>

    <div class="card"><h4>Orbit data</h4><div class="kv">${rows([
      ["Data age", `${age < 1 ? Math.max(1, Math.round(age * 24)) + " hours" : age.toFixed(1) + " days"} old${age > 7 ? ' <span class="warn">· connect to refresh</span>' : ""}`],
    ])}</div>
    <div class="tle">${esc(s.l1)}\n${esc(s.l2)}</div></div>
    ${s.owner ? "" : `<p class="muted small">More details (launch date, site, country) are added by the app's daily data update on GitHub.</p>`}
  `;
  updateLive();
}

function updateLive() {
  if (S.sel < 0 || !S.pos || $("details").hidden) return;
  const i = S.sel, p = S.pos;
  const lat = p[i * 5], lon = p[i * 5 + 1], alt = p[i * 5 + 2], v = p[i * 5 + 3], el = p[i * 5 + 4];
  if (isNaN(lat)) { $("lvOver") && ($("lvOver").textContent = "Position unavailable"); return; }
  const set = (id, h) => { const e = $(id); if (e) e.innerHTML = h; };
  set("lvOver", esc(placeName(lon, lat)));
  set("lvPos", `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? "E" : "W"}`);
  set("lvAlt", `${fmtN(alt)} km`);
  set("lvSpd", `${v.toFixed(2)} km/s <small class="muted">(${fmtN(v * 3600)} km/h)</small>`);
  if (S.observer) set("lvEl", el > 0 ? `<b style="color:#51cf66">Above your horizon</b> · ${el.toFixed(0)}° up` : `Below your horizon (${el.toFixed(0)}°)`);
}

// ---------- search ----------
let searchT;
$("search").addEventListener("input", () => { clearTimeout(searchT); searchT = setTimeout(doSearch, 120); });
$("search").addEventListener("focus", doSearch);
$("search").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { const li = $("results").querySelector("li"); li?.click(); }
});
function doSearch() {
  const q = $("search").value.trim().toUpperCase();
  const ul = $("results");
  if (!q) { ul.hidden = true; return; }
  const hits = [];
  const isNum = /^\d+$/.test(q);
  for (let i = 0; i < S.sats.length && hits.length < 400; i++) {
    const s = S.sats[i];
    let score = -1;
    if (isNum && String(s.id) === q) score = 0;
    else if (s.name.startsWith(q)) score = 1;
    else if (s.name.includes(q)) score = 2;
    else if (isNum && String(s.id).startsWith(q)) score = 3;
    if (score >= 0) hits.push([score, s.name.length, i]);
  }
  hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  ul.innerHTML = hits.length
    ? hits.slice(0, 40).map(([, , i]) => {
        const s = S.sats[i];
        return `<li data-i="${i}"><span style="color:${s.group.color}">●</span>${esc(s.name)}<span class="id">${ownerInfo(s.owner).flag} ${s.id}</span></li>`;
      }).join("")
    : `<li class="muted">No satellites found</li>`;
  ul.hidden = false;
  ul.querySelectorAll("li[data-i]").forEach((li) => (li.onclick = () => {
    ul.hidden = true; $("search").blur();
    select(+li.dataset.i, true);
  }));
}

// ---------- location ----------
function locate() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) { toast("Location isn't available on this device"); return resolve(false); }
    toast("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        S.observer = { lat: p.coords.latitude, lon: p.coords.longitude, alt: p.coords.altitude || 0 };
        sendObserver(); persist(); tick();
        $("btnLocate").classList.add("on");
        toast("Location set. Tap any satellite to see when it passes over you.");
        if (S.sel >= 0) renderDetails(), computePasses();
        resolve(true);
      },
      () => { toast("Couldn't get your location. Check location permission."); resolve(false); },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 }
    );
  });
}
$("btnLocate").onclick = async () => {
  if (!S.observer) await locate();
  if (S.observer) { S.center = { lon: S.observer.lon, lat: S.observer.lat }; setFollow(false); clampCenter(); requestDraw(); persist(); }
};
$("btnHome").onclick = () => { S.zoom = 1; setFollow(false); clampCenter(); requestDraw(); persist(); };
$("btnFilter").onclick = () => { $("details").hidden = true; deselect(); $("filters").hidden = !$("filters").hidden; updateDataInfo(); };

// ---------- view toggle ----------
function setView(v) {
  S.view = v;
  $("v3d").classList.toggle("on", v === "3d");
  $("v2d").classList.toggle("on", v === "2d");
  S.zoom = v === "3d" ? Math.max(0.6, Math.min(S.zoom, 14)) : Math.max(W / (2 * Math.PI) / flatBase(), S.zoom);
  clampCenter(); persist(); requestDraw();
}
$("v3d").onclick = () => setView("3d");
$("v2d").onclick = () => setView("2d");

// ---------- status ----------
function dataAgeDays() {
  // Age of the orbit data itself (median epoch), which is what matters for accuracy.
  if (!S.sats.length || !S.sats[0].epoch) return null;
  const ep = S.sats.filter((_, i) => i % 50 === 0).map((s) => s.epoch).sort((a, b) => a - b);
  return (Date.now() - ep[ep.length >> 1]) / 86400000;
}
function fmtAge(days) {
  if (days == null) return "";
  if (days < 1 / 24) return "just now";
  if (days < 1) return `${Math.round(days * 24)} h old`;
  return `${days.toFixed(days < 10 ? 1 : 0)} days old`;
}
function updateStatus() {
  const age = dataAgeDays();
  const off = !navigator.onLine;
  $("netDot").classList.toggle("off", off);
  const warn = age != null && age > 7;
  $("statusText").innerHTML = `${S.visibleCount.toLocaleString()} satellites · ${off ? "offline" : "online"}`
    + (age != null ? ` · <span class="${warn ? "warn" : ""}">data ${fmtAge(age)}</span>` : "");
}
function updateDataInfo() {
  const up = S.updated ? new Date(S.updated) : null;
  $("dataInfo").innerHTML = `${S.sats.length.toLocaleString()} active satellites. Downloaded ${up ? up.toLocaleString() : "—"}. Orbit data is ${fmtAge(dataAgeDays())}.`
    + (dataAgeDays() > 7 ? ` <span class="warn">Positions get less accurate as data ages. Connect to the internet to refresh.</span>` : "");
}
window.addEventListener("online", () => {
  updateStatus();
  if (!S.updated || Date.now() - new Date(S.updated) > 6 * 3600000) refreshData(false);
});
window.addEventListener("offline", updateStatus);
setInterval(() => { $("clock").textContent = new Date().toLocaleTimeString(); }, 1000);

async function refreshData(manual, fresh = true) {
  if (!navigator.onLine) { if (manual) toast("You're offline. Using saved data."); return; }
  if (manual) toast("Downloading the latest satellite data…");
  const prev = S.updated;
  try {
    await loadAll(fresh);
    if (manual) toast(S.updated !== prev ? "Satellite data updated" : "You already have the latest data");
    updateDataInfo();
  } catch {
    if (manual) toast("Couldn't update right now. Using saved data.");
  }
}
$("btnUpdate").onclick = () => refreshData(true);

// ---------- install (Android "Add to Home screen") ----------
let installEvt;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; $("btnInstall").hidden = false; });
$("btnInstall").onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $("btnInstall").hidden = true; };

// ---------- helpers ----------
function onPositions() {
  if (S.f.aboveMe) applyFilters(); else if (!S.visibleCount) applyFilters();
  if (S.pendingSel != null) { const i = S.pendingSel, c = S.pendingCenter !== false; S.pendingSel = null; S.pendingCenter = null; select(i, c); }
  if (S.follow) followNow();
  updateLive();
  updateTrack(false);
  requestDraw();
}
function esc(s) { return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
const fmtN = (n) => Math.round(n).toLocaleString();
function fmtDate(d) {
  const t = new Date(d + "T00:00:00Z");
  return isNaN(t) ? d : t.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
function ago(d) {
  const days = (Date.now() - new Date(d + "T00:00:00Z")) / 86400000;
  if (days < 1) return "today";
  if (days < 60) return `${Math.floor(days)} days in space`;
  const y = Math.floor(days / 365.25), m = Math.floor((days % 365.25) / 30.44);
  return y ? `${y} year${y > 1 ? "s" : ""}${m ? ` ${m} month${m > 1 ? "s" : ""}` : ""} in space` : `${m} months in space`;
}
function fmtDur(min) {
  if (min < 120) return `${min.toFixed(0)} minutes`;
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return `${h} h ${m} min`;
}
function incText(i) {
  if (i == null) return "";
  if (i < 5) return "flies along the equator";
  if (i > 95 && i < 105) return "sun-synchronous polar orbit";
  if (i > 80 && i < 100) return "polar orbit: passes over the whole Earth";
  if (i > 90) return "retrograde orbit";
  return `covers latitudes up to ${i.toFixed(0)}° N and S`;
}
function intlFromTLE(l1) {
  const yy = +l1.slice(9, 11), rest = l1.slice(11, 17).trim();
  if (isNaN(yy) || !rest) return "";
  return `${yy < 57 ? 2000 + yy : 1900 + yy}-${rest.slice(0, 3)}${rest.slice(3)}`;
}
let toastT;
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3200);
}

// ---------- start ----------
window.addEventListener("resize", resize);
new ResizeObserver(() => { clampCenter(); requestDraw(); }).observe($("details"));
new ResizeObserver(() => { clampCenter(); requestDraw(); }).observe($("filters"));
(async function main() {
  resize();
  setView(S.view);
  if (S.observer) $("btnLocate").classList.add("on");
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
    navigator.serviceWorker.addEventListener("message", (e) => {
      if (e.data?.type === "data-updated") refreshData(false, false);
    });
  }
  try {
    await loadWorld();
    requestDraw();
    await loadAll(false);
    const m = /sat=(\d+)/.exec(location.hash);
    if (m) { const i = S.sats.findIndex((s) => s.id === +m[1]); if (i >= 0) S.pendingSel = i; }
    $("splash").classList.add("hide");
    setTimeout(() => $("splash").remove(), 500);
    setInterval(tick, 1000);
  } catch (e) {
    console.error(e);
    $("splashText").innerHTML = navigator.onLine
      ? "Couldn't load satellite data. Please try again in a minute."
      : "You're offline and no satellite data is saved yet.<br>Open the app once with internet so it can save data for offline use.";
  }
})();
