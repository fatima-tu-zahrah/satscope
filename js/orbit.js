// Orbit data and pass prediction. No page code here, so it can be tested in Node.

// Orbital elements are stored as a short array, in this order (CelesTrak OMM names).
// OMM replaced the old TLE text, which cannot hold catalog numbers above 99999.
const OMM_FIELDS = [
  "EPOCH", "MEAN_MOTION", "ECCENTRICITY", "INCLINATION", "RA_OF_ASC_NODE",
  "ARG_OF_PERICENTER", "MEAN_ANOMALY", "BSTAR", "MEAN_MOTION_DOT", "MEAN_MOTION_DDOT",
];
function elementsToSatrec(id, el) {
  const omm = { NORAD_CAT_ID: id };
  OMM_FIELDS.forEach((k, i) => (omm[k] = el[i]));
  return satellite.json2satrec(omm);
}
function ommToElements(omm) {
  return OMM_FIELDS.map((k) => (k === "EPOCH" ? omm[k] : +omm[k]));
}
// EPOCH is UTC but is written without a time zone.
const epochToMs = (epoch) => Date.parse(/Z$/.test(epoch) ? epoch : epoch + "Z");

// Elevation in degrees above the horizon; -90 when the position can't be calculated.
// Geometric: the bending of light and radio waves near the horizon is not included.
function elevationAt(rec, obs, t) {
  const date = new Date(t);
  const pv = satellite.propagate(rec, date);
  if (!pv || !pv.position || isNaN(pv.position.x)) return -90;
  const look = satellite.ecfToLookAngles(obs, satellite.eciToEcf(pv.position, satellite.gstime(date)));
  return (look.elevation * 180) / Math.PI;
}

// Finds passes over an observer: [{ rise, set, maxT, maxE }], times in ms.
// obs: { latitude, longitude } in radians, height in km.
function findPasses(rec, obs, start, { hours = 48, minElevation = 10, limit = 3 } = {}) {
  const STEP = 60000, end = start + hours * 3600000;
  const el = (t) => elevationAt(rec, obs, t);
  // Horizon crossing between t0 (one side) and t1 (other side), to 0.05 s.
  const crossing = (t0, t1) => {
    const up0 = el(t0) > 0;
    while (t1 - t0 > 50) { const m = (t0 + t1) / 2; if (el(m) > 0 === up0) t0 = m; else t1 = m; }
    return (t0 + t1) / 2;
  };
  const passes = [];
  // Start early enough to include the beginning of a pass that is already under way.
  const periodMs = ((2 * Math.PI) / rec.no) * 60000;
  let t = start - Math.min(periodMs, 10 * 3600000);
  let a = el(t - STEP), b = el(t);
  for (; t < end && passes.length < limit; t += STEP) {
    const c = el(t + STEP);
    if (b >= a && b > c) {
      // The highest point is between t - STEP and t + STEP: narrow it down.
      let lo = t - STEP, hi = t + STEP;
      while (hi - lo > 100) {
        const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
        if (el(m1) < el(m2)) lo = m1; else hi = m2;
      }
      const maxT = (lo + hi) / 2, maxE = el(maxT);
      if (maxE >= minElevation) {
        let r = maxT, s = maxT;
        while (el(r) > 0 && maxT - r < 86400000) r -= STEP;
        while (el(s) > 0 && s - maxT < 86400000) s += STEP;
        const rise = crossing(r, r + STEP), set = crossing(s - STEP, s);
        const last = passes[passes.length - 1];
        // A pass can have two peaks: keep it once, with the higher one.
        if (last && Math.abs(last.rise - rise) < 1000) { if (maxE > last.maxE) { last.maxE = maxE; last.maxT = maxT; } }
        else if (set > start && rise < end) passes.push({ rise, set, maxT, maxE });
      }
    }
    a = b; b = c;
  }
  return passes;
}

// Rough margin, in seconds, for pass times predicted from orbit data of a given age.
// Based on the median SGP4 error published for Starlink (arXiv:2605.19850):
// about 1 km after 6 hours and 38 km after 7 days, i.e. 1 km * (days / 0.25) ^ 1.09.
// Divided by orbital speed (7.6 km/s), then multiplied by 3 because half of all cases
// are worse than the median. It is an estimate, NOT a tested guarantee, and it does
// not cover satellites that fire their thrusters. Returns null outside low Earth orbit
// or beyond 7 days, where that study says nothing.
function passMarginSeconds(ageDays, periodMin) {
  if (!(periodMin < 128) || !(ageDays <= 7)) return null;
  const km = Math.pow(Math.max(ageDays, 0.25) / 0.25, 1.09);
  return Math.max(1, Math.ceil((3 * km) / 7.6));
}

if (typeof module !== "undefined") module.exports = { OMM_FIELDS, elementsToSatrec, ommToElements, epochToMs, elevationAt, findPasses, passMarginSeconds };
