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
