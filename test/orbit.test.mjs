import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import orbit from "../js/orbit.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
globalThis.satellite = vm.runInThisContext(read("../lib/satellite.min.js") + ";satellite");
const RAD = Math.PI / 180;

// Made-up orbits numbered 100000 and up; pass times calculated with Skyfield 1.55.
test("pass times match Skyfield within 0.25 s", () => {
  for (const c of JSON.parse(read("reference-passes.json"))) {
    const rec = orbit.elementsToSatrec(c.id, c.el);
    const obs = { latitude: c.lat * RAD, longitude: c.lon * RAD, height: c.h / 1000 };
    const got = orbit.findPasses(rec, obs, c.start, { limit: c.passes.length });
    assert.equal(got.length, c.passes.length, `satellite ${c.id}`);
    c.passes.forEach((p, i) => {
      assert.ok(Math.abs(got[i].rise - p.rise) < 250, `rise, satellite ${c.id}`);
      assert.ok(Math.abs(got[i].set - p.set) < 250, `set, satellite ${c.id}`);
      assert.ok(Math.abs(got[i].maxE - p.maxE) < 0.05, `height, satellite ${c.id}`);
    });
  }
});

test("a pass already under way keeps its real rise time", () => {
  const c = JSON.parse(read("reference-passes.json"))[0], p = c.passes[1];
  const obs = { latitude: c.lat * RAD, longitude: c.lon * RAD, height: c.h / 1000 };
  const now = p.set - 20000;
  const [got] = orbit.findPasses(orbit.elementsToSatrec(c.id, c.el), obs, now, { limit: 1 });
  assert.ok(got.rise < now && Math.abs(got.rise - p.rise) < 250);
});

test("margin grows with age and is not shown where it has no basis", () => {
  assert.ok(orbit.passMarginSeconds(5, 95) > orbit.passMarginSeconds(1, 95));
  assert.equal(orbit.passMarginSeconds(8, 95), null);
  assert.equal(orbit.passMarginSeconds(1, 1436), null);
});
