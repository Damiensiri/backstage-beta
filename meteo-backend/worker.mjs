import { DurableObject } from "cloudflare:workers";
import { fetchForecast, fetchVigilance, parseForecast, parseVigilance } from "./feeds.mjs";

import { updateRadar } from "./radar.mjs";

const HOUR = 60 * 60 * 1000;

export class WeatherCache extends DurableObject {
  refreshes = new Map();

  async refresh(key, load, now) {
    if (this.refreshes.has(key)) return this.refreshes.get(key);
    const pending = this.loadCached(key, load, now).finally(() => this.refreshes.delete(key));
    this.refreshes.set(key, pending);
    return pending;
  }

  async loadCached(key, load, now) {
    const previous = await this.ctx.storage.get(key);
    if (previous?.checkAfter > now) return previous;
    try {
      const value = await load(now, previous);
      await this.ctx.storage.put(key, value);
      return value;
    } catch (error) {
      console.warn(`Météo ${key}: ${error.message}`);
      const fallback = { ...previous, error: true, checkAfter: now + 10 * 60 * 1000 };
      await this.ctx.storage.put(key, fallback);
      return fallback;
    }
  }

  async fetch(request) {
    const now = Date.now();
    if (new URL(request.url).pathname === "/api/radar") {
      const result = await this.refresh("radar", async (time, previous) => ({
        frames: await updateRadar(time, previous?.frames),
        checkAfter: time + 4 * 60 * 1000
      }), now);
      const frames = (result.frames || []).filter(frame => now - frame.time < 100 * 60 * 1000);
      const latest = frames.at(-1)?.time;
      return Response.json({ frames, stale: !latest || Boolean(result.error) || now - latest > 40 * 60 * 1000 });
    }
    const [model, official] = await Promise.all([
      this.refresh("forecast", fetchForecast, now),
      this.refresh("vigilance", fetchVigilance, now)
    ]);
    const forecast = model.raw ? parseForecast(model.raw, now) : null;
    if (forecast) forecast.stale = now - forecast.issuedAt > 10 * HOUR;
    const vigilance = official.raw ? parseVigilance(official.raw, now) : null;
    if (vigilance) vigilance.stale = Boolean(official.error) || now - vigilance.issuedAt > 15 * HOUR;
    return Response.json({ forecast, vigilance });
  }
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (request.method !== "GET" || !["/api/weather", "/api/radar"].includes(path)) {
      return new Response("Not found", { status: 404 });
    }
    const source = await env.WEATHER_CACHE.getByName(path === "/api/radar" ? "ecurie-radar" : "ecurie-damien-siri").fetch(request);
    const headers = new Headers(source.headers);
    headers.set("Access-Control-Allow-Origin", "https://damiensiri.github.io");
    headers.set("Cache-Control", "public, max-age=60");
    return new Response(source.body, { status: source.status, headers });
  }
};
