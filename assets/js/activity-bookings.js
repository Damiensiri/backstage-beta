window.mountActivityBookings = function(api) {
  const panel = document.getElementById("activityBookingPanel");
  const form = document.getElementById("activityBookingForm");
  const fieldset = form.querySelector("fieldset");
  const days = document.getElementById("activityBookingDays");
  const dates = document.getElementById("activityBlockedDates");
  const status = document.getElementById("activityBookingStatus");
  const reload = document.getElementById("activityBookingReload");
  const reservations = document.getElementById("activityBookingReservations");
  const dateFormatter = new Intl.DateTimeFormat("fr-FR", {dateStyle: "long", timeZone: "UTC"});
  const blockedDateValue = document.getElementById("activityBlockedDateValue");
  const shortDate = new Intl.DateTimeFormat("fr-FR", {dateStyle: "short", timeZone: "UTC"});
  const weekdayNames = ["Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi","Dimanche"];
  let space, record;
  let revision = 0;
  let dirty = false;
  let saving = false;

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

  function createPeriod(section, day, value = {}) {
    const period = node("div", "", "activity-booking-period");
    period.dataset.day = day;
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
      daySummary(section);
      dirty = true;
    });
    remove.setAttribute("aria-label", `Retirer la plage du ${weekdayNames[day - 1]}`);
    period.append(remove);
    section.querySelector(".activity-booking-periods").append(period);
    daySummary(section);
    return period;
  }

  function renderDates() {
    dates.replaceChildren(...record.blockedDates.map(date => {
      const label = dateFormatter.format(new Date(date + "T12:00:00Z"));
      const item = node("li", label);
      const remove = button("Retirer", () => {
        record.blockedDates = record.blockedDates.filter(value => value !== date);
        dirty = true;
        renderDates();
      });
      remove.setAttribute("aria-label", `Retirer le blocage du ${label}`);
      item.append(remove);
      return item;
    }));
  }

  function render(data) {
    const expanded = [...days.querySelectorAll("details[open]")].map(item => item.dataset.day);
    record = data.settings;
    form.elements.duration.value = record.duration;
    form.elements.capacity.value = record.capacity;
    form.elements.blockedDate.value = "";
    updateBlockedDate();
    days.replaceChildren(...weekdayNames.map((name, index) => {
      const day = index + 1;
      const section = node("details", "", "activity-booking-day");
      section.dataset.day = day;
      section.open = expanded.includes(String(day));
      const summary = node("summary", name);
      summary.append(node("small"));
      section.append(summary, node("div", "", "activity-booking-periods"));
      section.append(button("Ajouter une plage", () => {
        createPeriod(section, day).querySelector("input").focus();
        dirty = true;
      }));
      for (const value of record.periods.filter(row => row.day === day)) createPeriod(section, day, value);
      daySummary(section);
      return section;
    }));
    renderDates();
    reservations.replaceChildren(...data.reservations.map(row => {
      const date = dateFormatter.format(new Date(row.date + "T12:00:00Z"));
      return node("li", `${date} · ${row.start}–${row.finish} · ${row.horse}`);
    }));
    if (!data.reservations.length) reservations.append(node("li", "Aucune réservation à venir"));
  }

  function endpoint() {
    return "/api/admin/activity-bookings?activity=longe&space=" + encodeURIComponent(space);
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

  function updateBlockedDate() {
    const value = form.elements.blockedDate.value;
    blockedDateValue.textContent = value ? shortDate.format(new Date(value + "T12:00:00Z")) : "Choisir";
  }
  form.elements.blockedDate.addEventListener("input", updateBlockedDate);
  form.elements.blockedDate.addEventListener("change", updateBlockedDate);

  document.getElementById("activityAddBlockedDate").onclick = () => {
    const input = form.elements.blockedDate;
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
    input.value = "";
    updateBlockedDate();
    notify("");
  };

  form.addEventListener("input", event => {
    if (event.target !== form.elements.blockedDate) dirty = true;
  });
  form.onsubmit = async event => {
    event.preventDefault();
    if (saving || !record) return;
    const invalid = form.querySelector('input:not([name="blockedDate"]):invalid');
    if (invalid) {
      const day = invalid.closest(".activity-booking-day");
      if (day) day.open = true;
      invalid.focus();
      notify(invalid.validationMessage, "error");
      return;
    }
    const periods = [...days.querySelectorAll(".activity-booking-period")].map(row => ({
      day: Number(row.dataset.day),
      start: row.querySelector('[data-field="start"]').value,
      finish: row.querySelector('[data-field="finish"]').value
    }));
    const settings = {revision: record.revision, duration: Number(form.elements.duration.value),
      capacity: Number(form.elements.capacity.value), periods, blockedDates: record.blockedDates};
    saving = true;
    fieldset.disabled = true;
    notify("Enregistrement…");
    try {
      render(await api(endpoint(), {method: "PUT", body: JSON.stringify(settings)}));
      dirty = false;
      notify("Planning de longe enregistré.", "success");
    } catch (error) {
      notify(error.message, "error");
    } finally {
      saving = false;
      fieldset.disabled = false;
    }
  };

  return {
    select(slug) {
      revision++;
      space = ["carriere", "manege"].includes(slug) ? slug : null;
      record = null;
      dirty = false;
      panel.open = false;
      panel.hidden = !space;
      delete panel.dataset.loaded;
      fieldset.disabled = true;
      reload.hidden = true;
      days.replaceChildren();
      dates.replaceChildren();
      reservations.replaceChildren();
      notify("");
    },
    canClose() {
      if (saving) return false;
      return !dirty || confirm("Fermer sans enregistrer le planning de longe ?");
    },
    close() {
      revision++;
      space = null;
      panel.open = false;
    }
  };
};
