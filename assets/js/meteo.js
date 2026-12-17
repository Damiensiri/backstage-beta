import { SITE, SCENARIOS, MODELS, METRICS, buildDemo, compareModels } from "./meteo-fixture.mjs";

const LIVE_URL = "https://backstage-ecurie-meteo-beta.damiensiri-pro.workers.dev/api/";
const el = id => document.getElementById(id);
const clock = new Intl.DateTimeFormat("fr-FR", {
  timeZone: SITE.timezone, hour: "2-digit", minute: "2-digit"
});
const stamp = new Intl.DateTimeFormat("fr-FR", {
  timeZone: SITE.timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"
});
const civilDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: SITE.timezone, year: "numeric", month: "2-digit", day: "2-digit"
});
const dayLabel = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "UTC", weekday: "short", day: "numeric", month: "short"
});
const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const number = value => decimal.format(value);
const amount = (value, unit) => Number.isFinite(value) ? `${number(value)} ${unit}` : "Indisponible";
const timeRange = (start, end) => `${clock.format(start)}–${clock.format(end)}`;
const range = (value, unit) => {
  if (!value) return "Indisponible";
  if (value.min === value.max) return amount(value.min, unit);
  return `${number(value.min)} à ${number(value.max)} ${unit}`;
};

const canvas = el("radar-canvas");
const radar = canvas.getContext("2d");
const field = document.createElement("canvas");
field.width = 130;
field.height = 68;
const pixels = field.getContext("2d");
const play = el("radar-play");
const slider = el("radar-slider");
const scenarioSelect = el("weather-scenario");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let demo;
let liveRequest = null;
let activeMode = 0;
let observedRadar = null;
let accumulation = null;
let frame = 6;
let playback = null;

const radarColors = [
  [58, 124, 226, 130], [70, 193, 237, 165], [64, 211, 172, 190],
  [161, 220, 91, 220], [242, 217, 101, 240]
];

function gaussian(x, y, cx, cy, dx, dy) {
  return Math.exp(-((x - cx) ** 2 / dx + (y - cy) ** 2 / dy));
}

const rainScale = [
  { upper: 0.5, label: "moins de 0,5 mm/h", color: [72, 131, 224] },
  { upper: 2, label: "0,5 à moins de 2 mm/h", color: [68, 194, 237] },
  { upper: 5, label: "2 à moins de 5 mm/h", color: [57, 204, 157] },
  { upper: 10, label: "5 à moins de 10 mm/h", color: [178, 221, 88] },
  { upper: Infinity, label: "10 mm/h et plus", color: [244, 213, 91] }
];

function drawObservedFrame() {
  const item = observedRadar.frames[frame];
  const codes = atob(item.cells);
  field.width = item.width;
  field.height = item.height;
  const image = pixels.createImageData(item.width, item.height);
  for (let index = 0; index < codes.length; index++) {
    const value = codes.charCodeAt(index);
    if (value === 254) continue;
    if (value === 255) {
      image.data.set([139, 151, 165, 165], index * 4);
      continue;
    }
    const band = rainScale.find(band => value / 10 < band.upper);
    image.data.set([...band.color, 218], index * 4);
  }
  pixels.putImageData(image, 0, 0);
  radar.imageSmoothingEnabled = false;
  radar.drawImage(field, 0, 0, canvas.width, canvas.height);
  const time = clock.format(item.time);
  slider.value = frame;
  slider.setAttribute("aria-valuetext", `Image du radar observé à ${time}`);
  el("radar-frame").textContent = time;
  const rate = item.site === 255 ? "donnée indisponible"
    : item.site === 254 ? "sous le seuil de détection"
    : rainScale.find(band => item.site / 10 < band.upper).label;
  el("radar-point").textContent = `Écho au point des écuries à ${time} · ${rate}`;
}

function showObservedRadar(data) {
  const frames = Array.isArray(data?.frames) ? data.frames : [];
  observedRadar = frames.length ? { ...data, frames } : null;
  el("radar-unavailable").hidden = Boolean(observedRadar);
  el("radar-unavailable").textContent = "Radar observé indisponible en direct.";
  for (const id of ["radar-figure", "radar-controls", "radar-point", "radar-credit"]) {
    el(id).hidden = !observedRadar;
  }
  el("radar-source").textContent = "Flux OPERA indisponible";
  el("radar-source").classList.toggle("weather-stale", Boolean(observedRadar?.stale));
  if (!observedRadar) return;
  const latest = frames.at(-1);
  el("radar-source").textContent = `${data.stale ? "Périmé · " : ""}OPERA · ${latest.pixelKm} km · ${stamp.format(latest.time)}`;
  el("radar-legend").innerHTML = '<span>Intensité (mm/h)</span><span class="radar-ramp" aria-hidden="true"></span><span>0,1 à 10+</span><span class="radar-nodata">Gris : indisponible</span>';
  canvas.setAttribute("aria-label", "Composite radar mesuré d’EUMETNET OPERA sur un fond schématique centré sur les écuries");
  slider.max = frames.length - 1;
  slider.disabled = frames.length < 2;
  play.disabled = frames.length < 2;
  frame = frames.length - 1;
  drawRadar();
}

function drawRadar() {
  const { width, height } = canvas;
  radar.fillStyle = "#0e2736";
  radar.fillRect(0, 0, width, height);
  radar.strokeStyle = "#52718470";
  radar.lineWidth = 1;
  for (let x = 25; x < width; x += 50) {
    radar.beginPath();
    radar.moveTo(x, 0);
    radar.lineTo(x, height);
    radar.stroke();
  }
  for (let y = 20; y < height; y += 50) {
    radar.beginPath();
    radar.moveTo(0, y);
    radar.lineTo(width, y);
    radar.stroke();
  }
  if (observedRadar) {
    drawObservedFrame();
    return;
  }
  radar.strokeStyle = "#375e71";
  radar.lineWidth = 4;
  radar.beginPath();
  radar.moveTo(0, 230);
  radar.bezierCurveTo(100, 145, 180, 230, 268, 155);
  radar.bezierCurveTo(338, 90, 430, 250, 650, 114);
  radar.stroke();

  field.width = 130;
  field.height = 68;
  const image = pixels.createImageData(field.width, field.height);
  const shift = frame * 0.045;
  for (let y = 0; y < field.height; y++) {
    for (let x = 0; x < field.width; x++) {
      const px = x / field.width;
      const py = y / field.height;
      const echo = gaussian(px, py, 0.05 + shift, 0.66 - shift / 2, 0.014, 0.038)
        + 0.7 * gaussian(px, py, 0.27 + shift, 0.35 - shift / 4, 0.018, 0.027)
        + 0.35 * gaussian(px, py, 0.74 + shift / 2, 0.23, 0.01, 0.03);
      const texture = 0.18 * Math.sin(x * 0.53 + y * 0.7) + 0.12 * Math.cos(x * 0.28 - y * 0.35);
      const intensity = echo * (1 + texture);
      if (intensity < 0.17) continue;
      const color = radarColors[Math.min(radarColors.length - 1, Math.floor(intensity * 4.7))];
      image.data.set(color, (x + y * field.width) * 4);
    }
  }
  pixels.putImageData(image, 0, 0);
  radar.imageSmoothingEnabled = false;
  radar.drawImage(field, 0, 0, width, height);
  const time = clock.format(demo.radar.updatedAt - (6 - frame) * 5 * 60 * 1000);
  slider.value = frame;
  slider.setAttribute("aria-valuetext", `Image fictive de ${time}`);
  el("radar-frame").textContent = time;
}

function stopRadar() {
  clearInterval(playback);
  playback = null;
  play.textContent = "Lire";
}

play.addEventListener("click", () => {
  if (playback !== null) {
    stopRadar();
    return;
  }
  const length = observedRadar?.frames.length || 7;
  if (reducedMotion.matches) {
    frame = (frame + 1) % length;
    drawRadar();
    return;
  }
  frame = 0;
  drawRadar();
  play.textContent = "Pause";
  playback = setInterval(() => {
    frame = (frame + 1) % length;
    drawRadar();
  }, 720);
});

slider.addEventListener("input", () => {
  stopRadar();
  frame = Number(slider.value);
  drawRadar();
});

function motionSettings() {
  stopRadar();
  if (reducedMotion.matches) play.textContent = "Image suivante";
}
reducedMotion.addEventListener("change", motionSettings);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) motionSettings();
});

function showLocal() {
  const { local, updatedAt } = demo;
  const items = [
    ["Température", amount(local.temperature, "°C"), `Ressenti ${amount(local.feels, "°C")} · estimé`],
    ["Pluie déjà tombée", amount(local.pastRain, "mm"), "Estimée par radar depuis minuit · relevé indisponible"],
    ["Cumul du jour", amount(local.dailyRain, "mm"), "Prévu sur la journée"],
    ["Vent moyen", amount(local.wind, "km/h"), `${local.direction} · estimé à 10 m`],
    ["Rafale maximale", amount(local.maxGust, "km/h"), "Prévue aujourd’hui"]
  ];
  el("local-source").textContent = `${demo.rain.stale ? "Périmé · " : ""}Scénario fictif · ${stamp.format(updatedAt)}`;
  el("local-metrics").innerHTML = items.map(([name, value, note]) =>
    `<div><dt>${name}</dt><dd>${value}<small>${note}</small></dd></div>`).join("");
}

function showVigilance() {
  const data = demo.vigilance;
  const target = el("vigilance-state");
  target.classList.toggle("weather-stale", Boolean(data?.stale));
  target.textContent = data
    ? `${data.stale ? "Bulletin périmé · " : ""}Exemple fictif ${data.level.toLowerCase()} · ${data.hazard} · émis le ${stamp.format(data.issuedAt)}`
    : "Bulletin indisponible dans ce scénario. Vérifiez la source officielle.";
}

function drawRainBars(bins) {
  el("rain-graph").style.setProperty("--bin-count", bins.length);
  const finite = bins.map(bin => bin.mm).filter(Number.isFinite);
  const scale = Math.max(2, ...finite);
  el("rain-graph").innerHTML = bins.map(bin => {
    const ratio = Number.isFinite(bin.mm) ? bin.mm / scale : 0;
    return `<div class="rain-bin">
      <div class="rain-bar-area"><div class="rain-bar" style="--rain-height:${ratio * 100}%"></div></div>
      <span>${Number.isFinite(bin.mm) ? number(bin.mm) : "—"}</span>
      <small>${clock.format(bin.start)}</small>
    </div>`;
  }).join("");
}

function showRain() {
  const { rain, radar } = demo;
  el("radar-source").textContent = `${radar.stale ? "Périmé · " : ""}Images fictives · ${stamp.format(radar.updatedAt)}`;
  el("rain-source").textContent = `${rain.stale ? "Périmé · " : ""}Prévision fictive · ${stamp.format(rain.updatedAt)}`;
  for (const id of ["radar-source", "rain-source", "local-source", "forecast-source"]) {
    el(id).classList.toggle("weather-stale", rain.stale);
  }
  el("rain-window").textContent = rain.window
    ? `Averse probable entre ${clock.format(rain.window[0])} et ${clock.format(rain.window[1])} environ.`
    : "Flux périmé. Fenêtre d’averse actuelle indisponible.";
  drawRainBars(rain.bins);
  el("rain-chart-label").textContent = "Quantité prévue · mm par demi-heure";
  el("rain-probability").innerHTML = `<p class="rain-probability-title">Probabilité de pluie par créneau</p>
    <div class="rain-probability" aria-hidden="true">${rain.bins.map(bin =>
      `<span>${amount(bin.probability, "%")}</span>`).join("")}</div>`;
  el("rain-data").innerHTML = `<caption>${rain.stale ? "Anciens créneaux, données périmées" : "Quantités et probabilités prévues"}</caption>
    <thead><tr><th scope="col">Créneau</th><th scope="col">Quantité</th><th scope="col">Probabilité</th></tr></thead>
    <tbody>${rain.bins.map(bin =>
      `<tr><th scope="row">${timeRange(bin.start, bin.end)}</th><td>${amount(bin.mm, "mm")}</td><td>${amount(bin.probability, "%")}</td></tr>`).join("")}</tbody>`;
}

function showForecast(forecast = null) {
  const baseDate = new Date((forecast?.date || civilDate.format(demo.reference)) + "T12:00:00Z");
  const headings = ["Aujourd’hui", "Demain", "J+2", "J+3"];
  const dayModels = forecast ? forecast.days.map(day => [day]) : demo.days;
  const stale = forecast ? forecast.stale : demo.rain.stale;
  const days = dayModels.map((models, index) => {
    const date = new Date(baseDate);
    date.setUTCDate(baseDate.getUTCDate() + index);
    const comparison = compareModels(models);
    const details = comparison.differences.map(key =>
      `${METRICS[key].label.toLowerCase()} ${range(comparison.ranges[key], METRICS[key].unit)}`);
    return {
      heading: headings[index],
      date: dayLabel.format(date),
      comparison,
      confidence: stale ? "Non évaluée" : comparison.confidence,
      detail: stale ? "Prévisions périmées."
        : forecast?.todayPartial && index === 0 ? "Reste de la journée · modèle unique."
        : details.length ? `Écart entre modèles · ${details.join(" · ")}`
          : comparison.confidence === "Non évaluée" ? "Un seul modèle disponible." : "Modèles proches."
    };
  });

  el("forecast-source").textContent = forecast
    ? `${stale ? "Périmé · " : ""}MET Norway · ECMWF · émis le ${stamp.format(forecast.issuedAt)}`
    : `${stale ? "Périmé · " : ""}Comparaison fictive · ${MODELS.map(item => item.name).join(" / ")} · ${stamp.format(demo.updatedAt)}`;
  el("forecast-source").classList.toggle("weather-stale", stale);
  const label = (key, metric) => forecast && key === "rain" ? "Précipitations" : metric.label;
  const value = (day, key) => range(day.comparison.ranges[key], METRICS[key].unit);
  el("forecast-table").innerHTML = `<table class="weather-table">
    <thead><tr><th scope="col">Indicateur</th>${days.map(day =>
      `<th scope="col">${day.heading}<small>${day.date}</small></th>`).join("")}</tr></thead>
    <tbody>${Object.entries(METRICS).map(([key, metric]) =>
      `<tr><th scope="row">${label(key, metric)}</th>${days.map(day => `<td>${value(day, key)}</td>`).join("")}</tr>`).join("")}
      <tr class="forecast-confidence"><th scope="row">Confiance</th>${days.map(day =>
        `<td><strong>${day.confidence}</strong><small>${day.detail}</small></td>`).join("")}</tr></tbody></table>`;
  el("forecast-cards").innerHTML = days.map((day, index) => `<details class="forecast-card"${index ? "" : " open"}>
    <summary><strong>${day.heading}</strong><span>${day.date}</span></summary>
    <dl>${Object.entries(METRICS).map(([key, metric]) =>
      `<div><dt>${label(key, metric)}</dt><dd>${value(day, key)}</dd></div>`).join("")}</dl>
    <p class="forecast-mobile-confidence"><strong>Confiance ${day.confidence.toLowerCase()}</strong><br>${day.detail}</p></details>`).join("");
}

function showRisks() {
  el("local-risks").innerHTML = demo.risks.map(risk => `<li>
    <h3>${risk.label}</h3>
    <p class="${risk.signal || demo.rain.stale ? "weather-stale" : ""}">${demo.rain.stale ? "Non évalué · flux périmés" : risk.state}</p>
    ${demo.rain.stale ? "" : `<small>${risk.detail}</small>`}
  </li>`).join("");
}

function showLiveLocal(forecast) {
  const local = forecast?.local || {};
  const items = [
    ["Température", amount(local.temperature, "°C"), `Ressenti ${amount(local.feels, "°C").toLowerCase()} · estimé`],
    ["Pluie déjà tombée", "Indisponible", "Cumul radar indisponible", "observed-rain"],
    [Number.isFinite(local.remainingRain) ? "Cumul restant aujourd’hui" : "Cumul du jour",
      amount(local.dailyRain ?? local.remainingRain, "mm"), "Précipitations prévues · équiv. eau"],
    ["Vent moyen", amount(local.wind, "km/h"), local.direction ? `${local.direction} · estimé à 10 m` : "Direction indisponible"],
    ["Rafale maximale", amount(local.maxGust, "km/h"), "Prévue aujourd’hui"]
  ];
  el("local-source").textContent = forecast
    ? `${forecast.stale ? "Périmé · " : ""}MET Norway · ECMWF · émis le ${stamp.format(forecast.issuedAt)}`
    : "Prévision indisponible";
  el("local-source").classList.toggle("weather-stale", Boolean(forecast?.stale));
  el("local-metrics").innerHTML = items.map(([name, value, note, id]) =>
    `<div><dt>${name}</dt><dd${id ? ` id="${id}"` : ""}>${value}<small>${note}</small></dd></div>`).join("");
  showAccumulation(accumulation);
}

function showAccumulation(data) {
  accumulation = data;
  const target = el("observed-rain");
  if (!target || !data?.through) return;
  const note = document.createElement("small");
  const prefix = data.stale ? "Périmé · " : "";
  let value = "Cumul incomplet";
  if (Number.isFinite(data.amount)) {
    value = data.belowDetection ? "Sous le seuil radar" : data.amount > 0 && data.amount < 0.1
      ? "< 0,1 mm" : amount(data.amount, "mm");
    note.textContent = `${prefix}Estimé par OPERA depuis minuit jusqu’à ${clock.format(data.through)}`;
  } else {
    note.textContent = `${prefix}Images OPERA manquantes depuis minuit · dernière heure reçue à ${clock.format(data.through)}`;
  }
  target.replaceChildren(document.createTextNode(value), note);
  target.classList.toggle("weather-stale", Boolean(data.stale));
}

function showObservation(observation, pending) {
  const target = el("local-observation");
  target.hidden = false;
  target.classList.toggle("weather-stale", Boolean(observation?.stale));
  if (!observation) {
    target.textContent = pending ? "Chargement du relevé de station…" : "Relevé METAR de Troyes–Barberey indisponible.";
    return;
  }
  const metrics = [
    Number.isFinite(observation.temperature) && amount(observation.temperature, "°C"),
    Number.isFinite(observation.wind) && `Vent ${amount(observation.wind, "km/h")}${observation.direction ? ` ${observation.direction}` : ""}`,
    Number.isFinite(observation.gust) && `Rafale ${amount(observation.gust, "km/h")}`
  ].filter(Boolean);
  target.textContent = [
    observation.stale ? "Relevé périmé" : "Observé",
    `METAR ${observation.station} · à ${Math.round(observation.distance)} km · relevé à ${clock.format(observation.time)}`,
    ...metrics
  ].join(" · ");
}

function showLiveRain(forecast) {
  const bins = forecast?.stale ? [] : forecast?.bins || [];
  const available = bins.some(bin => Number.isFinite(bin.mm));
  el("rain-title").textContent = "Précipitations · prochaines heures";
  el("rain-source").textContent = available ? "MET Norway · pas horaire" : "Données horaires indisponibles";
  el("rain-window").textContent = available
    ? "Prévision par heure complète. Fenêtre d’averse et probabilités PIAF indisponibles."
    : "Fenêtre d’averse, quantité et probabilité indisponibles.";
  el("rain-figure").hidden = !available;
  if (available) drawRainBars(bins);
  el("rain-chart-label").textContent = "Cumul prévu · mm par heure complète";
  el("rain-probability").innerHTML = "";
  el("rain-details").hidden = !available;
  el("rain-details").open = false;
  el("rain-data").innerHTML = available
    ? `<caption>Quantité prévue · équivalent eau</caption>
      <thead><tr><th scope="col">Créneau</th><th scope="col">Cumul</th><th scope="col">Probabilité</th></tr></thead>
      <tbody>${bins.map(bin =>
        `<tr><th scope="row">${timeRange(bin.start, bin.end)}</th><td>${amount(bin.mm, "mm")}</td><td>${amount(bin.probability, "%")}</td></tr>`).join("")}</tbody>`
    : "";
}

function showLiveRisks(forecast) {
  const today = forecast?.stale ? null : forecast?.days[0];
  const rules = [
    ["Froid, gel et verglas", today?.min, 2, "°C", value => value <= 2],
    ["Grand froid", today?.min, -8, "°C", value => value <= -8],
    ["Chaleur", today?.max, 28, "°C", value => value >= 28],
    ["Vent fort", today?.gust, 55, "km/h", value => value >= 55],
    ["Orages", null], ["Pluie intense", null]
  ];
  el("risk-source").textContent = "Repères locaux · valeurs modélisées";
  el("local-risks").innerHTML = rules.map(([label, value, threshold, unit, crosses]) => {
    const known = Number.isFinite(value);
    const signal = known && crosses(value);
    const detail = known ? `${amount(value, unit)} · seuil local ${amount(threshold, unit)}` : "";
    return `<li><h3>${label}</h3><p class="${signal ? "weather-stale" : ""}">${known
      ? signal ? "À surveiller" : "Seuil local non atteint"
      : "Non évalué"}</p><small>${detail}</small></li>`;
  }).join("");
}

function showLive(data, pending = false) {
  const forecast = data?.forecast;
  const official = data?.vigilance;
  showLiveLocal(forecast);
  showObservation(data?.observation, pending);
  showLiveRain(forecast);
  showLiveRisks(forecast);
  const errors = pending ? "Chargement des sources" : "Prévisions indisponibles";
  if (forecast) showForecast(forecast);
  else {
    el("forecast-table").innerHTML = "";
    el("forecast-cards").innerHTML = "";
    el("forecast-source").textContent = errors;
  }
  const state = el("vigilance-state");
  state.classList.toggle("weather-stale", Boolean(official?.stale));
  state.textContent = official ? `${official.stale ? "Archive à vérifier · " : "Carte officielle archivée · "}Vigilance ${official.level.toLowerCase()}${official.hazards.length ? " · " + official.hazards.join(", ") : ""} · émise le ${stamp.format(official.issuedAt)}`
    : pending ? "Chargement de la carte Aube…" : "Carte officielle indisponible. Consultez le bulletin Météo-France.";
}

function resetMode(live) {
  motionSettings();
  el("radar-figure").hidden = live;
  el("radar-controls").hidden = live;
  el("radar-unavailable").hidden = !live;
  el("live-credits").hidden = !live;
  el("radar-point").hidden = true;
  el("radar-credit").hidden = true;
  observedRadar = null;
  accumulation = null;
  el("local-observation").hidden = !live;
  slider.max = 6;
  slider.disabled = false;
  play.disabled = false;
  el("radar-legend").innerHTML = '<span>Faible</span><span class="radar-ramp" aria-hidden="true"></span><span>Forte</span>';
  canvas.setAttribute("aria-label", "Échos de pluie fictifs sur un fond schématique centré sur les écuries");
  el("rain-figure").hidden = live;
  el("rain-details").hidden = false;
  el("rain-details").open = false;
  el("radar-source").classList.remove("weather-stale");
  el("rain-source").classList.remove("weather-stale");
  el("forecast-source").classList.remove("weather-stale");
  el("weather-mode").innerHTML = live
    ? "<strong>Sources réelles · bêta</strong><br>Prévisions MET Norway et vigilance officielle Aube."
    : "<strong>Démonstration bêta</strong><br>Toutes les données météo affichées sont fictives.";
}

async function changeScenario() {
  const version = ++activeMode;
  liveRequest?.abort();
  const scenario = scenarioSelect.value;
  const live = scenario === "live";
  resetMode(live);
  if (live) {
    showLive(null, true);
    el("radar-source").textContent = "EUMETNET OPERA";
    el("radar-unavailable").textContent = "Chargement des images radar…";
    const request = new AbortController();
    liveRequest = request;
    const timeout = setTimeout(() => request.abort(), 15000);
    try {
      const load = async (endpoint, render) => {
        try {
          const response = await fetch(LIVE_URL + endpoint, { signal: request.signal });
          if (!response.ok) throw new Error("Source indisponible");
          const data = await response.json();
          if (version === activeMode) render(data);
        } catch {
          if (version === activeMode) render(null);
        }
      };
      await Promise.all([load("weather", showLive), load("radar", showObservedRadar), load("accumulation", showAccumulation)]);
    } finally {
      clearTimeout(timeout);
    }
    return;
  }
  el("rain-title").textContent = "Pluie imminente · 3 h";
  el("risk-source").textContent = "Repères simulés pour aujourd’hui";
  demo = buildDemo(scenario);
  motionSettings();
  frame = 6;
  drawRadar();
  showLocal();
  showVigilance();
  showRain();
  showForecast();
  showRisks();
  el("weather-announcement").textContent = `Scénario fictif affiché. ${SCENARIOS[scenario]}.`;
}

const requested = new URLSearchParams(location.search).get("scenario");
if (Object.hasOwn(SCENARIOS, requested)) scenarioSelect.value = requested;
scenarioSelect.addEventListener("change", changeScenario);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && scenarioSelect.value === "live") changeScenario();
});
setInterval(() => {
  if (!document.hidden && scenarioSelect.value === "live") changeScenario();
}, 5 * 60 * 1000);
changeScenario();
