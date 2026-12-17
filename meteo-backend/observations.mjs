const SITE = { latitude: 48.395479, longitude: 4.5205 };
const URL_METAR = "https://aviationweather.gov/api/data/metar?ids=LFQB&format=json&hours=3";
const HOUR = 60 * 60 * 1000;
const WIND = ["N", "N.-E.", "E", "S.-E.", "S", "S.-O.", "O", "N.-O."];

function kilometers(latitude, longitude) {
  const rad = value => value * Math.PI / 180;
  const delta = Math.sin(rad(latitude - SITE.latitude) / 2) ** 2
    + Math.cos(rad(latitude)) * Math.cos(rad(SITE.latitude)) * Math.sin(rad(longitude - SITE.longitude) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(delta));
}

export function parseObservation(rows, now) {
  if (!Array.isArray(rows)) return null;
  const row = rows.filter(item => item.icaoId === "LFQB" && Number.isFinite(item.obsTime) && item.obsTime * 1000 <= now)
    .sort((a, b) => b.obsTime - a.obsTime)[0];
  if (!row || !Number.isFinite(row.lat) || !Number.isFinite(row.lon)) return null;
  const time = row.obsTime * 1000;
  if (now - time > 3 * HOUR) return null;
  return {
    station: "Troyes–Barberey",
    distance: kilometers(row.lat, row.lon),
    time,
    stale: now - time > 90 * 60 * 1000,
    temperature: Number.isFinite(row.temp) ? row.temp : null,
    wind: Number.isFinite(row.wspd) ? row.wspd * 1.852 : null,
    gust: Number.isFinite(row.wgst) ? row.wgst * 1.852 : null,
    direction: Number.isFinite(row.wdir) ? WIND[Math.round(row.wdir / 45) % 8] : row.wdir === "VRB" ? "variable" : null
  };
}

export async function fetchObservation(now) {
  const response = await fetch(URL_METAR, {
    headers: { "User-Agent": "BackstageEcurieSiriBeta/1.0 (https://damiensiri.github.io/backstage-beta/)" },
    signal: AbortSignal.timeout(6000)
  });
  if (!response.ok) throw new Error(`Aviation Weather HTTP ${response.status}`);
  const raw = response.status === 204 ? [] : await response.json();
  if (!Array.isArray(raw)) throw new Error("Relevé de station invalide");
  return { raw, checkAfter: now + 10 * 60 * 1000 };
}
