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
const colors=['#6edcb4','#86baff','#c3a2ff','#ffbf70','#ff949c'];
const types=['Paddock','Travail','Longe','Liberté','Cours'];
const names=['Iris','Tornado','Pépite','Saphir','Opale','Fidji','Roxane','Bambou','Jade','Calypso','Étoile','Alezan','Ulysse','Luna','Némo','Gala','Jazz','Olympe'];
const spaces=[
 ['Carrière','arena',8,20,[[8,9,1,1],[9.5,11,4,0],[11.5,12.5,2,7],[14,15.5,1,9],[16,17,3,11],[18,20,4,15]]],
 ['Manège','roof',7,21,[[7.5,9,4,5],[9,10,3,6],[10,11,2,2],[13,14.5,1,10],[15,16,2,12],[17,18.5,4,14],[19,20,3,1]]],
 ['Maison','park',8,18,[[8,10,0,9],[10,12,0,3],[13,15,0,0],[16,18,0,2]]],
 ['Grande voie','park',9,19,[[9,10,0,8],[11,13,0,4],[14,16,0,6],[16.5,18.5,0,7]]],
 ['Beudot','park',8,18,[[8,9,0,12],[9.5,11.5,0,13],[12,14,0,null],[15,17,0,5]]]
].map(([label,symbol,open,close,slots],id)=>({label,symbol,open,close,id,slots}));
const events=spaces.flatMap(space=>space.slots.map(([start,end,type,horse])=>({space,start,end,type,horse,name:names[horse]||'Camille Martin'}))).sort((a,b)=>a.start-b.start);
const clock=h=>String(Math.floor(h)).padStart(2,'0')+':'+String(Math.round(h%1*60)).padStart(2,'0');
const period=e=>clock(e.start)+' – '+clock(e.end);
const place=s=>(s.symbol==='park'?'Paddock ':'')+s.label;
const ongoing=e=>e.start<=hour&&hour<e.end;
const available=s=>s.open<=hour&&hour<s.close&&!events.some(e=>e.space===s&&ongoing(e));
const state=e=>ongoing(e)?'En cours':e.start>hour?'À venir':'Terminé';
const percent=h=>(h-7)*100/14+'%';
const position=(a,b)=>`left:${percent(a)};width:calc(${(b-a)*100/14}% - 2px)`;
let hour,filter='Tous';
function render(){
 hour=Number($('time').value)/60;
 $('now').value=clock(hour);
 $('time').setAttribute('aria-valuetext',clock(hour));
 const running=events.filter(ongoing).length,free=spaces.filter(available).length;
 const done=events.filter(e=>e.end<=hour).length;
 const active=names.filter((_,i)=>events.some(e=>e.horse===i)).length;
 $('stats').innerHTML=[
 ['clock','Écuries',hour<21?'Ouvertes':'Fermées','07:00 – 21:00',3,'hours'],
 ['map','Espaces libres',free+' / '+spaces.length,running+' occupé'+(running===1?'':'s')+' à '+clock(hour),0,'free'],
 ['pulse','Activités en cours',running,done+' sur '+events.length+' terminées',1,'running'],
 ['horse','Chevaux suivis',names.length,active+' avec activité',2,'roster']
 ].map(([symbol,title,val,sub,c,action])=>`<button class="metric" data-action="${action}" style="--c:${colors[c]}"><span>${icon(symbol)}</span><div><small>${title}</small><strong>${val}</strong><small>${sub}</small></div></button>`).join('');
 drawGrid();
 drawHorses();
 const future=events.filter(e=>e.start>hour);
 $('count').textContent=future.length+' créneau'+(future.length===1?'':'x');
 $('next').innerHTML=future.map(eventRow).join('')||'<p>Plus de départ prévu aujourd’hui.</p>';
}
function drawGrid(){
 const group=$('group').value;
 const shown=spaces.filter(s=>group==='all'||(group==='free'?available(s):group===(s.symbol==='park'?'park':'work')));
 const axis=Array.from({length:14},(_,i)=>`<span style="left:${percent(i+7)}">${i+7}h</span>`).join('');
 $('grid').innerHTML=shown.length?`<div class="lane"><div class="space" style="height:34px"></div><div class="axis">${axis}</div></div>`+shown.map(s=>{
 const blocks=events.filter(e=>e.space===s).map(e=>{
 const title=[e.name,types[e.type],period(e)].join(' · ');
 return `<button data-event="${events.indexOf(e)}" title="${title}" aria-label="${title}" class="block" style="${position(e.start,e.end)};--c:${colors[e.type]}">${e.name}</button>`;
 }).join('');
 const closed=(a,b)=>b>a?`<span class="closed" style="${position(a,b)}"></span>`:'';
 return `<div class="lane"><button class="space" data-space="${s.id}" aria-label="${place(s)}">${icon(s.symbol)}<span>${s.label}<small>${s.symbol==='park'?'Paddock · ':''}${s.open}h – ${s.close}h</small></span></button><div class="track">${closed(7,s.open)}${closed(s.close,21)}${blocks}</div></div>`;
 }).join('')+`<div class="pin" style="left:calc(var(--name) + (100% - var(--name)) * ${(hour-7)/14} - 1px)"></div>`:'<p>Aucun espace libre à cette heure.</p>';
}
function centerTime(){
 const pin=$('grid').querySelector('.pin');
 const scroll=$('scroll');
 $('hint').hidden=!pin||scroll.scrollWidth<=scroll.clientWidth;
 if(pin){
  const label=$('grid').querySelector('.space').offsetWidth;
  const room=scroll.clientWidth-label;
  scroll.scrollLeft=pin.offsetLeft-label-room*.45;
 }
}
function drawChart(){
 let angle=0;
 const arcs=[];
 const legend=types.map((label,i)=>{
 const n=events.filter(e=>e.type===i).length;
 const pct=n/events.length*100;
 arcs.push(colors[i]+' '+angle+'% '+(angle+pct-.6)+'%','#141a23 0 '+(angle+pct)+'%');
 angle+=pct;
 return `<button class="legend" data-type="${i}"><i style="--c:${colors[i]}"></i>${label}<b>${n}</b><small>${Math.round(pct)} %</small></button>`;
 }).join('');
 $('chart').innerHTML=`<div class="ring" style="background:conic-gradient(${arcs.join(',')})"><div><b>${events.length}</b><small>créneaux</small></div></div><div>${legend}</div>`;
}
function eventRow(e){
 return `<button class="event" data-event="${events.indexOf(e)}" style="--c:${colors[e.type]}"><time>${clock(e.start)}</time><span><b>${e.name}</b><small>${e.type?types[e.type]+' · ':''}${place(e.space)}</small></span>${icon('right')}</button>`;
}
function drawHorses(){
 const query=$('search').value.trim().toLowerCase();
 const rows=names.map((name,i)=>{
 const list=events.filter(e=>e.horse===i);
 const e=list.find(e=>e.end>hour)||list.at(-1);
 return {name,i,e,status:e?state(e):'Repos'};
 });
 const tabs=['Tous','En cours','À venir','Terminé','Repos'];
 $('tabs').innerHTML=tabs.map(t=>`<button data-filter="${t}" aria-pressed="${filter===t}">${t} · ${rows.filter(r=>t==='Tous'||r.status===t).length}</button>`).join('');
 $('horses').innerHTML=rows.filter(r=>(filter==='Tous'||r.status===filter)&&r.name.toLowerCase().includes(query))
 .sort((a,b)=>tabs.indexOf(a.status)-tabs.indexOf(b.status)||(a.e?.start||0)-(b.e?.start||0))
 .map(({name,i,e,status})=>`<button class="horse" data-horse="${i}" style="--c:${e?colors[e.type]:'#a1aec1'}"><span class="avatar">${name[0]}</span><strong>${name}</strong><span>${e?types[e.type]+' · '+e.space.label+'<small>'+period(e)+'</small>':'Aucune activité prévue'}</span><span class="status" style="--c:${status==='En cours'?colors[0]:status==='À venir'?colors[1]:'#a1aec1'}">${status}</span>${icon('right')}</button>`).join('')||'<p>Aucun cheval pour cette sélection.</p>';
}
function modal(title,html){
 $('content').innerHTML=`<small>Simulation · ${clock(hour)}</small><h2 id="modalTitle">${title}</h2>${html}`;
 if(!$('detail').open)$('detail').showModal();
 $('detail').scrollTop=0;
}
const list=items=>items.map(eventRow).join('')||'<p>Aucun créneau.</p>';
document.addEventListener('click',event=>{
 const button=event.target.closest('button');
 if(!button)return;
 const d=button.dataset;
 if(d.event!==undefined){
 const e=events[d.event];
 modal(e.name,`<p>${e.horse===null?'Client · Cheval non renseigné':'Cheval'} </p><b>${types[e.type]} · ${e.space.label}</b><p>${period(e)} · ${state(e)}</p>`+(e.horse!==null?`<button class="legend" data-horse="${e.horse}">Voir la journée de ${e.name} ${icon('right')}</button>`:'')+`<button class="legend" data-space="${e.space.id}">Voir les horaires de l’espace ${icon('right')}</button>`);
 }
 if(d.space!==undefined){
 const s=spaces[d.space];
 modal(place(s),`<p>Ouverture de ${clock(s.open)} à ${clock(s.close)} · ${available(s)?'Libre':hour<s.open||hour>=s.close?'Fermé':'Occupé'}</p>`+list(events.filter(e=>e.space===s)));
 }
 if(d.type!==undefined)modal(types[d.type],list(events.filter(e=>e.type===+d.type)));
 if(d.horse!==undefined)modal(names[d.horse],list(events.filter(e=>e.horse===+d.horse)));
 if(d.filter){filter=d.filter;drawHorses()}
 if(d.action==='hours'||d.action==='free'){
 const free=d.action==='free';
 modal(free?'Espaces libres':'Horaires des écuries',(free?'':'<p>Ouverture générale de 07:00 à 21:00</p>')+(spaces.filter(s=>!free||available(s)).map(s=>`<button class="legend" data-space="${s.id}">${place(s)}<b>${clock(s.open)} – ${clock(s.close)}</b></button>`).join('')||'<p>Aucun espace libre.</p>'));
 }
 if(d.action==='running')modal('Activités en cours',list(events.filter(ongoing)));
 if(d.action==='roster'){filter='Tous';$('search').value='';drawHorses();$('search').focus();$('tabs').scrollIntoView({block:'center'})}
});
$('time').oninput=()=>{render();centerTime()};
$('group').onchange=()=>{drawGrid();centerTime()};
$('search').oninput=drawHorses;
window.addEventListener('resize',centerTime);
drawChart();
render();
centerTime();
