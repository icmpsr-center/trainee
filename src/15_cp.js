/* ============ قالب صفحة الحقيبة (منقول من منصة المحاضر الذكية — للعرض فقط) ============ */
const mt=t=>esc(t).replace(/\n/g,"<br>"); const num=n=>AR(n); const hasMath=()=>false; const loadMath=async()=>{}; const setNotation=()=>{};

function cpTx(lang, field){ const med=!field||field==="med", en=lang==="en";
  const A={tabs:{goals:"الأهداف",video:"الفيديو التعليمي",map:"الخريطة الذهنية",cards:"فلاش كارد",mods:"الوحدات",drills:med?"تدريبات سريرية":"تمارين تطبيقية",exam:"الاختبار",cert:"الشهادة"},
    heads:{goals:["بطاقة البرنامج التدريبي","الأهداف التعليمية ومخرجات التعلم"],video:["المحاضرة المسجّلة","الفيديو التعليمي"],map:["التلخيص البصري التفاعلي","الخريطة الذهنية"],cards:["مراجعة سريعة","بطاقات المراجعة (فلاش كارد)"],mods:["المادة العلمية والتطبيقية","الوحدات العلمية"],drills:med?["تطبيق سريري","تدريبات سريرية تفاعلية"]:["تطبيق عملي","تمارين تطبيقية محلولة"],exam:["التقييم النهائي","اختبار المحاضرة"],cert:["شهادة إتمام","شهادة إتمام البرنامج التدريبي"]},
    maps:[["radial","شعاعية"],["tree","شجرية"],["scheme",med?"مخطط قرار":"مخطط خطوات"],["cards","بطاقات مرقّمة"],["time","تسلسل"]],
    org:"المركز الدولي للدراسات والأبحاث الطبية والصيدلانية", dept:"قسم التدريب والتعليم المستمر • ICMPSR", deptS:"قسم التدريب والتعليم المستمر",
    flip:"اضغط لقلب البطاقة ↻", drill:med?"اضغط لعرض القرار السليم ↻":"اضغط لعرض الحل ↻", detail:"اضغط على أي فرع في الخريطة الذهنية لعرض ملخصه.",
    vhint:"شاهد المحاضرة كاملة، ثم راجع الخريطة والبطاقات قبل الاختبار.", vph:"يظهر هنا فيديو المحاضرة", vwait:"جارٍ تجهيز الفيديو…", fs:"⛶ ملء الشاشة", slides:"العرض التفاعلي بالشرائح",
    exPh:"يظهر هنا اختبار المحاضرة", exPh2:n=>`${num(n)} سؤال، ويُصحَّح آلياً عند الإرسال.`, lockT:"الشهادة مغلقة حالياً", lockD:"تظهر شهادة الإتمام باسمك تلقائياً فور اجتياز اختبار المحاضرة بنسبة <strong>75٪ على الأقل</strong>.",
    mods:n=>`الوحدات (${num(n)})`, exam:n=>`الاختبار (${num(n)} ${n>10?"سؤالاً":"أسئلة"})`, caseH:med?"دراسة الحالة التطبيقية":"مثال تطبيقي محلول", lang:"English",
    foot:"المركز الدولي للدراسات والأبحاث الطبية والصيدلانية (ICMPSR) — قسم التدريب والتعليم المستمر", lect:"المحاضر", lectH:"عن المحاضر", cv:"السيرة الذاتية الكاملة",
    cT:"شهادة إتمام برنامج تدريبي", cPre:"يشهد المركز الدولي للدراسات والأبحاث الطبية والصيدلانية بأن المتدرّب/ـة:", cDone:(c,l,p)=>`قد أتمّ بنجاح متطلبات <strong>${c}</strong>${l?` — المحاضرة: <strong>${l}</strong>`:""}، واجتاز التقييم بنجاح بنسبة <strong>${p}٪</strong>.`, cL:"المحاضر", cD:"التاريخ", cN:"رقم الشهادة", cDl:"تنزيل الشهادة"};
  if(!en) return A;
  return {...A, tabs:{goals:"Objectives",video:"Video",map:"Mind map",cards:"Flashcards",mods:"Modules",drills:med?"Clinical drills":"Practice exercises",exam:"Exam",cert:"Certificate"},
    heads:{goals:["Program card","Learning objectives and outcomes"],video:["Recorded lecture","Lecture video"],map:["Interactive visual summary","Mind map"],cards:["Quick review","Review flashcards"],mods:["Scientific and applied content","Scientific modules"],drills:med?["Clinical application","Interactive clinical drills"]:["Practical application","Worked practice exercises"],exam:["Final assessment","Lecture exam"],cert:["Completion certificate","Training program completion certificate"]},
    maps:[["radial","Radial"],["tree","Tree"],["scheme",med?"Decision chart":"Steps chart"],["cards","Numbered cards"],["time","Sequence"]],
    org:"International Center for Medical & Pharmaceutical Studies and Research", dept:"Training & Continuing Education Dept • ICMPSR", deptS:"Training & Continuing Education Department",
    flip:"Tap to flip ↻", drill:med?"Tap to see the right decision ↻":"Tap to see the solution ↻", detail:"Tap any branch of the mind map to see its summary.",
    vhint:"Watch the full lecture, then review the map and cards before the exam.", vph:"The lecture video appears here", vwait:"Preparing the video…", fs:"⛶ Full screen", slides:"Interactive slide view",
    exPh:"The lecture exam appears here", exPh2:n=>`${num(n)} questions, graded automatically on submission.`, lockT:"The certificate is locked", lockD:"Your completion certificate appears automatically once you pass the lecture exam with <strong>at least 75%</strong>.",
    mods:n=>`Modules (${num(n)})`, exam:n=>`Exam (${num(n)} questions)`, caseH:med?"Applied case study":"Worked example", lang:"العربية",
    foot:"International Center for Medical & Pharmaceutical Studies and Research (ICMPSR) — Training & Continuing Education Department", lect:"Lecturer", lectH:"About the lecturer", cv:"Full CV",
    cT:"Certificate of Training Completion", cPre:"The International Center for Medical & Pharmaceutical Studies and Research certifies that:", cDone:(c,l,p)=>`has successfully completed <strong>${c}</strong>${l?` — lecture: <strong>${l}</strong>`:""}, and passed the assessment with <strong>${p}%</strong>.`, cL:"Lecturer", cD:"Date", cN:"Certificate No.", cDl:"Download certificate"}; }
const CP_TABS=["goals","video","map","cards","mods","drills","exam","cert"];
const CP_MAPS=cpTx("ar","med").maps; // للمحرّر
const cpArr=a=>Array.isArray(a)?a:[];
const cpE=t=>mt(String(t??"")).replace(/([(\[]?)(<span class="mjx[^"]*" dir="ltr">[\s\S]*?<\/svg><\/span>)([)\].,،؛:]*)/g,(m,a,x,b)=>a||b?`<span style="white-space:nowrap">${a}${x}${b}</span>`:x); // نص مع الرموز الرياضية (MathJax) إن وُجدت، والأقواس ملتصقة بالمعادلة
const cpBold=t=>{ const s=String(t||""); const m=s.match(/^([^:：$]{2,48})[:：]\s*([\s\S]+)$/); return m?`<strong>${cpE(m[1])}:</strong> ${cpE(m[2])}`:cpE(s); };
const cpData=(c,lang)=>lang==="en"&&c.en?{...c,...c.en,map:{...(c.en.map||{}),style:c.map?.style}}:c;
async function cpMathReady(c, notation){ setNotation({settings:{notation}}); if(hasMath(JSON.stringify(c))) await loadMath(); }
function cpHas(c,k,o){ if((c.hide||{})[k]) return false;
  return k==="goals"?cpArr(c.objectives).length>0: k==="map"?cpArr(c.map?.branches).length>0: k==="cards"?cpArr(c.cards).length>0: k==="mods"?cpArr(c.mods).length>0: k==="drills"?cpArr(c.drills).length>0: k==="video"?!!o.video: (k==="exam"||k==="cert")?!!o.exam: false; }
function cpMapHTML(m, style){
  const c=m?.center||{}, br=cpArr(m?.branches);
  const hub=`<div class="cp-hub"><b>${cpE(c.t1||"")}</b>${c.t2?`<span>${cpE(c.t2)}</span>`:""}${c.sub?`<small>${cpE(c.sub)}</small>`:""}</div>`;
  const node=(b,i,num)=>`<div class="cp-node" data-b="${i}" data-n="${i+1}"><h5>${num?`<span class="cp-num">${i+1}</span>`:""}${cpE(b.t||"")}</h5><ul>${cpArr(b.items).map(x=>`<li>${cpE(x)}</li>`).join("")}</ul></div>`;
  if(style==="tree") return `<div class="cp-tree">${hub}<div class="cp-tb">${br.map((b,i)=>`<div><div class="cp-sa" data-b="${i}" style="cursor:pointer">${cpE(b.t||"")}</div>${cpArr(b.items).map(x=>`<div class="cp-leaf">${cpE(x)}</div>`).join("")}</div>`).join("")}</div></div>`;
  if(style==="scheme") return `<div class="cp-scheme"><div class="cp-sroot">${c.sub?`<small>${cpE(c.sub)}</small>`:""}<b>${cpE([c.t1,c.t2].filter(Boolean).join(" "))}</b></div><div class="cp-sbr">${br.map((b,i)=>{ const it=cpArr(b.items), last=it.length>1?it[it.length-1]:"", mid=it.length>1?it.slice(0,-1):it;
      return `<div class="cp-scol" data-b="${i}" style="cursor:pointer"><div class="cp-sa">${cpE(b.t||"")}</div>${mid.map(x=>`<div class="cp-sarr">↓</div><div class="cp-sb">${cpE(x)}</div>`).join("")}${last?`<div class="cp-sarr">↓</div><div class="cp-sc">${cpE(last)}</div>`:""}</div>`; }).join("")}</div></div>`;
  if(style==="cards") return `<div class="cp-cards4">${br.map((b,i)=>node(b,i,true)).join("")}</div>`;
  if(style==="time") return `<div class="cp-time">${hub}${br.map((b,i)=>node(b,i)).join("")}</div>`;
  const rows=Math.max(1,Math.ceil(br.length/2));
  return `<div class="cp-rad"><svg class="cp-lines" aria-hidden="true"></svg>${hub.replace('class="cp-hub"',`class="cp-hub" style="grid-row:1 / span ${rows}"`)}${br.map((b,i)=>node(b,i).replace('class="cp-node"',`class="cp-node" style="grid-column:${i%2?3:1};grid-row:${Math.floor(i/2)+1}"`)).join("")}</div>`;
}
// خطوط الفروع المنحنية في الخريطة الشعاعية (تُرسم بعد التخطيط وعند تغيّر المقاس)
function cpLines(root){ root.querySelectorAll(".cp-rad").forEach(r=>{ const svg=r.querySelector("svg.cp-lines"), hub=r.querySelector(".cp-hub"); if(!svg||!hub||getComputedStyle(svg).display==="none") return;
  const R=r.getBoundingClientRect(), H=hub.getBoundingClientRect(); if(!R.width) return; svg.setAttribute("viewBox",`0 0 ${R.width} ${R.height}`);
  svg.innerHTML=[...r.querySelectorAll(".cp-node")].map(n=>{ const b=n.getBoundingClientRect(); const right=b.left>H.left; const x=(right?b.left:b.right)-R.left, y=b.top-R.top+b.height/2;
    const sx=(right?H.right:H.left)-R.left, sy=Math.max(H.top-R.top+24,Math.min(H.bottom-R.top-24,y)), mx=(sx+x)/2;
    return `<path d="M${sx} ${sy} C ${mx} ${sy}, ${mx} ${y}, ${x} ${y}" stroke="#c89b3c" stroke-width="3.2" fill="none"/><circle cx="${sx}" cy="${sy}" r="6" fill="#f3d689"/>`; }).join(""); }); }
const cpFlip=(list,hint)=>`<div class="cp-fgrid">${cpArr(list).map(f=>`<div class="cp-fc" tabindex="0" role="button"><div class="cp-fi"><div class="cp-ff">${f.tag?`<span class="t">${cpE(f.tag)}</span>`:""}<h4>${cpE(f.front||"")}</h4><span class="h">${hint}</span></div><div class="cp-fb"><p>${cpE(f.back||"")}</p></div></div></div>`).join("")}</div>`;
function cpBlock(b, X){ const h=b.h?`<h5 class="cp-h5">${cpE(b.h)}</h5>`:"";
  switch(b.type){
    case "boxes":{ const bx=cpArr(b.boxes); const g=bx.length<2?"":bx.length===2||bx.length===4?"cp-g2":"cp-g3";
      return `<div>${h}<div class="${g}">${bx.map(x=>{ const it=cpArr(x.items); return `<div class="cp-ib">${x.h?`<h5>${cpE(x.h)}</h5>`:""}${it.length>1?`<ul>${it.map(i=>`<li>${cpBold(i)}</li>`).join("")}</ul>`:`<p style="font-size:.9rem">${cpBold(it[0]||"")}</p>`}</div>`; }).join("")}</div></div>`; }
    case "steps": return `<div>${h}<div class="cp-ww">${cpArr(b.steps).map(s=>`<div class="cp-wi"><div class="cp-wl">${cpE(s.l||"")}</div><h6>${cpE(s.h||"")}</h6><p>${cpE(s.p||"")}</p></div>`).join("")}</div></div>`;
    case "scheme": return `<div>${h}<div class="cp-scheme"><div class="cp-sroot">${b.root_en?`<small dir="auto">${cpE(b.root_en)}</small>`:""}<b>${cpE(b.root||"")}</b></div><div class="cp-sbr">${cpArr(b.cols).map(x=>`<div class="cp-scol"><div class="cp-sa">${cpE(x.a||"")}</div>${x.b?`<div class="cp-sarr">↓</div><div class="cp-sb">${cpE(x.b)}</div>`:""}${x.c?`<div class="cp-sarr">↓</div><div class="cp-sc">${cpE(x.c)}</div>`:""}</div>`).join("")}</div></div></div>`;
    case "case": return `<div class="cp-case"><h5>${cpE(b.h||X.caseH)}</h5><p>${String(b.p||"").split("\n").map(cpBold).join("<br>")}</p></div>`;
    case "table":{ const rows=cpArr(b.rows).map(r=>Array.isArray(r)?r:String(r).split("|").map(x=>x.trim()));
      return `<div>${h}<div class="cp-tw"><table class="cp-tbl">${cpArr(b.head).length?`<thead><tr>${cpArr(b.head).map(x=>`<th>${cpE(x)}</th>`).join("")}</tr></thead>`:""}<tbody>${rows.map(r=>`<tr>${r.map(x=>`<td>${cpE(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></div>`; }
    default: return `<div>${h}<p class="cp-p">${String(b.p||"").split("\n").map(cpBold).join("<br>")}</p></div>`;
  }
}
const cpMods=(mods,X)=>cpArr(mods).map((m,i)=>`<article class="cp-mod"><div class="cp-mh"><h4>${cpE(m.title||"")}</h4><span class="cp-badge">${esc(m.badge||`Module ${String(i+1).padStart(2,"0")}`)}</span></div><div class="cp-mb">${cpArr(m.blocks).map(b=>cpBlock(b,X)).join("")}</div></article>`).join("");
// o: {video:bool, exam:{n}|null, preview:bool, lang:"ar"|"en", field}
function cpPage(c0, o={}){
  const lang=o.lang==="en"&&c0.en?"en":"ar", c=cpData(c0,lang), X=cpTx(lang, o.field||c0.field);
  const tabs=CP_TABS.filter(k=>cpHas(c,k,o));
  const lbl=k=>k==="mods"?X.mods(cpArr(c.mods).length):k==="exam"&&o.exam?.n?X.exam(o.exam.n):X.tabs[k];
  const st=k=>`<div class="cp-st"><span class="cp-tag">${esc(X.heads[k][0])}</span><h3>${esc(X.heads[k][1])}</h3></div>`;
  const sec=(k,inner,x="")=>tabs.includes(k)?`<section class="cp-sec ${x}" id="cp-${k}" data-k="${k}"><div class="cp-c">${st(k)}${inner}</div></section>`:"";
  const ms=c0.map?.style||"radial";
  return `<div class="cp" id="cpRoot" lang="${lang}" dir="${lang==="en"?"ltr":"rtl"}">
   <header class="cp-head"><div class="cp-hin"><div class="cp-brand"><div class="cp-ring"><img src="./icon-192.png" alt="ICMPSR"></div><div class="cp-bt"><b>${esc(X.org)}</b><i dir="ltr">International Center for Medical &amp; Pharmaceutical Studies and Research</i><em>${esc(X.dept)}</em></div>${c0.en?`<button type="button" class="cp-lang" data-cplang="${lang==="en"?"ar":"en"}">${esc(X.lang)}</button>`:""}</div>
    <nav class="cp-nav">${tabs.map(k=>`<button type="button" data-go="${k}">${esc(lbl(k))}</button>`).join("")}</nav></div></header>
   <section class="cp-hero cp-hex" id="cp-top"><div class="cp-c">${c.pill?`<div class="cp-pill">${cpE(c.pill)}</div>`:""}<h2>${cpE(c.title||"")}</h2>${c.subtitle?`<div class="cp-sub">${cpE(c.subtitle)}</div>`:""}
    ${cpArr(c.metrics).length?`<div class="cp-met">${cpArr(c.metrics).slice(0,3).map(m=>`<div><strong>${cpE(m.v||"")}</strong><span>${cpE(m.t||"")}</span></div>`).join("")}</div>`:""}</div></section>
   ${sec("goals",`<div class="cp-obj">${cpArr(c.objectives).map(x=>`<div class="cp-oc"><div class="cp-oi">${esc(String(x.icon||"✦").slice(0,4))}</div><h4>${cpE(x.t||"")}</h4><p>${cpE(x.d||"")}</p></div>`).join("")}</div>`)}
   ${sec("video",`<div class="cp-vcard pv-prot"><div class="cp-stage pv-v" id="cpStage"><div id="pvMsg" class="small" style="padding:20px">${o.preview?X.vph:X.vwait}</div></div><div class="cp-vbar"><span class="small" style="color:var(--s6)">${X.vhint}</span><button class="btn sm ghost" type="button" id="pvFs">${X.fs}</button></div>${o.preview?"":`<div class="cp-tr"><details><summary>${X.slides}</summary><div id="ppl" class="pv-prot" style="margin-top:10px"></div></details></div>`}</div>`,"pv-prot")}
   ${sec("map",`<div class="cp-map pv-prot"><div class="cp-mstyle">${X.maps.map(([k,t])=>`<button type="button" data-ms="${k}" class="${k===ms?"on":""}">${t}</button>`).join("")}</div><div id="cpMapBox">${cpMapHTML(c.map,ms)}</div><div class="cp-detail" id="cpDetail">${X.detail}</div></div>`)}
   ${sec("cards",cpFlip(c.cards,X.flip),"pv-prot")}
   ${sec("mods",cpMods(c.mods,X),"pv-prot")}
   ${sec("drills",cpFlip(c.drills,X.drill),"pv-prot")}
   ${sec("exam",`<div class="cp-exam" id="cpExam">${o.preview?`<div class="cp-lock"><div style="font-size:2rem">📝</div><h4>${X.exPh}</h4><p>${X.exPh2(o.exam?.n||0)}</p></div>`:""}</div>`)}
   ${sec("cert",`<div id="cpCert"><div class="cp-lock"><div style="font-size:2.2rem">🔒</div><h4>${X.lockT}</h4><p>${X.lockD}</p></div></div>`)}
   <footer class="cp-foot"><div class="cp-c">${esc(X.foot)}<div style="margin-top:6px"><a href="#verify" style="color:var(--g4)">${lang==="en"?"Verify a certificate":"التحقق من شهادة"}</a></div></div></footer></div>`;
}
function cpBind(root, c0, onLang){
  const lang=root.getAttribute("lang"), c=cpData(c0,lang); const sc=root.closest(".cp-prev")||window;
  root.querySelector(".cp-nav")?.addEventListener("click",e=>{ const b=e.target.closest("[data-go]"); if(!b) return; root.querySelector("#cp-"+b.dataset.go)?.scrollIntoView({behavior:"smooth",block:"start"}); });
  root.querySelector("[data-cplang]")?.addEventListener("click",e=>onLang?.(e.currentTarget.dataset.cplang));
  const btns=[...root.querySelectorAll(".cp-nav [data-go]")]; const secs=[...root.querySelectorAll(".cp-sec[data-k]")];
  const spy=()=>{ if(!root.isConnected){ sc.removeEventListener("scroll",spy); return; } const top=(root.querySelector(".cp-head")?.getBoundingClientRect().bottom||0)+40; let cur=secs[0]?.dataset.k; for(const s of secs) if(s.getBoundingClientRect().top<=top) cur=s.dataset.k; btns.forEach(b=>b.classList.toggle("on",b.dataset.go===cur)); };
  sc.addEventListener("scroll",spy,{passive:true}); spy();
  const detail=i=>{ const b=cpArr(c.map?.branches)[i]; const d=root.querySelector("#cpDetail"); if(!b||!d) return; d.innerHTML=`<strong>${cpE(b.t||"")}:</strong> ${cpE(b.note||cpArr(b.items).join("، "))}`;
    root.querySelectorAll("#cpMapBox [data-b]").forEach(n=>n.classList.toggle("sel",+n.dataset.b===i)); };
  root.querySelector("#cpMapBox")?.addEventListener("click",e=>{ const n=e.target.closest("[data-b]"); if(n) detail(+n.dataset.b); });
  root.querySelector(".cp-mstyle")?.addEventListener("click",e=>{ const b=e.target.closest("[data-ms]"); if(!b) return; root.querySelectorAll(".cp-mstyle button").forEach(x=>x.classList.toggle("on",x===b)); root.querySelector("#cpMapBox").innerHTML=cpMapHTML(c.map,b.dataset.ms); requestAnimationFrame(()=>cpLines(root)); });
  root.addEventListener("click",e=>{ const f=e.target.closest(".cp-fc"); if(f) f.classList.toggle("flip"); const h=e.target.closest(".cp-mh"); if(h) h.parentElement.classList.toggle("shut"); });
  root.addEventListener("keydown",e=>{ const f=e.target.closest?.(".cp-fc"); if(f&&(e.key==="Enter"||e.key===" ")){ e.preventDefault(); f.classList.toggle("flip"); } });
  const draw=()=>cpLines(root); requestAnimationFrame(draw); setTimeout(draw,400); document.fonts?.ready?.then(draw);
  if(window.ResizeObserver){ const ro=new ResizeObserver(()=>draw()); ro.observe(root); }
}
