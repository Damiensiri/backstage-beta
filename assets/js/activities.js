window.mountActivitiesPage = function(api, editor, connected) {
  const spaces = {manege: "Manège", carriere: "Carrière"};
  const activities = {longe: "Longe", liberte: "Liberté"};
  const root = "/api/admin/activity-bookings";
  const dateFormat = new Intl.DateTimeFormat("fr-FR", {dateStyle:"full", timeZone:"UTC"});
  const shortDate = new Intl.DateTimeFormat("fr-FR", {dateStyle:"short", timeZone:"UTC"});
  const parisDate = new Intl.DateTimeFormat("fr-CA", {year:"numeric",month:"2-digit",day:"2-digit",timeZone:"Europe/Paris"});
  const byId = id => document.getElementById(id);
  const panel = byId("activityBookingPanel");
  const activitySelect = byId("activityBookingKind");
  const refresh = byId("refreshActivities");
  const view = byId("activityReservationsView");
  const spaceFilter = byId("activityReservationsSpace");
  const activityFilter = byId("activityReservationsKind");
  const more = byId("moreActivities");
  const status = byId("upcomingActivitiesStatus");
  const list = byId("upcomingActivities");
  const form = byId("manageActivityForm");
  const {space, activity, bookingDate, horseId, slot, blockScope, blockStart, blockFinish} = form.elements;
  const create = byId("createActivityBooking");
  const block = byId("createActivityBlock");
  const save = byId("saveManagedActivity");
  const formStatus = byId("manageActivityStatus");
  const cancelDialog = byId("cancelActivityDialog");
  const cancelForm = byId("cancelActivityForm");
  const cancelStatus = byId("cancelActivityStatus");
  const closeCancellation = byId("closeActivityCancellation");
  const confirmCancellation = cancelForm.querySelector('button[type="submit"]');
  const emailLabels = {sent:"E-mail envoyé",failed:"Envoi de l’e-mail non confirmé",no_recipient:"Aucun destinataire",pending:"E-mail en cours"};
  let cancellation;
  let listVersion = 0;
  let slotVersion = 0;
  let entries = [];
  let nextOffset = null;
  let selectedSlots = [];
  let mode = "reservations";
  let horses;
  let saving = false;

  function element(tag, label) {
    const node = document.createElement(tag);
    if (label) node.textContent = label;
    return node;
  }

  function options(values) {
    return Object.entries(values).map(([value,label]) => new Option(label,value));
  }

  function message(target, text, kind = "") {
    target.textContent = text;
    target.className = kind ? "status " + kind : "status";
  }

  const selectors = element("div");
  selectors.className = "activity-booking-fields activity-page-selectors";
  const spaceLabel = element("label", "Espace");
  const spaceSelect = element("select");
  spaceSelect.replaceChildren(...options(spaces));
  spaceLabel.append(spaceSelect);
  const activityLabel = activitySelect.closest("label");
  activityLabel.before(selectors);
  selectors.append(spaceLabel, activityLabel);
  panel.querySelector(":scope > summary .panel-title").textContent = "Modifier les horaires";
  byId("activityBookingSpaceReservations").hidden = true;
  byId("activityScheduleEditor").append(panel);

  let selectedSpace = spaceSelect.value;
  editor.select(selectedSpace);
  spaceSelect.addEventListener("change", () => {
    if (!editor.canClose()) {
      spaceSelect.value = selectedSpace;
      return;
    }
    selectedSpace = spaceSelect.value;
    editor.select(selectedSpace, {open:true, activity:activitySelect.value});
  });

  space.replaceChildren(...options(spaces));
  activity.replaceChildren(...options(activities));
  spaceFilter.replaceChildren(new Option("Tous", ""), ...options(spaces));
  activityFilter.replaceChildren(new Option("Toutes", ""), ...options(activities));

  function renderEntries() {
    const groups = new Map();
    for (const row of entries) {
      const kind = row.kind === "block" ? "block" : row.activity;
      const key = row.space + ":" + kind;
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(row);
    }
    list.replaceChildren(...[...groups].sort(([a],[b]) => a.localeCompare(b)).map(([key,rows]) => {
      const [groupSpace,kind] = key.split(":");
      const group = element("section");
      const heading = element("h3", `${spaces[groupSpace]} · ${activities[kind] || "Blocages"}`);
      const items = element("ul");
      for (const row of rows) {
        const item = element("li");
        const identity = element("div");
        let label = row.kind === "block" ? "Créneau bloqué" : row.horse;
        if (row.kind === "cancelled") label += " · Annulée";
        const duration = row.kind === "block" && row.start === "00:00" && row.finish === "24:00"
          ? "Journée complète" : `${row.start}–${row.finish}`;
        identity.append(element("strong",label),
          element("small", `${dateFormat.format(new Date(row.date + "T12:00:00Z"))} · ${duration}`));
        if (row.reason) identity.append(element("p",row.reason));
        if (emailLabels[row.email]) identity.append(element("small",emailLabels[row.email]));
        item.append(identity);
        if (row.removable) {
          const action = element("button", row.kind === "block" ? "Débloquer" : "Annuler");
          action.type = "button";
          action.className = "secondary";
          action.onclick = () => row.kind === "block" ? unblock(row,action) : openCancellation(row);
          item.append(action);
        }
        items.append(item);
      }
      group.append(heading,items);
      return group;
    }));
  }

  async function loadEntries(offset = 0, notice = "", noticeKind = "success") {
    const version = ++listVersion;
    refresh.disabled = more.disabled = true;
    list.setAttribute("aria-busy","true");
    message(status,"Chargement…");
    const params = new URLSearchParams({view:view.value,offset});
    if (spaceFilter.value) params.set("space",spaceFilter.value);
    if (activityFilter.value) params.set("activity",activityFilter.value);
    try {
      const data = await api(root + "/management?" + params, {cache:"no-store"});
      if (version !== listVersion) return;
      entries = offset ? entries.concat(data.entries) : data.entries;
      nextOffset = data.nextOffset;
      renderEntries();
      message(status,notice || (entries.length ? "" : "Aucune réservation ni aucun blocage pour ces filtres."),notice ? noticeKind : "");
      byId("activitiesSettings").hidden = true;
    } catch (error) {
      if (version !== listVersion) return;
      if (!offset) {
        entries = [];
        nextOffset = null;
        renderEntries();
      }
      message(status,notice ? `${notice} Actualisez la liste. ${error.message}` : error.message,"error");
      byId("activitiesSettings").hidden = false;
    } finally {
      if (version === listVersion) {
        list.removeAttribute("aria-busy");
        refresh.disabled = more.disabled = false;
        more.hidden = nextOffset === null;
      }
    }
  }

  function refreshSlots() {
    if (!form.hidden && !saving) loadSlots();
    editor.refreshPreview();
  }

  async function unblock(row,button) {
    const fullDay = row.start === "00:00" && row.finish === "24:00";
    if (!confirm(fullDay ? "Débloquer cette journée ?" : "Débloquer ce créneau ?")) return;
    button.disabled = true;
    try {
      await api(root + "/blocks/" + row.id, {method:"DELETE"});
      loadEntries(0,fullDay ? "Journée débloquée." : "Créneau débloqué.");
      refreshSlots();
    } catch (error) {
      message(status,error.message,"error");
      button.disabled = false;
    }
  }

  function openCancellation(row) {
    cancellation = row;
    cancelForm.reset();
    message(cancelStatus,"");
    byId("cancelActivityDetails").textContent = `${row.horse} · ${spaces[row.space]} · ${row.date.split("-").reverse().join("/")} · ${row.start}–${row.finish}`;
    cancelDialog.showModal();
  }

  closeCancellation.onclick = () => cancelDialog.close();
  cancelDialog.addEventListener("cancel",event => {if (confirmCancellation.disabled) event.preventDefault();});
  cancelForm.onsubmit = async event => {
    event.preventDefault();
    if (confirmCancellation.disabled) return;
    const reason = cancelForm.elements.reason.value.trim();
    if (!reason) {
      message(cancelStatus,"Saisissez un motif d’annulation.","error");
      cancelForm.elements.reason.focus();
      return;
    }
    confirmCancellation.disabled = closeCancellation.disabled = true;
    message(cancelStatus,"Annulation et envoi de l’e-mail…");
    try {
      const result = await api(root + "/reservations/" + cancellation.id,{method:"DELETE",body:JSON.stringify({reason})});
      cancelDialog.close();
      const email = emailLabels[result.email] || "Envoi de l’e-mail non confirmé";
      loadEntries(0,`Réservation annulée. ${email}.`,result.email === "sent" ? "success" : "error");
      refreshSlots();
    } catch (error) {
      message(cancelStatus,error.message,"error");
    } finally {
      confirmCancellation.disabled = closeCancellation.disabled = false;
    }
  };

  function updateSave() {
    const isBlock = mode === "blocks";
    const validSelection = isBlock
      ? blockScope.value === "day" || Boolean(blockStart.value && blockFinish.value && blockStart.value < blockFinish.value)
      : slot.value !== "";
    save.disabled = saving || !bookingDate.validity.valid || !validSelection;
  }

  function showBlockTimes() {
    const show = mode === "blocks" && blockScope.value === "time";
    byId("manageBlockTimes").hidden = blockStart.disabled = blockFinish.disabled = !show;
    updateSave();
  }

  async function loadSlots(notice = "") {
    const version = ++slotVersion;
    selectedSlots = [];
    slot.replaceChildren(new Option("Choisir un créneau",""));
    slot.disabled = true;
    updateSave();
    if (mode === "blocks" || !bookingDate.validity.valid || !horseId.value) {
      message(formStatus,notice);
      return;
    }
    message(formStatus,"Chargement des créneaux…");
    const params = new URLSearchParams({activity:activity.value,space:space.value,date:bookingDate.value,horseId:horseId.value});
    try {
      const data = await api(root + "/reservations?" + params, {cache:"no-store"});
      if (version !== slotVersion) return;
      selectedSlots = data.slots;
      selectedSlots.forEach(({start,finish},index) => slot.append(new Option(`${start}–${finish}`,String(index))));
      slot.disabled = !selectedSlots.length;
      message(formStatus,notice || (data.alreadyBooked ? "Ce cheval a déjà une réservation ce jour-là." : selectedSlots.length ? "" : "Aucun créneau disponible."),notice ? "error" : "");
    } catch (error) {
      if (version === slotVersion) message(formStatus,error.message,"error");
    }
  }

  async function loadHorses() {
    if (horses) return horses;
    const rows = [];
    let cursor = 0;
    do {
      const page = await api("/api/admin/horses?status=active&cursor=" + cursor);
      rows.push(...page.horses);
      cursor = page.nextCursor;
    } while (cursor !== null);
    horses = rows.sort((a,b) => a.name.localeCompare(b.name,"fr"));
    return horses;
  }

  function syncFormButtons() {
    create.setAttribute("aria-expanded",String(!form.hidden && mode === "reservations"));
    block.setAttribute("aria-expanded",String(!form.hidden && mode === "blocks"));
  }

  function showDate() {
    byId("manageActivityDateValue").textContent = bookingDate.value
      ? shortDate.format(new Date(bookingDate.value + "T12:00:00Z")) : "Choisir";
  }

  async function openForm(requestedMode) {
    if (saving) return;
    mode = requestedMode;
    form.hidden = false;
    syncFormButtons();
    const isBlock = mode === "blocks";
    const title = isBlock ? "Bloquer un créneau" : "Créer une réservation";
    byId("manageActivityTitle").textContent = title;
    save.textContent = isBlock ? "Bloquer" : "Réserver";
    const today = Object.fromEntries(parisDate.formatToParts(new Date()).map(({type,value}) => [type,value]));
    bookingDate.min = `${today.year}-${today.month}-${today.day}`;
    if (!bookingDate.value || bookingDate.value < bookingDate.min) bookingDate.value = bookingDate.min;
    showDate();
    if (spaceFilter.value) space.value = spaceFilter.value;
    if (activityFilter.value) activity.value = activityFilter.value;
    byId("manageActivityHorse").hidden = horseId.disabled = isBlock;
    byId("manageActivityType").hidden = activity.disabled = isBlock;
    byId("manageActivitySlot").hidden = isBlock;
    byId("manageBlockScope").hidden = blockScope.disabled = !isBlock;
    byId("manageActivityHelp").hidden = !isBlock;
    showBlockTimes();
    space.focus();
    loadSlots();
    if (isBlock || horses) return;
    try {
      const rows = await loadHorses();
      horseId.replaceChildren(new Option("Choisir un cheval",""), ...rows.map(row => new Option(row.name,row.id)));
      if (!form.hidden && mode === "reservations") {
        message(formStatus,rows.length ? "Choisissez un cheval pour afficher ses créneaux." : "Aucun cheval actif.");
      }
    } catch (error) {
      if (!form.hidden && mode === "reservations") message(formStatus,error.message,"error");
    }
  }

  function closeForm() {
    slotVersion++;
    form.hidden = true;
    syncFormButtons();
    (mode === "blocks" ? block : create).focus();
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (save.disabled) return;
    const isBlock = mode === "blocks";
    const payload = {space:space.value,date:bookingDate.value};
    if (isBlock) {
      payload.scope = blockScope.value;
      if (payload.scope === "time") Object.assign(payload,{start:blockStart.value,finish:blockFinish.value});
    } else {
      const {start,finish} = selectedSlots[Number(slot.value)];
      Object.assign(payload,{activity:activity.value,start,finish,horseId:Number(horseId.value)});
    }
    saving = form.querySelector("fieldset").disabled = true;
    updateSave();
    message(formStatus,"Enregistrement…");
    try {
      await api(root + "/" + mode,{method:"POST",body:JSON.stringify(payload)});
      view.value = "upcoming";
      if (spaceFilter.value && spaceFilter.value !== payload.space) spaceFilter.value = "";
      if (!isBlock && activityFilter.value && activityFilter.value !== payload.activity) activityFilter.value = "";
      closeForm();
      const notice = isBlock ? (payload.scope === "day" ? "Journée bloquée." : "Horaire bloqué.") : "Réservation créée.";
      loadEntries(0,notice);
      editor.refreshPreview();
    } catch (error) {
      if (isBlock) message(formStatus,error.message,"error");
      else loadSlots(error.message);
    } finally {
      saving = form.querySelector("fieldset").disabled = false;
      updateSave();
    }
  };

  create.onclick = () => openForm("reservations");
  block.onclick = () => openForm("blocks");
  byId("closeManagedActivity").onclick = closeForm;
  for (const input of [space,activity,bookingDate,horseId]) input.onchange = () => loadSlots();
  bookingDate.addEventListener("input",showDate);
  bookingDate.addEventListener("change",showDate);
  slot.onchange = updateSave;
  blockScope.onchange = showBlockTimes;
  for (const [input,display] of [[blockStart,"manageBlockStartValue"],[blockFinish,"manageBlockFinishValue"]]) {
    const updateTime = () => {
      byId(display).textContent = input.value || "—";
      updateSave();
    };
    input.addEventListener("input",updateTime);
    input.addEventListener("change",updateTime);
  }
  if (connected) {
    refresh.onclick = () => loadEntries();
    more.onclick = () => loadEntries(nextOffset);
    for (const select of [view,spaceFilter,activityFilter]) select.onchange = () => loadEntries();
    loadEntries();
  } else {
    refresh.disabled = create.disabled = block.disabled = true;
    message(status,"Connectez Backstage pour consulter les réservations.");
    byId("activitiesSettings").hidden = false;
  }
};
