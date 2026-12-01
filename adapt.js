// adapt.js : adaptation automatique du calendrier. Chargé APRÈS plan2.js.
// Rien n'est enregistré : tout est recalculé à chaque affichage, donc cocher
// une séance après coup annule le déplacement.
"use strict";
(function(){
 if(typeof plan!=="function"||typeof renderAll!=="function")return;
 const FROM="2026-11-28"; // les jours d'avant ne sont jamais comptés comme ratés
 const KEYS=["ss","vo2","short","ou"];
 const _plan=plan;
 const day=k=>{const a=k.split("-");return mk(+a[0],+a[1]-1,+a[2])};
 const add=(k,n)=>iso(addD(day(k),n));
 const mon=k=>iso(monday(day(k)));
 const nowKey=()=>iso(new Date());
 const short=k=>{const d=day(k);return JF[d.getDay()]+" "+d.getDate()};
 const isKey=p=>KEYS.includes(p.kind);
 let cache=null;

 function compute(){
  const today=nowKey(),orig={},get=k=>orig[k]||(orig[k]=_plan(day(k)));
  const moved={},missed={},light={};
  const hardAt=k=>k>=iso(START)&&(isKey(get(k))&&!missed[k]||!!moved[k]||S.grp[k]==="hard");
  const results=[]; // séances clés passées, dans l'ordre : true = faite
  const last=add(today,14);
  for(let k=FROM;k<=last&&k<=iso(END);k=add(k,1)){
   // séance déplacée arrivée à échéance
   if(moved[k]&&k<today){const ok=!!DONE[k];results.push({k,ok});if(!ok)missed[k]="drop"}
   else if(isKey(get(k))&&k<today){
    if(DONE[k])results.push({k,ok:true});
    else{
     missed[k]="drop";
     let to=null;
     for(let c=add(k,1);mon(c)===mon(k);c=add(c,1)){
      if(day(c).getDay()===3||isKey(get(c))||get(c).kind==="rest"||moved[c]||S.grp[c])continue;
      if(hardAt(add(c,-1))||hardAt(add(c,1)))continue; // 48 h entre deux séances dures
      to=c;break}
     if(to&&!light[mon(k)]){moved[to]={from:k,p:get(k)};missed[k]=to}
     else results.push({k,ok:false});
    }
   }
   // deux séances clés ratées de suite : semaine suivante allégée
   const n=results.length;
   if(n>1&&!results[n-1].ok&&!results[n-2].ok)light[add(mon(results[n-1].k),7)]=true;
  }
  return{today,moved,missed,light};
 }
 const state=()=>cache&&cache.today===nowKey()?cache:(cache=compute());

 function lighter(p,why){
  const w=x=>Math.round(x*(window.planFTP||S.ftpHT)/220)+" W",vo=p.kind==="vo2"||p.kind==="short";
  const title=vo?"Allégée : VO2 4 × 2 min à "+w(240):"Allégée : Sweet Spot 2 × 8 min à "+w(195);
  const txt=vo?"4 × 2 min à "+w(240)+" — récup 2 min à "+w(115)+", puis facile":"2 × 8 min à "+w(195)+" — récup 4 min à "+w(120)+", puis facile";
  return{...p,title,main:[[50,txt]],dur:50,ht:null,nv:true,warm:WARM.doc?"doc":p.warm,adj:true,ovr:true,over:why}}

 plan=function(d){
  const k=iso(d);let p=_plan(d);
  if(k<FROM||d>END||S.grp[k])return p;
  const st=state(),m=st.moved[k],x=st.missed[k];
  if(m)p={...m.p,ht:null,adj:true,ovr:true,mv:true,over:"séance de "+short(m.from)+" déplacée ici (non faite)"};
  else if(x)return{...p,adj:true,ovr:true,ms:true,over:x==="drop"?"séance ratée, non rattrapée":"séance ratée, déplacée à "+short(x)};
  if(isKey(p)&&k>=st.today&&!DONE[k]){
   if(st.light[mon(k)])return lighter(p,"deux séances clés ratées de suite, semaine allégée");
   for(let i=1;i<=2;i++){const j=add(k,-i);if(j>=FROM&&DONE[j]&&+RPE[j]>=9)return lighter(p,"RPE "+RPE[j]+" "+short(j)+", séance réduite")}
  }
  return p};

 const css=document.createElement("style");
 css.textContent=".cell.mv{outline:2px dashed currentColor;outline-offset:-3px}.cell.ms{opacity:.45}.cell.ms .num{text-decoration:line-through}";
 document.head.appendChild(css);

 const _grid=renderGrid,_card=renderCard;
 renderCard=function(){cache=null;window.planFTP=(mode||dmode(sel))==="ht"?S.ftpHT:S.ftpExt;try{_card()}finally{window.planFTP=0}};
 renderGrid=function(){cache=null;_grid();
  document.querySelectorAll("#grid [data-date]").forEach(b=>{if(b.disabled)return;const p=plan(day(b.dataset.date));
   if(p.mv){b.classList.add("mv");b.title="Séance déplacée"}if(p.ms){b.classList.add("ms");b.title="Séance ratée"}})};

 // le RPE change le plan : on redessine le calendrier
 document.addEventListener("click",e=>{if(e.target.closest("button[data-r]"))renderGrid()});
 // appli restée ouverte : on la recharge dès que la date change
 const opened=nowKey(),roll=()=>{if(!document.hidden&&nowKey()!==opened)location.reload()};
 document.addEventListener("visibilitychange",roll);setInterval(roll,60000);

 renderAll();
})();
