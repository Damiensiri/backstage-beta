window.mountActivityBookings = function(api) {
  const panel = document.getElementById("activityBookingPanel");
  const activitySelect = document.getElementById("activityBookingKind");
  const activities = {longe: "longe", liberte: "liberté"};
  const form = document.getElementById("activityBookingForm");
  const fieldset = form.querySelector("fieldset");
  const days = document.getElementById("activityBookingDays");
  const copyPanel = document.getElementById("activityCopyDays");
  const copySource = document.getElementById("activityCopySource");
  const copyTargets = document.getElementById("activityCopyTargets");
  const copyStatus = document.getElementById("activityCopyStatus");
  const dated = document.getElementById("activityDatedPeriods");
  const specificDate = form.elements.specificDate;
  const previewDate = form.elements.previewDate;
  const specificDateValue = document.getElementById("activityDatedValue");
  const status = document.getElementById("activityBookingStatus");
  const reload = document.getElementById("activityBookingReload");
  const reservations = document.getElementById("activityBookingReservations");
  const dateFormatter = new Intl.DateTimeFormat("fr-FR", {dateStyle: "long", timeZone: "UTC"});
  const previewDateValue = document.getElementById("activityPreviewDateValue");
  const daySlots = document.getElementById("activityDaySlots");
  const dayStatus = document.getElementById("activityDayStatus");
  const parisDate = new Intl.DateTimeFormat("en-CA", {year:"numeric", month:"2-digit", day:"2-digit", timeZone:"Europe/Paris"});
  const shortDate = new Intl.DateTimeFormat("fr-FR", {dateStyle: "short", timeZone: "UTC"});
  const weekdayNames = ["Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi","Dimanche"];
  let space, record;
  let activity = "longe";
  let revision = 0;
  let dirty = false;
  let saving = false;
  let previewVersion = 0;

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function button(text, action) {
    const item = node("button", text, "secondary");
    item.type = "button";
    item.onclick = action;
    return item;
  }

  function notify(message, type = "") {
    status.textContent = message;
    status.className = ("status " + type).trim();
  }

  function daySummary(section) {
    const count = section.querySelectorAll(".activity-booking-period").length;
    section.querySelector("small").textContent = count ? `${count} plage${count > 1 ? "s" : ""}` : "Sans réservation";
  }

  function createPeriod(section, title, value = {}) {
    const period = node("div", "", "activity-booking-period");
    for (const [field, text] of [["start", "Début"], ["finish", "Fin"]]) {
      const label = node("label", text);
      const time = node("input");
      time.type = "time";
      time.required = true;
      time.value = value[field] || "";
      time.dataset.field = field;
      const control = node("span", "", "work-reservation-time");
      const display = node("span", time.value || "—", "work-reservation-time-value");
      display.setAttribute("aria-hidden", "true");
      const updateTime = () => {display.textContent = time.value || "—";};
      time.addEventListener("input", updateTime);
      time.addEventListener("change", updateTime);
      control.append(display, time);
      label.append(control);
      period.append(label);
    }
    const remove = button("×", () => {
      period.remove();
      if (section.dataset.date && !section.querySelector(".activity-booking-period")) section.remove();
      else daySummary(section);
      dirty = true;
    });
    remove.setAttribute("aria-label", `Retirer la plage · ${title}`);
    period.append(remove);
    section.querySelector(".activity-booking-periods").append(period);
    daySummary(section);
    return period;
  }

  function periodGroup(title, periods, open, key, value) {
    const section = node("details", "", "activity-booking-day");
    section.dataset[key] = value;
    section.open = open;
    const summary = node("summary", title);
    summary.append(node("small"));
    section.append(summary, node("div", "", "activity-booking-periods"));
    section.append(button("Ajouter une plage", () => {
      createPeriod(section, title).querySelector("input").focus();
      dirty = true;
    }));
    for (const period of periods) createPeriod(section, title, period);
    daySummary(section);
    return section;
  }

  function datedGroup(date, periods, open) {
    const title = dateFormatter.format(new Date(date + "T12:00:00Z"));
    return periodGroup(title, periods, open, "date", date);
  }

  function renderDatedGroups(container, entries) {
    const openDates = new Set([...container.querySelectorAll("details[open]")].map(item => item.dataset.date));
    const groups = new Map();
    for (const period of entries) {
      if (!groups.has(period.date)) groups.set(period.date, []);
      groups.get(period.date).push(period);
    }
    container.replaceChildren(...[...groups].map(([date, periods]) => datedGroup(date, periods, openDates.has(date))));
  }

  function render(data) {
    const expanded = [...days.querySelectorAll("details[open]")].map(item => item.dataset.day);
    record = data.settings;
    form.elements.duration.value = record.duration;
    form.elements.capacity.value = record.capacity;
    specificDate.value = "";
    updateDateValue(previewDate, previewDateValue);
    updateDateValue(specificDate, specificDateValue);
    days.replaceChildren(...weekdayNames.map((name, index) => {
      const day = index + 1;
      return periodGroup(name, record.periods.filter(row => row.day === day), expanded.includes(String(day)), "day", day);
    }));
    renderDatedGroups(dated, record.datedPeriods || []);
    reservations.replaceChildren(...data.reservations.map(row => {
      const date = dateFormatter.format(new Date(row.date + "T12:00:00Z"));
      return node("li", `${date} · ${row.start}–${row.finish} · ${row.horse}`);
    }));
    if (!data.reservations.length) reservations.append(node("li", "Aucune réservation à venir"));
    loadDay();
  }

  function readPeriods(container, key, convert) {
    return [...container.querySelectorAll(".activity-booking-period")].map(row => ({
      [key]: convert(row.closest(".activity-booking-day").dataset[key]),
      start: row.querySelector('[data-field="start"]').value,
      finish: row.querySelector('[data-field="finish"]').value
    }));
  }

  function updateCopyTargets() {
    for (const input of copyTargets.querySelectorAll("input")) {
      input.disabled = input.value === copySource.value;
      if (input.disabled) input.checked = false;
    }
  }

  copySource.replaceChildren(...weekdayNames.map((name, index) => new Option(name, String(index + 1))));
  copyTargets.replaceChildren(...weekdayNames.map((name, index) => {
    const label = node("label");
    const input = node("input");
    input.type = "checkbox";
    input.value = String(index + 1);
    label.append(input, document.createTextNode(name));
    return label;
  }));
  function showCopyStatus(message, type = "") {
    copyStatus.textContent = message;
    copyStatus.className = ("status " + type).trim();
  }
  copySource.onchange = () => {
    updateCopyTargets();
    showCopyStatus("");
  };
  document.getElementById("activityCopyApply").onclick = () => {
    if (!record || saving) return;
    const source = Number(copySource.value);
    const periods = readPeriods(days, "day", Number).filter(row => row.day === source);
    if (!periods.length || periods.some(row => !row.start || !row.finish || row.start >= row.finish)) {
      showCopyStatus("Ajoutez d’abord une ou plusieurs plages valides au jour à copier.", "error");
      return;
    }
    const targets = [...copyTargets.querySelectorAll("input:checked:not(:disabled)")].map(input => Number(input.value));
    if (!targets.length) {
      showCopyStatus("Cochez au moins un jour destinataire.", "error");
      return;
    }
    for (const day of targets) {
      const current = days.querySelector(`[data-day="${day}"]`);
      current.replaceWith(periodGroup(weekdayNames[day - 1], periods, current.open, "day", day));
    }
    dirty = true;
    showCopyStatus(`Plages copiées sur ${targets.length} jour${targets.length === 1 ? "" : "s"}. Enregistrez le planning pour les appliquer.`, "success");
  };

  function renderDaySlots(slots) {
    daySlots.replaceChildren(...slots.map(slot => {
      const row = node("div", "", "activity-day-slot");
      const label = slot.blocked ? "Créneau bloqué" : slot.otherActivity ? "Réservé pour l’autre activité" :
        slot.bookings ? `${slot.bookings} réservation${slot.bookings > 1 ? "s" : ""}` : "Aucune réservation";
      row.append(node("strong", `${slot.start}–${slot.finish}`), node("span", label));
      return row;
    }));
  }

  async function loadDay() {
    const current = ++previewVersion;
    daySlots.replaceChildren();
    if (!record || !previewDate.value) {
      dayStatus.textContent = "";
      return;
    }
    dayStatus.textContent = "Chargement de la journée…";
    try {
      const data = await api(endpoint() + "&date=" + encodeURIComponent(previewDate.value));
      if (current !== previewVersion) return;
      dayStatus.textContent = data.slots.length ? "" : "Aucun créneau enregistré pour ce jour.";
      renderDaySlots(data.slots);
    } catch (error) {
      if (current === previewVersion) dayStatus.textContent = error.message;
    }
  }

  function endpoint() {
    return "/api/admin/activity-bookings?" + new URLSearchParams({activity, space});
  }

  async function load() {
    const current = revision;
    reload.hidden = true;
    notify("Chargement…");
    try {
      const data = await api(endpoint());
      if (current !== revision) return;
      render(data);
      fieldset.disabled = false;
      notify("");
    } catch (error) {
      if (current !== revision) return;
      notify(error.message, "error");
      reload.hidden = false;
    }
  }

  reload.onclick = load;

  panel.addEventListener("toggle", () => {
    if (panel.open && !record && space && panel.dataset.loaded !== space) {
      panel.dataset.loaded = space;
      load();
    }
  });

  function updateDateValue(input, display) {
    display.textContent = input.value ? shortDate.format(new Date(input.value + "T12:00:00Z")) : "Choisir";
  }
  for (const [input, display] of [[previewDate, previewDateValue], [specificDate, specificDateValue]]) {
    for (const event of ["input", "change"]) input.addEventListener(event, () => updateDateValue(input, display));
  }

  function addDatedGroup(container, input, display, missingDateMessage) {
    const date = input.value;
    if (!date) {
      input.focus();
      notify(missingDateMessage, "error");
      return;
    }
    let section = [...container.children].find(item => item.dataset.date === date);
    if (!section) {
      section = datedGroup(date, [{}], true);
      const next = [...container.children].find(item => item.dataset.date > date);
      container.insertBefore(section, next || null);
      section.querySelector("input").focus();
      dirty = true;
    } else {
      section.open = true;
      section.querySelector(":scope > button").focus();
    }
    input.value = "";
    updateDateValue(input, display);
    notify("");
  }

  document.getElementById("activityAddDatedPeriod").onclick = () => {
    addDatedGroup(dated, specificDate, specificDateValue, "Choisissez une date pour la plage.");
  };
  previewDate.addEventListener("change", loadDay);
  form.addEventListener("input", event => {
    if (event.target !== previewDate && event.target !== specificDate && !copyPanel.contains(event.target)) dirty = true;
  });
  form.onsubmit = async event => {
    event.preventDefault();
    if (saving || !record) return;
    const invalid = form.querySelector("input[required]:invalid");
    if (invalid) {
      const day = invalid.closest(".activity-booking-day");
      if (day) day.open = true;
      invalid.focus();
      notify(invalid.validationMessage, "error");
      return;
    }
    const settings = {revision: record.revision, duration: Number(form.elements.duration.value),
      capacity: Number(form.elements.capacity.value), periods: readPeriods(days, "day", Number),
      datedPeriods: readPeriods(dated, "date", String)};
    saving = true;
    activitySelect.disabled = true;
    fieldset.disabled = true;
    notify("Enregistrement…");
    try {
      const data = await api(endpoint(), {method: "PUT", body: JSON.stringify(settings)});
      render(data);
      dirty = false;
      showCopyStatus("");
      notify(`Planning de ${activities[activity]} enregistré.`, "success");
    } catch (error) {
      notify(error.message, "error");
    } finally {
      saving = false;
      activitySelect.disabled = false;
      fieldset.disabled = false;
    }
  };

  function canClose() {
    if (saving) return false;
    return !dirty || confirm(`Quitter le planning de ${activities[activity]} sans enregistrer ?`);
  }

  function resetEditor() {
    revision++;
    previewVersion++;
    daySlots.replaceChildren();
    dayStatus.textContent = "";
    const parts = Object.fromEntries(parisDate.formatToParts(new Date()).map(({type,value}) => [type,value]));
    previewDate.value = `${parts.year}-${parts.month}-${parts.day}`;
    updateDateValue(previewDate, previewDateValue);
    record = null;
    dirty = false;
    fieldset.disabled = true;
    reload.hidden = true;
    days.replaceChildren();
    copyPanel.open = false;
    copySource.selectedIndex = 0;
    for (const input of copyTargets.querySelectorAll("input")) input.checked = false;
    updateCopyTargets();
    showCopyStatus("");
    dated.replaceChildren();
    reservations.replaceChildren();
    notify("");
  }

  activitySelect.onchange = () => {
    if (!space || !canClose()) {
      activitySelect.value = activity;
      return;
    }
    activity = activitySelect.value;
    resetEditor();
    load();
  };

  return {
    select(slug, {open = false, activity: selectedActivity = "longe"} = {}) {
      space = ["carriere", "manege"].includes(slug) ? slug : null;
      activity = selectedActivity;
      activitySelect.value = activity;
      panel.open = open && Boolean(space);
      panel.hidden = !space;
      delete panel.dataset.loaded;
      resetEditor();
      if (panel.open) {
        panel.dataset.loaded = space;
        load();
      }
    },
    canClose,
    refreshPreview() {if (panel.open && record) loadDay();},
    close() {
      revision++;
      previewVersion++;
      space = null;
      panel.open = false;
    }
  };
};
