const HOUR = 60 * 60 * 1000;
const AUBE = "10";
const COLORS = ["", "Verte", "Jaune", "Orange", "Rouge"];
const HAZARDS = {
  "1": "Vent", "2": "Pluie-inondation", "3": "Orages", "4": "Crues", "5": "Neige-verglas",
  "6": "Canicule", "7": "Grand froid", "8": "Avalanches", "9": "Vagues-submersion"
};
const FORECAST_URL = "https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=48.3954&lon=4.5205";
const ARCHIVE = "https://files.data.gouv.fr/meteofrance/data/vigilance/metropole/";
const civilDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });
const utcDate = time => new Date(time).toISOString().slice(0, 10);
const nextDay = date => utcDate(Date.parse(date + "T12:00:00Z") + 24 * HOUR);
const finiteOrNull = value => Number.isFinite(value) ? value : null;

export function localMidnight(date) {
  const utcMidnight = Date.parse(date + "T00:00:00Z");
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Paris", timeZoneName: "longOffset"
  }).formatToParts(new Date(utcMidnight));
  const offset = parts.find(part => part.type === "timeZoneName").value;
  return Date.parse(date + "T00:00:00" + offset.slice(3));
}

async function get(url, headers = {}) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error(`Source météo HTTP ${response.status}`);
  return response;
}

function segments(rows) {
  const valid = [];
  for (let index = 0; index < rows.length - 1; index++) {
    const row = rows[index];
    const start = Date.parse(row.time);
    const end = Date.parse(rows[index + 1].time);
    const duration = (end - start) / HOUR;
    if (duration !== 1 && duration !== 6) continue;
    const interval = row.data?.[`next_${duration}_hours`]?.details;
    valid.push({ start, end, interval, instant: row.data?.instant?.details || {} });
  }
  return valid;
}

function aggregate(intervals, start, end) {
  let total = 0;
  let weightedWind = 0;
  let covered = start;
  let rainComplete = true;
  let windComplete = true;
  let gustComplete = true;
  const min = [];
  const max = [];
  const gusts = [];
  for (const { start: from, end: to, interval, instant } of intervals) {
    const activeStart = Math.max(start, from);
    const activeEnd = Math.min(end, to);
    if (activeEnd <= activeStart) continue;
    if (activeStart !== covered) break;
    covered = activeEnd;
    if (from >= start) {
      const completeInterval = to <= end;
      const low = (completeInterval ? interval?.air_temperature_min : null) ?? instant.air_temperature;
      const high = (completeInterval ? interval?.air_temperature_max : null) ?? instant.air_temperature;
      if (Number.isFinite(low)) min.push(low);
      if (Number.isFinite(high)) max.push(high);
    }
    const duration = activeEnd - activeStart;
    if (Number.isFinite(interval?.precipitation_amount)) total += interval.precipitation_amount * duration / (to - from);
    else rainComplete = false;
    if (Number.isFinite(instant.wind_speed)) weightedWind += instant.wind_speed * duration;
    else windComplete = false;
    if (Number.isFinite(instant.wind_speed_of_gust)) gusts.push(instant.wind_speed_of_gust);
    else gustComplete = false;
  }
  const wholeRange = covered === end && covered > start;
  return {
    min: min.length ? Math.min(...min) : null,
    max: max.length ? Math.max(...max) : null,
    rain: wholeRange && rainComplete ? total : null,
    wind: wholeRange && windComplete ? weightedWind / (end - start) * 3.6 : null,
    gust: wholeRange && gustComplete && gusts.length ? Math.max(...gusts) * 3.6 : null
  };
}

export function parseForecast(raw, now) {
  const issuedAt = Date.parse(raw?.properties?.meta?.updated_at);
  const rows = raw?.properties?.timeseries;
  if (!Number.isFinite(issuedAt) || issuedAt > now || !Array.isArray(rows) || !rows.length) {
    throw new Error("Prévision MET Norway invalide");
  }
  const intervals = segments(rows);
  const date = civilDate.format(now);
  const todayStart = localMidnight(date);
  const todayIntervals = intervals.filter(row => row.start >= todayStart && row.start < localMidnight(nextDay(date)));
  const todayHasElapsedData = todayIntervals[0]?.start === todayStart;
  let day = date;
  const days = Array.from({ length: 4 }, (_, index) => {
    const start = localMidnight(day);
    day = nextDay(day);
    const end = localMidnight(day);
    const usableStart = index === 0 && !todayHasElapsedData ? todayIntervals[0]?.start ?? end : start;
    return aggregate(intervals, usableStart, end);
  });
  const hour = intervals.find(row => row.start <= now && now < row.end);
  const instant = hour?.instant || {};
  const direction = ["N", "N.-E.", "E", "S.-E.", "S", "S.-O.", "O", "N.-O."];
  const bins = intervals.filter(row => row.start >= now && row.end <= now + 3 * HOUR && row.end - row.start === HOUR)
    .map(row => ({
      start: row.start,
      end: row.end,
      mm: finiteOrNull(row.interval?.precipitation_amount),
      probability: finiteOrNull(row.interval?.probability_of_precipitation)
    }));
  const shownToday = days[0];
  return {
    issuedAt, date, todayPartial: !todayHasElapsedData, days, bins,
    local: {
      temperature: finiteOrNull(instant.air_temperature),
      feels: finiteOrNull(instant.apparent_air_temperature),
      validAt: hour?.start ?? null,
      pastRain: null,
      dailyRain: todayHasElapsedData ? shownToday.rain : null,
      remainingRain: todayHasElapsedData ? null : shownToday.rain,
      wind: Number.isFinite(instant.wind_speed) ? instant.wind_speed * 3.6 : null,
      direction: Number.isFinite(instant.wind_from_direction) ? direction[Math.round(instant.wind_from_direction / 45) % 8] : null,
      maxGust: shownToday.gust
    }
  };
}

function compactForecast(raw) {
  const relevant = ["air_temperature", "apparent_air_temperature", "wind_speed", "wind_from_direction", "wind_speed_of_gust"];
  const variables = (data, fields) => Object.fromEntries(fields.filter(key => Number.isFinite(data?.[key])).map(key => [key, data[key]]));
  const timeseries = raw.properties.timeseries.map(({time, data}) => ({
    time,
    data: {
      instant: { details: variables(data.instant?.details, relevant) },
      ...Object.fromEntries(["next_1_hours", "next_6_hours"].filter(key => data[key])
        .map(key => [key, { details: variables(data[key].details,
          ["precipitation_amount", "probability_of_precipitation", "air_temperature_min", "air_temperature_max"]) }]))
    }
  }));
  return { properties: { meta: { updated_at: raw.properties.meta.updated_at }, timeseries } };
}

export async function fetchForecast(now, previous) {
  const headers = { "User-Agent": "BackstageEcurieSiriBeta/1.0 (https://damiensiri.github.io/backstage-beta/)" };
  if (previous?.modified) headers["If-Modified-Since"] = previous.modified;
  const response = await fetch(FORECAST_URL, { headers, signal: AbortSignal.timeout(6000) });
  if (!response.ok && response.status !== 304) throw new Error(`MET Norway HTTP ${response.status}`);
  const raw = response.status === 304 ? previous?.raw : await response.json();
  parseForecast(raw, now);
  const compact = response.status === 304 ? raw : compactForecast(raw);
  return {
    raw: compact,
    modified: response.headers.get("Last-Modified") || previous?.modified,
    checkAfter: Math.max(now + 3 * HOUR, Date.parse(response.headers.get("Expires")) || 0)
  };
}

export function parseVigilance(raw, now) {
  const product = raw?.product;
  const issuedAt = Date.parse(product?.update_time);
  if (!Number.isFinite(issuedAt) || issuedAt > now || product.warning_type !== "vigilance" || !Array.isArray(product.periods)) return null;
  const period = product.periods.find(item =>
    Date.parse(item.begin_validity_time) <= now && now < Date.parse(item.end_validity_time)
  );
  const domains = period?.timelaps?.domain_ids;
  if (!Array.isArray(domains)) return null;
  const aube = domains.find(row => row.domain_id === AUBE);
  const level = COLORS[Number(aube?.max_color_id)];
  if (!level) return null;
  const hazards = Array.isArray(aube.phenomenon_items)
    ? aube.phenomenon_items
      .filter(item => Number(item.phenomenon_max_color_id) >= 2 && HAZARDS[item.phenomenon_id])
      .map(item => HAZARDS[item.phenomenon_id])
    : [];
  return { issuedAt, validUntil: Date.parse(period.end_validity_time), level, hazards };
}

export async function fetchVigilance(now) {
  for (const day of [utcDate(now), utcDate(now - 24 * HOUR)]) {
    const folder = ARCHIVE + day.replaceAll("-", "/") + "/";
    const index = await get(folder).catch(() => null);
    if (!index) continue;
    const html = await index.text();
    const entries = [...new Set([...html.matchAll(/href="[^"]*\/(\d{6})\//g)].map(match => match[1]))].sort().reverse();
    for (const entry of entries.slice(0, 3)) {
      const file = await get(folder + entry + "/CDP_CARTE_EXTERNE.json").catch(() => null);
      if (!file) continue;
      const raw = await file.json();
      if (!parseVigilance(raw, now)) continue;
      const { product } = raw;
      const periods = product.periods.map(period => ({
        begin_validity_time: period.begin_validity_time,
        end_validity_time: period.end_validity_time,
        timelaps: { domain_ids: (period.timelaps?.domain_ids || []).filter(domain => domain.domain_id === AUBE) }
      }));
      return {
        raw: { product: { warning_type: product.warning_type, update_time: product.update_time, periods } },
        checkAfter: now + 10 * 60 * 1000
      };
    }
  }
  throw new Error("Aucune carte officielle Aube valide dans l’archive");
}
