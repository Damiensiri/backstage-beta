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

test("MET Norway conserve les absences et agrège les heures complètes", async () => {
  const { parseForecast } = await import("../meteo-backend/feeds.mjs");
  const now = Date.parse("2026-12-17T08:30:00Z");
  const base = Date.parse("2026-12-17T08:00:00Z");
  const rows = Array.from({ length: 60 }, (_, hour) => ({
    time: new Date(base + hour * 3600000).toISOString(),
    data: {
      instant: { details: { air_temperature: 8, wind_speed: 4 } },
      next_1_hours: { details: { precipitation_amount: 0 } }
    }
  }));
  const forecast = parseForecast({ properties: {
    meta: { updated_at: "2026-12-17T07:00:00Z" }, timeseries: rows
  } }, now);
  assert.equal(forecast.local.dailyRain, null);
  assert.equal(forecast.local.remainingRain, 0);
  assert.equal(forecast.local.feels, null);
  assert.equal(forecast.days[1].gust, null);
  assert.equal(forecast.days[1].wind, 14.4);
  assert.equal(forecast.bins.length, 2);
  assert.equal(forecast.bins[0].probability, null);
});

test("la carte ne déduit pas le vert national ou un département manquant", async () => {
  const { parseVigilance } = await import("../meteo-backend/feeds.mjs");
  const now = Date.parse("2026-12-17T08:30:00Z");
  const period = {
    begin_validity_time: "2026-12-17T05:00:00Z",
    end_validity_time: "2026-12-17T23:00:00Z",
    timelaps: { domain_ids: [{ domain_id: "FRA", max_color_id: 1 }] }
  };
  const raw = { product: { warning_type: "vigilance", update_time: "2026-12-17T05:00:00Z", periods: [period] } };
  assert.equal(parseVigilance(raw, now), null);
  period.timelaps.domain_ids.push({ domain_id: "10", max_color_id: 2,
    phenomenon_items: [{ phenomenon_id:"3", phenomenon_max_color_id:2 }] });
  assert.deepEqual(parseVigilance(raw, now).hazards, ["Orages"]);
  assert.equal(parseVigilance(raw, Date.parse(period.end_validity_time)), null);
});

test("le radar distingue données absentes, seuil de détection et pluie mesurée", async () => {
  const { classifyRain } = await import("../meteo-backend/radar.mjs");
  const noData = -9999000;
  assert.equal(classifyRain(noData, 0.8, noData, NaN), 255);
  assert.equal(classifyRain(0.7, 0, noData, NaN), 255);
  assert.equal(classifyRain(NaN, 0.8, noData, NaN), 254);
  assert.equal(classifyRain(0.3, 0.8, noData, NaN), 3);
});
