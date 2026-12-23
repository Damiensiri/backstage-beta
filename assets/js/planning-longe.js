window.mountPlanningLonge = function({api, context, fieldsChanged, employeesFor, horseName, onSaved, onCancelled, showError}) {
  const byId = id => document.getElementById(id);
  const mode = byId("taskLongeMode");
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

  const labels = {carriere:"Carrière",manege:"Manège"};
  let required = false;
  let checking = false;
  let errorMessage = "";
  let choices = [];

  function blocking() {
    return byId("taskType").value === "longe" && mode.value!=="manual" && (required || checking || Boolean(errorMessage));
  }

  function showSlots(selected = "") {
    const slots = choices.find(entry=>entry.space===space.value)?.slots || [];
    slot.replaceChildren(new Option("Choisir un créneau",""));
    for (const {start,finish} of slots) slot.append(new Option(`${start}–${finish}`,`${start}|${finish}`));
    if (slots.some(({start,finish})=>`${start}|${finish}`===selected)) slot.value = selected;
    slot.disabled = slots.length===0;
    slot.required = slots.length>0;
    hint.textContent = slots.length ? "Le créneau sera bloqué côté client." : "Aucun créneau disponible dans cet espace.";
  }

  function showMode(selected = slot.value) {
    const manual = mode.value==="manual";
    const multiple = context().days.length>1;
    byId("taskLongeModeField").hidden = !required;
    byId("taskLongeFields").hidden = !required || manual || multiple;
    space.disabled = !required || manual || multiple || !choices.length;
    slot.disabled = true;
    slot.required = false;
    if (!required) {
      hint.textContent = "";
    } else if (manual) {
      hint.textContent = "Renseignez les horaires de la tâche.";
    } else if (multiple) {
      hint.textContent = "Sélectionnez un seul jour pour choisir son créneau de longe.";
    } else {
      showSlots(selected);
    }
    fieldsChanged();
  }

  async function loadSlots(preferredSpace = space.value, selected = slot.value) {
    const current = ++version;
    const draft = context();
    const enabled = byId("taskType").value === "longe" && draft.days.length>0;
    checking = enabled;
    required = false;
    errorMessage = "";
    choices = [];
    byId("taskLongeModeField").hidden = byId("taskLongeFields").hidden = true;
    space.disabled = slot.disabled = true;
    slot.required = false;
    hint.textContent = enabled ? "Chargement des créneaux…" : "";
    fieldsChanged();
    if (!enabled) return;
    try {
      const query = new URLSearchParams({week:draft.week,days:draft.days.join(",")});
      if (draft.taskId) query.set("taskId",draft.taskId);
      const data = await api("/api/admin/planning/longe-slots?" + query);
      if (current !== version) return;
      required = data.required;
      choices = data.spaces;
      space.replaceChildren(...choices.map(entry=>new Option(labels[entry.space],entry.space)));
      const preferred = choices.find(entry=>entry.space===preferredSpace);
      const firstAvailable = choices.find(entry=>entry.slots.length);
      const chosen = preferred?.slots.length ? preferred : firstAvailable ?? preferred;
      if (chosen) space.value = chosen.space;
      showMode(space.value===preferredSpace ? selected : "");

    } catch (error) {
      if (current !== version) return;
      errorMessage = error.message;
      hint.textContent = errorMessage;
    } finally {
      if (current === version) {
        checking = false;
        fieldsChanged();
      }
    }
  }

  mode.onchange = () => showMode();
  space.onchange = () => showSlots();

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
    refresh() {return loadSlots();},
    reset(task) {
      mode.value = task?.type==="longe"&&!task.longeSpace ? "manual" : "slot";
      return loadSlots(task?.longeSpace ?? "",task?.longeSpace ? `${task.startsAt}|${task.endsAt}` : "");
    },
    selected() {
      if (checking) throw Error("Attendez le chargement des créneaux de longe.");
      if (errorMessage) throw Error(errorMessage);
      if (!required) return {longeSpace:null};
      if (mode.value==="manual") return {longeSpace:null,longeOutsideSlot:true};
      if (context().days.length!==1) throw Error("Sélectionnez un seul jour pour choisir son créneau de longe.");
      if (!slot.value || slot.disabled) throw Error("Choisissez un créneau disponible pour cette longe.");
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
