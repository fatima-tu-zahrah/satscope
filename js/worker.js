// Background worker: computes the position of every satellite, off the main thread.
importScripts("../lib/satellite.min.js");

let recs = [];
let observer = null; // { latitude, longitude, height } in radians / km

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === "init") {
    recs = m.tles.map(([l1, l2]) => {
      try { return satellite.twoline2satrec(l1, l2); } catch { return null; }
    });
    // Orbit facts from the elements themselves
    const info = new Float32Array(recs.length * 4); // periodMin, ecc, incDeg, epochMs/1e6
    recs.forEach((r, i) => {
      if (!r) return;
      info[i * 4] = (2 * Math.PI) / r.no; // minutes
      info[i * 4 + 1] = r.ecco;
      info[i * 4 + 2] = (r.inclo * 180) / Math.PI;
      info[i * 4 + 3] = epochMs(r) / 1e6;
    });
    self.postMessage({ type: "ready", info }, [info.buffer]);
  } else if (m.type === "observer") {
    observer = m.observer
      ? { latitude: m.observer.lat * Math.PI / 180, longitude: m.observer.lon * Math.PI / 180, height: (m.observer.alt || 0) / 1000 }
      : null;
  } else if (m.type === "tick") {
    const date = new Date(m.time);
    const gmst = satellite.gstime(date);
    const out = new Float32Array(recs.length * 5); // lat, lon, alt km, speed km/s, elevation deg
    for (let i = 0; i < recs.length; i++) {
      const o = i * 5;
      const r = recs[i];
      let ok = false;
      if (r) {
        try {
          const pv = satellite.propagate(r, date);
          if (pv && pv.position && !isNaN(pv.position.x)) {
            const g = satellite.eciToGeodetic(pv.position, gmst);
            out[o] = (g.latitude * 180) / Math.PI;
            out[o + 1] = (g.longitude * 180) / Math.PI;
            out[o + 2] = g.height;
            const v = pv.velocity;
            out[o + 3] = Math.hypot(v.x, v.y, v.z);
            if (observer) {
              const look = satellite.ecfToLookAngles(observer, satellite.eciToEcf(pv.position, gmst));
              out[o + 4] = (look.elevation * 180) / Math.PI;
            } else out[o + 4] = -90;
            ok = true;
          }
        } catch {}
      }
      if (!ok) out[o] = out[o + 1] = NaN;
    }
    self.postMessage({ type: "positions", time: m.time, out }, [out.buffer]);
  }
};

function epochMs(r) {
  // r.epochyr = 2-digit year, r.epochdays = day of year (fractional)
  const y = r.epochyr < 57 ? 2000 + r.epochyr : 1900 + r.epochyr;
  return Date.UTC(y, 0, 1) + (r.epochdays - 1) * 86400000;
}
