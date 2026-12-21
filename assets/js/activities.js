window.mountActivitiesPage = function(api, editor, connected) {
  const spaces = {manege: "Manège", carriere: "Carrière"};
  const activities = {longe: "Longe", liberte: "Liberté"};
  const formatDate = new Intl.DateTimeFormat("fr-FR", {dateStyle: "long", timeZone: "UTC"});
  const panel = document.getElementById("activityBookingPanel");
  const activitySelect = document.getElementById("activityBookingKind");
  const refresh = document.getElementById("refreshActivities");
  const status = document.getElementById("upcomingActivitiesStatus");
  const list = document.getElementById("upcomingActivities");

  function element(tag, label) {
    const node = document.createElement(tag);
    if (label) node.textContent = label;
    return node;
  }

  const selectors = element("div");
  selectors.className = "activity-booking-fields activity-page-selectors";
  const spaceLabel = element("label", "Espace");
  const spaceSelect = element("select");
  for (const [value, label] of Object.entries(spaces)) spaceSelect.add(new Option(label, value));
  spaceLabel.append(spaceSelect);
  const activityLabel = activitySelect.closest("label");
  activityLabel.before(selectors);
  selectors.append(spaceLabel, activityLabel);
  panel.querySelector(":scope > summary .panel-title").textContent = "Modifier les horaires";
  document.getElementById("activityBookingSpaceReservations").hidden = true;
  document.getElementById("activityScheduleEditor").append(panel);

  let selectedSpace = spaceSelect.value;
  editor.select(selectedSpace, {open: true});
  spaceSelect.addEventListener("change", () => {
    if (!editor.canClose()) {
      spaceSelect.value = selectedSpace;
      return;
    }
    selectedSpace = spaceSelect.value;
    editor.select(selectedSpace, {open: true, activity: activitySelect.value});
  });

  function renderReservations(reservations) {
    reservations.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.id - b.id);
    const groups = new Map();
    for (const row of reservations) {
      if (!groups.has(row.date)) groups.set(row.date, []);
      groups.get(row.date).push(row);
    }
    list.replaceChildren(...Array.from(groups, ([date, rows]) => {
      const group = element("section");
      const heading = element("h3", formatDate.format(new Date(date + "T12:00:00Z")));
      const entries = element("ul");
      for (const row of rows) {
        const item = element("li");
        const identity = element("div");
        identity.append(element("strong", row.horse), element("small", `${activities[row.activity]} · ${spaces[row.space]}`));
        item.append(identity, element("span", `${row.start}–${row.finish}`));
        entries.append(item);
      }
      group.append(heading, entries);
      return group;
    }));
  }

  async function loadReservations() {
    refresh.disabled = true;
    list.setAttribute("aria-busy", "true");
    status.textContent = "Chargement…";
    status.classList.remove("error");

    const requests = [];
    for (const space of Object.keys(spaces)) {
      for (const activity of Object.keys(activities)) {
        const params = new URLSearchParams({activity, space});
        requests.push(api("/api/admin/activity-bookings?" + params, {cache: "no-store"}));
      }
    }
    const results = await Promise.allSettled(requests);
    const reservations = results.flatMap(result => result.status === "fulfilled" ? result.value.reservations : []);
    const failed = results.filter(result => result.status === "rejected");
    renderReservations(reservations);
    if (failed.length) {
      status.textContent = failed.length === results.length
        ? `Impossible de charger les réservations. ${failed[0].reason.message}`
        : "Certaines réservations n’ont pas pu être chargées. Actualisez pour réessayer.";
      status.classList.add("error");
      document.getElementById("activitiesSettings").hidden = false;
    } else {
      status.textContent = reservations.length ? "" : "Aucune réservation à venir.";
      document.getElementById("activitiesSettings").hidden = true;
    }

    list.removeAttribute("aria-busy");
    refresh.disabled = false;
  }

  if (connected) {
    refresh.addEventListener("click", loadReservations);
    loadReservations();
  } else {
    refresh.disabled = true;
    status.textContent = "Connectez Backstage pour consulter les réservations.";
    document.getElementById("activitiesSettings").hidden = false;
  }
};
