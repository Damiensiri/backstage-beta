window.mountWorkReservations=function(api){
  const area=document.getElementById("workReservationPanel");
  const fieldset=area.querySelector("fieldset");
  const previous=area.querySelector('[data-week-offset="-7"]');
  const current=area.querySelector('[data-week-offset="0"]');
  const next=area.querySelector('[data-week-offset="7"]');
  const tabs=[...area.querySelectorAll("[data-reservation-space]")];
  const title=area.querySelector("#workReservationWeek");
  const hint=area.querySelector("#workReservationState");
  const notice=area.querySelector("#workReservationNotice");
  const reminder=area.querySelector("#workReservationReminder");
  const badge=area.querySelector("#workReservationBadge");
  const days=area.querySelector("#workReservationDays");
  const save=area.querySelector("#saveWorkReservationDraft");
  const publish=area.querySelector("#publishWorkReservationWeek");
  const reload=area.querySelector("#reloadWorkReservationWeek");
  const weekday=new Intl.DateTimeFormat("fr-FR",{weekday:"long",day:"numeric",month:"short",timeZone:"UTC"});
  const shortDate=new Intl.DateTimeFormat("fr-FR",{day:"numeric",month:"short",timeZone:"UTC"});
  const dateTime=new Intl.DateTimeFormat("fr-FR",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Paris"});
  const endpoint="/api/admin/work-reservations";
  let record=null;
  let slots=[];
  let space="carriere";
  let dirty=false;
  let busy=false;

  function element(tag,text,className){
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    if(className)node.className=className;
    return node;
  }

  function addDays(day,count){
    const date=new Date(day+"T12:00:00Z");
    date.setUTCDate(date.getUTCDate()+count);
    return date.toISOString().slice(0,10);
  }

  function formatDate(formatter,day){
    return formatter.format(new Date(day+"T12:00:00Z"));
  }

  function updateControls(){
    fieldset.disabled=busy;
    for(const button of [previous,current,next,...tabs,save,publish,reminder])button.disabled=!record;
    save.disabled=!record||!dirty;
    current.disabled=!record||record.week===record.currentWeek;
    publish.textContent=record?.publishedAt?"Valider les corrections":"Valider et afficher";
    hint.textContent=!record?"":dirty?"Modifications à enregistrer":record.pending?"Brouillon à valider":
      record.publishedAt?`Validée le ${dateTime.format(new Date(record.publishedAt))}`:"Semaine à préparer";
  }

  function setNotice(message,type=""){
    notice.textContent=message;
    notice.className="status"+(type?" "+type:"");
  }

  function modify(){
    dirty=true;
    updateControls();
    setNotice("");
  }

  function slotRow(slot){
    const row=element("div",null,"work-reservation-row");
    for(const [key,labelText] of [["start","Début"],["finish","Fin"]]){
      const label=element("label",labelText);
      const input=element("input");
      input.type="time";
      input.value=slot[key];
      input.addEventListener("input",()=>{
        slot[key]=input.value;
        modify();
      });
      label.append(input);
      row.append(label);
    }
    const remove=element("button","Retirer","secondary");
    remove.type="button";
    remove.setAttribute("aria-label",`Retirer le créneau du ${formatDate(weekday,slot.date)}`);
    remove.onclick=()=>{
      slots=slots.filter(item=>item!==slot);
      modify();
      renderDays();
    };
    row.append(remove);
    return row;
  }

  function renderDays(){
    if(!record)return;
    for(const tab of tabs)tab.setAttribute("aria-pressed",String(tab.dataset.reservationSpace===space));
    days.replaceChildren(...Array.from({length:7},(_,index)=>{
      const date=addDays(record.week,index);
      const card=element("div",null,"work-reservation-day");
      const heading=element("h3",formatDate(weekday,date));
      const rows=slots.filter(slot=>slot.space===space&&slot.date===date);
      const add=element("button","Ajouter un créneau","secondary");
      add.type="button";
      add.setAttribute("aria-label",`Ajouter un créneau le ${formatDate(weekday,date)}`);
      add.onclick=()=>{
        slots.push({space,date,start:"",finish:""});
        modify();
        renderDays();
        days.children[index].querySelector(".work-reservation-row:last-of-type input")?.focus();
      };
      card.append(heading,...rows.map(slotRow),add);
      return card;
    }));
  }

  function render(){
    title.textContent=`Du ${formatDate(shortDate,record.week)} au ${formatDate(shortDate,addDays(record.week,6))}`;
    badge.hidden=!record.nextWeekNeedsValidation;
    reminder.hidden=!record.nextWeekNeedsValidation;
    reminder.textContent=`Semaine du ${formatDate(shortDate,record.nextWeek)} à valider`;
    renderDays();
    updateControls();
  }

  async function load(week,checkDirty=true){
    if(busy)return;
    if(checkDirty&&dirty&&!window.confirm("Quitter cette semaine sans enregistrer les modifications ?"))return;
    busy=true;
    updateControls();
    setNotice("Chargement…");
    try{
      record=await api(endpoint+(week?`?week=${encodeURIComponent(week)}`:""));
      slots=record.slots;
      dirty=false;
      render();
      setNotice("");
    }catch(error){setNotice(error.message,"error");}
    finally{busy=false;updateControls();}
  }

  async function persist(publishNow){
    if(!record||busy)return;
    if(publishNow&&!slots.length&&record.publishedAt&&
      !window.confirm("Valider une semaine vide et retirer ses créneaux déjà publiés ?"))return;
    if(slots.some(slot=>!slot.start||!slot.finish)){
      setNotice("Renseignez le début et la fin de chaque créneau.","error");
      return;
    }
    busy=true;
    updateControls();
    setNotice("Enregistrement…");
    try{
      record=await api(`${endpoint}?week=${encodeURIComponent(record.week)}`,{method:"PUT",
        body:JSON.stringify({slots,revision:record.revision,publish:publishNow})});
      slots=record.slots;
      dirty=false;
      render();
      setNotice(publishNow?"Semaine validée pour la PWA.":"Brouillon enregistré.","success");
    }catch(error){setNotice(error.message,"error");}
    finally{busy=false;updateControls();}
  }

  previous.onclick=()=>load(addDays(record.week,-7));
  current.onclick=()=>load(record.currentWeek);
  next.onclick=()=>load(addDays(record.week,7));
  reminder.onclick=()=>load(record.nextWeek);
  reload.onclick=()=>load(record?.week);
  for(const tab of tabs)tab.onclick=()=>{space=tab.dataset.reservationSpace;renderDays();};
  save.onclick=()=>persist(false);
  publish.onclick=()=>persist(true);
  area.addEventListener("toggle",()=>{if(area.open&&!record)load();});
  updateControls();
  return {connect:()=>{if(!record)load(undefined,false);}};
};
