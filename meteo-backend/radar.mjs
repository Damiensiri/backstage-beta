import { fromUrl } from "geotiff";
import proj4 from "proj4";

const FEEDS = [
  "https://s3.r1.cloud.eumetsat.int/openradar-24h/",
  "https://object-store.os-api.cci1.ecmwf.int/openradar-24h-backup/"
];
const SITE = [4.5205, 48.395479];
const WIDTH = 65;
const HEIGHT = 35;
const MINUTE = 60000;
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
