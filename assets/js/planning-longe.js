window.mountPlanningLonge = function({api, context, onSaved, onCancelled, showError}) {
  const byId = id => document.getElementById(id);
  const dialog = byId("planningLongeDialog");
  const hint = byId("planningLongeHint");
  const space = byId("planningLongeSpace");
  const slot = byId("planningLongeSlot");
  const save = byId("savePlanningLonge");
  const close = byId("closePlanningLonge");
  const status = byId("planningLongeStatus");
  const endpoint = "/api/admin/activity-bookings/reservations";
  const dateFormat = new Intl.DateTimeFormat("fr-FR", {dateStyle:"full", timeZone:"UTC"});
  let draft;
  let slots = [];
  let version = 0;
  let saving = false;

  function updateSave() {
    save.disabled = saving || !slot.value;
  }

  async function loadSlots(message = "") {
    const current = ++version;
    slots = [];
    slot.replaceChildren(new Option("Choisir un créneau", ""));
    slot.disabled = true;
    updateSave();
    status.textContent = message || "Chargement des créneaux…";
    try {
      const query = new URLSearchParams({space:space.value, date:draft.date, horseId:draft.horseId});
      const data = await api(endpoint + "?" + query);
      if (current !== version || !dialog.open) return;
      slots = data.slots;
      slots.forEach(({start,finish}, index) => slot.append(new Option(`${start}–${finish}`, String(index))));
      slot.disabled = !slots.length;
      status.textContent = message || (data.alreadyBooked ? "Ce cheval a déjà une réservation pour ce jour." :
        slots.length ? "" : "Aucun créneau de longe disponible pour cet espace ce jour-là.");
    } catch (error) {
      if (current === version && dialog.open) status.textContent = error.message;
    }
  }

  byId("openPlanningLonge").onclick = () => {
    draft = context();
    if (!draft) {
      hint.textContent = "Choisissez un cheval et un seul jour.";
      return;
    }
    hint.textContent = "";
    byId("planningLongeContext").textContent = draft.horseName + " · " +
      dateFormat.format(new Date(draft.date + "T12:00:00Z"));
    dialog.showModal();
    loadSlots();
  };
  space.onchange = () => loadSlots();
  slot.onchange = updateSave;
  close.onclick = () => dialog.close();
  dialog.addEventListener("cancel", event => {if (saving) event.preventDefault();});
  dialog.addEventListener("close", () => {version++;});
  byId("planningLongeForm").onsubmit = async event => {
    event.preventDefault();
    if (saving || !slot.value) return;
    const selected = slots[Number(slot.value)];
    if (!selected) return;
    saving = true;
    space.disabled = slot.disabled = close.disabled = true;
    updateSave();
    status.textContent = "Réservation…";
    try {
      await api(endpoint, {method:"POST", body:JSON.stringify({
        date:draft.date, horseId:draft.horseId, space:space.value, start:selected.start, finish:selected.finish
      })});
      dialog.close();
      onSaved();
    } catch (error) {
      await loadSlots(error.message);
    } finally {
      saving = false;
      space.disabled = close.disabled = false;
      updateSave();
    }
  };

  return {
    async cancel(id) {
      const reason = window.prompt("Motif de l’annulation à envoyer par e-mail")?.trim();
      if (!reason) return;
      try {
        const result = await api(endpoint + "/" + encodeURIComponent(id), {method:"DELETE",body:JSON.stringify({reason})});
        await onCancelled();
        if (result.email !== "sent") showError(result.email === "no_recipient"
          ? "Réservation annulée. Aucun destinataire e-mail." : "Réservation annulée. Envoi de l’e-mail non confirmé.");
      } catch (error) {
        showError(error.message);
      }
    }
  };
};
