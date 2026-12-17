import test from "node:test";
import assert from "node:assert/strict";
import { classifyRain } from "./radar.mjs";

test("le radar distingue données absentes, seuil de détection et pluie mesurée", () => {
  const noData = -9999000;
  assert.equal(classifyRain(noData, 0.8, noData, NaN), 255);
  assert.equal(classifyRain(0.7, 0, noData, NaN), 255);
  assert.equal(classifyRain(NaN, 0.8, noData, NaN), 254);
  assert.equal(classifyRain(0.3, 0.8, noData, NaN), 3);
});

test("le cumul depuis minuit exclut un intervalle manquant et la pluie non mesurée", async () => {
  const { summarizeAccumulation } = await import("./radar.mjs");
  const now = Date.parse("2026-12-17T02:20:00Z");
  const samples = [
    { end: Date.parse("2026-12-17T00:00:00Z"), amount: 0, belowDetection: true },
    { end: Date.parse("2026-12-17T01:00:00Z"), amount: 0.2, belowDetection: false },
    { end: Date.parse("2026-12-17T02:00:00Z"), amount: 0.45, belowDetection: false }
  ];
  assert.equal(summarizeAccumulation(now, samples).amount, 0.65);
  assert.equal(summarizeAccumulation(now, [samples[0], samples[2]]).amount, null);
  const old = summarizeAccumulation(now, [samples[0]]);
  assert.equal(old.belowDetection, true);
  assert.equal(old.stale, true);
});

test("une rafale non renseignée par le METAR reste absente", async () => {
  const { parseObservation } = await import("./observations.mjs");
  const now = Date.parse("2026-12-17T09:00:00Z");
  const row = { icaoId: "LFQB", obsTime: now / 1000 - 1800, lat: 48.325, lon: 4.02, wspd: 6, wgst: null };
  const report = parseObservation([row], now);
  assert.equal(Math.round(report.distance), 38);
  assert.equal(report.gust, null);
  assert.equal(Math.round(report.wind), 11);
  assert.equal(parseObservation([row], now + 4 * 3600000), null);
});
