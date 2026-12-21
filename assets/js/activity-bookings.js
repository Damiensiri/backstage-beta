window.mountActivityBookings = function(api) {
  const panel = document.getElementById("activityBookingPanel");
  const activitySelect = document.getElementById("activityBookingKind");
  const activities = {longe: "longe", liberte: "liberté"};
  const form = document.getElementById("activityBookingForm");
  const fieldset = form.querySelector("fieldset");
  const days = document.getElementById("activityBookingDays");
  const dates = document.getElementById("activityBlockedDates");
  const dated = document.getElementById("activityDatedPeriods");
  const blocks = document.getElementById("activityBlockedPeriods");
  const specificDate = form.elements.specificDate;
  const blockedDate = form.elements.blockedDate;
  const specificDateValue = document.getElementById("activityDatedValue");
  const status = document.getElementById("activityBookingStatus");
  const reload = document.getElementById("activityBookingReload");
  const reservations = document.getElementById("activityBookingReservations");
  const dateFormatter = new Intl.DateTimeFormat("fr-FR", {dateStyle: "long", timeZone: "UTC"});
  const blockedDateValue = document.getElementById("activityBlockedDateValue");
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
  let previewSlots = [];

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
      renderDaySlots();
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

  function renderDates() {
    dates.replaceChildren(...record.blockedDates.map(date => {
      const label = dateFormatter.format(new Date(date + "T12:00:00Z"));
      const item = node("li", label);
      const remove = button("Retirer", () => {
        record.blockedDates = record.blockedDates.filter(value => value !== date);
        dirty = true;
        renderDates();
        renderDaySlots();
      });
      remove.setAttribute("aria-label", `Retirer le blocage du ${label}`);
      item.append(remove);
      return item;
    }));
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
    updateDateValue(blockedDate, blockedDateValue);
    updateDateValue(specificDate, specificDateValue);
    days.replaceChildren(...weekdayNames.map((name, index) => {
      const day = index + 1;
      return periodGroup(name, record.periods.filter(row => row.day === day), expanded.includes(String(day)), "day", day);
    }));
    renderDatedGroups(dated, record.datedPeriods || []);
    renderDatedGroups(blocks, record.blockedPeriods || []);
    renderDates();
    reservations.replaceChildren(...data.reservations.map(row => {
      const date = dateFormatter.format(new Date(row.date + "T12:00:00Z"));
      const item = node("li", `${date} · ${row.start}–${row.finish} · ${row.horse}`);
      if (row.blocked) item.append(node("strong", " · Créneau bloqué", "activity-booking-warning"));
      return item;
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

  function renderDaySlots() {
    daySlots.replaceChildren();
    if (!record || !blockedDate.value) return;
    const date = blockedDate.value;
    const wholeDay = record.blockedDates.includes(date);
    const periods = readPeriods(blocks, "date", String).filter(row => row.date === date && row.start && row.finish);
    for (const slot of previewSlots) {
      const row = node("div", "", "activity-day-slot");
      const time = `${slot.start}–${slot.finish}`;
      const exact = periods.some(block => block.start === slot.start && block.finish === slot.finish);
      const isBlocked = wholeDay || periods.some(block => block.start < slot.finish && block.finish > slot.start);
      row.classList.toggle("is-blocked", isBlocked);
      row.append(node("strong", time));
      if (wholeDay || (isBlocked && !exact)) {
        row.append(node("span", "Bloqué", "activity-booking-warning"));
      } else {
        const action = button(exact ? "Débloquer" : "Bloquer", () => {
          let group = blocks.querySelector(`[data-date="${date}"]`);
          if (exact) {
            for (const item of group.querySelectorAll(".activity-booking-period")) {
              const start = item.querySelector('[data-field="start"]').value;
              const finish = item.querySelector('[data-field="finish"]').value;
              if (start === slot.start && finish === slot.finish) item.remove();
            }
            if (!group.querySelector(".activity-booking-period")) group.remove();
            else daySummary(group);
          } else if (group) {
            createPeriod(group, dateFormatter.format(new Date(date + "T12:00:00Z")), slot);
          } else {
            group = datedGroup(date, [slot], false);
            const next = [...blocks.children].find(item => item.dataset.date > date);
            blocks.insertBefore(group, next || null);
          }
          dirty = true;
          notify("Enregistrez le planning pour appliquer la modification.");
          renderDaySlots();
          rowActionFocus(slot);
        });
        action.setAttribute("aria-label", `${exact ? "Débloquer" : "Bloquer"} ${time}`);
        row.append(action);
      }
      daySlots.append(row);
    }
  }

  function rowActionFocus(slot) {
    const time = `${slot.start}–${slot.finish}`;
    const row = [...daySlots.children].find(item => item.firstChild.textContent === time);
    row?.querySelector("button")?.focus({preventScroll: true});
  }

  async function loadDay() {
    const current = ++previewVersion;
    previewSlots = [];
    daySlots.replaceChildren();
    if (!record || !blockedDate.value) {
      dayStatus.textContent = "";
      return;
    }
    dayStatus.textContent = "Chargement de la journée…";
    try {
      const data = await api(endpoint() + "&date=" + encodeURIComponent(blockedDate.value));
      if (current !== previewVersion) return;
      previewSlots = data.slots;
      dayStatus.textContent = previewSlots.length ? "" : "Aucun créneau enregistré pour ce jour.";
      renderDaySlots();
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
  for (const [input, display] of [[blockedDate, blockedDateValue], [specificDate, specificDateValue]]) {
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
    if (input !== blockedDate) input.value = "";
    updateDateValue(input, display);
    notify("");
  }

  document.getElementById("activityAddDatedPeriod").onclick = () => {
    addDatedGroup(dated, specificDate, specificDateValue, "Choisissez une date pour la plage.");
  };
  document.getElementById("activityAddBlockedPeriod").onclick = () => {
    addDatedGroup(blocks, blockedDate, blockedDateValue, "Choisissez une date à bloquer.");
  };

  document.getElementById("activityAddBlockedDate").onclick = () => {
    const input = blockedDate;
    if (!input.value) {
      input.focus();
      notify("Choisissez une date à bloquer.", "error");
      return;
    }
    if (!record.blockedDates.includes(input.value)) {
      record.blockedDates.push(input.value);
      record.blockedDates.sort();
      dirty = true;
      renderDates();
    }
    renderDaySlots();
    notify("Enregistrez le planning pour appliquer la modification.");
  };

  blockedDate.addEventListener("change", loadDay);
  blocks.addEventListener("change", renderDaySlots);
  form.addEventListener("input", event => {
    if (event.target !== blockedDate && event.target !== specificDate) dirty = true;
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
      datedPeriods: readPeriods(dated, "date", String), blockedDates: record.blockedDates,
      blockedPeriods: readPeriods(blocks, "date", String)};
    saving = true;
    activitySelect.disabled = true;
    fieldset.disabled = true;
    notify("Enregistrement…");
    try {
      const data = await api(endpoint(), {method: "PUT", body: JSON.stringify(settings)});
      render(data);
      dirty = false;
      const affected = data.reservations.filter(row => row.blocked).length;
      if (affected) reservations.closest("details").open = true;
      const warning = affected ? ` ${affected} réservation${affected > 1 ? "s" : ""} à vérifier.` : "";
      notify(`Planning de ${activities[activity]} enregistré.${warning}`, "success");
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
    previewSlots = [];
    daySlots.replaceChildren();
    dayStatus.textContent = "";
    const parts = Object.fromEntries(parisDate.formatToParts(new Date()).map(({type,value}) => [type,value]));
    blockedDate.value = `${parts.year}-${parts.month}-${parts.day}`;
    updateDateValue(blockedDate, blockedDateValue);
    record = null;
    dirty = false;
    fieldset.disabled = true;
    reload.hidden = true;
    days.replaceChildren();
    dated.replaceChildren();
    blocks.replaceChildren();
    dates.replaceChildren();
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
    select(slug) {
      space = ["carriere", "manege"].includes(slug) ? slug : null;
      activity = "longe";
      activitySelect.value = activity;
      panel.open = false;
      panel.hidden = !space;
      delete panel.dataset.loaded;
      resetEditor();
    },
    canClose,
    close() {
      revision++;
      previewVersion++;
      space = null;
      panel.open = false;
    }
  };
};
