import { fromUrl } from "geotiff";
import proj4 from "proj4";
import { localMidnight } from "./feeds.mjs";

const FEEDS = [
  "https://s3.r1.cloud.eumetsat.int/openradar-24h/",
  "https://object-store.os-api.cci1.ecmwf.int/openradar-24h-backup/"
];
const SITE = [4.5205, 48.395479];
const WIDTH = 65;
const HEIGHT = 35;
const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const parisDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });
const NO_DATA = 255;
const BELOW_DETECTION = 254;
const PATTERN = /<Key>((\d{4})\/(\d{2})\/(\d{2})\/OPERA\/COMP\/OPERA@\d{8}T(\d{2})(\d{2})@0@RATE\.tiff)<\/Key>/g;

function coordinates(image) {
  const geo = image.getGeoKeys();
  if (geo.ProjCoordTransGeoKey !== 10 || geo.ProjLinearUnitsGeoKey !== 9001) {
    throw new Error("Projection OPERA inattendue");
  }
  const parameters = [
    "+proj=laea",
    `+lat_0=${geo.ProjCenterLatGeoKey}`,
    `+lon_0=${geo.ProjCenterLongGeoKey}`,
    `+x_0=${geo.ProjFalseEastingGeoKey}`,
    `+y_0=${geo.ProjFalseNorthingGeoKey}`,
    "+ellps=WGS84 +units=m +no_defs"
  ];
  const [x, y] = proj4("EPSG:4326", parameters.join(" "), SITE);
  const [originX, originY] = image.getOrigin();
  const [stepX, stepY] = image.getResolution();
  const column = Math.floor((x - originX) / stepX);
  const row = Math.floor((y - originY) / stepY);
  return { column, row, step: Math.abs(stepX) };
}

async function list(feed, now, date) {
  const day = date.replaceAll("-", "/");
  const url = new URL(feed);
  url.searchParams.set("list-type", "2");
  url.searchParams.set("prefix", day + "/OPERA/COMP/");
  url.searchParams.set("start-after", `${day}/OPERA/COMP/OPERA@${new Date(now - 140 * MINUTE).toISOString().slice(0, 16).replace(/[-:]/g, "")}`);
  const response = await fetch(url, { signal: AbortSignal.timeout(5500) });
  if (!response.ok) throw new Error(`Catalogue OPERA HTTP ${response.status}`);
  return [...(await response.text()).matchAll(PATTERN)].map(([, key, year, month, day, hour, minute]) => ({
    url: new URL(key, feed).href,
    time: Date.parse(`${year}-${month}-${day}T${hour}:${minute}:00Z`)
  })).filter(item => item.time <= now && now - item.time < 140 * MINUTE).sort((a, b) => b.time - a.time);
}

export function classifyRain(value, quality, noData, undetect) {
  if (!Number.isFinite(quality) || quality <= 0 || value === noData) return NO_DATA;
  if (Object.is(value, undetect) || value === 0) return BELOW_DETECTION;
  if (!Number.isFinite(value) || value < 0) return NO_DATA;
  return Math.min(253, Math.max(1, Math.round(value * 10)));
}

export async function cropRadar(image, time) {
  const { row, column, step } = coordinates(image);
  const left = column - (WIDTH - 1) / 2;
  const top = row - (HEIGHT - 1) / 2;
  if (left < 0 || top < 0 || left + WIDTH > image.getWidth() || top + HEIGHT > image.getHeight()) {
    throw new Error("Écuries hors du domaine du radar");
  }
  const meta = await image.getGDALMetadata();
  const band = await image.getGDALMetadata(0);
  const stamp = new Date(time).toISOString().replace(/[-:]/g, "");
  if (!meta || band?.DESCRIPTION !== "RATE" || `${meta.date}T${meta.time}` !== stamp.slice(0, 15)) {
    throw new Error("Produit radar ou horodatage inattendu");
  }
  if (!band.undetect) throw new Error("Valeur de détection OPERA inconnue");
  const [rain, quality] = await image.readRasters({ window: [left, top, left + WIDTH, top + HEIGHT], samples: [0, 1] });
  const undetect = Number(band.undetect);
  const noData = image.getGDALNoData();
  const cells = Uint8Array.from(rain, (value, index) => classifyRain(value, quality[index], noData, undetect));
  const site = cells[((HEIGHT - 1) / 2) * WIDTH + (WIDTH - 1) / 2];
  return { time, width: WIDTH, height: HEIGHT, pixelKm: step / 1000, site, cells: btoa(String.fromCharCode(...cells)) };
}

async function readFrame(candidate) {
  const file = await fromUrl(candidate.url, { blockSize: 65536, maxRanges: 0 }, AbortSignal.timeout(7000));
  return cropRadar(await file.getImage(), candidate.time);
}

export async function updateRadar(now, previous = []) {
  const days = new Set([now, now - 140 * MINUTE].map(time => new Date(time).toISOString().slice(0, 10)));
  const feeds = await Promise.allSettled(FEEDS.flatMap(feed => [...days].map(day => list(feed, now, day))));
  const candidates = new Map();
  for (const feed of feeds) {
    if (feed.status !== "fulfilled") continue;
    for (const candidate of feed.value) {
      const mirrors = candidates.get(candidate.time) || [];
      mirrors.push(candidate);
      candidates.set(candidate.time, mirrors);
    }
  }
  const cached = new Map(previous.map(frame => [frame.time, frame]));
  const times = [...new Set([...candidates.keys(), ...cached.keys()])]
    .filter(time => time <= now && now - time < 100 * MINUTE)
    .sort((a, b) => b - a).slice(0, 5);
  const frames = await Promise.all(times.map(async time => {
    if (cached.has(time)) return cached.get(time);
    for (const candidate of candidates.get(time) || []) {
      try { return await readFrame(candidate); }
      catch (error) { console.warn("Radar OPERA", error.message); }
    }
    return null;
  }));
  const result = frames.filter(Boolean).reverse();
  if (!result.length) throw new Error("Images OPERA indisponibles");
  return result;
}

function hourStamp(time) {
  return new Date(time).toISOString().replace(/[-:]/g, "");
}

export async function readAccumulation(image, end) {
  const { row, column } = coordinates(image);
  if (row < 0 || column < 0 || row >= image.getHeight() || column >= image.getWidth()) return null;
  const meta = await image.getGDALMetadata();
  const band = await image.getGDALMetadata(0);
  const start = hourStamp(end - HOUR).slice(0, 15);
  const finish = hourStamp(end).slice(0, 15);
  if (band?.DESCRIPTION !== "ACRR" || !band.undetect ||
      `${meta?.startdate}T${meta?.starttime}` !== start ||
      `${meta?.enddate}T${meta?.endtime}` !== finish) {
    throw new Error("Fenêtre de cumul OPERA inattendue");
  }
  const [values, quality] = await image.readRasters({ window: [column, row, column + 1, row + 1], samples: [0, 1] });
  const value = values[0];
  const detection = classifyRain(value, quality[0], image.getGDALNoData(), Number(band.undetect));
  if (detection === NO_DATA) return null;
  return { end, amount: detection === BELOW_DETECTION ? 0 : value, belowDetection: detection === BELOW_DETECTION };
}

async function downloadAccumulation(end) {
  const stamp = hourStamp(end).slice(0, 13);
  const date = new Date(end).toISOString().slice(0, 10).replaceAll("-", "/");
  const path = `${date}/OPERA/COMP/OPERA@${stamp}@0@ACRR.tiff`;
  for (const feed of FEEDS) {
    try {
      const file = await fromUrl(new URL(path, feed).href, { blockSize: 65536, maxRanges: 0 }, AbortSignal.timeout(5500));
      const sample = await readAccumulation(await file.getImage(), end);
      if (sample) return sample;
    } catch (error) {
      console.warn("Cumul horaire OPERA", error.message);
    }
  }
  return null;
}

function accumulationHours(now) {
  const midnight = localMidnight(parisDate.format(now));
  const latest = Math.floor((now - 15 * MINUTE) / HOUR) * HOUR;
  const hours = [];
  for (let hour = midnight + HOUR; hour <= latest; hour += HOUR) hours.push(hour);
  return { midnight, hours };
}

export function summarizeAccumulation(now, samples) {
  const { midnight, hours } = accumulationHours(now);
  const observed = new Map(samples.map(sample => [sample.end, sample]));
  const last = hours.findLast(hour => observed.has(hour));
  const covered = hours.filter(hour => hour <= last);
  const missing = covered.filter(hour => !observed.has(hour));
  const complete = covered.length > 0 && !missing.length;
  const amount = complete ? covered.reduce((total, hour) => total + observed.get(hour).amount, 0) : null;
  return {
    midnight,
    through: last ?? null,
    pendingHours: hours.filter(hour => !observed.has(hour)).length,
    missingHours: missing.length,
    amount,
    belowDetection: complete && covered.every(hour => observed.get(hour).belowDetection),
    lastHour: observed.get(last) || null,
    stale: Boolean(last && now - last > 100 * MINUTE)
  };
}

export async function updateAccumulation(now, previous = []) {
  const { hours } = accumulationHours(now);
  const expected = new Set(hours);
  const byTime = new Map(previous.filter(sample => expected.has(sample.end)).map(sample => [sample.end, sample]));
  const pending = hours.filter(hour => !byTime.has(hour));
  // Limit cold starts to the first hours and the latest hour, then fill the remainder on the next refresh.
  const next = new Set([...pending.slice(0, 8), ...pending.slice(-1)]);
  const batch = [...next];
  for (let index = 0; index < batch.length; index += 3) {
    const fetched = await Promise.all(batch.slice(index, index + 3).map(downloadAccumulation));
    for (const sample of fetched) if (sample) byTime.set(sample.end, sample);
  }
  return [...byTime.values()];
}
