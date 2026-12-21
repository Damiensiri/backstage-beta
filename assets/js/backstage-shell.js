(function(){
  const links=[
    ["Accueil","index.html","⌂"],
    ["Espaces","administration.html?section=spaces&v=20261211-reservations-mobile-beta5","🏇"],
    ["Activités","administration.html?section=activities&v=20261221-blocages-activites-beta1","📅"],
    ["Planning","planning.html","🐴"],
    ["Chevaux","horses.html","🐎"],
    ["Paddocks","paddocks.html","🗓️"],
    ["Liberté","liberte.html","🌿"],
    ["Notifications","administration.html?section=notifications","🔔"],
    ["À facturer","billing.html","💶"],
    ["Alertes","administration.html?section=home-alert","⚠️"],
    ["Commandes","orders.html","🧾"],
    ["Horaires","administration.html?section=general&v=20261208-hours-mobile-beta3","🕘"],
    ["Planning salariés","staff.html","👥"],
    ["Statistiques","statistics.html","📊"],
    ["Utilisateurs","users.html","👤"],
    ["Thèmes","themes.html","🎨"],
    ["Paramètres","administration.html?section=settings","⚙️"],
    ["Mettre à jour Backstage","update.html","↻"]
  ];
  const button=document.createElement("button");
  button.className="backstage-menu-button";
  button.type="button";
  button.setAttribute("aria-label","Ouvrir le menu");
  button.setAttribute("aria-expanded","false");
  button.setAttribute("aria-controls","backstage-menu");
  button.textContent="☰";
  const overlay=document.createElement("div");
  overlay.className="backstage-menu-overlay";
  const panel=document.createElement("aside");
  panel.className="backstage-menu";
  panel.id="backstage-menu";
  panel.inert=true;
  panel.setAttribute("aria-label","Navigation du Backstage");
  const title=document.createElement("p");
  title.className="backstage-menu-title";
  title.textContent="Navigation";
  const nav=document.createElement("nav");
  const current=location.pathname.split("/").pop()||"index.html";
  const currentSection=new URLSearchParams(location.search).get("section")||"spaces";
  links.forEach(([label,href,icon,disabled])=>{
    const link=document.createElement("a");
    link.href=href;
    link.innerHTML=`<span aria-hidden="true">${icon}</span><span>${label}</span>`;
    if(disabled){link.classList.add("is-disabled");link.setAttribute("aria-disabled","true");}
    const [linkPath,query=""]=href.split("?");
    const linkSection=new URLSearchParams(query).get("section");
    const isCurrent=linkPath===current&&(
      linkPath!=="administration.html"||linkSection===currentSection
    );
    if(isCurrent){
      link.classList.add("is-current");
      link.setAttribute("aria-current","page");
    }
    nav.append(link);
  });
  panel.append(title,nav);
  document.body.append(button,overlay,panel);
  function toggle(force){
    const open=typeof force==="boolean"?force:!panel.classList.contains("is-open");
    panel.inert=!open;
    panel.classList.toggle("is-open",open);
    overlay.classList.toggle("is-open",open);
    document.body.classList.toggle("menu-open",open);
    button.textContent=open?"×":"☰";
    button.setAttribute("aria-expanded",String(open));
    button.setAttribute("aria-label",open?"Fermer le menu":"Ouvrir le menu");
    if(open)(nav.querySelector(".is-current")||nav.firstElementChild)?.focus();
    else button.focus();
  }
  button.addEventListener("click",()=>toggle());
  overlay.addEventListener("click",()=>toggle(false));
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&!panel.inert)toggle(false);
  });
})();
