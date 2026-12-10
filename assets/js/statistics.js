(function(){
  const apiBase="https://ecurie-notifications-beta.damiensiri-pro.workers.dev";
  const get=id=>document.getElementById(id);
  const number=new Intl.NumberFormat("fr-FR");
  const date=new Intl.DateTimeFormat("fr-FR",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Paris"});
  const period=get("activityPeriod");
  const search=get("activitySearch");
  const refresh=get("refreshActivity");
  const status=get("activityStatus");
  const list=get("activityAccounts");
  const totals=get("activityTotals");
  let accounts=null;
  let request=null;

  function element(tag,text,className){
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    if(className)node.className=className;
    return node;
  }

  function duration(seconds){
    if(seconds===0)return "0 s";
    const hours=Math.floor(seconds/3600);
    const minutes=Math.floor((seconds%3600)/60);
    if(hours)return `${number.format(hours)} h ${minutes} min`;
    if(minutes)return `${minutes} min ${seconds%60} s`;
    return `${seconds} s`;
  }

  function normalize(value){
    return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  }

  function accountCard(account,expanded){
    const details=element("details",undefined,"statistics-account");
    details.dataset.account=account.id;
    details.open=expanded;
    const summary=element("summary");
    const identity=element("div",undefined,"account-identity");
    const lastLogin=account.lastLoginAt?date.format(Date.parse(account.lastLoginAt)):"jamais";
    identity.append(element("strong",account.name),element("span",account.email),
      element("span",`Dernière connexion · ${lastLogin}`));
    const metrics=element("div",undefined,"account-metrics");
    const visits=account.visits===1?"1 ouverture":`${number.format(account.visits)} ouvertures`;
    metrics.append(element("strong",account.visits?duration(account.activeSeconds):"Aucune activité"),
      element("span",account.visits?visits:"Sur cette période"));
    summary.append(identity,metrics);
    const timestamps=element("dl",undefined,"account-timestamps");
    const lastSeen=account.lastSeenAt?date.format(Date.parse(account.lastSeenAt)):"—";
    const metric=element("div");
    metric.append(element("dt","Dernière activité sur la période"),element("dd",lastSeen));
    timestamps.append(metric);
    details.append(summary,timestamps);
    if(account.pages.length){
      const table=element("table",undefined,"activity-table");
      table.setAttribute("aria-label",`Pages visitées par ${account.name}`);
      const header=table.createTHead().insertRow();
      for(const title of ["Page","Ouvertures","Temps actif"]){
        const cell=element("th",title);
        cell.scope="col";
        header.append(cell);
      }
      const body=table.createTBody();
      for(const page of account.pages){
        const row=body.insertRow();
        for(const value of [page.name,number.format(page.visits),duration(page.activeSeconds)])row.insertCell().textContent=value;
      }
      details.append(table);
    }
    return details;
  }

  function render(){
    if(!accounts)return;
    const query=normalize(search.value);
    const filtered=accounts.filter(account=>normalize(`${account.name} ${account.email}`).includes(query));
    const open=new Set([...list.querySelectorAll("details[open]")].map(details=>details.dataset.account));
    list.replaceChildren(...filtered.map(account=>accountCard(account,open.has(String(account.id))||filtered.length===1)));
    status.textContent=filtered.length?"":query?"Aucun compte ne correspond à la recherche.":"Aucun compte bêta.";
  }

  async function load(){
    request?.abort();
    const current=new AbortController();
    request=current;
    refresh.disabled=true;
    status.textContent="Chargement…";
    try{
      const token=localStorage.getItem("notifications_beta_admin_token");
      if(!token)throw new Error("Connectez Backstage dans Paramètres pour consulter les statistiques.");
      const response=await fetch(`${apiBase}/api/admin/activity?days=${period.value}`,{
        signal:current.signal,headers:{authorization:`Bearer ${token}`}
      });
      if(!response.ok)throw new Error(response.status===401?"Connexion Backstage invalide. Vérifiez le jeton dans Paramètres.":"Les statistiques sont momentanément indisponibles.");
      const data=await response.json();
      if(current.signal.aborted)return;
      accounts=data.accounts;
      get("totalActiveAccounts").textContent=number.format(accounts.filter(account=>account.visits>0).length);
      get("totalPageVisits").textContent=number.format(accounts.reduce((sum,account)=>sum+account.visits,0));
      get("totalActiveTime").textContent=duration(accounts.reduce((sum,account)=>sum+account.activeSeconds,0));
      totals.hidden=false;
      render();
    }catch(error){
      if(current.signal.aborted)return;
      accounts=null;
      list.replaceChildren();
      totals.hidden=true;
      status.textContent=error.message;
    }finally{
      if(request===current)refresh.disabled=false;
    }
  }

  period.addEventListener("change",load);
  search.addEventListener("input",render);
  refresh.addEventListener("click",load);
  load();
})();
