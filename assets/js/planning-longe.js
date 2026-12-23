window.mountPlanningLonge = function({api, context, employeesFor, horseName, onSaved, onCancelled, showError}) {
  const byId = id => document.getElementById(id);
  const checkbox = byId("taskLongeBlock");
  const space = byId("taskLongeSpace");
  const slot = byId("taskLongeSlot");
  const hint = byId("planningLongeHint");
  const endpoint = "/api/admin/activity-bookings/reservations";
  const dialog = byId("planningLongeDialog");
  const employee = byId("planningLongeEmployee");
  const save = byId("savePlanningLonge");
  const close = byId("closePlanningLonge");
  const status = byId("planningLongeStatus");
  let version = 0;
  let assignment;
  let saving = false;

  function blocking() {
    return byId("taskType").value === "longe" && checkbox.checked;
  }

  async function loadSlots(selected = "") {
    const current = ++version;
    const enabled = blocking();
    const draft = context();
    byId("taskLongeFields").hidden = !enabled;
    space.disabled = !enabled;
    slot.replaceChildren(new Option("Choisir un créneau",""));
    slot.disabled = true;
    hint.textContent = "";
    if (!enabled) return;
    if (!draft) {
      hint.textContent = "Sélectionnez un seul jour pour bloquer un créneau.";
      return;
    }
    hint.textContent = "Chargement des créneaux…";
    try {
      const query = new URLSearchParams({space:space.value,week:draft.week,dayIndex:draft.dayIndex});
      if (draft.taskId) query.set("taskId",draft.taskId);
      const data = await api("/api/admin/planning/longe-slots?" + query);
      if (current !== version) return;
      for (const {start,finish} of data.slots) slot.append(new Option(`${start}–${finish}`,`${start}|${finish}`));
      if ([...slot.options].some(option=>option.value===selected)) slot.value = selected;
      slot.disabled = !data.slots.length;
      hint.textContent = data.slots.length ? "" : "Aucun créneau disponible ce jour pour cet espace.";
    } catch (error) {
      if (current === version) hint.textContent = error.message;
    }
  }

  space.onchange = () => loadSlots();

  close.onclick = () => dialog.close();
  dialog.addEventListener("cancel", event => {if (saving) event.preventDefault();});
  byId("planningLongeForm").onsubmit = async event => {
    event.preventDefault();
    if (saving || !assignment) return;
    saving = true;
    save.disabled = close.disabled = employee.disabled = true;
    try {
      await api(endpoint + "/" + assignment.sourceId,{method:"PATCH",body:JSON.stringify({employeeId:Number(employee.value)||null})});
      dialog.close();
      await onSaved();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      saving = save.disabled = close.disabled = employee.disabled = false;
    }
  };

  return {
    blocking,
    refresh() {return loadSlots(slot.value);},
    reset(task) {
      checkbox.checked = Boolean(task?.longeSpace);
      if (task?.longeSpace) space.value = task.longeSpace;
      return loadSlots(task?.longeSpace ? `${task.startsAt}|${task.endsAt}` : "");
    },
    selected() {
      if (!blocking()) return {longeSpace:null};
      if (!slot.value || slot.disabled) throw Error("Choisissez un créneau à bloquer pour cette longe.");
      const [startsAt,endsAt] = slot.value.split("|");
      return {longeSpace:space.value,startsAt,endsAt};
    },
    assign(booking) {
      if (!booking?.canAssign) return;
      assignment = booking;
      byId("planningLongeContext").textContent = `${horseName(booking.horseId)} · ${booking.startsAt}–${booking.endsAt} · ${booking.space}`;
      const available = employeesFor(booking.date);
      employee.replaceChildren(new Option("Aucun salarié",""));
      for (const person of available) employee.append(new Option(person.name,String(person.id)));
      if (booking.employeeId && !available.some(person=>person.id===booking.employeeId)) {
        employee.append(new Option((booking.employeeName || "Salarié attribué")+" (indisponible)",String(booking.employeeId)));
      }
      employee.value = String(booking.employeeId||"");
      status.textContent = "";
      save.disabled = false;
      dialog.showModal();
    },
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
