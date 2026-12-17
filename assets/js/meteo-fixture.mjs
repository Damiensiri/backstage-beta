export const SITE = {
  latitude: 48.395479,
  longitude: 4.5205,
  timezone: "Europe/Paris"
};

export const SCENARIOS = {
  averse: "Averse annoncée",
  desaccord: "Modèles en désaccord",
  perime: "Flux périmés",
  indisponible: "Vigilance indisponible"
};

export const MODELS = [
  { id: "meteofrance_seamless", name: "Météo-France" },
  { id: "icon_seamless", name: "ICON" },
  { id: "ecmwf_ifs025", name: "ECMWF" }
];

export const METRICS = {
  min: { label: "Min.", unit: "°C", agreement: 2, divergence: 4 },
  max: { label: "Max.", unit: "°C", agreement: 2, divergence: 4 },
  rain: { label: "Pluie", unit: "mm", agreement: 2.5, divergence: 4 },
  wind: { label: "Vent moyen", unit: "km/h", agreement: 8, divergence: 15 },
  gust: { label: "Rafales max.", unit: "km/h", agreement: 12, divergence: 20 }
};

const HOURS = 60 * 60 * 1000;
const MINUTES = 60 * 1000;

function model(min, max, rain, wind, gust) {
  return { min, max, rain, wind, gust };
}

export function compareModels(models) {
  const ranges = Object.fromEntries(Object.keys(METRICS).map(key => {
    const values = models.map(item => item[key]).filter(Number.isFinite);
    return [key, values.length ? { min: Math.min(...values), max: Math.max(...values), count: values.length } : null];
  }));
  const compared = Object.keys(METRICS).filter(key => ranges[key]?.count >= 2);
  const spread = key => ranges[key].max - ranges[key].min;
  const differences = compared.filter(key => spread(key) > METRICS[key].agreement);
  let confidence = "Non évaluée";
  if (compared.length === Object.keys(METRICS).length) {
    if (compared.some(key => spread(key) >= METRICS[key].divergence)) confidence = "Faible";
    else confidence = differences.length ? "Modérée" : "Bonne";
  }
  return { ranges, differences, confidence };
}

export function buildDemo(scenario, now = Date.now()) {
  const reference = Math.floor(now / (30 * MINUTES)) * 30 * MINUTES;
  const stale = scenario === "perime";
  const disagree = scenario === "desaccord";
  const amounts = [0, 0.4, 1.6, 0.9, 0.2, 0];
  const probabilities = [15, 45, 80, 75, 35, 20];
  return {
    updatedAt: reference - (stale ? 7 * HOURS : 5 * MINUTES),
    reference,
    local: { temperature: 7, feels: 4, pastRain: 1.2, dailyRain: 4.1, wind: 19, direction: "S.-O.", maxGust: 42 },
    radar: { updatedAt: reference - (stale ? 95 : 5) * MINUTES, stale },
    rain: {
      updatedAt: reference - (stale ? 95 : 10) * MINUTES,
      stale,
      window: stale ? null : [reference + 30 * MINUTES, reference + 2 * HOURS],
      bins: amounts.map((mm, index) => ({
        start: reference + (index + (stale ? -3 : 0)) * 30 * MINUTES,
        end: reference + (index + (stale ? -2 : 1)) * 30 * MINUTES,
        mm, probability: probabilities[index]
      }))
    },
    vigilance: scenario === "indisponible" ? null : {
      issuedAt: reference - (stale ? 30 : 3) * HOURS,
      stale,
      level: "Jaune",
      hazard: "Orages"
    },
    days: [
      [model(2, 8, 4.1, 19, 42), model(3, 8, 3.8, 17, 39), model(2, 9, 3.5, 20, 45)],
      disagree
        ? [model(0, 5, 0, 12, 25), model(-2, 7, 2, 23, 45), model(2, 11, 4, 30, 58)]
        : [model(0, 7, 0, 12, 29), model(1, 8, 0.5, 13, 30), model(1, 8, 1.4, 15, 31)],
      [model(-1, 6, 0, 12, 30), model(-2, 7, 0, 15, 34), model(0, 8, 0.6, 13, 33)],
      [model(1, 8, 2.5, 15, 41), model(null, null, null, null, null), model(null, null, null, null, null)]
    ],
    risks: [
      { label: "Froid, gel et verglas", state: "À surveiller", detail: "Température minimale simulée de 2 °C. Vérifier les surfaces humides.", signal: true },
      { label: "Grand froid", state: "Sous le seuil local", detail: "Repère de démonstration à partir de −8 °C." },
      { label: "Chaleur", state: "Sous le seuil local", detail: "Repère de démonstration à partir de 28 °C." },
      { label: "Vent fort", state: "Sous le seuil local", detail: "Rafale maximale simulée de 42 km/h. Repère à 55 km/h." },
      { label: "Orages", state: "À surveiller", detail: "Signal orageux fictif dans le scénario.", signal: true },
      { label: "Pluie intense", state: "Sous le seuil local", detail: "Repère de démonstration à 5 mm en 30 min." }
    ]
  };
}
