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
// Maquette autonome. Les activités autorisées peuvent se chevaucher.
const palette=['#6edcb4','#c3a2ff','#ffbf70'];
const kinds=['Ouverture','Longe','Liberté'];
const spaces=[
 ['Écuries','clock',[7,21]],
 ['Carrière','arena',[8,20],[8,12],[13,16]],
 ['Manège','roof',[7,21],[14,18],[9,11]],
 ['Maison','park',[8,18]],
 ['Grande voie','park',[9,19]],
 ['Beudot','park',[8,18]]
].map(([label,symbol,...slots],id)=>({label,symbol,slots,id}));
const horses=[
 ['Iris','Travail sur le plat',false],['Tornado','Longe',true],['Pépite','Liberté',false],
 ['Saphir','Paddock',true],['Opale','Marche en main',false],['Fidji','Cours',false],
 ['Roxane','Repos',false],['Bambou','Paddock',false],['Jazz','Repos',false]
];
const clock=h=>String(Math.floor(h)).padStart(2,'0')+':'+String(Math.round(h%1*60)).padStart(2,'0');
const period=slot=>slot.map(clock).join(' – ');
const place=s=>(s.symbol==='park'?'Paddock ':'')+s.label;
const active=slot=>slot&&slot[0]<=hour&&hour<slot[1];
const pct=h=>(h-7)*100/14+'%';
const filters=['Tout','Longe','Liberté','Paddocks'];
let hour,group=0,filter='Tous';
function render(){
 hour=Number($('time').value)/60;
 $('now').value=clock(hour);
 $('time').setAttribute('aria-valuetext',clock(hour));
 const opened=spaces.slice(1).filter(s=>active(s.slots[0]));
 const general=spaces[0].slots[0];
 const cards=[
 ['clock','Écuries',active(general)?'Ouvertes':'Fermées',period(general),0],
 ['map','Espaces ouverts',opened.length+' / 5','Carrière, manège et paddocks',0],
 ...[1,2].map(k=>{
  const current=spaces.find(s=>active(s.slots[k]));
  const next=spaces.filter(s=>s.slots[k]?.[0]>hour).sort((a,b)=>a.slots[k][0]-b.slots[k][0])[0];
  return ['horse',kinds[k],current?.label||'Hors plage',current?'Jusqu’à '+clock(current.slots[k][1]):next?next.label+' à '+clock(next.slots[k][0]):'Fin des plages du jour',k];
 })
 ];
 $('stats').innerHTML=cards.map(([symbol,title,val,sub,c],i)=>`<button class="metric" data-card="${i}" style="--c:${palette[c]}"><span>${icon(symbol)}</span><div><small>${title}</small><strong>${val}</strong><small>${sub}</small></div></button>`).join('');
 drawGrid();
 const changes=spaces.flatMap(s=>s.slots.flatMap((slot,k)=>slot.map((time,i)=>({s,k,time,i})))).filter(e=>e.time>hour).sort((a,b)=>a.time-b.time);
 $('count').textContent=changes.length;
 $('next').innerHTML=changes.map(({s,k,time,i})=>`<button class="event" data-space="${s.id}" style="--c:${palette[k]}"><time>${clock(time)}</time><span><b>${place(s)}</b><small>${k?(i?'Fin':'Début')+' · '+kinds[k]:i?'Fermeture':'Ouverture'}</small></span>${icon('right')}</button>`).join('')||'<p>Fin de journée.</p>';
}
function drawGrid(){
 $('filters').innerHTML=filters.map((f,i)=>`<button data-group="${i}" aria-pressed="${group===i}">${f}</button>`).join('');
 const axis=Array.from({length:15},(_,i)=>`<span style="left:${pct(i+7)}">${i+7}h</span>`).join('');
 const shown=spaces.filter(s=>!group||(group===3?s.symbol==='park':s.slots[group]));
 $('grid').innerHTML=`<div class="lane"><div class="space" style="height:34px">Espaces</div><div class="axis">${axis}</div></div>`+shown.map(s=>{
 const tracks=s.slots.map((slot,k)=>{
 if(k&&group&&group!==k)return '';
 const [a,b]=slot;
 const title=place(s)+' · '+kinds[k]+' · '+period(slot);
 return `<div class="track"><button class="block" data-space="${s.id}" aria-label="${title}" style="left:${pct(a)};width:${(b-a)*100/14}%;--c:${palette[k]}">${k&&b-a>2?kinds[k]+' · ':''}${period(slot)}</button></div>`;
 }).join('');
 return `<div class="lane"><button class="space" data-space="${s.id}">${icon(s.symbol)}<span>${s.label}<small>${s.symbol==='park'?'Paddock · ':''}${active(s.slots[0])?'Ouvert':'Fermé'}${s.id===0?'es':s.id===1?'e':''}</small><small class="hours">${period(s.slots[0])}</small></span></button><div class="tracks">${tracks}</div></div>`;
 }).join('')+`<div class="pin" style="left:calc(var(--name) + (100% - var(--name)) * ${(hour-7)/14} - 1px)"></div>`;
 centerTime();
}
function centerTime(){
 const pin=$('grid').querySelector('.pin'),scroll=$('scroll');
 $('hint').hidden=scroll.scrollWidth<=scroll.clientWidth;
 const label=$('grid').querySelector('.space').offsetWidth;
 scroll.scrollLeft=pin.offsetLeft-label-(scroll.clientWidth-label)*.45;
}
const status=h=>h[1]==='Repos'?'Repos':h[2]?'Fait':'À faire';
function drawHorses(){
 const query=$('search').value.trim().toLowerCase();
 const tabs=['Tous','À faire','Fait','Repos'];
 $('tabs').innerHTML=tabs.map(t=>`<button data-filter="${t}" aria-pressed="${filter===t}">${t} · ${horses.filter(h=>t==='Tous'||status(h)===t).length}</button>`).join('');
 $('horses').innerHTML=horses.map((h,i)=>{
 const [name,task,done]=h;
 if((filter!=='Tous'&&status(h)!==filter)||!name.toLowerCase().includes(query))return '';
 const rest=task==='Repos';
 return `<button class="horse" data-horse="${i}" style="--c:${rest?'#a1aec1':done?palette[0]:'#86baff'}"><span class="avatar">${name[0]}</span><strong>${name}</strong><span>${task}</span><span class="status">${status(h)}</span>${icon('right')}</button>`;
 }).join('')||'<p>Aucun cheval pour cette sélection.</p>';
}
function modal(title,html){
 $('content').innerHTML=`<small>Simulation · ${clock(hour)}</small><h2 id="modalTitle">${title}</h2>${html}`;
 if(!$('detail').open)$('detail').showModal();
}
function showSpace(s){
 modal(place(s),s.slots.map((slot,k)=>`<div class="legend"><i style="--c:${palette[k]}"></i>${kinds[k]}<b>${period(slot)}</b></div>`).join(''));
}
document.addEventListener('click',event=>{
 const d=event.target.closest('button')?.dataset;
 if(!d)return;
 if(d.group!==undefined){group=+d.group;drawGrid()}
 if(d.space!==undefined)showSpace(spaces[d.space]);
 if(d.card==='0')showSpace(spaces[0]);
 if(+d.card>0){
 const k=d.card-1;
 modal(k?kinds[k]:'Horaires des espaces',spaces.slice(1).filter(s=>s.slots[k]).map(s=>`<button class="legend" data-space="${s.id}">${place(s)}<b>${period(s.slots[k])}</b></button>`).join(''));
 }
 if(d.filter){filter=d.filter;drawHorses()}
 if(d.horse!==undefined){
 const h=horses[d.horse];
 modal(h[0],`<p>${h[1]} · ${status(h)}</p>`+(h[1]==='Repos'?'':`<button class="legend" data-toggle="${d.horse}">${h[2]?'Remettre à faire':'Marquer comme fait'}</button><p>Essai temporaire, réinitialisé au rechargement.</p>`));
 }
 if(d.toggle!==undefined){
 const h=horses[d.toggle];h[2]=!h[2];$('detail').close();drawHorses();
 }
});
$('time').oninput=render;
$('search').oninput=drawHorses;
window.addEventListener('resize',centerTime);
render();
drawHorses();
