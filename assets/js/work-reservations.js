window.mountWorkReservations=function(api){
  const area=document.getElementById("workReservationPanel");
  const fieldset=area.querySelector("fieldset");
  const previous=area.querySelector('[data-week-offset="-7"]');
  const current=area.querySelector('[data-week-offset="0"]');
  const next=area.querySelector('[data-week-offset="7"]');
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
  let space=null;
  let editorVersion=0;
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
    for(const button of [previous,current,next,save,publish,reminder])button.disabled=!record;
    save.disabled=!record||!dirty;
    current.disabled=!record||record.week===record.currentWeek;
    publish.setAttribute("aria-label",record?.publishedAt?"Valider les corrections":"Valider et afficher");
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
      const value=element("span",input.value||"—","work-reservation-time-value");
      value.setAttribute("aria-hidden","true");
      function updateTime(){
        if(slot[key]===input.value)return;
        slot[key]=input.value;
        value.textContent=input.value||"—";
        modify();
      }
      input.addEventListener("input",updateTime);
      input.addEventListener("change",updateTime);
      const control=element("span",null,"work-reservation-time");
      control.append(value,input);
      label.append(control);
      row.append(label);
    }
    const remove=element("button","×","secondary work-reservation-remove");
    remove.type="button";
    remove.setAttribute("aria-label",`Retirer le créneau du ${formatDate(weekday,slot.date)}`);
    remove.onclick=()=>{
      slots=slots.filter(item=>item!==slot);
      modify();
      renderDays(true);
    };
    row.append(remove);
    return row;
  }

  function renderDays(keepOpen=false){
    if(!record)return;
    const expanded=keepOpen?new Set([...days.querySelectorAll("details[open]")].map(day=>day.dataset.date)):new Set();
    days.replaceChildren(...Array.from({length:7},(_,index)=>{
      const date=addDays(record.week,index);
      const card=element("details",null,"work-reservation-day");
      card.dataset.date=date;
      card.open=expanded.has(date);
      const heading=element("summary");
      const rows=slots.filter(slot=>slot.date===date);
      const count=rows.length===0?"—":rows.length===1?"1 créneau":`${rows.length} créneaux`;
      heading.append(element("span",formatDate(weekday,date)),element("span",count,"work-reservation-day-count"));
      const body=element("div",null,"work-reservation-day-body");
      const add=element("button","Ajouter un créneau","secondary");
      add.type="button";
      add.setAttribute("aria-label",`Ajouter un créneau le ${formatDate(weekday,date)}`);
      add.onclick=()=>{
        slots.push({space,date,start:"",finish:""});
        modify();
        renderDays(true);
        days.children[index].querySelector(".work-reservation-row:last-of-type input")?.focus();
      };
      body.append(...rows.map(slotRow),add);
      card.append(heading,body);
      return card;
    }));
  }

  function render(keepOpen=false){
    title.textContent=`Du ${formatDate(shortDate,record.week)} au ${formatDate(shortDate,addDays(record.week,6))}`;
    badge.hidden=!record.nextWeekNeedsValidation;
    reminder.hidden=!record.nextWeekNeedsValidation;
    reminder.textContent=`Semaine du ${formatDate(shortDate,record.nextWeek)} à valider`;
    renderDays(keepOpen);
    updateControls();
  }

  function requestUrl(week){
    const query=new URLSearchParams({space});
    if(week)query.set("week",week);
    return `${endpoint}?${query}`;
  }

  async function load(week,checkDirty=true){
    if(busy||!space)return;
    if(checkDirty&&dirty&&!window.confirm("Quitter cette semaine sans enregistrer les modifications ?"))return;
    busy=true;
    updateControls();
    setNotice("Chargement…");
    const version=editorVersion;
    try{
      const data=await api(requestUrl(week));
      if(version!==editorVersion)return;
      record=data;
      slots=record.slots;
      dirty=false;
      render();
      setNotice("");
    }catch(error){if(version===editorVersion)setNotice(error.message,"error");}
    finally{if(version===editorVersion){busy=false;updateControls();}}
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
    const version=editorVersion;
    try{
      const data=await api(requestUrl(record.week),{method:"PUT",
        body:JSON.stringify({slots,revision:record.revision,publish:publishNow})});
      if(version!==editorVersion)return;
      record=data;
      slots=record.slots;
      dirty=false;
      render(true);
      setNotice(publishNow?"Semaine validée pour la PWA.":"Brouillon enregistré.","success");
    }catch(error){if(version===editorVersion)setNotice(error.message,"error");}
    finally{if(version===editorVersion){busy=false;updateControls();}}
  }

  previous.onclick=()=>load(addDays(record.week,-7));
  current.onclick=()=>load(record.currentWeek);
  next.onclick=()=>load(addDays(record.week,7));
  reminder.onclick=()=>load(record.nextWeek);
  reload.onclick=()=>load(record?.week);
  save.onclick=()=>persist(false);
  publish.onclick=()=>persist(true);
  area.addEventListener("toggle",()=>{if(area.open&&!record)load();});
  updateControls();
  function select(slug){
    editorVersion++;
    space=["carriere","manege"].includes(slug)?slug:null;
    area.open=false;
    area.hidden=!space;
    record=null;
    slots=[];
    dirty=false;
    busy=false;
    title.textContent="";
    days.replaceChildren();
    badge.hidden=true;
    reminder.hidden=true;
    setNotice("");
    updateControls();
    if(space)load(undefined,false);
  }

  return {select,close:()=>{
    if(dirty&&!window.confirm("Fermer cette fiche sans enregistrer le brouillon ?"))return false;
    select(null);
    return true;
  }};
};
