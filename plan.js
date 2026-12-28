// plan.js : moteur unique du plan (calendrier, puissances, adaptation, forme, bibliothèque). Aucun affichage ici.
"use strict";
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const mk=(y,m,d)=>new Date(y,m,d);
const iso=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const parse=s=>{const a=s.split("-").map(Number);return mk(a[0],a[1]-1,a[2])};
const addD=(d,n)=>mk(d.getFullYear(),d.getMonth(),d.getDate()+n);
const START=mk(2026,9,5),END=mk(2027,5,30);
const JF=["dimanche","lundi","mardi","mercredi","jeudi","vendredi","samedi"];
const MF=["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
const DK=["lun","mar","mer","jeu","ven","sam","dim"],DL=["Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi","Dimanche"];
const weekIdx=d=>Math.floor(Math.round((mk(d.getFullYear(),d.getMonth(),d.getDate())-START)/864e5)/7);
const monday=d=>addD(d,-((d.getDay()+6)%7));
function phaseOf(w){if(w<=5)return{p:1,i:w,n:"Phase 1 · Base"};if(w<=10)return{p:2,i:w-6,n:"Phase 2 · Stage"};if(w<=12)return{p:"F",i:w-11,n:"Fêtes"};if(w<=20)return{p:3,i:w-13,n:"Phase 3 · Seuil"};if(w<=28)return{p:4,i:w-21,n:"Phase 4 · Spécifique"};return{p:5,i:w-29,n:"Phase 5 · Affûtage"}}
const S={ftpHT:220,ftpExt:230,pma:240,waxType:"immersion",waxKm:300,kjBudget:4000,seuilStage:0,seuilStageFrom:"2026-11-30",wax:null,days:{},over:{}};
const SICK_OVER={
 "2026-11-17":{spec:{kind:"ss",title:"Seuil léger (reprise)",main:["3 × 5 min à {85%} — récup 3 min à {55%}"],warm:"th",dur:30,hard:true,note:"Reprise après maladie : réduit en volume et en intensité, pas à fond."}},
 "2026-11-19":{spec:{kind:"vo2",title:"VO2 léger (reprise)",main:["3 × 2 min à {120%} — récup 3 min à {55%}"],warm:"vo2",dur:40,hard:true,note:"Reprise après maladie : volume réduit."}},
 "2026-11-20":{spec:{kind:"easy",title:"Facile 30 min",main:["30 min à {50%}–{60%}, jambes souples."],warm:"easy",dur:30,hard:false,note:"Reprise après maladie."}},
 "2026-11-21":{spec:{kind:"endu",title:"Sortie tranquille",main:["75 min à {60%}–{68%}, sans forcer."],warm:"easy",dur:75,hard:false,note:"Reprise après maladie : si la forme n'est pas là, écourte."}},
 "2026-11-22":{spec:{kind:"endu",title:"Endurance réduite",main:["90 min à {62%}–{68%} (Zone 2), régulier."],warm:"easy",dur:90,hard:false,note:"Reprise après maladie."}}
};
// ---- tokens
const W=(f,p)=>Math.round(f*p/100),W5=(f,p)=>Math.round(f*p/500)*5;
function ex(s,f){return esc(s).replace(/\{~(\d+)%\}/g,(m,p)=>W5(f,+p)+" W").replace(/\{(\d+)%\}/g,(m,p)=>W(f,+p)+" W").replace(/\{P(\d+)%\}/g,(m,p)=>W5(S.pma*f/S.ftpExt,+p)+" W")}
const isBonus=(d,p)=>!!p.bonus||(d.getDay()===1||d.getDay()===5)&&p.kind==="easy";
// ---- warm / cool
const WARM={
 vo2:{min:16,steps:[["0:00","5 min facile à {~50%} → {~59%}"],["5:00","5 min progressif {~64%} → {~77%}"],["10:00","3 × 20 s accélérations à {~114%}, {~127%}, {~141%} (une par cycle), récup 1 min 40 à {~55%}"]],note:"Sors du mode ERG pour les accélérations (ou lance-les à la main).",cool:[10,"10 min à {~50%}–{~55%}, souple"]},
 th:{min:10,steps:[["0:00","3 min à {~55%}"],["3:00","4 min à {~68%}"],["7:00","3 min à {~77%}"]],cool:[5,"5 min à {~50%}–{~55%}"]},
 easy:{min:0,steps:[["0:00","Démarre souple : 10 premières min ≤ {~55%}"]],cool:[0,""]},
 none:{min:0,steps:[],cool:[0,""]}};
// ---- main builders
const sb=(n,m,p,r)=>[n*m+(n-1)*r,`${n} × ${m} min à {${p}%} — récup ${r} min à {55%}`];
const v2=(n,m,p)=>sb(n,m,p,m<=2?3:m<=3?3:4);
const v1=(n,p)=>[n*1+(n-1)*2,`${n} × 1 min à {${p}%} — récup 2 min à {55%}`];
const pm=(n,m,p,r)=>[n*m+(n-1)*r,`${n} × ${m} min à {P${p}%} — récup ${r} min à {55%}`];
const r3=(s,r)=>[Math.round(s*r*.75+(s-1)*5),`${s} × (${r} × 30 s à {125%} / 15 s à {50%}) — 5 min à {55%} entre séries`];
const blk=(a,p,r)=>[a.reduce((x,y)=>x+y,0)+(a.length-1)*r,`${a.join(" + ")} min à {${p}%} — récup ${r} min à {55%} entre blocs`];
const SO={
 ss:"Route plate ou longue montée douce (3–5 %). Vise la moyenne du bloc à ±5 % (±10 W), pas la valeur instantanée. Descente/plat = récup.",
 vo2:"Montée de 3–5 % de 2–4 min ou ligne droite vent de face. Récup en roue libre ou très facile en descente/demi-tour.",
 r3:"Faux plat montant 2–4 %, sans virage. Regarde la puissance moyenne de la série : ça compte plus que chaque pic."};
const T={sem:"Semaine de stage : séance en home trainer après 17h30. Si une seule séance clé est possible, garde celle-ci."};
function mkKey(kind,title,main,warm,note,so){const dur=Math.round((WARM[warm].min+main.reduce((a,m)=>a+m[0],0)+WARM[warm].cool[0])/5)*5;return{kind,title,main,warm,dur,note:note||"",so:so||"",hard:true,mode:"ht"}}
function key(w,dow){const{p,i}=phaseOf(w);const tue=dow===2;let light=false;
 if(p===1){light=i===5;
  if(tue){const t=[sb(4,8,90,3),sb(4,8,90,3),sb(4,8,95,3),sb(5,6,97,3),sb(6,5,100,3),sb(3,8,90,3)][i];return mkKey("ss",i<2?"Sweet spot":"Seuil",[t],"th",light?"Semaine allégée avant le stage.":"",SO.ss)}
  const th=[v2(6,2,110),v2(8,2,110),pm(5,3,95,3),pm(4,4,95,4),[34,"3 × (8 × 30 s à {P100%} / 30 s à {50%}) — 5 min à {55%} entre séries"],pm(4,3,92,3)][i];
  const tt=["VO2 · 2 min","VO2 · 2 min","PMA · 3 min","PMA · 4 min","PMA · 30/30","PMA · 3 min"][i];
  return mkKey("vo2",tt,[th],"vo2",i===5?"Semaine allégée avant le stage.":"",i===4?SO.r3:SO.vo2)}
 if(p===2){return tue?mkKey("ss","Seuil",[[sb(3,8,95,3),sb(5,5,100,3),sb(4,6,100,3),sb(3,8,98,3),sb(4,8,95,3)][i]],"th",T.sem,SO.ss):mkKey("vo2","PMA",[[pm(4,3,95,3),pm(5,3,95,3),pm(3,3,95,3),pm(4,4,93,4),pm(5,3,97,3)][i]],"vo2",T.sem,SO.vo2)}
 if(p===3){light=i===3||i===7;
  if(tue){const t=light?sb(3,8,90,3):sb(2,15,97,4);return mkKey("ss",light?"Sweet spot":"Seuil",[t],"th",light?"Semaine allégée.":"",SO.ss)}
  const l=[[pm(5,3,97,3),"PMA · 3 min"],[[34,"3 × (8 × 30 s à {P100%} / 30 s à {50%}) — 5 min à {55%} entre séries"],"PMA · 30/30"],[pm(4,4,97,4),"PMA · 4 min"],[v1(5,120),"VO2 court"],[pm(6,3,97,3),"PMA · 3 min"],[[34,"3 × (8 × 30 s à {P102%} / 30 s à {50%}) — 5 min à {55%} entre séries"],"PMA · 30/30"],[pm(5,4,97,4),"PMA · 4 min"],[v1(5,120),"VO2 court"]][i];
  return mkKey(l[1].includes("30/30")?"vo2":"vo2",l[1],[l[0]],"vo2","",l[1].includes("30/30")?SO.r3:SO.vo2)}
 if(p===4){light=i===3||i===7;
  if(tue){const t=[sb(4,8,100,3),sb(5,6,102,3),sb(5,8,100,3),sb(3,8,90,3),sb(5,8,100,3),sb(6,6,102,3),sb(4,8,102,3),sb(3,8,90,3)][i];return mkKey("ss",i===3||i===7?"Sweet spot":"Seuil",[t],"th",light?"Semaine allégée.":"",SO.ss)}
  const t=[pm(4,4,97,4),pm(5,4,95,4),pm(5,4,97,4),v1(5,120),pm(5,4,98,4),pm(6,4,95,4),pm(5,4,100,4),v1(5,120)][i];return mkKey("vo2",i===3||i===7?"VO2 court":"PMA · 4 min",[t],"vo2","",SO.vo2)}
 if(p===5){light=i===3||i===7;
  if(tue){const t=i===3?sb(3,8,90,3):i===7?sb(3,6,98,3):sb(4,8,102,3);return mkKey("ss",i===7?"Seuil · affûtage":"Seuil",[t],"th",i===7?"Dernier effort de qualité avant l'objectif : reste frais.":"",SO.ss)}
  const t=[pm(4,4,98,4),pm(4,4,98,4),pm(5,4,98,4),v1(5,120),pm(5,4,100,4),pm(5,4,100,4),pm(4,4,98,4),pm(3,3,95,3)][i];
  return mkKey("vo2",i===3?"VO2 court":"PMA",[t],"vo2","",SO.vo2)}
}
function easyD(title,dur,txt,kind,hard,note,so,ht){return{kind:kind||"easy",title,dur,main:[[dur,txt]],warm:"easy",note:note||"",so:so||"",hard:!!hard,mode:"ext",ht:ht||null}}
function base(d){const w=weekIdx(d),dow=d.getDay();
 if(d<START||d>END)return{kind:"free",title:"Hors plan",dur:0,main:[],warm:"none",note:"",so:"",hard:false,mode:"ext"};
 const{p,i}=phaseOf(w);
 if(p==="F"&&dow!==1&&dow!==3&&dow!==5)return{kind:"free",title:"Fêtes · sortie plaisir",dur:90,main:[[90,"Sortie libre à l'envie, ≤ {75%}. Si tu as envie d'une séance : 4 × 8 min à {90%}, récup 3 min."]],warm:"easy",note:"2 semaines pour souffler. Ne cherche pas la perf.",so:"",hard:false,mode:"ext"};
 if(dow===1)return easyD("Sortie tranquille 45 min",45,"45 min à {50%}–{60%} FTP (RPE 1–2), jambes souples, cadence libre.","easy",false,"Sortie tranquille : aucune obligation, écourte ou repose-toi si tu es fatigué.","Rien de spécial : roule tranquille, relief faible.");
 if(dow===3)return{kind:"rest",title:"Pas de vélo",dur:0,main:[],warm:"none",note:"Jour de récupération complet.",so:"",hard:false,mode:"ext"};
 if(dow===2||dow===4){const k=key(w,dow);return k}
 if(dow===5)return easyD("Sortie tranquille 45 min",45,"45 min à {50%}–{60%} FTP (RPE 1–2), jambes souples, cadence libre.","easy",false,"Sortie tranquille : aucune obligation, écourte ou repose-toi si tu es fatigué.","Rien de spécial : roule tranquille, relief faible.");
 const light=(p===3||p===4||p===5)&&(i===3||i===7);
 if(dow===6){let dur,txt,hard=false,ht;
  if(p===1||p===2){dur=105;txt="Sortie vallonnée. Dans les côtes ≤ {90%}, plat et descente tranquilles à {62%}–{70%}.";ht={dur:75,m:[[75,"5 × 6 min à {93%}, récup 3 min à {55%}"]]}}
  else if(light){dur=90;txt="Sortie tranquille, relief libre, ≤ {80%}.";}
  else if(p===3){dur=120;hard=i%2===1;txt=hard?"Sortie vallonnée, côtes libres. Une côte à fond de 5–8 min (effort maximal tenable).":"Sortie vallonnée, côtes libres au feeling, ≤ {95%}.";ht={dur:75,m:[[75,"5 × 6 min à {92%}, récup 3 min à {55%}"]]}}
  else if(p===4){dur=135;hard=true;txt="Sortie vallonnée : 3 côtes de 6–8 min à {92%}, le reste tranquille.";ht={dur:80,m:[[80,"3 × 8 min à {92%}, récup 4 min à {55%}"]]}}
  else{dur=i===7?90:135;hard=i!==7;txt=i===7?"Optionnel : 2 × 6 min à {105%} sur une belle côte, sinon tranquille.":(i%2===1?"Sortie vallonnée avec 3 côtes de 6–8 min à {100%}, récup en descente.":"Sortie vallonnée, côtes libres au feeling, ≤ {95%}.");ht={dur:80,m:[[80,"3 × 8 min à {100%}, récup 4 min à {55%}"]]}}
  return easyD("Sortie vallonnée",dur,txt,hard?"hill":"endu",hard,"",
   "Profite de ton terrain en Suisse Normande : relief libre, regarde la puissance moyenne dans les côtes plutôt que les pics.",ht)}
 if(dow===0){const dur=(p===1||p===2)?120:light?90:150;
  return easyD("Endurance",dur,`${dur>=120?Math.floor(dur/60)+" h"+(dur%60?" "+dur%60:""):dur+" min"} à {62%}–{70%} (Zone 2), régulier. FC 130–150 indicative : pilote aux watts.`,"endu",false,"Si tu es sous 135 W en trainer, remonte un peu : vise 135–155 W.","Reste en zone 2 même dans les petites bosses ; relance en douceur.",{dur:Math.min(dur,90),m:[[Math.min(dur,90),"90 min découpées en blocs de 10 min pour ne pas t'ennuyer.\nDans chaque bloc : Zone 2 à {62%}–{70%}, et à la 8e minute un petit sursaut de 20 s à {~115%}, puis retour tout de suite en Zone 2. Toutes les 30 min : 2 min de cadence haute (100–110 rpm) toujours en Zone 2. Pas besoin de dépasser 90 min."]]})}
 return null}
function plan0(d){const k=iso(d),b=base(d),o=S.over[k];
 if(o&&o.spec){const sp=o.spec;const kind=sp.kind||"custom";const warm=WARM[sp.warm]?sp.warm:(kind==="vo2"||kind==="short"?"vo2":(kind==="ss"||kind==="ou")?"th":"none");
  const main=(sp.main||[]).map(s=>[0,String(s)]);
  return{kind:["ss","vo2","short","ou","easy","rest","free","endu","hill"].includes(kind)?kind:"free",title:sp.title||b.title,dur:+sp.dur||0,main,warm,note:sp.note||"",so:sp.so||b.so||"",hard:!!sp.hard,mode:b.mode,over:o.reason||"Modifié par Claude",ovr:true}}
 return b}
S.grp=(function(){try{return JSON.parse(localStorage.getItem("plan4wkg-grp"))||{}}catch(e){return {}}})();
function plan(d){const k=iso(d),g=S.grp[k];
 if(d<START||d>END)return plan0(d);
 const b=base(d),keyDay=["ss","vo2","short","ou"].includes(b.kind);
 if(g){const hard=g==="hard";const m=[[0,hard?"Compte comme une séance clé.":"Compte comme une sortie facile."]];
  if(hard)m.push([0,"La prochaine séance clé dans les 48 h devient une sortie facile de 45 min."]);
  if(keyDay)m.push([0,"Séance du jour sautée, sans rattrapage."]);
  return{kind:"group",title:hard?"Sortie de groupe soutenue":"Sortie de groupe tranquille",dur:120,main:m,warm:"none",note:"",so:"",hard:hard,mode:"ext",adj:true}}
 let p=plan0(d);
 if(["ss","vo2","short","ou"].includes(p.kind)){for(let i=1;i<=2;i++){if(S.grp[iso(addD(d,-i))]==="hard"){
   return{kind:"easy",title:"Facile 45 min",dur:45,main:[[45,"45 min à {50%}–{60%}, jambes souples."]],warm:"easy",note:"Sortie de groupe soutenue il y a moins de 48 h : séance clé remplacée. Si les jambes sont vraiment bonnes, tu peux la faire quand même.",so:"Rien de spécial : roule tranquille.",hard:false,mode:"ext",ovr:true,over:"sortie de groupe soutenue récemment",adj:true}}}}
 if(!p.ovr&&p.kind==="ss")p=seuilProgression(p,d);
 return p}
// ---- profil sprinteur/explosif : on reconstruit d'abord le seuil 1 (tempo/sweet spot) avant de remonter vers le seuil 2 (seuil pur).
// La PMA/VO2 ne change pas (déjà travaillée haut, profil explosif). Progression très lente, par paliers de 2 semaines à partir du 30 nov 2026.
// n = nb de blocs, m = durée du bloc (min), r = récup (min) : la durée des blocs s'allonge en même temps que l'intensité monte.
// Progression PILOTÉE À LA MAIN par Claude via S.seuilStage (réglages), sur la base de ton bilan hebdo — pas sur le calendrier.
const SEUIL_TABLE=[
 // Phase A : puissance fixe à 85% (sweet spot), seule la durée du bloc monte, très lentement.
 {pct:85,n:3,m:8,r:3,lbl:"SS 85% · 8 min"},
 {pct:85,n:3,m:9,r:3,lbl:"SS 85% · 9 min"},
 {pct:85,n:3,m:10,r:3,lbl:"SS 85% · 10 min"},
 {pct:85,n:3,m:11,r:3,lbl:"SS 85% · 11 min"},
 {pct:85,n:3,m:12,r:3,lbl:"SS 85% · 12 min"},
 {pct:85,n:3,m:13,r:3,lbl:"SS 85% · 13 min"},
 {pct:85,n:3,m:14,r:3,lbl:"SS 85% · 14 min"},
 {pct:85,n:3,m:15,r:3,lbl:"SS 85% · 15 min"},
 // Phase B : durée stabilisée à 15 min (ou 2 blocs un peu plus longs), c'est la puissance qui monte maintenant.
 {pct:88,n:3,m:15,r:3,lbl:"SS 88% · 15 min"},
 {pct:91,n:3,m:15,r:4,lbl:"SS 91% · 15 min"},
 {pct:94,n:2,m:15,r:4,lbl:"Seuil 94% · 15 min"},
 {pct:97,n:2,m:15,r:4,lbl:"Seuil 97% · 15 min"}
]; // au-delà : retour aux valeurs normales du plan (seuil plein, déjà codées plus haut)
// On démarre déjà à 85% / 8 min (confortable), on allonge d'abord la durée jusqu'à 15 min, puis seulement là on monte la puissance.
function seuilProgression(p,d){
 const st=+S.seuilStage||0;
 if(iso(d)<(S.seuilStageFrom||"2026-11-30"))return p;
 if(st>=SEUIL_TABLE.length)return p; // palier terminé, le plan normal reprend tel quel
 const{pct,n,m,r,lbl}=SEUIL_TABLE[st];
 const[dur,txt]=sb(n,m,pct,r);
 return{...p,main:[[dur,txt]],dur,title:lbl,note:(p.note?p.note+" · ":"")+`Progression ciblée seuil 1 → seuil 2 : palier "${lbl}" (${pct}% FTP, ${n}×${m} min) — niveau ${st+1}/${SEUIL_TABLE.length}.`};
}
// ---- carbs
function carbs(p){const d=p.dur;if(!d||p.kind==="rest")return null;const h=d/60;let lo,hi,txt;
 if(p.hard){if(d<45){lo=hi=0}else if(d<75){lo=hi=30/h}else if(d<120){lo=30;hi=45}else if(d<150){lo=45;hi=60}else{lo=60;hi=90}}
 else{if(d<60){lo=hi=0}else if(d<150){lo=30;hi=45}else{lo=45;hi=60}}
 const tl=Math.round(lo*h),th=Math.round(hi*h);
 const during=hi===0?"Rien nécessaire, de l'eau suffit.":(d<75&&p.hard?`≈ 30 g en tout (1 banane ou 1 bidon à 6 %)`:`${lo}–${hi} g/h, soit ${tl}–${th} g en tout`);
 const u=hi?`Repère : 1 banane ≈ 25 g · 1 barre ≈ 30 g · 1 bidon 500 ml à 6 % ≈ 30 g. Prends par petites gorgées/bouchées toutes les 15–20 min.`:"";
 const before=p.hard?"Repas riche en glucides 2–3 h avant. Ne fais pas de séance clé à jeun.":(d>=120?"Repas glucidique 2–3 h avant ou petit encas 1 h avant.":"Mange normalement, pas de besoin spécial.");
 const after=(p.hard||d>=120)?"Dans l'heure : glucides + protéines (ex. yaourt + banane + pain).":"Repas normal.";
 return{during,u,before,after,tl,th}}
// ---- wax
const WAX={immersion:{n:"Chaîne en bain de cire (immersion)",km:300},drip:{n:"Cire à goutter",km:150}};
function waxState(){const w=S.wax;if(!w||!w.setAt)return null;let km=+w.baseKm||0;Object.keys(S.days).forEach(k=>{if(k>w.setAt&&S.days[k]&&S.days[k].km)km+=+S.days[k].km||0});return{km:Math.round(km),date:w.setAt}}
const dmode=d=>[0,2,4,5].includes(d.getDay())?"ht":"ext";
function hm(m){return m>=60?Math.floor(m/60)+" h"+(m%60?" "+String(m%60).padStart(2,"0"):""):m+" min"}
const LS={get(k,d){try{const r=localStorage.getItem(k);return r?JSON.parse(r):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
let DONE=LS.get("plan4wkg-done",{}),KM=LS.get("plan4wkg-km",{}),RPE=LS.get("plan4wkg-rpe",{});
{const st=LS.get("plan4wkg-set",{});["ftpHT","ftpExt","pma","waxKm","kjBudget"].forEach(k=>{if(+st[k]>0)S[k]=+st[k]});if(st.seuilStage!=null)S.seuilStage=+st.seuilStage||0;if(/^\d{4}-\d\d-\d\d$/.test(st.seuilStageFrom||""))S.seuilStageFrom=st.seuilStageFrom;if(WAX[st.waxType])S.waxType=st.waxType}
S.wax=LS.get("plan4wkg-wax",null);S.over=LS.get("plan4wkg-over",{});
if(LS.get("plan4wkg-v",0)!==2){S.over={};LS.set("plan4wkg-over",{});LS.set("plan4wkg-v",2)}
{const SICK_V=3,sv=+LS.get("plan4wkg-sickv",0)||0;Object.keys(SICK_OVER).forEach(k=>{if(!(k in S.over)||(sv<SICK_V&&k==="2026-11-19"))S.over[k]=SICK_OVER[k]});LS.set("plan4wkg-sickv",SICK_V)}LS.set("plan4wkg-over",S.over);
let FORM=LS.get("plan4wkg-form",{});
let STRAVA=LS.get("plan4wkg-strava",{}),ACTIVITIES=LS.get("plan4wkg-activities",{});
function sync(){S.days={};Object.keys(DONE).forEach(k=>{S.days[k]={done:true,km:KM[k]||0}});Object.keys(KM).forEach(k=>{if(!S.days[k])S.days[k]={done:false,km:KM[k]}})}
const saveSet=()=>LS.set("plan4wkg-set",{ftpHT:S.ftpHT,ftpExt:S.ftpExt,pma:S.pma,waxType:S.waxType,waxKm:S.waxKm,kjBudget:S.kjBudget,seuilStage:S.seuilStage,seuilStageFrom:S.seuilStageFrom});
const TAG=k=>({group:"grp",ss:"ss",ou:"ss",vo2:"vo2",short:"vo2",hill:"ss",rest:"off"}[k]||"easy");
const LAB=k=>({ss:"Séance clé · seuil",ou:"Séance clé · seuil",vo2:"Séance clé · VO2",short:"Séance clé · VO2",hill:"Sortie avec efforts",group:"Sortie de groupe",endu:"Endurance",easy:"Facile",free:"Libre",rest:"Repos"}[k]||"");
const RV={ss:"7–8",ou:"7–8",vo2:"8–9",short:"8",hill:"6–7",endu:"3–4",easy:"2–3",free:"3–4",group:"3–7"};
const now=new Date(),today=mk(now.getFullYear(),now.getMonth(),now.getDate());
const clamp=d=>d<START?START:d>END?END:d;
let sel=clamp(today),view=mk(sel.getFullYear(),sel.getMonth(),1),mode=null;
function weekHours(d){const mon=monday(d),r={must:0,done:0,bonus:0};for(let i=0;i<7;i++){const dt=addD(mon,i);if(dt<START||dt>END)continue;const p=plan(dt),k=iso(dt),b=isBonus(dt,p),sd=ST_DUR(k),real=sd||(DONE[k]?p.dur:0);if(b)r.bonus+=real;else{if(!p.mvd)r.must+=p.dur||0;r.done+=real}}return r}
const ST_DUR=k=>Object.values(ACTIVITIES).filter(a=>a&&a.date===k).reduce((s,a)=>s+(+a.moving_time||0),0)/60;

// ---------- courbe de puissance critique (plafond des blocs) ----------
const r0=Math.round;
const sgn=n=>(n>0?"+":n<0?"−":"")+Math.abs(n);
const CPK="plan4wkg-cp";
  // Valeurs d'origine : ton test de puissance critique (2 min à 331 W, 10 min à 225 W) -> CP 199 W, W' 15,9 kJ.
  // Les meilleurs efforts Strava ne sont pas des efforts maximaux (sorties de groupe, séances à blocs) : ils sous-estiment la courbe.
  // Durée en secondes -> watts (extérieur).
  const DEF_REC = { 120: 331, 600: 225 };
  const REC_LABEL = { 120: "2 min", 180: "3 min", 300: "5 min", 600: "10 min", 1200: "20 min", 2700: "45 min" };
  const CPS = Object.assign({ rec: null, adj: 0 }, LS.get(CPK, {}));
  if (!CPS.rec || typeof CPS.rec !== "object") CPS.rec = Object.assign({}, DEF_REC);
  CPS.adj = +CPS.adj || 0;
  const saveCP = () => LS.set(CPK, { rec: CPS.rec, adj: CPS.adj });
  const CAP = 0.98, KMAX = 0.99, ADJ_MIN = -0.10, ADJ_MAX = 0.03;

  // Régression linéaire travail = CP × t + W' sur les records de 2 à 60 min.
  function fitCP(rec) {
    const pts = [];
    Object.keys(rec).forEach((k) => { const t = +k, p = +rec[k]; if (t >= 120 && t <= 3600 && p > 0) pts.push([t, t * p]); });
    if (pts.length < 2) return null;
    const n = pts.length;
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    pts.forEach((q) => { sx += q[0]; sy += q[1]; sxx += q[0] * q[0]; sxy += q[0] * q[1]; });
    const den = n * sxx - sx * sx;
    if (!den) return null;
    const cp = (n * sxy - sx * sy) / den, w = (sy - cp * sx) / n;
    return cp > 80 && cp < 400 && w > 4000 && w < 40000 ? { cp, w } : null;
  }
  function model() {
    const f = fitCP(CPS.rec);
    return f ? { cp: f.cp, w: f.w, ok: true } : { cp: S.ftpExt * 0.85, w: 15000, ok: false };
  }
  // Puissance maximale tenable (extérieur) sur un bloc de m minutes.
  const plim = (m) => { const c = model(); return c.cp + c.w / (60 * m); };
  const pctOf = (m, k) => Math.round((100 * k * plim(m)) / S.ftpExt);
  const capPct = (m) => Math.floor((100 * (CAP + Math.min(0, CPS.adj)) * plim(m)) / S.ftpExt);

  // Plafond : un bloc de 5 min ou plus ne dépasse jamais 98 % de la courbe pour sa durée.
  function capText(s) {
    return String(s).replace(/(\d+) × (\d+) min à \{(\d+)%\}/g, (m0, n, mm, pc) => {
      if (+mm < 5) return m0;
      const lim = capPct(+mm);
      return +pc > lim ? n + " × " + mm + " min à {" + lim + "%}" : m0;
    });
  }
  const _ex = ex;
  ex = function (s, f) { return _ex(capText(s), f); };
  if (typeof pctAvg === "function") {
    const _pa = pctAvg;
    pctAvg = function (main) { return _pa((main || []).map((m) => [m[0], capText(m[1])])); };
  }
  const _plan = plan;
  plan = function (d) {
    const p = _plan(d);
    try {
      const cut = (p.main || []).some((m) => capText(m[1]) !== m[1]) || ((p.ht && p.ht.m) || []).some((m) => capText(m[1]) !== m[1]);
      if (cut && !p.capNote) {
        p.capNote = true;
        p.note = (p.note ? p.note + " " : "") + "Puissance plafonnée à ta courbe de puissance critique (98 % pour la durée du bloc).";
      }
    } catch (e) { /* on garde le plan tel quel */ }
    return p;
  };

  // Progression seuil : intensité = fraction de la courbe, donc la puissance baisse quand le bloc s'allonge.
  const KS = [0.90, 0.90, 0.90, 0.90, 0.90, 0.90, 0.90, 0.90, 0.92, 0.94, 0.96, 0.98];
  const kOf = (st) => Math.min(KMAX, (KS[st] != null ? KS[st] : 0.9) + CPS.adj);
  if (typeof SEUIL_TABLE !== "undefined") {
    SEUIL_TABLE.forEach((e, i) => {
      const k = KS[i] != null ? KS[i] : 0.9;
      e.lbl = (k < 0.94 ? "SS " : "Seuil ") + Math.round(k * 100) + " % courbe · " + e.m + " min";
    });
  }
  if (typeof seuilProgression === "function" && typeof SEUIL_TABLE !== "undefined" && typeof sb === "function") {
    seuilProgression = function (p, d) {
      const st = +S.seuilStage || 0;
      if (iso(d) < (S.seuilStageFrom || "2026-11-30")) return p;
      if (st >= SEUIL_TABLE.length) return p;
      const e = SEUIL_TABLE[st], k = kOf(st), pct = pctOf(e.m, k);
      const b = sb(e.n, e.m, pct, e.r);
      const W = WARM[p.warm] || WARM.none;
      const dur = Math.round((W.min + b[0] + W.cool[0]) / 5) * 5;
      const wE = r0(k * plim(e.m)), wH = r0((wE * S.ftpHT) / S.ftpExt);
      const adjTxt = CPS.adj ? " (ajustement " + sgn(r0(CPS.adj * 100)) + " pt)" : "";
      return Object.assign({}, p, {
        main: [[b[0], b[1]]], dur, title: e.lbl,
        note: (p.note ? p.note + " · " : "") + "Palier " + (st + 1) + "/" + SEUIL_TABLE.length + " : " + r0(k * 100) + " % de ta courbe de puissance critique pour " + e.m + " min, soit ≈ " + wE + " W en extérieur et ≈ " + wH + " W en home trainer" + adjTxt + ". Plus le bloc s'allonge, plus la puissance baisse."
      });
    };
  }


// ---------- programme du 30 nov 2026 au 30 juin 2027 ----------
(function(){
 const NEW="2026-11-30";
 const w=x=>Math.round(x*(window.planFTP||S.ftpHT)/220)+" W";
 WARM.doc={min:15,cool:[0,""],steps:[["0:00","5 min à {~52%}, puis 5 min à {~64%}"],["10:00","3 × (30 s à {~80%} en cadence haute + 30 s à {~55%})"],["13:00","2 min à {~57%}"]]};
 const OUT={ss:"Montée régulière ou faux plat, au ressenti (RPE 6–7) et à la FC tant que les capteurs ne sont pas comparés.",
  vo2:"Côte de 2–3 min, RPE 8–9. Récup très facile.",e:"Endurance en restant à l'aise dans les bosses (FC ≤ 155)."};
 function mk2(kind,title,lines,dur,note){const key=kind==="ss"||kind==="vo2";
  return{kind,title,dur,main:lines.map(t=>[dur,t]),warm:key?"doc":"none",note:note||"",so:key?OUT[kind]:OUT.e,hard:key,mode:key?"ht":"ext",nv:true}}
 const reps=(n,m,p,r)=>n+" × "+m+" min à "+p+" — récup "+r+" à "+w(120)+" entre les blocs";
 const ss=(n,m,p,end,dur,title)=>mk2("ss",(title||"Sweet Spot "+n+" × "+m+" min")+" à "+p,[reps(n,m,p,"4 min"),"Fin de séance : "+end],dur);
 const vo=(n,m,p,r,end,dur)=>mk2("vo2","VO2max "+n+" × "+m+" min à "+w(p),[n+" × "+m+" min à "+w(p)+" — récup "+r+" à "+w(115),"Fin de séance : "+end],dur);
 const e2=(a,b)=>a+" min à "+w(140)+" puis "+b+" min à "+w(115);
 const short=(dur,end)=>mk2("vo2","VO2 2 × 8 × 30/15 s à "+w(260),["2 séries de 8 × (30 s à "+w(260)+" + 15 s à "+w(130)+"), 5 min à "+w(115)+" entre les séries","Fin de séance : "+end],dur);
 // 4 premières semaines (lundi de la semaine -> [mardi, jeudi])
 const FIRST={
  "2026-11-30":()=>[ss(3,8,w(195),"5 min à "+w(140)+" + 8 min à "+w(115),60),vo(6,2,240,"2 min",e2(13,10),60)],
  "2026-12-07":()=>[mk2("ss","Sweet Spot 3 × 10 min à "+w(200),[reps(3,10,w(200),"3 min")+", 92–96 rpm","Fin de séance : 7 min à "+w(115)],60,"Réussi : 3 blocs tenus, FC moyenne du 3e ≤ 168 et au plus 4 bpm au-dessus du 2e, RPE ≤ 7. Raté : FC > 172, RPE ≥ 9 ou bloc coupé. Jambes encore lourdes à l'échauffement : reste à "+w(196)+"."),{...vo(5,3,240,"2 min 30",e2(10,10),60),note:"Réussi : 5 répétitions à "+w(237)+" minimum et FC ≥ 175 en fin des dernières. Raté : une répétition sous "+w(232)+"."}],
  "2026-12-14":()=>[ss(3,12,w(195)+"–"+w(200),"6 min à "+w(115),65),short(60,e2(18,10))],
  "2026-12-21":()=>[ss(2,8,w(195),"7 min à "+w(140)+" + 8 min à "+w(115),50),vo(4,2,240,"2 min",e2(11,10),50)]
 };
 // Semaine du 30 nov telle qu'elle s'est passée (imprévu le 1er, séances décalées)
 const SHIFT={
  "2026-12-01":()=>({kind:"rest",title:"Imprévu : seuil reporté au 2",dur:0,main:[],warm:"none",note:"",so:"",hard:false,mode:"ext",nv:true}),
  "2026-12-02":()=>FIRST[NEW]()[0],
  "2026-12-03":()=>mk2("easy","Vélo facile 45 min",["45 min faciles"],45),
  "2026-12-04":()=>mk2("vo2","VO2max 5 × 2 min à "+w(245),["5 × 2 min à "+w(245)+" — récup 3 min à "+w(120)+", 90–100 rpm","Fin de séance : 8 à 10 min à "+w(120)],50,"5e répétition seulement si RPE ≤ 8 après la 4e. Arrêt des efforts sous "+w(235)+" ou sous 80 rpm.")
 };
 const LIGHT=["2026-12-21","2026-12-28","2027-01-25","2027-02-22","2027-03-22","2027-04-12","2027-05-10","2027-06-14"];
 const PH=[["2027-01-04",1,"Phase 1 · Base"],["2027-03-01",2,"Phase 2 · Construction"],["2027-04-19",3,"Phase 3 · VO2max"],["2027-05-31",4,"Phase 4 · Seuil spécifique"],["2027-07-01",5,"Phase 5 · Consolidation"]];
 const ph=k=>PH.find(x=>k<x[0])||PH[4];
 const _ph=phaseOf;
 phaseOf=function(wk){const k=iso(addD(START,wk*7));return k<NEW?_ph(wk):{p:ph(k)[1],i:0,n:ph(k)[2]}};
 // Après le 27 décembre : séances PROVISOIRES, à ajuster d'après les bilans.
 const V3015=()=>{const s=mk2("vo2","VO2max 30/15 : 3 × 10 à "+w(260),["3 × (10 × 30 s à "+w(260)+" / 15 s à "+w(130)+") — 3 min à "+w(115)+" entre séries"],50,"Réussi : moyenne de chaque série ≥ "+w(250)+", série 3 ≥ "+w(247)+" (95 % de la série 1), récups de 15 s entre "+w(120)+" et "+w(140)+", RPE ≤ 8,5. Alors, si c'était trop simple : +5 W sur les efforts, sans ajouter de série. Raté : une série sous "+w(239)+" ou RPE ≥ 9,5, retour à 8 efforts par série. Repli en séance : coupe les 2–3 derniers efforts proprement.");s.warm="v3015";return s};
 const wu=" Échauffement 15 min puis retour au calme compris dans la durée.";
 function later(k,tue){const p=ph(k)[1];
  if(LIGHT.includes(k))return tue?ss(2,8,w(195),"facile jusqu'à 50 min",50,"Allégée : Sweet Spot 2 × 8 min"):V3015();
  const end="facile jusqu'à la durée totale";
  if(p===2){if(tue)return k<"2027-02-01"?ss(2,20,w(195),end,70):ss(3,10,w(210),end,65,"Seuil 3 × 10 min");return V3015()}
  if(p===3)return tue?ss(3,12,w(200),end,65):V3015();
  if(p===4)return tue?ss(3,15,w(210),end,75,"Seuil 3 × 15 min"):V3015();
  return tue?ss(2,20,w(210),end,70,"Seuil long 2 × 20 min"):V3015();
 }
 // Semaine type à partir du 7 déc (hors semaines allégées) : mar seuil, mer repos, jeu souple, ven VO2 30/15, sam 1 h 30, dim 2 h 30.
 const TYPE="2026-12-07";
 const SWAP="2026-12-14"; // à partir de ce lundi : VO2 le vendredi (72 h après le mardi), jeudi facile + sprints, 2 h samedi et dimanche
 WARM.v3015={min:10,cool:[10,"10 min à {~50%}"],steps:[["0:00","5 min à {~50%}"],["5:00","5 min progressif {~55%} → {~75%}"]]};
 function typeDay(dow,mon){const sw=mon>=SWAP;
  if(mon==="2026-12-21"){ // semaine de Noël : pas de trainer jeudi 24 ni vendredi 25, VO2 déplacé au samedi 26
   if(dow===2)return mk2("ss","Sweet Spot 3 × 12 min à "+w(200),[reps(3,12,w(200),"3 min")+", 92–96 rpm","Fin de séance : 7 min à "+w(115)],68,"Progression : +2 min par bloc, watts inchangés (15/12 validé : blocs 194,6 / 196,7 / 201,1 W, RPE 5,5). Corrige la hauteur de selle avant. Réussi : chaque bloc entre "+w(194)+" et "+w(206)+", bloc 3 ≥ 97 % du bloc 1, RPE ≤ 7,5, aucune relance. Si en plus RPE ≤ 6,5 : 3 × 12 min à "+w(205)+" la fois suivante (+5 W, durée figée). Raté : un bloc sous "+w(190)+" ou RPE ≥ 8,5, retour à 3 × 10 à "+w(195)+". Repli : bloc 3 coupé à 8 min plutôt que haché. FC : coupures de l'app RYDR, ne valide rien, on juge sur puissance et RPE. Même source de puissance (trainer) à chaque séance.");
   if(dow===4||dow===5)return mk2("easy","Pas de trainer : libre",["Rien d'obligatoire. Sortie extérieure facile possible, hors plan"],45,"Pas de trainer le 24 ni le 25 : aucune séance, aucun rattrapage. Une sortie extérieure facile n'est pas jugée sur les watts.");
   if(dow===6){const s=mk2("vo2","VO2max 30/15 : 3 × 10 à "+w(265),["3 × (10 × 30 s à "+w(265)+" / 15 s à "+w(130)+") — 3 min à "+w(115)+" entre séries"],50,"Remplace l'endurance du samedi, pas de rattrapage le dimanche. Réussi : moyenne de chaque série ≥ "+w(254)+", série 3 ≥ 95 % de la série 1, récups de 15 s entre "+w(120)+" et "+w(140)+", RPE ≤ 8,5. Puissance inchangée, pas de série en plus. Raté : une série sous "+w(244)+", série 3 sous 90 % de la série 1 ou RPE ≥ 9,5 : gel ou −5 W. Repli en séance : coupe les 2–3 derniers efforts d'une série dès que la chute dépasse 10 %. Si le fichier RYDR n'accepte pas des récups à "+w(130)+", garde-le tel quel et ne progresse pas. Fichier différent de celui de l'endurance.");s.warm="v3015";return s}
  }
  if(dow===2){const s=FIRST[TYPE]()[0];
   if(mon>="2027-01-04")return mk2("ss","Sweet Spot 3 × 12 min à "+w(200),[reps(3,12,w(200),"3 min")+", 92–96 rpm","Fin de séance : 7 min à "+w(115)],68,"Progression : +2 min par bloc, watts inchangés (15/12 validé : blocs 194,6 / 196,7 / 201,1 W, RPE 5,5). Réussi : chaque bloc entre "+w(194)+" et "+w(206)+", bloc 3 ≥ 97 % du bloc 1, RPE ≤ 7,5, aucune relance. Alors +3 à +5 W la fois suivante, durées figées. Raté : un bloc sous "+w(190)+" ou RPE ≥ 8,5, retour à 3 × 10 à "+w(200)+". Repli : bloc 3 coupé à 8 min plutôt que haché. FC : coupures de l'app RYDR, ne valide rien, on juge sur puissance et RPE. Ventilateur et bidon glucidé.");
   if(sw)s.note="Séance validée le 15/12 (blocs 194,6 / 196,7 / 201,1 W, RPE 5,5). Format inchangé. Réussi : écart de puissance ≤ 3 % entre les blocs 1 et 3, RPE ≤ 7,5. Raté : bloc 3 sous "+w(190)+" ou RPE ≥ 8,5, alors −5 à −10 W. Pas de relance en fin de bloc. FC : coupures de l'app RYDR, elle ne valide rien, on juge sur puissance et RPE. Ventilateur et bidon glucidé.";return s}
  if(dow===4){if(sw)return mk2("endu","Facile 45 min + 5 × 10 s",["45 min à "+w(125)+", jambes souples","Au milieu : 5 × 10 s à fond, départ lancé, 90–110 rpm, 3 min à "+w(115)+" entre les sprints"],45,"Tu es frais (48 h après le sweet spot, 24 h avant la VO2). Réussi : puissance de pic ≥ 90 % de ton meilleur 5 s récent. Raté : tu coupes les sprints et tu restes facile.");
   return mk2("endu","Endurance souple 45 min à "+w(125),["45 min à "+w(125)+", jambes souples"],45)}
  if(dow===5){const s=sw
    ?V3015()
    :mk2("vo2","VO2max 30/15 : 3 × 8 à 275 W",["3 × (8 × 30 s à 275 W / 15 s à 110 W) — 3 min à 110 W entre séries"],44,
      "Réussi : les 24 efforts à 270 W minimum, RPE ≤ 9. Raté : un effort sous 260 W : arrête la série, récupère 3 min, reprends à 260 W.");
   s.warm="v3015";return s}
  if(dow===6)return sw?mk2("endu","Endurance 2 h à "+w(140)+"–"+w(150),["2 h à "+w(140)+"–"+w(150)+", régulier, sans relance"],120,"Lendemain de VO2 : reste sous "+w(150)+". Jambes lourdes : coupe à 1 h 30.")
   :mk2("endu","Endurance 1 h 30 à "+w(140)+"–"+w(150),["1 h 30 à "+w(140)+"–"+w(150)+", régulier"],90);
  if(dow===0)return sw?mk2("endu","Endurance 2 h à "+w(125)+"–"+w(140),["2 h à "+w(125)+"–"+w(140)+", cadence variée"],120)
   :mk2("endu","Endurance longue 2 h 30 à "+w(125)+"–"+w(140),["2 h 30 à "+w(125)+"–"+w(140)+", cadence variée"],150);
  return null}
 const FETES=["2026-12-21","2026-12-28"]; // semaines de fêtes : semaine type, mais en bonus (aucune obligation, jamais déplacée)
 function day(d){const k=iso(d),mon=iso(monday(d)),dow=d.getDay(),light=LIGHT.includes(mon);
  if(FETES.includes(mon)&&[2,4,5,6,0].includes(dow)){const t=typeDay(dow,mon);if(t)return{...t,bonus:true,note:"Semaine de fêtes : séance bonus, aucune obligation. Fais-la si tu as le temps, sinon saute-la sans la rattraper. "+(t.note||"")}}
  if(mon>=TYPE&&!light){const t=typeDay(dow,mon);if(t){if(dow===2&&mon===TYPE)return FIRST[TYPE]()[0];return t}}
  if(dow===3)return{kind:"rest",title:"Repos complet",dur:0,main:[],warm:"none",note:"",so:"",hard:false,mode:"ext",nv:true};
  if(dow===2||(dow===4&&mon<SWAP)||(dow===5&&mon>=SWAP&&mon!=="2026-12-28")){const tue=dow===2; // 2e séance clé : jeudi avant SWAP, vendredi ensuite
   if(FIRST[mon])return FIRST[mon]()[tue?0:1];
   if(mon==="2026-12-28")return mk2("easy","Noël : 45 min à "+w(125),["45 min à "+w(125)],45,"Repos si besoin.");
   const s=later(mon,tue);if(s.warm!=="v3015"){s.note="Séance provisoire : à ajuster d'après tes bilans."+wu;s.warm="doc"}return s}
  if(light||mon==="2026-12-28"){
   if(dow===6)return mk2("endu","Sortie libre facile 1 h à 1 h 30",["1 h à 1 h 30 en endurance facile"],75,"Semaine allégée.");
   if(dow===0)return mk2("easy","Libre ou repos, facile",["Au choix, facile"],45,"Semaine allégée.");
   return mk2("easy","Facile 45 min à "+w(125),["45 min à "+w(125)],45,"Semaine allégée."+(dow===1?" Repos possible.":""))}
  if(dow===6)return mk2("endu","Endurance 1 h 30 à "+w(140)+"–"+w(150)+" + 5 × 10 s",["15 min à "+w(125),"60 min à "+w(140)+"–"+w(150)+" avec 5 sprints de 10 s (un toutes les 10 min)","15 min à "+w(125)],90);
  if(dow===0){ // le dimanche complète pour arriver à 6 h obligatoires (mar + jeu + sam + dim)
   const m=360-90-day(addD(d,-5)).dur-day(addD(d,-3)).dur,t=Math.floor(m/60)+" h"+(m%60?" "+String(m%60).padStart(2,"0"):"");
   return mk2("endu","Endurance "+t+" à "+w(125)+"–"+w(140),[t+" à "+w(125)+"–"+w(140)+", cadence variée, quelques petites relances"],m)}
  return mk2("easy","Bonus 45 min à "+w(125),["45 min très faciles à "+w(125)],45,"Sortie bonus : aucune obligation.")}
 const EVAL={"2027-01":[11,17],"2027-04":[19,25],"2027-06":[21,30]};
 const _base=base;
 base=function(d){const k=iso(d);
  if(k==="2026-11-26"){const s=vo(4,2,245,"3 min","13 min à "+w(120),45);return s}
  if(SHIFT[k])return SHIFT[k]();
  if(k<NEW||d>END)return _base(d);
  const s=day(d),ev=EVAL[k.slice(0,7)],n=d.getDate();
  if(ev&&n>=ev[0]&&n<=ev[1]&&d.getDay()===6)s.note+=" Semaine d'évaluation possible : 3 min à fond, 30 min très faciles, 12 min à fond (si frais, à la place de la sortie).";
  return s};
 const _sp=seuilProgression;
 seuilProgression=function(p,d){return iso(d)>=NEW?p:_sp(p,d)};
 if(!LS.get("plan4wkg-plan2-clean",0)){
  Object.keys(S.over).forEach(k=>{const r=String((S.over[k]&&S.over[k].reason)||"");if(k>="2026-11-26"&&r.indexOf("Bibliothèque")!==0)delete S.over[k]});
  LS.set("plan4wkg-over",S.over);LS.set("plan4wkg-plan2-clean",1)}

})();
// ---------- ajustements du coach (bilan du 27 déc 2026) ----------
// Appliqués une seule fois par version ; « Revenir au plan » sur la carte les retire.
(function(){
 const V=1;
 const vo2=(title,note)=>({kind:"vo2",title,warm:"vo2",dur:50,hard:true,note,
  main:["3 × (10 × 30 s à 265 W / 15 s à 120 W) — 3 min à 120 W entre séries"]});
 const off={kind:"rest",title:"Coupure",warm:"none",dur:0,hard:false,main:[],note:"Pas de vélo : cette coupure sert de semaine allégée."};
 const VO2NOTE="Vise 265 W réels (samedi 26 : 264 W mesurés pour 277 W annoncés). Réussite : chaque série ≥ 255 W et RPE ≤ 8,5. Échec : une série < 244 W ou RPE ≥ 9,5. Repli : couper les 2–3 derniers efforts.";
 const SS={"2026-12-28":{kind:"ss",title:"Sortie longue + seuil 3 × 12",warm:"none",dur:100,hard:true,
   main:["18 min progressif : 5 min à 115 W, 4 min à 135 W, 3 min à 160 W, 2 min à 180 W, 3 × (30 s à 230 W / 30 s à 120 W), 1 min à 120 W",
    "3 × 12 min à 200 W — récup 3 min à 110–125 W","40 min à 125–140 W, facile"],
   note:"1 h 30 à 1 h 45 au total. Réussite : blocs à 194–206 W, RPE ≤ 7,5. Échec : un bloc < 190 W ou RPE ≥ 8,5. Repli : 3e bloc à 8 min."},
  "2026-12-29":{kind:"rest",title:"Repos complet",warm:"none",dur:0,hard:false,main:[],note:"Récupération avant la VO2 de mercredi."},
  "2026-12-30":vo2("VO2 30/15 · 3 × 10",VO2NOTE),
  "2026-12-31":off,"2027-01-01":off,"2027-01-02":off,"2027-01-03":off,"2027-01-04":off,
  "2027-01-05":{kind:"easy",title:"Reprise facile 1 h",warm:"none",dur:60,hard:false,main:["60 min à 125–140 W, souple"],note:"Retour de coupure : pas de seuil aujourd'hui."},
  "2027-01-07":vo2("VO2 30/15 · 3 × 10",VO2NOTE),
  "2027-01-08":{kind:"easy",title:"Facile 45 min",warm:"none",dur:45,hard:false,main:["45 min à 125–140 W, souple, ou repos"],note:"VO2 faite la veille : pas de deuxième séance VO2 aujourd'hui."},
  "2027-01-12":{kind:"ss",title:"Seuil 3 × 14 min",warm:"th",dur:65,hard:true,main:["3 × 14 min à 200 W — récup 3 min à 110–125 W"],
   note:"Seul changement : +2 min par bloc. Réussite : blocs à 194–206 W, RPE ≤ 7,5. Repli : 3e bloc à 10 min."}};
 if((+LS.get("plan4wkg-coach",0)||0)<V){
  Object.keys(SS).forEach(k=>{S.over[k]={spec:SS[k],reason:"Ajusté après le bilan du 27 déc"}});
  LS.set("plan4wkg-over",S.over);LS.set("plan4wkg-coach",V)}
})();
// ---------- recommandations : le plan n'est jamais modifié sans accord ----------
(function(){
 const FROM="2026-11-28"; // les jours d'avant ne sont jamais comptés comme ratés
 const KEYS=["ss","vo2","short","ou"];
 const _plan=plan;
 const day=k=>{const a=k.split("-");return mk(+a[0],+a[1]-1,+a[2])};
 const add=(k,n)=>iso(addD(day(k),n));
 const mon=k=>iso(monday(day(k)));
 const nowKey=()=>iso(new Date());
 const short=k=>{const d=day(k);return JF[d.getDay()]+" "+d.getDate()};
 const isKey=p=>KEYS.includes(p.kind)&&!p.bonus;
 const RK="plan4wkg-reco"; // {id:{s:"ok"|"no",type,day,from,why}}
 const dec=LS.get(RK,{});
 const saveDec=()=>{LS.set(RK,dec);cache=null};
 const accepted=(type,day)=>Object.values(dec).find(x=>x.s==="ok"&&x.type===type&&x.day===day);
 const movedFrom=k=>Object.values(dec).find(x=>x.s==="ok"&&x.type==="move"&&x.from===k);
 let cache=null;

 function compute(){
  const today=nowKey(),orig={},get=k=>orig[k]||(orig[k]=_plan(day(k)));
  const missed={},recos=[],results=[],weeks={}; // results : séances clés passées, true = faite
  const taken=k=>!!accepted("move",k);
  const hardAt=k=>k>=iso(START)&&(isKey(get(k))&&!missed[k]||taken(k)||S.grp[k]==="hard");
  const free=k=>day(k).getDay()!==3&&day(k).getDay()!==0&&!isKey(get(k))&&get(k).kind!=="rest"&&!taken(k)&&!S.grp[k]&&!S.over[k]&&!DONE[k];
  const last=add(today,14);
  for(let k=FROM;k<=last&&k<=iso(END);k=add(k,1)){
   const mv=accepted("move",k);
   if(k<today&&(mv||isKey(get(k)))){
    if(DONE[k])results.push({k,ok:true});
    else{
     missed[k]=true;
     const to=movedFrom(k);
     if(!to||to.day<today)results.push({k,ok:false});
     // proposition de rattrapage : même semaine, à partir d'aujourd'hui, 48 h entre deux séances dures
     if(!mv&&!to&&mon(k)===mon(today)&&!S.grp[k]&&!(get(k).kind==="vo2"&&day(k).getDay()===5)){ // le VO2 du vendredi ne se déplace pas
      for(let c=today;mon(c)===mon(k);c=add(c,1)){
       if(!free(c)||hardAt(add(c,-1))||hardAt(add(c,1)))continue;
       recos.push({id:"move:"+k,type:"move",day:c,from:k,why:"séance de "+short(k)+" non faite",text:"Rattraper « "+get(k).title+" » "+short(c)+(get(c).dur?", à la place de « "+get(c).title+" »":"")});
       break}
     }
    }
   }
   const n=results.length;
   if(n>1&&!results[n-1].ok&&!results[n-2].ok)weeks[add(mon(results[n-1].k),7)]=true;
  }
  for(let k=today;k<=add(today,7)&&k<=iso(END);k=add(k,1)){
   if(!(isKey(get(k))||accepted("move",k))||DONE[k]||S.grp[k]||S.over[k]||accepted("light",k))continue;
   let why=null,id=null;
   if(weeks[mon(k)]){why="deux séances clés ratées de suite";id="week:"+k}
   else for(let i=1;i<=2;i++){const j=add(k,-i);if(j>=FROM&&j<=today&&DONE[j]&&+RPE[j]>=9&&FORM[j]!=="fatigue"){why="RPE "+RPE[j]+" "+short(j);id="rpe:"+k;break}}
   if(why)recos.push({id,type:"light",day:k,why,text:"Alléger la séance de "+short(k)});
  }
  return{today,missed,recos};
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
  const st=state(),mv=accepted("move",k),away=movedFrom(k),li=accepted("light",k),was=p.title;
  if(mv&&!S.over[k])p={..._plan(day(mv.from)),ht:null,adj:true,ovr:true,mv:true,reco:true,orig:was,over:"séance de "+short(mv.from)+" déplacée ici"};
  if(li&&!S.over[k])p={...lighter(p,li.why+", séance réduite"),reco:true,orig:was};
  if(away)return{...p,ms:true,mvd:true,reco:true,over:"séance déplacée à "+short(away.day)};
  if(st.missed[k])return{...p,ms:true};
  return p};

 window.resetAdapt=()=>{cache=null};
 // propositions en attente (dec absente) ou ignorées (dec "no")
 window.recos=()=>{cache=null;return state().recos.map(r=>({...r,ignored:!!(dec[r.id]&&dec[r.id].s==="no")})).filter(r=>!dec[r.id]||r.ignored)};
 window.decide=(id,s)=>{const r=state().recos.find(x=>x.id===id);if(!r)return;dec[id]={s,type:r.type,day:r.day,from:r.from||null,why:r.why};saveDec()};
 window.restoreReco=id=>{delete dec[id];saveDec()};
 window.undoReco=k=>{Object.keys(dec).forEach(id=>{if(dec[id].day===k||dec[id].from===k)delete dec[id]});saveDec()};
})();

// ---------- prévu (lu dans le texte de la séance) ----------
  function num(s) { return parseFloat(String(s).replace(",", ".")); }
  const secOf = (v, u) => (u === "s" ? num(v) : num(v) * 60);

  // Profil prévu : segments [secondes, watts] reconstruits depuis le texte de la séance.
  function planProfile(p, main, durMin, ftp) {
    const segs = [], W = WARM[p.warm] || WARM.none;
    if (W.min) segs.push([W.min * 60, 0.62 * ftp]);
    const t = (main || []).map((x) => String(ex(x[1], ftp)).replace(/&#39;/g, "'")).join(" ; ");
    let m, ok = false;
    if ((m = t.match(/(\d+) × \((\d+) × (\d+(?:,\d+)?) (s|min) à (\d+) W \/ (\d+(?:,\d+)?) (s|min) à (\d+) W\) — (\d+) min à (\d+) W/))) {
      const nS = +m[1], nR = +m[2];
      for (let s = 0; s < nS; s++) {
        for (let r = 0; r < nR; r++) { segs.push([secOf(m[3], m[4]), +m[5]]); segs.push([secOf(m[6], m[7]), +m[8]]); }
        if (s < nS - 1) segs.push([+m[9] * 60, +m[10]]);
      }
      ok = true;
    } else if ((m = t.match(/(\d+) × (\d+(?:,\d+)?) (min|s) à (\d+) W[^\d(]*?récup (\d+(?:,\d+)?) (min|s)(?: (\d+))? à (\d+) W/))) {
      const n = +m[1];
      for (let i = 0; i < n; i++) { segs.push([secOf(m[2], m[3]), +m[4]]); if (i < n - 1) segs.push([secOf(m[5], m[6]) + (+m[7] || 0), +m[8]]); }
      ok = true;
    } else if ((m = t.match(/(?:(\d+) h(?: (\d+))?|(\d+) min) à (\d+) W(?:–(\d+) W)?/))) {
      const mins = m[3] != null ? +m[3] : +m[1] * 60 + (+m[2] || 0);
      segs.push([mins * 60, m[5] ? (+m[4] + +m[5]) / 2 : +m[4]]);
      ok = true;
    }
    if (!ok) {
      const ws = (t.match(/(\d+) W/g) || []).map((x) => parseInt(x, 10));
      const rest = (durMin - W.min - W.cool[0]) * 60;
      if (!ws.length || rest <= 0) return null;
      segs.push([rest, ws.reduce((a, b) => a + b, 0) / ws.length]);
    }
    if (W.cool[0]) segs.push([W.cool[0] * 60, 0.52 * ftp]);
    const sec = segs.reduce((a, s) => a + s[0], 0);
    if (!sec) return null;
    const work = segs.reduce((a, s) => a + s[0] * s[1], 0);
    const p4 = segs.reduce((a, s) => a + s[0] * Math.pow(s[1], 4), 0);
    return { sec, avg: work / sec, np: Math.pow(p4 / sec, 0.25), kj: work / 1000 };
  }

  function rpeRange(kind) {
    const s = (typeof RV !== "undefined" && RV[kind]) || "";
    const m = String(s).match(/(\d+)(?:[–-](\d+))?/);
    return m ? [+m[1], +(m[2] || m[1])] : null;
  }

// ---------- forme / fatigue / fraîcheur ----------
  function fitnessSeries() {
    const out = {};
    let skipped = 0;
    Object.values(ACTIVITIES || {}).forEach((a) => {
      if (!a || !a.date) return;
      const sec = +a.moving_time || 0;
      if (sec <= 0) return;
      const ftp = a.trainer ? S.ftpHT : S.ftpExt;
      let np = +a.weighted_average_watts || 0;
      if (!np && +a.average_watts > 0) np = +a.average_watts;
      if (!np && a.kilojoules != null && +a.kilojoules > 0) np = (+a.kilojoules * 1000) / sec;
      if (!np) { skipped++; return; }
      out[a.date] = (out[a.date] || 0) + (sec * Math.pow(np / ftp, 2)) / 36;
    });
    const dates = Object.keys(out).sort();
    if (!dates.length) return null;
    const first = parse(dates[0]);
    let seed = 0, nSeed = 0;
    for (let i = 0; i < 21; i++) { seed += out[iso(addD(first, i))] || 0; nSeed++; }
    let ctl = seed / nSeed, atl = ctl;
    const series = [];
    for (let d = first; d <= today; d = addD(d, 1)) {
      const t = out[iso(d)] || 0;
      ctl += (t - ctl) / 42;
      atl += (t - atl) / 7;
      series.push({ d: iso(d), ctl, atl, tsb: ctl - atl, tss: t });
    }
    const last = series[series.length - 1];
    return { series, skipped, ctl: last.ctl, atl: last.atl, tsb: last.tsb, week: series.slice(-7).reduce((s, x) => s + x.tss, 0), days: series.length };
  }

// ---------- bibliothèque de remplacement ----------
  const fm = (m) => (m < 1 ? Math.round(m * 60) + " s" : (Number.isInteger(m) ? m : String(m).replace(".", ",")) + " min");
  const CH = [["seuil", "Seuil"], ["vo2", "VO2 / PMA"], ["ana", "1 min"], ["sprint", "Sprint"], ["endu", "Endurance"], ["recup", "Souplesse"]];
  const KIND = { seuil: "ss", vo2: "vo2", ana: "hill", sprint: "hill", endu: "endu", recup: "easy" };
  const WARMK = { seuil: "th", vo2: "vo2", ana: "vo2", sprint: "vo2", endu: "easy", recup: "easy" };
  const RPEV = { seuil: "6–8", vo2: "8–9", ana: "8–9", sprint: "7–8", endu: "3–4", recup: "1–2" };
  const SOTXT = {
    seuil: typeof SO !== "undefined" && SO.ss ? SO.ss : "Route plate ou longue montée douce. Vise la moyenne du bloc.",
    vo2: typeof SO !== "undefined" && SO.vo2 ? SO.vo2 : "Montée de 3–5 % de 2–4 min ou ligne droite vent de face.",
    ana: "Faux plat montant ou ligne droite, sans virage. Bien échauffé, récup en roue libre.",
    sprint: "Ligne droite sans circulation, départ lancé. Récup complète : la qualité prime sur la quantité.",
    endu: "Reste en zone 2, même dans les petites bosses ; relance en douceur.",
    recup: "Rien de spécial : roule tranquille, relief faible."
  };
  const WPRE = { th: [[3, 55], [4, 68], [3, 77]], vo2: [[5, 55], [5, 70], [6, 80]] };

  const spikes = [];
  for (let i = 0; i < 9; i++) { spikes.push([9.67, 66]); spikes.push([0.33, 115]); }
  const endu = (n) => ({ ch: "endu", t: "Endurance " + n + " min", segs: [[n, 66]], txt: n + " min à {62%}–{70%} (Zone 2), régulier.", d: [0, 0, 0, 1], why: "Base aérobie : régulier, nasal, tu peux parler." });

  const RAW = [
    { ch: "seuil", t: "Tempo 4 × 6 min", on: [6, 78], off: [3, 55], reps: 4, d: [0, 0, 0, 2], why: "Construit la base du seuil sans te cramer : idéal en reprise ou en semaine chargée." },
    { ch: "seuil", t: "Sweet spot 2 × 8 min", on: [8, 92], off: [3, 55], reps: 2, d: [0, 0, 0, 2], why: "Version courte du sweet spot quand tu n'as que 30 à 35 min." },
    { ch: "seuil", t: "Sweet spot 3 × 8 min", on: [8, 92], off: [3, 55], reps: 3, d: [0, 0, 1, 3], why: "Le classique pour monter la durée au seuil sans payer le prix fort." },
    { ch: "seuil", t: "Sweet spot 3 × 12 min", on: [12, 90], off: [4, 55], reps: 3, d: [0, 0, 1, 3], why: "Blocs plus longs, donc puissance un peu plus basse que sur 8 min." },
    { ch: "seuil", t: "Sweet spot 2 × 20 min", on: [20, 87], off: [5, 55], reps: 2, d: [0, 0, 0, 3], why: "Gros volume au seuil bas : puissance plus basse car le bloc est long." },
    { ch: "seuil", t: "Seuil 3 × 8 min", on: [8, 97], off: [3, 55], reps: 3, d: [0, 0, 1, 3], why: "Seuil franc en blocs courts : plus le bloc est court, plus tu peux appuyer." },
    { ch: "seuil", t: "Seuil 2 × 20 min", on: [20, 92], off: [5, 55], reps: 2, d: [0, 0, 0, 3], why: "Long bloc au seuil : la puissance baisse car la durée monte." },
    { ch: "seuil", t: "Seuil 2 × 15 min", on: [15, 94], off: [4, 55], reps: 2, d: [0, 0, 1, 3], why: "Le cœur du travail de seuil, deux blocs seulement." },
    { ch: "seuil", t: "Seuil 5 × 5 min", on: [5, 100], off: [3, 55], reps: 5, d: [0, 0, 2, 3], why: "Au FTP en blocs courts : plus dur mais plus facile à digérer mentalement." },
    { ch: "vo2", t: "VO2 4 × 2 min", on: [2, 107], off: [3, 55], reps: 4, d: [0, 2, 3, 1], why: "Efforts courts et intenses, ton terrain de jeu : monte le plafond aérobie." },
    { ch: "vo2", t: "VO2 6 × 2 min", on: [2, 107], off: [3, 55], reps: 6, d: [0, 2, 3, 1], why: "Même format avec plus de volume quand les jambes sont bonnes." },
    { ch: "vo2", t: "PMA 5 × 3 min", on: [3, 100], off: [3, 55], reps: 5, d: [0, 1, 3, 2], why: "Cible directement ton point faible (3 à 5 min)." },
    { ch: "vo2", t: "PMA 4 × 4 min", on: [4, 98], off: [4, 55], reps: 4, d: [0, 0, 3, 2], why: "Plus long, un peu moins intense : tient la puissance sur 4 min." },
    { ch: "vo2", t: "VO2 court 5 × 1 min", on: [1, 120], off: [2, 55], reps: 5, d: [0, 2, 2, 0], why: "Séance courte et nerveuse quand tu manques de temps." },
    { ch: "vo2", t: "30/30 : 2 séries de 8", on: [0.5, 125], off: [0.5, 50], reps: 8, sets: 2, setRest: 5, d: [0, 2, 3, 1], why: "Beaucoup de temps près du max aérobie en effort fractionné." },
    { ch: "ana", t: "1 min : 6 × 1 min", on: [1, 150], off: [3, 55], reps: 6, d: [1, 3, 1, 0], why: "Capacité anaérobie : efforts d'1 minute bien au-dessus du seuil." },
    { ch: "ana", t: "1 min : 8 × 30 s", on: [0.5, 170], off: [2, 55], reps: 8, d: [2, 3, 0, 0], why: "Plus explosif, récup longue : garde la qualité de chaque effort." },
    { ch: "sprint", t: "Sprints : 6 × 10 s", on: [10 / 60, 250], onTxt: "sprint maximal", off: [3, 50], reps: 6, d: [3, 1, 0, 0], why: "Entretient ta puissance maximale. Récup complète entre chaque sprint." },
    { ch: "sprint", t: "Sprints lancés : 5 × 15 s", on: [0.25, 220], onTxt: "sprint maximal, départ lancé", off: [4, 50], reps: 5, d: [3, 2, 0, 0], why: "Sprint plus long pour la vitesse de pointe." },
    Object.assign(endu(45), {}),
    endu(60),
    endu(90),
    endu(120),
    { ch: "endu", t: "Endurance 90 min avec sursauts", segs: spikes, txt: "90 min en Zone 2 ({62%}–{70%}), avec un sursaut de 20 s à {115%} toutes les 10 min, puis retour direct en Zone 2.", d: [1, 0, 0, 1], why: "Casse la monotonie sur home trainer sans quitter la zone 2." },
    { ch: "recup", t: "Souplesse 30 min", segs: [[30, 52]], txt: "30 min à {50%}–{55%}, jambes souples, cadence libre.", d: [0, 0, 0, 0], why: "Fais circuler les jambes sans rien coûter." },
    { ch: "recup", t: "Souplesse 45 min", segs: [[45, 52]], txt: "45 min à {50%}–{55%}, jambes souples, cadence libre.", d: [0, 0, 0, 0], why: "Sortie bonus très facile, zéro obligation." }
  ];

  function mkW(o, i) {
    const sets = o.sets || 1, reps = o.reps || 1, off = o.off || [0, 55], sr = o.setRest || 0;
    let segs = [];
    if (o.segs) segs = o.segs.slice();
    else {
      for (let s = 0; s < sets; s++) {
        for (let r = 0; r < reps; r++) {
          segs.push([o.on[0], o.on[1]]);
          if (r < reps - 1 && off[0]) segs.push([off[0], off[1]]);
        }
        if (s < sets - 1 && sr) segs.push([sr, 55]);
      }
    }
    const main = segs.reduce((a, s) => a + s[0], 0);
    let txt = o.txt;
    if (!txt) {
      const onP = o.onTxt ? o.onTxt : "à {" + o.on[1] + "%}";
      if (reps === 1 && sets === 1) txt = fm(o.on[0]) + " " + onP;
      else if (sets > 1) txt = sets + " × (" + reps + " × " + fm(o.on[0]) + " " + onP + " / " + fm(off[0]) + " à {" + off[1] + "%}) — " + sr + " min à {55%} entre séries";
      else txt = reps + " × " + fm(o.on[0]) + " " + onP + " — récup " + fm(off[0]) + " à {" + off[1] + "%}";
    }
    const warm = WARMK[o.ch], Wm = WARM[warm] || WARM.none;
    const dur = Math.round((Wm.min + main + Wm.cool[0]) / 5) * 5;
    const kind = KIND[o.ch];
    const hard = !(o.ch === "endu" || o.ch === "recup");
    return {
      id: o.ch + "-" + i, ch: o.ch, title: o.t, why: o.why, dims: o.d, segs, txt, warm, dur, kind, hard,
      spec: { kind, title: o.t, main: [txt], warm, dur, hard, note: o.why, so: SOTXT[o.ch] }
    };
  }
  const LIB = RAW.map(mkW);
  const byId = (id) => LIB.find((x) => x.id === id);
// ---------- Mitochondria : remplace la VO2 30/15 à partir du 29 déc 2026 ----------
// Paliers : une seule variable à la fois (répétitions OU watts). Le palier suit les verdicts saisis sur la carte.
const MITO_STEPS=[[20,249],[21,249],[21,254],[22,254],[22,259]];
let MITO=LS.get("plan4wkg-mito",{}); // {date:"ok"|"gel"|"ko"}
function mitoLevel(k){return Object.keys(MITO).filter(x=>x<k).sort().reduce((n,x)=>MITO[x]==="ok"?Math.min(MITO_STEPS.length-1,n+1):MITO[x]==="ko"?Math.max(0,n-1):n,0)}
(function(){
 const FROM="2026-12-29",DATES=["2026-12-30","2027-01-07"],LIGHTW=["2027-01-25","2027-02-22","2027-03-22","2027-04-12","2027-05-10","2027-06-14"];
 const _p0=plan0;
 plan0=function(d){
  const k=iso(d),o=S.over[k],p=_p0(d);
  if(k<FROM)return p;
  const planned=DATES.includes(k)&&(!o||o.reason==="Ajusté après le bilan du 27 déc");
  if(!planned&&!(!o&&p.warm==="v3015"))return p;
  const light=LIGHTW.includes(iso(monday(d))),lv=mitoLevel(k),reps=light?14:MITO_STEPS[lv][0],pw=MITO_STEPS[lv][1];
  const dur=19+3*reps,half=Math.floor(reps/2);
  const note=(light?"Semaine allégée : 14 répétitions, pas de verdict. ":"Palier "+(lv+1)+"/"+MITO_STEPS.length+". ")+
   "Réussi : moyenne des répétitions 1–"+half+" ≥ "+Math.round(pw*.96)+" W, seconde moitié ≥ 95 % de la première, RPE ≤ 8,5. Raté : une moitié sous "+Math.round(pw*.92)+" W, chute > 10 % ou RPE ≥ 9,5. Entre les deux : gel. Repli : couper les 3–4 dernières répétitions, sans toucher aux watts ni aux récups.";
  return{kind:"vo2",title:"Mitochondria · "+reps+" × 1 min à "+pw+" W",dur,warm:"none",hard:true,mode:"ht",nv:true,so:p.so||"",note,mito:!light,
   main:["16 min en paliers : 3 min à 110 W, 1 min à 132 W, 1 min à 143 W, 1 min à 178 W, 1 min à 240 W, 2 min à 110 W, 4 min à 199 W, 3 min à 110 W",
    reps+" × 1 min à "+pw+" W — récup 2 min à 110 W","3 min à 100 W"].map(t=>[dur,t])};
 };
})();
