import { SITE, SCENARIOS, MODELS, METRICS, buildDemo, compareModels } from "./meteo-fixture.mjs";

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
let frame = 6;
let playback = null;

const radarColors = [
  [58, 124, 226, 130], [70, 193, 237, 165], [64, 211, 172, 190],
  [161, 220, 91, 220], [242, 217, 101, 240]
];

function gaussian(x, y, cx, cy, dx, dy) {
  return Math.exp(-((x - cx) ** 2 / dx + (y - cy) ** 2 / dy));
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
  radar.strokeStyle = "#375e71";
  radar.lineWidth = 4;
  radar.beginPath();
  radar.moveTo(0, 230);
  radar.bezierCurveTo(100, 145, 180, 230, 268, 155);
  radar.bezierCurveTo(338, 90, 430, 250, 650, 114);
  radar.stroke();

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
  if (reducedMotion.matches) {
    frame = (frame + 1) % 7;
    drawRadar();
    return;
  }
  frame = 0;
  drawRadar();
  play.textContent = "Pause";
  playback = setInterval(() => {
    frame = (frame + 1) % 7;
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
  const finite = rain.bins.map(bin => bin.mm).filter(Number.isFinite);
  const scale = Math.max(2, ...finite);
  el("rain-graph").innerHTML = rain.bins.map(bin => {
    const ratio = Number.isFinite(bin.mm) ? bin.mm / scale : 0;
    return `<div class="rain-bin">
      <div class="rain-bar-area"><div class="rain-bar" style="--rain-height:${ratio * 100}%"></div></div>
      <span>${Number.isFinite(bin.mm) ? number(bin.mm) : "—"}</span>
      <small>${clock.format(bin.start)}</small>
    </div>`;
  }).join("");
  el("rain-probability").innerHTML = `<p class="rain-probability-title">Probabilité de pluie par créneau</p>
    <div class="rain-probability" aria-hidden="true">${rain.bins.map(bin =>
      `<span>${amount(bin.probability, "%")}</span>`).join("")}</div>`;
  el("rain-data").innerHTML = `<caption>${rain.stale ? "Anciens créneaux, données périmées" : "Quantités et probabilités prévues"}</caption>
    <thead><tr><th scope="col">Créneau</th><th scope="col">Quantité</th><th scope="col">Probabilité</th></tr></thead>
    <tbody>${rain.bins.map(bin =>
      `<tr><th scope="row">${timeRange(bin.start, bin.end)}</th><td>${amount(bin.mm, "mm")}</td><td>${amount(bin.probability, "%")}</td></tr>`).join("")}</tbody>`;
}

function showForecast() {
  const baseDate = new Date(civilDate.format(new Date(demo.reference)) + "T12:00:00Z");
  const headings = ["Aujourd’hui", "Demain", "J+2", "J+3"];
  const days = demo.days.map((models, index) => {
    const date = new Date(baseDate);
    date.setUTCDate(baseDate.getUTCDate() + index);
    const comparison = compareModels(models);
    const details = comparison.differences.map(key =>
      `${METRICS[key].label.toLowerCase()} ${range(comparison.ranges[key], METRICS[key].unit)}`);
    return {
      heading: headings[index],
      date: dayLabel.format(date),
      comparison,
      confidence: demo.rain.stale ? "Non évaluée" : comparison.confidence,
      detail: demo.rain.stale ? "Prévisions périmées."
        : details.length ? `Écart entre modèles · ${details.join(" · ")}`
          : comparison.confidence === "Non évaluée" ? "Un seul modèle disponible." : "Modèles proches."
    };
  });

  el("forecast-source").textContent = `${demo.rain.stale ? "Périmé · " : ""}Comparaison fictive · ${MODELS.map(item => item.name).join(" / ")} · ${stamp.format(demo.updatedAt)}`;
  const value = (day, key) => range(day.comparison.ranges[key], METRICS[key].unit);
  el("forecast-table").innerHTML = `<table class="weather-table">
    <thead><tr><th scope="col">Indicateur</th>${days.map(day =>
      `<th scope="col">${day.heading}<small>${day.date}</small></th>`).join("")}</tr></thead>
    <tbody>${Object.entries(METRICS).map(([key, metric]) =>
      `<tr><th scope="row">${metric.label}</th>${days.map(day => `<td>${value(day, key)}</td>`).join("")}</tr>`).join("")}
      <tr class="forecast-confidence"><th scope="row">Confiance</th>${days.map(day =>
        `<td><strong>${day.confidence}</strong><small>${day.detail}</small></td>`).join("")}</tr></tbody></table>`;
  el("forecast-cards").innerHTML = days.map((day, index) => `<details class="forecast-card"${index ? "" : " open"}>
    <summary><strong>${day.heading}</strong><span>${day.date}</span></summary>
    <dl>${Object.entries(METRICS).map(([key, metric]) =>
      `<div><dt>${metric.label}</dt><dd>${value(day, key)}</dd></div>`).join("")}</dl>
    <p class="forecast-mobile-confidence"><strong>Confiance ${day.confidence.toLowerCase()}</strong><br>${day.detail}</p></details>`).join("");
}

function showRisks() {
  el("local-risks").innerHTML = demo.risks.map(risk => `<li>
    <h3>${risk.label}</h3>
    <p class="${risk.signal || demo.rain.stale ? "weather-stale" : ""}">${demo.rain.stale ? "Non évalué · flux périmés" : risk.state}</p>
    ${demo.rain.stale ? "" : `<small>${risk.detail}</small>`}
  </li>`).join("");
}

function changeScenario() {
  const scenario = scenarioSelect.value;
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
changeScenario();
