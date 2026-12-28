// app.js : affichage (3 écrans), saisie, Strava, sauvegarde. Tous les calculs viennent de plan.js.
"use strict";
(function(){
const $=s=>document.querySelector(s);
const nf=n=>Math.round(n).toLocaleString("fr-FR");
const h1=m=>m?hm(Math.round(m)):"0 min";
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);

// ---------- état ----------
let sel=clamp(today),view=mk(sel.getFullYear(),sel.getMonth(),1),mode=null;
let sheet=false,crOpen=false,pickDur=60,pickCh="seuil",details=false,period="8",syncMsg="",busy=false,setMsg="",dataMsg="";
let NOTES=LS.get("plan4wkg-review",{});
let SCFG=LS.get("plan4wkg-scfg",{});
let SESSION=LS.get("plan4wkg-strava-session",null);
const P4=()=>LS.get("plan4wkg-4dp",{});
const weight=()=>+P4().kg>0?+P4().kg:69;

// ---------- calculs partagés ----------
// Séance d'un jour avec les watts du mode choisi (home trainer ou extérieur).
function session(d,m){
 const ftp=m==="ht"?S.ftpHT:S.ftpExt;
 window.planFTP=ftp;window.resetAdapt();
 let p=plan(d);window.planFTP=0;window.resetAdapt();
 if(m==="ht"&&p.ht)p={...p,main:p.ht.m,dur:p.ht.dur};
 return{p,ftp};
}
const actsOf=k=>Object.values(ACTIVITIES).filter(a=>a&&a.date===k);
const modeOf=d=>{if(mode&&d.getTime()===sel.getTime())return mode;const a=actsOf(iso(d));return a.length?(a.some(x=>x.trainer)?"ht":"ext"):dmode(d)};

const txt=(s,f)=>ex(s,f).replace(/&#39;/g,"'");
// Les trois lignes de la carte : [libellé, durée en min, texte]
function targets(p,ftp){
 if(!p.dur||p.kind==="group")return null;
 const w=WARM[p.warm]||WARM.none;
 let main=(p.main||[]).map(x=>x[1]),warm=null,cool=null,wm=w.min,cm=w.cool[0];
 const mins=s=>{const m=s.match(/^(\d+) min/);return m?+m[1]:0};
 if(w.min){
  const pc=w.steps.filter(s=>!/accélérations|× 30 s/.test(s[1])).flatMap(s=>[...s[1].matchAll(/\{~?(\d+)%\}/g)].map(x=>+x[1]));
  warm=W5(ftp,Math.min(...pc))+" → "+W5(ftp,Math.max(...pc))+" W, progressif";
 }else if(p.warm==="easy"){warm="Démarrage souple, ≤ "+W5(ftp,55)+" W";wm=10}
 if(w.cool[0])cool=txt(w.cool[1],ftp).replace(/^\d+ min /,"");
 const end=main.findIndex(s=>s.startsWith("Fin de séance : "));
 if(end>=0){cool=txt(main[end].slice(16),ftp);main=main.filter((_,i)=>i!==end);cm=0}
 else if(main.length===3&&mins(main[0])&&mins(main[2])){
  warm=txt(main[0],ftp).replace(/^\d+ min (à )?/,"");wm=mins(main[0]);
  cool=txt(main[2],ftp).replace(/^\d+ min (à )?/,"");cm=mins(main[2]);main=[main[1]];
 }
 let bm=0;const first=main[0]||"";
 const rep=first.match(/^(\d+) × (\d+) min .*?récup (\d+) min(?: (\d+))?/);
 if(rep)bm=rep[1]*rep[2]+(rep[1]-1)*(+rep[3]+(+rep[4]||0)/60);
 // durée écrite dans la fin de séance, sinon le temps restant
 if(end>=0){const parts=/facile/.test(cool)?[]:[...cool.matchAll(/(\d+) min/g)].map(x=>+x[1]);cm=parts.length?parts.reduce((a,b)=>a+b,0):Math.max(0,Math.round(p.dur-wm-bm))}
 if(!bm)bm=Math.max(0,p.dur-wm-cm);
 if(warm&&/^\d/.test(warm)&&!warm.includes("→"))warm="À "+warm;
 if(cool&&/^\d+ W/.test(cool))cool="À "+cool;
 return[["Échauffement",warm?wm:0,warm||"Inclus, démarre souple"],
  ["Corps de séance",Math.round(bm),main.map(s=>txt(s,ftp)).join(" · ")],
  ["Retour au calme",cool?cm:0,cool||"Inclus, finis souple"]];
}

const rpeHi=kind=>rpeRange(kind);
let FIT=null;
const fitness=()=>FIT||(FIT=fitnessSeries());
// Forme proposée d'après la fraîcheur de la veille au soir.
function suggestedForm(d){
 const F=fitness();if(!F)return"normal";
 const prev=F.series.filter(x=>x.d<iso(d<today?d:today)).pop();
 if(!prev)return"normal";
 return prev.tsb>5?"frais":prev.tsb<-25?"fatigue":"normal";
}
const FL={fatigue:"Fatigué",normal:"Normal",frais:"Frais"};

// Débrief unique : une phrase, prévu vs réalisé.
function debrief(k){
 const d=parse(k),{p,ftp}=session(d,modeOf(d)),sd=STRAVA[k]&&!STRAVA[k].legacy?STRAVA[k]:null;
 const rpe=+RPE[k]||0,hi=rpeHi(p.kind),high=!!(hi&&rpe>hi[1]),tired=FORM[k]==="fatigue";
 const pr=p.dur>0&&p.kind!=="group"?planProfile(p,p.main,p.dur,ftp):null;
 let t;
 if(!sd)t="Pas de données Strava pour comparer.";
 else if(!pr)t="Sortie sans cible de puissance au plan.";
 else{
  // durée prévue = celle de la carte ; le temps non détaillé est compté en retour au calme facile
  const sec=Math.max(pr.sec,p.dur*60),avg=(pr.avg*pr.sec+.52*ftp*(sec-pr.sec))/sec;
  const dur=sd.dur/(p.dur||pr.sec/60),pow=sd.avgPower?sd.avgPower/avg:null;
  const cmp=`${sd.dur} min pour ${p.dur} prévues${pow?`, ${sd.avgPower} W pour ≈ ${Math.round(avg)} prévus`:""}`;
  const v=dur<0.8?"écourtée":pow&&pow<0.85?(tired?"allégée":"sous la cible"):pow&&pow>1.1?"au-dessus de la cible":dur>1.25?"plus longue que prévu":"conforme";
  t=cap(v)+" : "+cmp+".";
 }
 if(high&&tired)t=t.replace("au-dessus de la cible","plus appuyée")+` RPE ${rpe} en étant fatigué : fatigue ponctuelle, cibles inchangées.`;
 else if(high)t+=` RPE ${rpe}, au-dessus du visé (${RV[p.kind]}).`;
 return t;
}

// ---------- écran Aujourd'hui ----------
const seg=(attr,items,cur)=>`<div class="seg">${items.map(([v,l])=>`<button data-${attr}="${v}" class="${String(cur)===String(v)?"on":""}" aria-pressed="${String(cur)===String(v)}">${l}</button>`).join("")}</div>`;

function sheetHTML(k,ftp){
 const list=LIB.filter(w=>w.ch===pickCh&&(pickDur===120?w.dur>75:pickDur===90?w.dur>60&&w.dur<=95:pickDur===60?w.dur>45&&w.dur<=65:w.dur<=45));
 const g=S.grp[k]||"";
 return`<div class="sheet">
 ${seg("dur",[[45,"≤ 45 min"],[60,"1 h"],[90,"1 h 30"],[120,"2 h"]],pickDur)}
 <div class="chips">${CH.map(c=>`<button data-ch="${c[0]}" class="${pickCh===c[0]?"on":""}">${c[1]}</button>`).join("")}</div>
 <div class="picks">${list.length?list.map(w=>`<button data-pick="${w.id}"><b>${esc(w.title)}</b><span>${h1(w.dur)}</span><small>${ex(w.txt,ftp)}</small></button>`).join(""):`<p class="muted">Aucune séance de ce type sur cette durée.</p>`}</div>
 <span class="lab">Sortie de groupe</span>${seg("grp",[["","Non"],["easy","Tranquille"],["hard","Soutenue"]],g)}
 ${S.over[k]||g?`<button class="link" data-act="reset">Revenir au plan</button>`:""}</div>`;
}

// Recommandations : toujours sur la carte du jour, jamais appliquées seules.
function recoHTML(){
 return window.recos().map(r=>r.ignored
  ?`<p class="status">Ignoré : ${esc(r.text)} · <button class="link" data-restore="${r.id}">Rétablir</button></p>`
  :`<div class="reco"><p><b>${esc(r.text)}</b></p><p class="muted">${esc(cap(r.why))}</p><div class="row"><button data-apply="${r.id}">Appliquer</button><button class="link" data-ignore="${r.id}">Ignorer</button></div></div>`).join("");
}

function renderCard(){
 const d=sel,k=iso(d),m=modeOf(d),{p,ftp}=session(d,m),sd=STRAVA[k],done=!!DONE[k];
 const rest=!p.dur,form=FORM[k]||suggestedForm(d),rv=+RPE[k]||0;
 const t=targets(p,ftp),c=carbs(p);
 let h=`<p class="date">${d.getTime()===today.getTime()?"Aujourd'hui · ":""}${JF[d.getDay()]} ${d.getDate()} ${MF[d.getMonth()]}</p>
 <h1 class="${p.title.length>28?"long":""}"><i class="dot ${TAG(p.kind)}"></i>${esc(p.title).replace(/(\d) (?=(h|W|min|s)(\s|–|$))/g,"$1\u00a0").replace(/h (?=\d)/g,"h\u00a0")}</h1>
 <div class="headrow"><span class="dur">${rest?"Repos":h1(p.dur)}${isBonus(d,p)?" · bonus":""}</span><button class="ghost" data-act="sheet" aria-expanded="${sheet}">${sheet?"Fermer":"Changer"}</button></div>`;
 if((p.ovr||p.mvd)&&p.over)h+=`<p class="why">${esc(cap(p.over))}${p.orig?` · Plan d'origine : ${esc(p.orig)}`:""}</p>`;
 if(p.reco)h+=`<button class="link" data-act="reset">Revenir au plan</button>`;
 if(sheet)h+=sheetHTML(k,ftp);
 if(!rest&&p.kind!=="group")h+=seg("mode",[["ht","Home trainer"],["ext","Extérieur"]],m);
 if(t)h+=`<dl class="targets">${t.map((x,i)=>`<div class="${i===1?"main":""}"><dt>${x[0]}${x[1]?`<span>${h1(x[1])}</span>`:""}</dt><dd>${x[2]}</dd></div>`).join("")}</dl>`;
 else if(p.kind==="group")h+=`<p>${p.main.map(x=>esc(x[1])).join(" ")}</p>`;
 h+=`<span class="lab">Forme du jour</span>${seg("form",Object.entries(FL),form)}
 <span class="lab">RPE${RV[p.kind]&&!rest?`<em>visé ${RV[p.kind]}</em>`:""}</span>
 <div class="rpe">${[1,2,3,4,5,6,7,8,9,10].map(n=>`<button data-rpe="${n}" class="${rv===n?"on":""}" aria-label="RPE ${n}" aria-pressed="${rv===n}">${n}</button>`).join("")}</div>
 ${p.mito?`<span class="lab">Verdict Mitochondria<em>règle le palier suivant</em></span>${seg("mito",[["ok","Réussie"],["gel","Gel"],["ko","Ratée"]],MITO[k]||"")}`:""}
 <div class="actions"><button class="primary${done?" is-done":""}" data-act="done" aria-pressed="${done}">${done?"✓ Séance faite":"Séance faite"}</button><button class="second" data-act="sync"${busy?" disabled":""}>Sync Strava</button></div>
 <p class="status" aria-live="polite">${esc(syncMsg||(SCFG.lastSync?"Dernière synchro : "+new Date(SCFG.lastSync*1000).toLocaleString("fr-FR",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"Jamais synchronisé"))}</p>
 <button class="link" data-act="details" aria-expanded="${details}">${details?"−":"+"} Détails & Nutrition</button>`;
 if(details){
  const w=WARM[p.warm]||WARM.none;
  h+=`<div class="details">`;
  if(c)h+=`<h3>Nutrition</h3><p><b>Avant</b> ${esc(c.before)}</p><p><b>Pendant</b> ${esc(c.during)} ${esc(c.u)}</p><p><b>Après</b> ${esc(c.after)}</p>`;
  if(!rest&&w.steps.length&&w.min)h+=`<h3>Échauffement détaillé</h3>${w.steps.map(s=>`<p><b>${s[0]}</b> ${ex(s[1],ftp)}</p>`).join("")}${w.note&&m==="ht"?`<p>${esc(w.note)}</p>`:""}`;
  if(!rest&&p.so&&m==="ext")h+=`<h3>Sur la route</h3><p>${esc(p.so)}</p>`;
  h+=`<h3>Notes</h3>${p.note?`<p>${esc(p.note)}</p>`:""}<textarea id="note" aria-label="Mes notes" placeholder="Sommeil, jambes, ventilateur…">${esc((NOTES[k]||{}).note||"")}</textarea>
  ${!rest&&!(sd&&actsOf(k).length)?`<label class="fld">Distance (km)<input id="km" type="number" inputmode="decimal" min="0" step="0.1" value="${KM[k]!=null?KM[k]:""}"></label>`:""}</div>`;
 }
 $("#card").innerHTML=h;
}

function renderCal(){
 const y=view.getFullYear(),mo=view.getMonth(),off=(mk(y,mo,1).getDay()+6)%7,n=mk(y,mo+1,0).getDate();
 const short={ss:"Seuil",ou:"Seuil",vo2:"VO2",short:"VO2",group:"Groupe"};
 let cells='<span></span>'.repeat(off);
 for(let i=1;i<=n;i++){
  const d=mk(y,mo,i),k=iso(d),inP=d>=START&&d<=END;
  const p=inP?session(d,dmode(d)).p:null,done=!!DONE[k];
  const st=!p?"":done?"done":p.ms?"missed":p.kind==="rest"||!p.dur?"rest":isBonus(d,p)?"bonus":"plan";
  const lab=!p?"":p.ms?"Ratée":p.kind==="rest"?"Repos":short[p.kind]||(p.dur?h1(p.dur).replace(" min","′"):"Libre");
  const state={done:"fait",missed:"ratée",rest:"repos",bonus:"bonus",plan:"prévu"}[st]||"";
  cells+=`<button data-date="${k}" class="${st}${d.getTime()===sel.getTime()?" sel":""}${d.getTime()===today.getTime()?" today":""}"${inP?"":" disabled"} aria-label="${i} ${MF[mo]}${p?", "+esc(p.title)+", "+state:""}"><span>${i}</span><i></i><small>${lab}</small></button>`;
 }
 $("#cal").innerHTML=`<div class="calhead"><h2>${cap(MF[mo])} ${y}</h2><div><button data-act="prev" aria-label="Mois précédent"${y===START.getFullYear()&&mo===START.getMonth()?" disabled":""}>‹</button><button data-act="today">Aujourd'hui</button><button data-act="next" aria-label="Mois suivant"${y===END.getFullYear()&&mo===END.getMonth()?" disabled":""}>›</button></div></div>
 <div class="grid dows">${["L","M","M","J","V","S","D"].map(x=>`<span>${x}</span>`).join("")}</div><div class="grid">${cells}</div>
 <p class="legend"><span class="done">Fait</span><span class="plan">Prévu</span><span class="bonus">Bonus</span><span class="rest">Repos</span></p>`;
}

// ---------- compte rendu de la semaine (sous le calendrier) ----------
const crAll=()=>LS.get("plan4wkg-cr",{});
const crMonday=()=>monday(sel);
function crTemplate(mon){
 let t="";for(let i=0;i<7;i++){const d=addD(mon,i),p=session(d,dmode(d)).p;t+=DL[i]+" ("+(p.title||"")+(isBonus(d,p)?", bonus":"")+") : \n"}
 return t+"Jambes (1 frais à 5 cuit) : \nNotes : \n";
}
// ce que l'appli sait déjà, ajouté à la copie
function crRecap(mon){
 let r="";for(let i=0;i<7;i++){
  const k=iso(addD(mon,i)),sd=STRAVA[k],note=(NOTES[k]||{}).note;
  const f=[DONE[k]?"fait":null,sd&&sd.dur?sd.dur+" min":null,sd&&sd.avgPower?sd.avgPower+" W moy.":null,sd&&sd.weighted?sd.weighted+" W norm.":null,sd&&sd.avgHr?"FC "+sd.avgHr:null,RPE[k]?"RPE "+RPE[k]+"/10":null,FORM[k]?"forme "+FL[FORM[k]]:null,KM[k]?KM[k]+" km":null,note?"note : "+note:null].filter(Boolean);
  if(f.length)r+=DL[i]+" : "+f.join(", ")+"\n";
 }
 return r?"\nRécap appli :\n"+r:"";
}
function renderCR(){
 const mon=crMonday(),k=iso(mon);
 $("#cr").innerHTML=`<button class="link" data-act="cr" aria-expanded="${crOpen}">${crOpen?"−":"+"} Compte rendu de la semaine</button>${crOpen?`<p class="muted">Semaine du ${mon.getDate()} ${MF[mon.getMonth()]}</p><textarea id="crt" data-k="${k}" aria-label="Compte rendu de la semaine">${esc(crAll()[k]??crTemplate(mon))}</textarea><button class="second" data-act="crcopy">Copier le compte rendu</button><p class="status" id="crmsg" aria-live="polite"></p>`:""}`;
}
function copyCR(){
 const ta=$("#crt"),text=ta.value+crRecap(parse(ta.dataset.k)),ok=()=>$("#crmsg").textContent="Copié. Colle-le dans le chat.";
 const fallback=()=>{const t=document.createElement("textarea");t.value=text;document.body.appendChild(t);t.select();const done=document.execCommand("copy");t.remove();done?ok():$("#crmsg").textContent="Copie impossible."};
 navigator.clipboard?navigator.clipboard.writeText(text).then(ok,fallback):fallback();
}

// ---------- écran Bilan ----------
function chart(F){
 let s=F.series;if(period!=="season")s=s.slice(-7*+period);
 const VW=340,VH=200,L=30,R=6,T=8,B=22,vals=[0];s.forEach(x=>vals.push(x.ctl,x.atl,x.tsb));
 const lo=Math.floor(Math.min(...vals)/20)*20,hi=Math.ceil(Math.max(...vals)/20)*20||20;
 const X=i=>L+(s.length>1?i/(s.length-1):0)*(VW-L-R),Y=v=>T+(1-(v-lo)/(hi-lo))*(VH-T-B),step=hi-lo>120?40:20;
 let g="";for(let v=lo;v<=hi;v+=step)g+=`<line x1="${L}" x2="${VW-R}" y1="${Y(v)}" y2="${Y(v)}" class="${v===0?"zero":"gl"}"/><text x="${L-5}" y="${Y(v)+4}" text-anchor="end">${v}</text>`;
 [0,Math.floor((s.length-1)/2),s.length-1].forEach((i,j)=>{g+=`<text x="${X(i)}" y="${VH-5}" text-anchor="${["start","middle","end"][j]}">${s[i].d.slice(8)}/${s[i].d.slice(5,7)}</text>`});
 const line=key=>`<polyline class="${key}" points="${s.map((x,i)=>X(i).toFixed(1)+","+Y(x[key]).toFixed(1)).join(" ")}"/>`;
 return`<svg class="chart" viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Forme, fatigue et fraîcheur">${g}${line("ctl")}${line("atl")}${line("tsb")}</svg>`;
}
function weekSummary(){
 const H=weekHours(today),mon=monday(today);let km=0,load=0;
 for(let i=0;i<7;i++){const k=iso(addD(mon,i));km+=actsOf(k).length?actsOf(k).reduce((s,a)=>s+(+a.distance||0),0)/1000:(DONE[k]?+KM[k]||0:0)}
 const F=fitness();if(F)F.series.forEach(x=>{if(x.d>=iso(mon))load+=x.tss});
 return`<section><h2>Cette semaine</h2><div class="kpis"><div><b>${h1(H.done)}</b><span>sur ${h1(H.must)} prévues${H.bonus?` · bonus ${h1(H.bonus)}`:""}</span></div><div><b>${nf(km)} km</b><span>distance</span></div><div><b>${F?nf(load):"—"}</b><span>charge</span></div></div></section>`;
}
function renderBilan(){
 const F=fitness();
 const rh=recoHTML();
 let h=(rh?`<section><h2>Propositions</h2>${rh}</section>`:"")+`<section><h2>Forme · Fatigue · Fraîcheur</h2>`;
 h+=F?`<div class="kpis keys"><div class="ctl"><b>${Math.round(F.ctl)}</b><span>Forme (CTL)</span></div><div class="atl"><b>${Math.round(F.atl)}</b><span>Fatigue (ATL)</span></div><div class="tsb"><b>${Math.round(F.tsb)}</b><span>Fraîcheur (TSB)</span></div></div>${seg("period",[["4","4 sem."],["8","8 sem."],["season","Saison"]],period)}${chart(F)}`:`<p class="muted">Synchronise Strava pour afficher la courbe.</p>`;
 h+=`</section>${weekSummary()}<section><h2>Sorties</h2>`;
 const keys=[...new Set([...Object.keys(DONE),...Object.values(ACTIVITIES).map(a=>a.date)])].filter(k=>k>=iso(START)&&k<=iso(today)).sort().reverse();
 h+=keys.length?keys.map(k=>{
  const d=parse(k),sd=STRAVA[k],p=session(d,modeOf(d)).p,note=(NOTES[k]||{}).note;
  const f=[sd&&sd.dur?h1(sd.dur):null,sd&&sd.avgPower?sd.avgPower+" W moy.":null,sd&&sd.weighted?sd.weighted+" W norm.":null,sd&&sd.avgHr?"FC "+sd.avgHr:null,"RPE "+(+RPE[k]||"—"),"Forme : "+(FL[FORM[k]]||"—")].filter(Boolean);
  return`<article><button data-open="${k}"><span class="when">${JF[d.getDay()]} ${d.getDate()} ${MF[d.getMonth()]}</span><b>${esc(sd&&sd.name&&p.kind==="free"?sd.name:p.title)}</b></button><p class="facts">${f.map(x=>`<span>${esc(x)}</span>`).join("")}</p><p>${esc(debrief(k))}</p>${note?`<p class="muted">${esc(note)}</p>`:""}</article>`}).join(""):`<p class="muted">Aucune sortie pour le moment.</p>`;
 $("#bilan").innerHTML=h+"</section>";
}

// ---------- écran Réglages ----------
const wkg=(f,kg)=>kg>0?(f/kg).toFixed(2).replace(".",",")+" W/kg":"";
function renderSet(){
 const ws=waxState(),iv=+S.waxKm||300,kg=weight();
 const f=(id,l,v)=>`<label class="fld">${l}<input id="${id}" type="number" inputmode="decimal" min="1" value="${v}"></label>`;
 $("#set").innerHTML=`<section><h2>Repères physiologiques</h2><div class="fields">${f("fh","FTP Home Trainer (W)",S.ftpHT)}${f("fe","FTP Extérieur (W)",S.ftpExt)}${f("pm","PMA (W)",S.pma)}${f("kg","Poids (kg)",kg)}</div>
 <p class="muted" id="wkg">FTP ext. ${wkg(S.ftpExt,kg)} · PMA ${wkg(S.pma,kg)}</p><button class="primary" data-act="save">Enregistrer</button><p class="status" aria-live="polite">${setMsg}</p></section>
 <section><h2>Entretien vélo</h2>${ws?`<p><b>${ws.km} / ${iv} km</b> depuis la cire du ${ws.date.split("-").reverse().join("/")}${ws.km>=iv?` · <span class="warn">à recirer</span>`:""}</p><div class="bar${ws.km>=iv?" over":""}"><i style="width:${Math.min(100,ws.km/iv*100)}%"></i></div>`:`<p class="muted">Aucune cire enregistrée.</p>`}<button class="second" data-act="wax">Cire refaite (remise à zéro)</button></section>
 <section><h2>Connexion & Sauvegarde</h2><p>Strava : <b>${SESSION?"connecté":"non connecté"}</b></p><div class="row">${SESSION?`<button class="second" data-act="disconnect">Déconnecter</button>`:""}<button class="second" data-act="connect">Reconnecter</button></div>
 <div class="row"><button class="second" data-act="export">Exporter mes données</button><label class="second file">Importer une sauvegarde<input id="file" type="file" accept="application/json,.json"></label></div><p class="status" aria-live="polite">${esc(dataMsg)}</p></section>`;
}

function renderAll(){FIT=null;sync();window.resetAdapt();renderCard();renderCal();renderCR();renderBilan();renderSet()}
function showPage(n){
 if(!["today","bilan","set"].includes(n))n="today";
 document.querySelectorAll(".page").forEach(p=>p.hidden=p.dataset.page!==n);
 document.querySelectorAll("nav button").forEach(b=>{const on=b.dataset.tab===n;b.classList.toggle("on",on);b.setAttribute("aria-current",on?"page":"false")});
 LS.set("plan4wkg-tab",n);scrollTo(0,0);
}
function select(k){sel=parse(k);view=mk(sel.getFullYear(),sel.getMonth(),1);mode=null;sheet=false;details=false;renderCard();renderCal();renderCR()}

// ---------- Strava ----------
const worker=()=>String(SCFG.workerUrl||"").trim().replace(/\/$/,"");
// Sortie trop courte pour valider la journée : moins de 20 min, ou moins de 60 % d'une séance clé.
let MANUAL=LS.get("plan4wkg-manual",{});
function tooShort(k,min){
 window.resetAdapt();const p=plan(parse(k));
 return min<20||(["ss","vo2","short","ou"].includes(p.kind)&&min<.6*p.dur);
}
function rebuild(){
 const days={};
 Object.entries(STRAVA||{}).forEach(([k,v])=>{if(v&&!actsOf(k).length)days[k]={...v,legacy:true}});
 const by={};Object.values(ACTIVITIES).forEach(a=>{if(a&&a.date)(by[a.date]=by[a.date]||[]).push(a)});
 Object.entries(by).forEach(([k,l])=>{
  const sum=f=>l.reduce((s,a)=>s+(+a[f]||0),0);
  // moyennes pondérées par la durée
  const avg=f=>{const x=l.filter(a=>+a[f]>0),t=x.reduce((s,a)=>s+(+a.moving_time||0),0);return t?Math.round(x.reduce((s,a)=>s+a[f]*a.moving_time,0)/t):null};
  days[k]={km:Math.round(sum("distance")/100)/10,kj:Math.round(sum("kilojoules")),dur:Math.round(sum("moving_time")/60),n:l.length,name:l.map(a=>a.name||"Sortie").join(" + "),elev:Math.round(sum("total_elevation_gain")),weighted:avg("weighted_average_watts"),avgHr:avg("average_heartrate"),avgPower:avg("average_watts"),maxHr:Math.max(0,...l.map(a=>+a.max_heartrate||0))};
  KM[k]=days[k].km;
  if(!tooShort(k,days[k].dur))DONE[k]=true;else if(!MANUAL[k])delete DONE[k];
 });
 STRAVA=days;
 LS.set("plan4wkg-strava",STRAVA);LS.set("plan4wkg-km",KM);LS.set("plan4wkg-done",DONE);LS.set("plan4wkg-activities",ACTIVITIES);
}
function connect(){
 if(!worker()){const u=prompt("Adresse du serveur Strava (Worker)");if(!u||!/^https:\/\//.test(u.trim()))return;SCFG.workerUrl=u.trim().replace(/\/$/,"");LS.set("plan4wkg-scfg",SCFG)}
 location.href=worker()+"/auth/start";
}
async function stravaSync(){
 if(busy)return;
 try{
  const url=worker();if(!url||!SESSION)throw new Error("Connecte Strava dans Réglages.");
  busy=true;syncMsg="Synchronisation…";renderCard();
  const from=Math.floor(START.getTime()/1000);
  const after=SCFG.metricsBackfillVersion===3&&SCFG.lastSync?Math.max(from,Math.floor(SCFG.lastSync)-3*86400):from;
  let page=1,added=0;
  for(;;){
   const r=await fetch(`${url}/api/activities?after=${after}&per_page=100&page=${page}`,{headers:{Authorization:"Bearer "+SESSION}});
   if(!r.ok)throw new Error(r.status===401?"Session expirée, reconnecte Strava.":"Erreur "+r.status);
   const j=await r.json(),arr=Array.isArray(j)?j:(j.activities||[]);
   arr.forEach(a=>{
    if(!a.id||!/Ride/i.test(a.sport_type||a.type||""))return;
    const date=(a.start_date_local||a.start_date||"").slice(0,10);if(!date)return;
    const id=String(a.id);if(!ACTIVITIES[id])added++;
    const o={id,date,name:a.name||"Sortie",sport_type:a.sport_type||a.type||"Ride",start_date:a.start_date||null,start_date_local:a.start_date_local||null,trainer:!!a.trainer,commute:!!a.commute,source:"strava",kilojoules:a.kilojoules==null?null:+a.kilojoules,calories:a.calories==null?null:+a.calories};
    ["distance","moving_time","elapsed_time","total_elevation_gain","average_watts","weighted_average_watts","max_watts","average_heartrate","max_heartrate","average_cadence"].forEach(f=>o[f]=+a[f]||0);
    ACTIVITIES[id]=o;
   });
   if(arr.length<100)break;page++;
  }
  rebuild();SCFG.lastSync=Date.now()/1000;SCFG.metricsBackfillVersion=3;LS.set("plan4wkg-scfg",SCFG);
  syncMsg=added?added+" nouvelle(s) sortie(s)":"";
 }catch(e){console.warn("strava",e);syncMsg="Strava : "+e.message}
 busy=false;renderAll();
}

// ---------- sauvegarde (même format que l'ancienne version) ----------
const okKey=k=>/^plan4wkg-[a-z0-9-]+$/i.test(k)&&k!=="plan4wkg-stok"&&k!=="plan4wkg-strava-session";
function exportData(){
 const data={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(okKey(k))data[k]=localStorage.getItem(k)}
 const a=document.createElement("a");
 a.href=URL.createObjectURL(new Blob([JSON.stringify({app:"velotracker",version:1,exportedAt:new Date().toISOString(),data})],{type:"application/json"}));
 a.download="velotracker-sauvegarde-"+iso(new Date())+".json";document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
function importData(text){
 const fail=m=>{dataMsg=m;renderSet()};
 let o;try{o=JSON.parse(text)}catch(e){return fail("Fichier illisible.")}
 const keys=o&&o.app==="velotracker"&&o.data?Object.keys(o.data).filter(k=>okKey(k)&&typeof o.data[k]==="string"):[];
 if(!keys.length)return fail("Ce n'est pas une sauvegarde VeloTracker.");
 if(!confirm("Remplacer les données actuelles par la sauvegarde du "+String(o.exportedAt||"").slice(0,10)+" ?"))return;
 const old={};Object.keys(localStorage).filter(okKey).forEach(k=>old[k]=localStorage.getItem(k));
 try{Object.keys(old).forEach(k=>localStorage.removeItem(k));keys.forEach(k=>localStorage.setItem(k,o.data[k]))}
 catch(e){Object.keys(old).forEach(k=>localStorage.setItem(k,old[k]));return fail("Restauration impossible, rien n'a été modifié.")}
 location.reload();
}

// ---------- actions ----------
const saveOver=()=>LS.set("plan4wkg-over",S.over),saveGrp=()=>LS.set("plan4wkg-grp",S.grp);
document.addEventListener("click",e=>{
 const b=e.target.closest("button");if(!b||b.disabled)return;
 const D=b.dataset,k=iso(sel);
 if(D.tab)return showPage(D.tab);
 if(D.apply){window.decide(D.apply,"ok");return renderAll()}
 if(D.ignore){window.decide(D.ignore,"no");return renderAll()}
 if(D.restore){window.restoreReco(D.restore);return renderAll()}
 if(D.date)return select(D.date),scrollTo({top:0,behavior:"smooth"});
 if(D.open)return select(D.open),showPage("today");
 if(D.period){period=D.period;return renderBilan()}
 if(D.mode){mode=D.mode;return renderCard()}
 if(D.dur){pickDur=+D.dur;return renderCard()}
 if(D.ch){pickCh=D.ch;return renderCard()}
 if(D.mito){if(MITO[k]===D.mito)delete MITO[k];else MITO[k]=D.mito==="ok"&&+RPE[k]>8.5?"gel":D.mito;LS.set("plan4wkg-mito",MITO);return renderAll()}
 if(D.form){FORM[k]=D.form;LS.set("plan4wkg-form",FORM);return renderAll()}
 if(D.rpe){const n=+D.rpe;if(RPE[k]===n)delete RPE[k];else{RPE[k]=n}LS.set("plan4wkg-rpe",RPE);return renderAll()}
 if(D.pick){const w=byId(D.pick);window.undoReco(k);S.over[k]={spec:w.spec,reason:"Bibliothèque : "+w.title};delete S.grp[k];saveOver();saveGrp();sheet=false;return renderAll()}
 if(D.grp!==undefined){if(D.grp)S.grp[k]=D.grp;else delete S.grp[k];saveGrp();return renderAll()}
 switch(D.act){
  case"cr":crOpen=!crOpen;return renderCR();
  case"crcopy":return copyCR();
  case"sheet":sheet=!sheet;return renderCard();
  case"details":details=!details;return renderCard();
  case"reset":window.undoReco(k);delete S.over[k];delete S.grp[k];saveOver();saveGrp();sheet=false;return renderAll();
  case"done":if(DONE[k]){delete DONE[k];delete MANUAL[k]}else{DONE[k]=MANUAL[k]=true}LS.set("plan4wkg-done",DONE);LS.set("plan4wkg-manual",MANUAL);return renderAll();
  case"sync":return void stravaSync();
  case"prev":view=mk(view.getFullYear(),view.getMonth()-1,1);return renderCal();
  case"next":view=mk(view.getFullYear(),view.getMonth()+1,1);return renderCal();
  case"today":return select(iso(clamp(today)));
  case"save":{
   const v=id=>+$("#"+id).value;
   if(![v("fh"),v("fe"),v("pm"),v("kg")].every(x=>x>0)){setMsg="Chaque champ doit être un nombre positif.";return renderSet()}
   S.ftpHT=v("fh");S.ftpExt=v("fe");S.pma=v("pm");saveSet();LS.set("plan4wkg-4dp",{...P4(),kg:v("kg")});setMsg="Enregistré.";return renderAll()}
  case"wax":if(confirm("Remettre le compteur de cire à zéro ?")){S.wax={setAt:iso(new Date()),baseKm:0};LS.set("plan4wkg-wax",S.wax);renderAll()}return;
  case"connect":return connect();
  case"disconnect":SESSION=null;try{localStorage.removeItem("plan4wkg-strava-session")}catch(x){}return renderSet();
  case"export":return exportData();
 }
});
document.addEventListener("input",e=>{
 const t=e.target,k=iso(sel);
 if(t.id==="crt"){const all=crAll();all[t.dataset.k]=t.value;LS.set("plan4wkg-cr",all)}
 if(t.id==="note"){NOTES[k]=NOTES[k]||{};NOTES[k].note=t.value;LS.set("plan4wkg-review",NOTES)}
 if(t.id==="km"){KM[k]=+t.value;LS.set("plan4wkg-km",KM)}
 if(["fe","pm","kg"].includes(t.id)){setMsg="";$("#wkg").textContent=`FTP ext. ${wkg(+$("#fe").value,+$("#kg").value)} · PMA ${wkg(+$("#pm").value,+$("#kg").value)}`}
});
document.addEventListener("change",e=>{
 const t=e.target;
 if(t.id==="file"&&t.files[0])t.files[0].text().then(importData);
 if(t.id==="km"||t.id==="note"){FIT=null;sync();renderBilan();renderSet()}
});

// ---------- démarrage ----------
const url=new URL(location.href),hash=location.hash.match(/(?:^#|&)strava_session=([a-f0-9]{64})(?:&|$)/);
const connected=url.searchParams.get("strava")==="connected";
if(hash){SESSION=hash[1];LS.set("plan4wkg-strava-session",SESSION)}
if(url.searchParams.get("strava")==="error")syncMsg="Strava : connexion refusée";
if(hash||url.searchParams.has("strava"))history.replaceState({},"",location.pathname);
if(Object.keys(ACTIVITIES).length)rebuild();
renderAll();showPage(LS.get("plan4wkg-tab","today"));
if(hash||(connected&&SESSION))stravaSync();
try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
// appli restée ouverte : rechargée quand la date change
const opened=iso(new Date()),roll=()=>{if(!document.hidden&&iso(new Date())!==opened)location.reload()};
document.addEventListener("visibilitychange",roll);setInterval(roll,60000);
if("serviceWorker"in navigator)addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));
})();
