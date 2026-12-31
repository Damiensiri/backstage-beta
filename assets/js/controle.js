'use strict';
const $=id=>document.getElementById(id);
const paths={
 left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',
 clock:'M12 3a9 9 0 1 0 .01 0M12 7v5l4 2',
 map:'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z',
 pulse:'M2 12h5l3-9 4 18 3-9h5',
 horse:'M5 21c0-5 5-6 6-10l-6 3-2-3 6-6V2l4 2 3-2v3c5 4 4 11 5 16zM10 8h.3M15 6q4 5 3 10',
 park:'M4 20V5l2-2 2 2v15M16 20V5l2-2 2 2v15M2 8h20M2 15h20',
 arena:'M3 5h18v14H3zM12 5v14M3 12h18',
 roof:'M2 10l10-7 10 7M4 9v12h16V9M9 21V11h6v10'
};
const icon=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
document.querySelector('[data-icon]').innerHTML=icon('left');
const api='https://ecurie-notifications-beta.damiensiri-pro.workers.dev/api/admin/control-day';
const labels={general:'Écuries',carriere:'Carrière',manege:'Manège',maison:'Maison',grande:'Grande voie',beudot:'Beudot'};
const tasks={cours:'Cours',travail:'Travail',repos:'Repos',proprietaire:'Propriétaire',concours:'Concours',autre:'Autre',longe:'Longe',liberte:'Liberté',paddock:'Paddock',reserve:'Réservé',blocage:'Blocage'};
const palette=['#6edcb4','#c3a2ff','#ffbf70','#ff9098'];
const kinds=['Ouverture','Longe','Liberté','Réservé'];
const filters=['Tout','Longe','Liberté','Paddocks','Réservations'];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clock=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const timed=e=>Number.isFinite(e.start)&&Number.isFinite(e.end)&&e.end>e.start;
const period=e=>timed(e)?clock(e.start)+' – '+clock(e.end):'Sans horaire';
const active=e=>e.start<=minute&&minute<e.end;
const person=e=>[e.horse||e.horses?.map(h=>h.name).join(', '),e.client].filter(Boolean).join(' · ');
const title=e=>e.kind===3?[tasks[e.type]||'Activité',person(e)].filter(Boolean).join(' · '):kinds[e.kind];
const place=s=>(s.park?'Paddock ':'')+labels[s.key];
let spaces=[],entries=[],minute,group=0,filter='Tous',live=true,requestId=0;
function paris(){
 const parts=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
 return {date:p.year+'-'+p.month+'-'+p.day,minute:Number(p.hour)*60+Number(p.minute)};
}
function prepare(data){
 entries=data.events.map(e=>({...e,kind:3})).sort((a,b)=>(a.start??1440)-(b.start??1440));
 spaces=Object.keys(labels).map((key,i)=>{
  const ranges=(data.hours[key]||[]).filter(timed);
  const bookings=entries.filter(e=>e.space===key&&timed(e));
  // A published closure can coincide with a horse lesson. Keep both in the detail.
  const bars=bookings.filter(e=>!(e.type==='reserve'&&bookings.some(b=>b.type==='cours'&&b.start===e.start&&b.end===e.end)));
  return {key,park:i>=3,symbol:['clock','arena','roof'][i]||'park',ranges,bookings,bars};
 });
}
const reserved=s=>s.bookings.some(active);
const open=s=>s.ranges.some(r=>r.kind===0&&active(r));
function status(s){
 const suffix=s.park||s.key==='manege'?'':s.key==='general'?'es':'e';
 return (reserved(s)?'Réservé':open(s)?'Ouvert':'Fermé')+suffix;
}
function render(){
 minute=Number($('time').value);
 $('now').value=clock(minute);
 $('time').setAttribute('aria-valuetext',clock(minute));
 const occupied=spaces.filter(reserved);
 const cards=[
 ['clock','Écuries',status(spaces[0]),spaces[0].ranges.map(period).join(' / ')||'Aucune ouverture',0],
 ['map','Espaces réservés',occupied.length+' / '+(spaces.length-1),occupied.map(s=>labels[s.key]).join(', ')||'À '+clock(minute),3],
 ...[1,2].map(k=>{
  const allowed=spaces.filter(s=>!reserved(s)&&s.ranges.some(r=>r.kind===k&&active(r)));
  const current=entries.filter(e=>e.type===['','longe','liberte'][k]&&timed(e)&&active(e));
  return ['horse',kinds[k],allowed.map(s=>labels[s.key]).join(' et ')||'—',current.length?'Réservé · '+[...new Set(current.map(e=>labels[e.space]))].join(', '):allowed.length?'Plage autorisée':'Aucun espace libre',k];
 })
 ];
 $('stats').innerHTML=cards.map(([symbol,name,v,sub,k],i)=>`<button class="metric" data-card="${i}" style="--c:${palette[k]}"><span>${icon(symbol)}</span><div><small>${name}</small><strong>${v}</strong><small>${sub}</small></div></button>`).join('');
 drawGrid();
 const changes=spaces.flatMap(s=>[...s.ranges,...s.bars].flatMap(e=>[e.start,e.end].map((time,i)=>({s,e,time,i})))).filter(x=>x.time>minute).sort((a,b)=>a.time-b.time);
 $('count').textContent=changes.length;
 $('next').innerHTML=changes.map(({s,e,time,i})=>`<button class="event" data-space="${s.key}" style="--c:${palette[e.kind]}"><time>${clock(time)}</time><span><b>${place(s)}</b><small>${e.kind?(i?'Fin':'Début')+' · '+esc(title(e)):i?'Fermeture':'Ouverture'}</small></span>${icon('right')}</button>`).join('')||'<p>Aucun changement prévu.</p>';
 drawHorses();
}
function drawGrid(){
 $('filters').innerHTML=filters.map((f,i)=>`<button data-group="${i}" aria-pressed="${group===i}">${f}</button>`).join('');
 const shown=spaces.filter(s=>!group||(group===4?s.bars.length:group===3?s.park:['manege','carriere'].includes(s.key)));
 const intervals=spaces.flatMap(s=>[...s.ranges,...s.bars]);
 const from=Math.floor(Math.min(420,minute,...intervals.map(e=>e.start))/60);
 const to=Math.ceil(Math.max(1260,minute+1,...intervals.map(e=>e.end))/60);
 const pct=m=>(m/60-from)*100/(to-from)+'%';
 $('grid').style.setProperty('--span',to-from);
 const axis=Array.from({length:to-from+1},(_,i)=>`<span style="left:${pct((i+from)*60)}">${i+from}h</span>`).join('');
 $('grid').innerHTML=`<div class="lane"><div class="space">Espaces</div><div class="axis">${axis}</div></div>`+shown.map(s=>{
  const rows=[0,1,2].filter(k=>!k||!group||group===k).map(k=>s.ranges.filter(e=>e.kind===k)).filter(r=>r.length);
  const lanes=[];
  for(const b of s.bars){
   let row=lanes.find(r=>r.at(-1).end<=b.start);
   if(!row){row=[];lanes.push(row)}
   row.push(b);
  }
  const tracks=[...rows,...lanes].map(row=>'<div class="track">'+row.map(e=>{
   const text=(e.kind===3&&e.type!=='reserve'?'Réservé · ':'')+title(e)+' · '+period(e);
   const compact=e.kind===3?(e.type==='reserve'?'Réservé':title(e)):((e.kind&&e.end-e.start>120)?kinds[e.kind]+' · ':'')+period(e);
   return `<button class="block" data-space="${s.key}" aria-label="${esc(text)}" title="${esc(text)}" style="left:${pct(e.start)};width:${(e.end-e.start)*100/60/(to-from)}%;--c:${palette[e.kind]}">${e.kind===3&&e.end-e.start<50?'':esc(compact)}</button>`;
  }).join('')+'</div>').join('');
  const summary=s.bars.map(e=>`<button data-space="${s.key}" class="slot-info ${active(e)?'current':''}"><b>${period(e)}</b> ${esc(title(e))}</button>`).join('');
  return `<div class="lane"><button class="space" data-space="${s.key}">${icon(s.symbol)}<span>${labels[s.key]}<small class="${reserved(s)?'busy':''}">${s.park?'Paddock · ':''}${status(s)}</small></span></button><div class="tracks">${tracks||'<p>Aucune ouverture</p>'}</div></div>${summary?`<div class="summary">${summary}</div>`:''}`;
 }).join('')+`<div class="pin" style="left:calc(var(--name) + (100% - var(--name)) * ${(minute/60-from)/(to-from)} - 1px)"></div>`;
 if(!shown.length)$('grid').innerHTML='<p>Aucune réservation avec horaire et espace.</p>';
 centerTime();
}
function centerTime(){
 const pin=$('grid').querySelector('.pin'),scroll=$('scroll');
 $('grid').style.setProperty('--visible',scroll.clientWidth+'px');
 $('hint').hidden=!pin||scroll.scrollWidth<=scroll.clientWidth;
 if(!pin)return;
 const label=$('grid').querySelector('.space').offsetWidth;
 scroll.scrollLeft=pin.offsetLeft-label-(scroll.clientWidth-label)*.45;
}
const state=e=>e.type==='repos'?'Repos':e.task?(e.done?'Fait':'À faire'):minute>=e.end?'Passé':active(e)?'En cours':'Réservé';
function drawHorses(){
 const query=$('search').value.trim().toLowerCase();
 const tabs=['Tous','À faire','Fait','Repos','Réservations'];
 const rows=entries.filter(e=>e.horse||e.horses?.length);
 const matches=(e,t)=>t==='Tous'||(t==='Réservations'?!e.task:state(e)===t);
 $('tabs').innerHTML=tabs.map(t=>`<button data-filter="${t}" aria-pressed="${filter===t}">${t} · ${rows.filter(e=>matches(e,t)).length}</button>`).join('');
 $('horses').innerHTML=rows.filter(e=>matches(e,filter)&&person(e).toLowerCase().includes(query)).map(e=>{
  const name=e.horse||e.horses.map(h=>h.name).join(', ');
  return `<button class="horse" data-row="${entries.indexOf(e)}" style="--c:${e.done?palette[0]:'#86baff'}"><span class="avatar">${esc(name[0])}</span><strong>${esc(name)}</strong><span>${esc(tasks[e.type])}<small>${period(e)}${e.space?' · '+esc(labels[e.space]):timed(e)?' · Lieu à préciser':''}</small></span><span class="status">${state(e)}</span>${icon('right')}</button>`;
 }).join('')||'<p>Aucune activité pour cette sélection.</p>';
}
function modal(title,html){
 $('content').innerHTML=`<small>${$('date').value.split('-').reverse().join('/')} · ${clock(minute)}</small><h2 id="modalTitle">${esc(title)}</h2>${html}`;
 if(!$('detail').open)$('detail').showModal();
 $('detail').scrollTop=0;
}
const line=e=>`<div class="legend"><i style="--c:${palette[e.kind]}"></i><span>${esc(title(e))}</span><b>${period(e)}</b></div>`;
function showSpace(s){
 modal(place(s),`<p>${status(s)} à ${clock(minute)}</p>`+s.ranges.map(line).join('')+'<p>Réservations et activités planifiées</p>'+(s.bookings.map(line).join('')||'Aucune réservation'));
}
document.addEventListener('click',event=>{
 const d=event.target.closest('button')?.dataset;
 if(!d)return;
 if(d.group!==undefined){group=+d.group;drawGrid()}
 if(d.space)showSpace(spaces.find(s=>s.key===d.space));
 if(d.card==='0')showSpace(spaces[0]);
 if(+d.card>0){
  const k=+d.card-1;
  modal(k?kinds[k]:'Réservations du jour',spaces.slice(1).map(s=>{
   const rows=k?s.ranges.filter(r=>r.kind===k):s.bookings;
   return rows.length?'<p>'+place(s)+'</p>'+rows.map(line).join(''):'';
  }).join('')||'Aucune plage.');
 }
 if(d.filter){filter=d.filter;drawHorses()}
 if(d.row!==undefined){
  const e=entries[d.row];
  modal(person(e),line(e)+'<p>'+esc(labels[e.space]||'Espace non précisé')+' · '+state(e)+'</p><a href="planning.html?v=20261231-espace1">Ouvrir le planning ›</a>');
 }
});
async function load(background=false){
 const id=++requestId,date=$('date').value;
 if(!background){
  $('detail').close();
  $('dashboard').hidden=true;
  $('status').textContent='Chargement…';
 }
 const token=localStorage.getItem('notifications_beta_admin_token');
 if(!token){$('dashboard').hidden=true;$('status').innerHTML='<a href="administration.html?section=settings">Connecter Backstage bêta dans Paramètres ›</a>';return}
 try{
  const res=await fetch(api+'?date='+encodeURIComponent(date),{headers:{authorization:'Bearer '+token},cache:'no-store'});
  if(!res.ok)throw Error(res.status===401?'Connexion expirée. Vérifiez les paramètres de Backstage.':'Chargement impossible. Réessayez.');
  const data=await res.json();
  if(id!==requestId)return;
  if(background&&$('detail').open)return;
  prepare(data);
  $('dashboard').hidden=false;
  render();
  $('status').textContent='Données bêta · Actualisé à '+clock(paris().minute);
 }catch(e){if(id===requestId){$('dashboard').hidden=true;$('status').textContent=e.message}}
}
function now(){
 live=true;
 const p=paris();
 $('date').value=p.date;
 $('time').value=p.minute;
 load();
}
$('time').oninput=()=>{live=false;if(!$('dashboard').hidden)render()};
$('date').onchange=()=>{live=false;load()};
$('today').onclick=now;
$('reload').onclick=()=>load();
$('search').oninput=drawHorses;
window.addEventListener('resize',centerTime);
setInterval(()=>{
 if(!live||document.hidden)return;
 const p=paris();
 if(p.date!==$('date').value){now();return}
 if(p.minute!==minute&&!$('dashboard').hidden){$('time').value=p.minute;render()}
},10000);
setInterval(()=>{
 if(!document.hidden&&!$('detail').open&&!$('dashboard').hidden)load(true);
},120000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(live)now();else load()}});
now();
