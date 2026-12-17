const test = require("node:test");
const assert = require("node:assert/strict");

test("la comparaison distingue une mesure absente d’un cumul nul", async () => {
  const { buildDemo, compareModels } = await import("../assets/js/meteo-fixture.mjs");
  const demo = buildDemo("desaccord", Date.UTC(2026, 11, 17, 8));
  const disagree = compareModels(demo.days[1]);
  assert.deepEqual(disagree.ranges.rain, { min: 0, max: 4, count: 3 });
  assert.equal(disagree.confidence, "Faible");
  assert.ok(disagree.differences.includes("gust"));
  assert.equal(compareModels(demo.days[3]).confidence, "Non évaluée");
  assert.equal(compareModels([{ rain: null }]).ranges.rain, null);
});

test("les scénarios de panne maintiennent les états périmé et indisponible", async () => {
  const { buildDemo } = await import("../assets/js/meteo-fixture.mjs");
  const now = Date.UTC(2026, 11, 17, 8);
  const old = buildDemo("perime", now);
  assert.equal(old.radar.stale, true);
  assert.equal(old.rain.stale, true);
  assert.equal(old.rain.window, null);
  assert.equal(old.vigilance.stale, true);
  assert.equal(buildDemo("indisponible", now).vigilance, null);
});
