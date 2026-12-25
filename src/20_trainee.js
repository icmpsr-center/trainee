/* ============ البيانات (من قاعدة البيانات) ============ */
const TYPES={v:["فيديو","video"],f:["ملف PDF","file"],q:["اختبار","exam"],l:["جلسة مباشرة","live"],a:["واجب","task"],k:["بطاقات مراجعة","cards"],m:["محاضرة متحركة","play"],r:["مراجع وروابط","file"]};
const KIND={video:"v",file:"f",quiz:"q",live:"l",assignment:"a",cards:"k",lecture:"m",link:"r"};
const LECTURE_URL=id=>`https://icmpsr-center.github.io/smart-trainer/#tr-lesson-${id}`;
let C=[], CI={}, LI={}, INS={}, EXAMS=[], PAY=[], REWARDS=[], CONTENT={}, REVIEWS={};
let CATON=false; // كتالوج كل الدورات: مخفي ما لم يفعّله مدير المنصة
const SHOP=["catalog","cart","checkout","wish"];
let ME=null, S=null, READY=false, ROLE=null;
const CART_KEY="icm_trainee_cart";
const loadCart=()=>{ try{ return JSON.parse(localStorage.getItem(CART_KEY)||"[]"); }catch(e){ return []; } };
const saveCart=()=>{ try{ localStorage.setItem(CART_KEY,JSON.stringify(S.cart)); }catch(e){} };

async function loadCatalog(){
  const [cs,chs,its,ins,rv]=await Promise.all([
    q(sb.from("tr_courses").select("*").eq("published",true).order("sort").order("created_at")),
    q(sb.from("tr_chapters").select("*").order("sort")),
    q(sb.from("tr_items").select("*").order("sort").order("created_at")),
    q(sb.rpc("tr_instructors")).catch(()=>[]),
    q(sb.from("tr_reviews").select("course_id,author_name,stars,body,created_at").order("created_at",{ascending:false})).catch(()=>[])
  ]);
  INS={}; (ins||[]).forEach(i=>INS[i.id]={n:i.full_name||"مدرّب المركز",t:i.title||"",b:i.bio||"",ph:i.photo_url});
  REVIEWS={}; (rv||[]).forEach(r=>(REVIEWS[r.course_id]=REVIEWS[r.course_id]||[]).push([r.author_name,r.stars,r.body]));
  CATON=!!(await q(sb.from("app_settings").select("value").eq("key","tr_catalog").maybeSingle()).catch(()=>null))?.value?.on; document.body.classList.toggle("nocat",!CATON);
  CMEG=(await q(sb.rpc("tr_cme_global")).catch(()=>true))!==false; await cmeTexts();
  LI={};
  C=cs.map(c=>{
    const chapters=chs.filter(x=>x.course_id===c.id);
    const L=[]; const ch=chapters.map((x,ci)=>({t:x.title,ls:its.filter(i=>i.chapter_id===x.id).map(i=>{ const l={id:i.id,cid:c.id,ci,ty:KIND[i.kind]||"v",t:i.title,dur:i.duration_min||0,free:i.free_preview,at:i.starts_at?T(i.starts_at):null,len:i.duration_min||60,due:i.due_at?T(i.due_at):null}; L.push(l); LI[l.id]=l; return l; })}));
    const rs=REVIEWS[c.id]||[]; const r=rs.length?Math.round(rs.reduce((a,x)=>a+x[1],0)/rs.length*10)/10:0;
    if(c.instructor&&!INS[c.instructor]) INS[c.instructor]={n:"مدرّب المركز",t:"",b:""};
    return {id:c.id,t:c.title,cat:c.category||"عام",lvl:c.level||"مبتدئ",ins:c.instructor,price:+c.price||0,old:c.old_price?+c.old_price:null,h:+c.hours||0,r,rc:rs.length,ic:c.icon||"book",bg:c.color||"linear-gradient(135deg,#0b2a5b,#2f6db5)",d:c.description||"",o:c.objectives||[],aud:c.audience||"",cme:c.cme_on&&CMEG?{h:+c.cme_hours||0,body:c.cme_body||"",ref:c.cme_ref||"",pass:c.cme_pass||75,until:c.cme_until}:null,ch,L};
  }).filter(c=>c.L.length);
  CI=Object.fromEntries(C.map(c=>[c.id,c]));
}
const insOf=c=>INS[c.ins]||{n:"مدرّب المركز",t:"",b:""};

async function loadMe(){
  const uid=ME.id;
  const [tr,en,pr,nt,wi,od,qz,ex,sb_,ce,nf,ac,ms,rd,rw,pm,exl,xc]=await Promise.all([
    q(sb.from("trainees").select("*").eq("id",uid).maybeSingle()),
    q(sb.from("tr_enrollments").select("*").eq("trainee",uid)),
    q(sb.from("tr_progress").select("item_id,course_id,done_at").eq("trainee",uid)),
    q(sb.from("tr_notes").select("*").eq("trainee",uid)),
    q(sb.from("tr_wishlist").select("course_id").eq("trainee",uid)),
    q(sb.from("tr_orders").select("*").eq("trainee",uid).order("created_at",{ascending:false})),
    q(sb.from("tr_quiz_results").select("*").eq("trainee",uid).order("created_at")),
    q(sb.from("tr_exam_attempts").select("exam_id,score,total,created_at").eq("trainee",uid).order("created_at")),
    q(sb.from("tr_submissions").select("*").eq("trainee",uid)),
    q(sb.from("tr_certificates").select("*").eq("trainee",uid).eq("revoked",false).order("issued_at",{ascending:false})),
    q(sb.from("tr_notifications").select("*").eq("trainee",uid).order("created_at",{ascending:false}).limit(60)),
    q(sb.from("tr_activity").select("day,n").eq("trainee",uid)),
    q(sb.from("tr_messages").select("*").eq("trainee",uid).order("created_at")),
    q(sb.from("tr_redemptions").select("reward_id,code").eq("trainee",uid)),
    q(sb.from("tr_rewards").select("*").eq("active",true).order("cost")),
    q(sb.from("tr_pay_methods").select("*").eq("active",true).order("sort")),
    q(sb.rpc("tr_exam_list")).catch(()=>[]),
    q(sb.from("tr_xp_cfg").select("value").eq("id",1).maybeSingle()).catch(()=>null)
  ]);
  XPC=xpMerge(xc&&xc.value);
  if(!tr) return false;
  const cart=S?S.cart:loadCart();
  S={logged:true,cart:cart.filter(id=>CI[id]),
    user:{name:tr.full_name||"متدرّب",email:tr.email||ME.email,phone:tr.phone||"",parent:tr.parent_phone||"",city:tr.city||"",bio:tr.bio||"",job:tr.job||"",n4a:tr.cme_name_ar||"",n4e:tr.cme_name_en||"",lic:tr.license_no||"",pcat:tr.prof_cat||"",spec:tr.specialty||""},
    xp:tr.xp,pts:tr.points,cmexp:tr.cme_xp||0,prefs:tr.prefs||{},en:{},notes:{},bm:[],wish:wi.map(w=>w.course_id).filter(id=>CI[id]),
    orders:od.map(o=>({id:o.order_no,uid:o.id,items:o.courses,sub:+o.subtotal,disc:+o.discount,total:+o.total,method:(PAY.find(p=>p.code===o.method)||pm.find(p=>p.code===o.method)||{label:o.method}).label,status:o.status==="approved"?"مكتمل":o.status==="rejected"?"مرفوض":"قيد المراجعة",note:o.admin_note,at:T(o.created_at),ref:o.ref})),
    quiz:{},exams:{},subs:{},certs:ce.filter(x=>(x.status||"approved")==="approved").map(x=>({no:x.cert_no,cid:x.course_id,at:T(x.issued_at),g:x.grade,cme:x.cme})),pcerts:ce.filter(x=>x.status&&x.status!=="approved").map(x=>({no:x.cert_no,cid:x.course_id,at:T(x.issued_at),st:x.status,note:x.note})),
    notifs:nf.map(n=>({id:n.id,t:n.title,m:n.body,l:n.link,at:T(n.created_at),r:n.read?1:0})),
    act:Object.fromEntries(ac.map(a=>[a.day,a.n])),msgs:{},red:rd.map(r=>r.reward_id),redCodes:Object.fromEntries(rd.map(r=>[r.reward_id,r.code]))};
  PAY=pm; REWARDS=rw;
  EXAMS=(exl||[]).map(e=>({id:e.id,cid:e.course_id,t:e.title,min:e.minutes,pass:e.pass_pct,att:e.attempts,qn:e.qcount}));
  en.forEach(e=>{ if(!CI[e.course_id]) return; const done=pr.filter(p=>p.course_id===e.course_id).map(p=>p.item_id); let last=localStorage.getItem("icm_last_"+e.course_id)||e.last_item; if(!LI[last]) last=CI[e.course_id].L.find(l=>!done.includes(l.id))?.id||CI[e.course_id].L[0].id; S.en[e.course_id]={done,at:T(e.enrolled_at),last,doneAt:e.completed_at?T(e.completed_at):null}; });
  nt.forEach(n=>{ if(n.body) S.notes[n.item_id]=n.body; if(n.bookmarked) S.bm.push(n.item_id); });
  qz.forEach(r=>S.quiz[r.item_id]={s:r.score,t:r.total,at:T(r.created_at)});
  ex.forEach(a=>(S.exams[a.exam_id]=S.exams[a.exam_id]||[]).push({s:a.score,t:a.total,at:T(a.created_at)}));
  sb_.forEach(s=>S.subs[s.item_id]={text:s.body,file:s.file_name,at:T(s.submitted_at),grade:s.grade==null?null:+s.grade,of:+s.out_of||20,fb:s.feedback});
  ms.forEach(m=>(S.msgs[m.instructor]=S.msgs[m.instructor]||[]).push({me:m.from_trainee?1:0,t:m.body,at:T(m.created_at)}));
  return true;
}
async function refresh(){ const done=S?Object.values(S.en).filter(e=>e.doneAt).length:0; await loadMe(); saveCart(); render(); setTimeout(xpCheck,400); return Object.values(S.en).filter(e=>e.doneAt).length>done; }

const enrolled=cid=>!!(S&&S.en[cid]);
const prog=cid=>{ const e=S.en[cid]; if(!e||!CI[cid]) return 0; return Math.round(e.done.length/CI[cid].L.length*100); };
const unread=()=>S.notifs.filter(n=>!n.r).length;
const level=()=>{ const L=Math.max(50,+XPC.level_xp||500), lv=Math.floor(S.xp/L)+1, N=XPC.levels||[]; return {lv,cur:S.xp%L,need:L,name:N[Math.min(lv-1,N.length-1)]||""}; };
const todayN=()=>S.act[dayKey(new Date())]||0;
const dailyDays=()=>Object.values(S.act).filter(n=>n>=(+XPC.daily||3)).length;
function badgeList(){ const st=streak(), lv=level().lv, totalDone=Object.values(S.en).reduce((a,e)=>a+e.done.length,0);
  const val={streak:st, enrolled:Object.keys(S.en).length, certs:S.certs.length, perfect:Object.values(S.quiz).filter(x=>x.s===x.t&&x.t>0).length, subs:Object.keys(S.subs).length, lessons:totalDone, msg:Object.values(S.msgs).filter(m=>m.some(x=>x.me)).length, level:lv, daily:dailyDays()};
  return (XPC.badges||[]).filter(b=>b.on!==false).map(b=>({...b, d:String(b.d||"").replace("{n}",AR(b.n||1)), ok:(val[b.r]||0)>=(+b.n||1), v:val[b.r]||0})); }
// احتفال بالشارة الجديدة أو المستوى الجديد (نافذة بهوية المركز مرة واحدة لكل إنجاز)
function xpCheck(){ if(!S||XPC.on===false) return; const k="icm_xp_"+ME.id, lv=level(), got=badgeList().filter(b=>b.ok).map(b=>b.id); let old=null; try{ old=JSON.parse(localStorage.getItem(k)||"null"); }catch(_){}
  try{ localStorage.setItem(k,JSON.stringify({lv:lv.lv,b:got})); }catch(_){} if(!old) return; const nb=got.filter(x=>!old.b.includes(x)).map(x=>badgeList().find(b=>b.id===x)), up=lv.lv>old.lv;
  if(!nb.length&&!up) return; const conf=[...Array(36)].map((_,i)=>`<i style="left:${(i*37)%100}%;background:${["#c9a13b","#0b2a5b","#e2c271","#1d4f91"][i%4]};animation-delay:${(i%9)*0.08}s;transform:rotate(${i*23}deg)"></i>`).join("");
  modal(`<div class="xp-cel"><div class="xp-conf" aria-hidden="true">${conf}</div><span class="xp-ic">${ico(up?"trophy":nb[0].ic||"award")}</span><h2>${up?`مبروك! وصلت إلى المستوى ${AR(lv.lv)}${lv.name?" · "+esc(lv.name):""}`:"مبروك! شارة جديدة"}</h2>${nb.map(b=>`<p><b>${esc(b.t)}</b> — ${esc(b.d)}</p>`).join("")}<p class="muted sm">استمر في التعلّم لتكسب المزيد من النقاط والشارات</p><a class="btn gold" href="#xp" data-close>عرض إنجازاتي</a></div>`); }
function streak(){ let n=0; const d=new Date(); if(!S.act[dayKey(d)]) d.setDate(d.getDate()-1); while(S.act[dayKey(d)]&&n<999){ n++; d.setDate(d.getDate()-1); } return n; }

/* ============ ui helpers ============ */
const cover=(c,big)=>`<div class="cover" style="background:${esc(c.bg)};${big?"aspect-ratio:auto;min-height:100%":""}"><span class="cat">${esc(c.cat)}</span>${ico(c.ic)}${big?"":`<button class="hrt ${S.wish.includes(c.id)?"on":""}" data-wish="${c.id}" aria-label="المفضلة">${ico("heart")}</button>`}</div>`;
const priceHtml=c=>c.price?`<span class="price">${money(c.price)}${c.old?`<s>${money(c.old)}</s>`:""}</span>`:`<span class="price" style="color:var(--ok)">مجانية</span>`;
const stars=c=>c.rc?`<span class="row" style="gap:3px;color:#d9a21b">${ico("star")}<b style="color:var(--ink);font-size:14px">${c.r}</b></span>`:"";
function ccard(c){ const e=enrolled(c.id),p=prog(c.id); return `<article class="card cc">${cover(c)}<div class="bd"><h3><a href="#course-${c.id}">${esc(c.t)}</a></h3><span class="sm muted">${esc(insOf(c).n)}</span><div class="meta">${c.cme?`<span class="cme-tag" title="ساعات تعليم طبي مستمر معتمدة">CME ${AR(c.cme.h)}</span>`:""}${c.h?`<span>${ico("clock")}${AR(c.h)} ساعات</span>`:""}<span>${ico("book")}${AR(c.L.length)} درساً</span><span>${esc(c.lvl)}</span>${stars(c)}</div>${e?`<div class="bar" style="margin-top:6px"><i style="width:${p}%"></i></div><div class="row xs muted"><span>${AR(p)}% مكتمل</span></div><a class="btn sm" style="margin-top:auto" href="#learn-${c.id}-${S.en[c.id].last}">${p===100?"مراجعة الدورة":"متابعة التعلم"}</a>`:`<div class="row" style="margin-top:auto">${priceHtml(c)}<span class="sp"></span>${c.price?`<button class="btn sm ${S.cart.includes(c.id)?"ghost":"gold"}" data-cart="${c.id}">${S.cart.includes(c.id)?"في السلة":"أضف للسلة"}</button>`:`<button class="btn sm gold" data-free="${c.id}">سجّل مجاناً</button>`}</div>`}</div></article>`; }

/* ============ shell ============ */
const NAV=[["التعلّم",[["home","home","الرئيسية"],["my","book","دوراتي"],["catalog","grid","كتالوج الدورات"],["live","video","الجلسات المباشرة"],["recorded","play","الجلسات المسجلة"],["schedule","cal","جدول الحصص"]]],["التقييم",[["tasks","task","الواجبات"],["exams","exam","الامتحانات الشاملة"],["results","chart","نتائج التقييمات"],["certs","award","شهاداتي"],["wallet","award","محفظة الساعات CME"],["xp","trophy","النقاط والإنجازات"]]],["التواصل",[["messages","chat","الرسائل"],["groups","users","مجتمع الدورات"],["notifs","bell","الإشعارات"]]],["حسابي",[["orders","bag","طلباتي وفواتيري"],["wish","heart","المفضلة"],["profile","user","الملف الشخصي"],["verify","shield","التحقق من شهادة"]]]];
function shell(route,body,anim){
  const lv=level(), total=Object.keys(S.en).length;
  const cnt={notifs:unread(),tasks:pendingTasks().length};
  return `<header class="top"><div class="in">
   <a class="lg" href="#home" aria-label="الرئيسية"><img src="img/logo.png" alt="شعار ICMPSR"></a>
   <a class="brand" href="#home"><b>بوابة المتدرّب</b><small>المركز الدولي للدراسات والأبحاث الطبية والصيدلانية · قسم التدريب والتعليم المستمر<i>International Center for Medical and Pharmaceutical Studies and Research</i></small></a>
   <div class="acts">
   <a class="ib hide-m" href="#catalog" aria-label="بحث في الدورات">${ico("search")}</a>
   <a class="ib hide-s" href="#cart" aria-label="السلة">${ico("cart")}${S.cart.length?`<span class="bd">${AR(S.cart.length)}</span>`:""}</a>
   <a class="ib" href="#notifs" aria-label="الإشعارات">${ico("bell")}${unread()?`<span class="bd">${AR(unread())}</span>`:""}</a>
   <button class="av" data-act="menu" aria-label="قائمة الحساب">${esc(initials(S.user.name))}</button>
   </div>
  </div></header>
  <div class="shell"><aside class="side" aria-label="القائمة">
   <div class="me"><span class="av">${esc(initials(S.user.name))}</span><div style="flex:1"><b>${esc(S.user.name)}</b><span>${AR(total)} دورات · المستوى ${AR(lv.lv)}</span><div class="bar" style="margin-top:6px"><i style="width:${lv.cur/lv.need*100}%"></i></div></div></div>
   ${NAV.map(([g,items])=>`<div class="navg">${g}</div>`+items.map(([r,ic,t])=>`<a class="nl ${route===r?"on":""}" href="#${r}">${ico(ic)}${t}${cnt[r]?`<span class="c">${AR(cnt[r])}</span>`:""}</a>`).join("")).join("")}
   <button class="nl" data-act="logout" style="width:100%;border:0;background:none;cursor:pointer;margin-top:10px">${ico("out")}تسجيل الخروج</button>
  </aside><main><div class="${anim?"view":""}">${body}</div><p class="foot">© 2026 ICMPSR · قسم التدريب والتعليم المستمر<i>International Center for Medical and Pharmaceutical Studies and Research</i></p></main></div>
  <nav class="bnav" aria-label="التنقل السفلي">
   <a href="#home" class="${route==="home"?"on":""}">${ico("home")}الرئيسية</a>
   <a href="#my" class="${route==="my"||route==="learn"?"on":""}">${ico("book")}دوراتي</a>
   <a href="#catalog" class="${route==="catalog"?"on":""}">${ico("grid")}الدورات</a>
   <a href="#notifs" class="${route==="notifs"?"on":""}">${ico("bell")}${unread()?`<span class="bd">${AR(unread())}</span>`:""}الإشعارات</a>
   <button data-act="more">${ico("menu")}المزيد</button>
  </nav>`;
}
function moreMenu(){ modal(`<div class="row"><h2>القائمة</h2><span class="sp"></span><button class="ib" data-close aria-label="إغلاق">${ico("x")}</button></div>${NAV.map(([g,items])=>`<div class="navg">${g}</div><div class="grid g2" style="gap:6px">`+items.map(([r,ic,t])=>`<a class="nl" href="#${r}" data-close>${ico(ic)}${t}</a>`).join("")+"</div>").join("")}<a class="nl" href="#cart" data-close>${ico("cart")}السلة${S.cart.length?` · ${AR(S.cart.length)}`:""}</a>${STANDALONE()?"":`<button class="btn gold" style="width:100%;margin-top:14px" data-act="install">${ico("dl")}ثبّت التطبيق على جهازك</button>`}<button class="btn ghost" style="width:100%;margin-top:10px" data-act="logout">${ico("out")}تسجيل الخروج</button>`); }

/* ============ views ============ */
const NOCRS="لا توجد دورات في حسابك بعد. يضيفك المركز إلى دورتك، ثم تظهر هنا تلقائياً.";
function pendingTasks(){ return C.flatMap(c=>enrolled(c.id)?c.L.filter(l=>l.ty==="a"&&!S.subs[l.id]):[]); }
function liveList(){ return C.flatMap(c=>enrolled(c.id)?c.L.filter(l=>l.ty==="l"&&l.at):[]).sort((a,b)=>a.at-b.at); }
const liveState=l=>{ const n=NOW(); if(n<l.at) return "soon"; if(n<l.at+l.len*6e4) return "now"; return "past"; };
const passedExam=e=>(S.exams[e.id]||[]).some(a=>a.t&&a.s/a.t*100>=e.pass);

function vHome(){
  const lastC=Object.entries(S.en).filter(([c])=>prog(c)<100).sort((a,b)=>b[1].at-a[1].at)[0];
  const c=lastC?CI[lastC[0]]:null, ll=c?LI[S.en[c.id].last]||c.L[0]:null;
  const lv=level(), certs=S.certs.length, comp=Object.keys(S.en).filter(k=>prog(k)===100).length;
  const hours=Object.keys(S.en).reduce((a,k)=>a+Math.round(CI[k].h*prog(k)/100),0);
  const next=liveList().find(l=>liveState(l)!=="past");
  const days=[...Array(7)].map((_,i)=>{ const d=new Date(NOW()-(6-i)*DAY); return [d.toLocaleDateString("ar-EG",{weekday:"short"}),S.act[dayKey(d)]||0]; });
  const mx=Math.max(1,...days.map(d=>d[1]));
  const dl=[...pendingTasks().map(l=>({t:l.t,at:l.due,h:"#learn-"+l.cid+"-"+l.id,k:"واجب"})),...EXAMS.filter(e=>enrolled(e.cid)&&!passedExam(e)&&(S.exams[e.id]||[]).length<e.att).map(e=>({t:e.t,at:null,h:"#exam-"+e.id,k:"امتحان"}))].slice(0,4);
  const rec=C.filter(x=>!enrolled(x.id)).slice(0,3);
  return `<section class="hero"><div class="row" style="align-items:center;gap:18px">
   <div style="flex:1 1 320px"><p class="muted sm">أهلاً بك</p><h1 style="color:#fff">${esc(S.user.name)}</h1>
   ${c?`<p class="muted" style="margin-top:6px">تابع من حيث توقفت: <b style="color:#fff">${esc(ll.t)}</b> في «${esc(c.t)}»</p><div class="row" style="margin-top:14px"><a class="btn gold" href="#learn-${c.id}-${ll.id}">${ico("play")}استمر في التعلم</a><a class="btn ghost" style="color:#fff;border-color:#ffffff40;background:transparent" href="#catalog">تصفّح الدورات</a></div>`:`<p class="muted" style="margin-top:6px">${CATON?"ابدأ دورتك الأولى من الكتالوج.":NOCRS}</p><a class="btn gold" style="margin-top:12px" href="#catalog">تصفّح الدورات</a>`}</div>
   <div class="row" style="gap:14px">${c?`<div class="ring" style="--p:${prog(c.id)}"><b>${AR(prog(c.id))}%</b></div>`:""}<div><div class="row" style="gap:6px;color:var(--gold)">${ico("flame")}<b style="font-size:22px">${AR(streak())}</b></div><span class="muted sm">أيام متتالية</span></div><div><div class="row" style="gap:6px;color:var(--gold)">${ico("trophy")}<b style="font-size:22px">${AR(lv.lv)}</b></div><span class="muted sm">المستوى${lv.name?" · "+esc(lv.name):""}</span></div>${XPC.on!==false?`<a href="#xp" style="color:inherit"><div class="ring" style="--p:${Math.min(100,todayN()/(+XPC.daily||3)*100)}"><b>${AR(Math.min(todayN(),+XPC.daily||3))}/${AR(+XPC.daily||3)}</b></div><span class="muted sm">هدف اليوم</span></a>`:""}</div>
  </div></section>${XPC.on!==false&&streak()>0&&!todayN()?`<div class="box" style="margin-top:12px;border-color:var(--gold)"><p class="sm">${ico("flame")} لديك <b>${AR(streak())}</b> أيام متتالية من التعلّم. أكمل درساً واحداً اليوم لتحافظ على سلسلتك.</p></div>`:""}
  <div class="grid g4" style="margin-top:16px">
   ${[["book","الدورات المسجلة",Object.keys(S.en).length,"#my"],["check","دورات مكتملة",comp,"#my"],["clock","ساعات تعلّم",hours,"#results"],["award","شهادات",certs,"#certs"]].map(([i,t,v,h])=>`<a class="card pad stat" href="${h}"><div class="ic">${ico(i)}</div><b class="num">${AR(v)}</b><span>${t}</span></a>`).join("")}
  </div>
  <div class="grid g2" style="margin-top:16px">
   <div class="card pad"><div class="row"><h2>${ico("video")} الجلسة القادمة</h2><span class="sp"></span><a class="sm" style="color:var(--blue)" href="#live">كل الجلسات</a></div>
    ${next?`<div style="margin-top:12px"><b>${esc(next.t)}</b><p class="muted sm">${esc(CI[next.cid].t)} · ${esc(insOf(CI[next.cid]).n)}</p><p class="sm" style="margin-top:6px">${fmtDT(next.at)}</p>${liveState(next)==="now"?`<div class="row" style="margin-top:10px"><span class="tag t-bad">● مباشر الآن</span><span class="sp"></span><button class="btn ok sm" data-join="${next.id}">${ico("video")}انضم الآن</button></div>`:`<div class="row" style="margin-top:10px"><span class="muted sm">تبدأ بعد</span><b class="cd" data-cd="${next.at}">${left(next.at-NOW())}</b></div>`}</div>`:empty("video","لا توجد جلسات قادمة","")}
   </div>
   <div class="card pad"><div class="row"><h2>${ico("task")} مطلوب منك</h2><span class="sp"></span><a class="sm" style="color:var(--blue)" href="#tasks">الواجبات</a></div>
    <div class="list" style="margin-top:6px">${dl.length?dl.map(x=>`<a class="li" href="${x.h}"><span class="ic">${ico(x.k==="واجب"?"task":"exam")}</span><div style="flex:1"><b>${esc(x.t)}</b><span class="xs muted">${x.at?"آخر موعد: "+fmtDT(x.at):"متاح الآن"}</span></div><span class="tag ${x.k==="واجب"?"t-warn":"t-blue"}">${x.k}</span></a>`).join(""):empty("check","لا شيء مطلوب الآن","")}</div>
   </div>
   <div class="card pad"><h2>${ico("chart")} نشاطك هذا الأسبوع</h2><div class="bars">${days.map(([d,v])=>`<div><i style="height:${Math.max(6,v/mx*100)}%"></i><span>${d}</span></div>`).join("")}</div></div>
   <div class="card pad"><div class="row"><h2>${ico("bell")} آخر الإشعارات</h2><span class="sp"></span><a class="sm" style="color:var(--blue)" href="#notifs">الكل</a></div><div class="list" style="margin-top:6px">${S.notifs.length?S.notifs.slice(0,3).map(n=>`<a class="li" href="${esc(n.l||"#notifs")}" data-readn="${n.id}"><span class="ic">${ico("bell")}</span><div style="flex:1"><b>${esc(n.t)}${n.r?"":` <span class="tag t-gold">جديد</span>`}</b><span class="xs muted">${ago(n.at)}</span></div></a>`).join(""):empty("bell","لا إشعارات بعد","")}</div></div>
  </div>
  ${rec.length?`<div class="ph" style="margin-top:26px"><div><h2>مقترحة لك</h2><p>دورات من المركز لم تسجّل فيها بعد</p></div><a class="btn ghost sm" href="#catalog">عرض الكل</a></div><div class="grid g3">${rec.map(ccard).join("")}</div>`:""}`;
}
let myTab="all",myQ="";
function vMy(){
  const ids=Object.keys(S.en); const f=ids.filter(k=>(myTab==="all"||(myTab==="done"?prog(k)===100:prog(k)<100))&&CI[k].t.includes(myQ));
  return `<div class="ph"><div><h1>دوراتي</h1><p>${AR(ids.length)} دورات مسجّلة</p></div><a class="btn gold" href="#catalog">${ico("grid")}تصفّح المزيد</a></div>
  <div class="row" style="margin-bottom:16px"><div class="chips">${[["all","الكل",ids.length],["prog","قيد التعلّم",ids.filter(k=>prog(k)<100).length],["done","مكتملة",ids.filter(k=>prog(k)===100).length]].map(([k,t,n])=>`<button class="chip ${myTab===k?"on":""}" data-mytab="${k}">${t} · ${AR(n)}</button>`).join("")}</div><span class="sp"></span><input type="search" id="myq" placeholder="ابحث في دوراتك" value="${esc(myQ)}" style="max-width:280px" aria-label="ابحث في دوراتك"></div>
  ${f.length?`<div class="grid g3">${f.map(k=>ccard(CI[k])).join("")}</div>`:empty("book",ids.length?"لا توجد دورات هنا":"لم تسجّل في أي دورة بعد",ids.length||CATON?"":NOCRS,`<a class="btn" style="margin-top:12px" href="#catalog">تصفّح الدورات</a>`)}`;
}
let catQ="",catCat="الكل",catSort="new",catLvl="الكل";
function vCatalog(){
  const cats=["الكل",...new Set(C.map(c=>c.cat))];
  let f=C.filter(c=>(catCat==="الكل"||c.cat===catCat)&&(catLvl==="الكل"||c.lvl===catLvl)&&(c.t+c.d+insOf(c).n).includes(catQ));
  if(catSort!=="new") f=[...f].sort((a,b)=>catSort==="rate"?b.r-a.r:catSort==="low"?a.price-b.price:b.price-a.price);
  return `<div class="ph"><div><h1>كتالوج الدورات</h1><p>دورات التعليم الطبي المستمر من قسم التدريب في المركز</p></div></div>
  ${C.length?`<div class="card pad" style="margin-bottom:16px"><div class="row"><div style="flex:1 1 260px"><input type="search" id="catq" placeholder="ابحث باسم الدورة أو المدرب" value="${esc(catQ)}" aria-label="ابحث في الدورات"></div>
   <select id="catlvl" style="max-width:160px" aria-label="المستوى">${["الكل","مبتدئ","متوسط","متقدم"].map(x=>`<option ${x===catLvl?"selected":""}>${x}</option>`).join("")}</select>
   <select id="catsort" style="max-width:180px" aria-label="الترتيب">${[["new","الأحدث"],["rate","الأعلى تقييماً"],["low","السعر: الأقل"],["high","السعر: الأعلى"]].map(([k,t])=>`<option value="${k}" ${k===catSort?"selected":""}>${t}</option>`).join("")}</select></div>
   <div class="chips" style="margin-top:12px">${cats.map(x=>`<button class="chip ${x===catCat?"on":""}" data-cat="${esc(x)}">${esc(x)}</button>`).join("")}</div></div>
  <p class="sm muted" style="margin-bottom:10px">${AR(f.length)} دورة</p>
  ${f.length?`<div class="grid g3">${f.map(ccard).join("")}</div>`:empty("search","لا توجد نتائج","جرّب كلمة أخرى")}`:empty("grid","لا توجد دورات منشورة بعد","ستظهر هنا دورات المركز فور نشرها من المدربين")}`;
}
function vCourse(id){
  const c=CI[id]; if(!c) return empty("info",CATON?"الدورة غير موجودة أو لم تُنشر بعد":"هذه الدورة غير متاحة في حسابك",CATON?"":"تظهر لك الدورات التي أنت مشترك فيها فقط. للاشتراك تواصل مع إدارة المركز",`<a class="btn" style="margin-top:12px" href="#catalog">الكتالوج</a>`);
  const e=enrolled(id), ins=insOf(c), rv=REVIEWS[id]||[];
  const pending=S.orders.some(o=>o.status==="قيد المراجعة"&&o.items.includes(id));
  const X=cpTx("ar","med");
  const tabs=[...(c.o.length?[["goals","الأهداف"]]:[]),["content","محتوى الدورة"],["ins","المحاضر"],["rev","التقييمات"],["faq","الأسئلة الشائعة"]];
  const st=(t,h)=>`<div class="cp-st"><span class="cp-tag">${esc(t)}</span><h3>${esc(h)}</h3></div>`;
  const actions=e?`<a class="cp-gold btn" href="#learn-${id}-${S.en[id].last}">${ico("play")}${prog(id)===100?"مراجعة الدورة":"متابعة التعلم"}</a><span class="tag t-ok">مسجّل · ${AR(prog(id))}%</span>`
   :pending?`<span class="tag t-warn">${ico("clock")}طلب الدفع قيد المراجعة</span><a class="btn ghost sm" style="color:#fff;border-color:#ffffff55;background:transparent" href="#orders">طلباتي</a>`
   :`${c.price?`<button class="btn gold" data-buy="${id}">${ico("cart")}اشترك الآن · ${money(c.price)}</button><button class="btn ghost" style="color:#fff;border-color:#ffffff55;background:transparent" data-cart="${id}">${S.cart.includes(id)?"في السلة ✓":"أضف للسلة"}</button>`:`<button class="btn gold" data-free="${id}">سجّل مجاناً</button>`}<button class="btn ghost" style="color:#fff;border-color:#ffffff55;background:transparent" data-wish="${id}">${ico("heart")}${S.wish.includes(id)?"في المفضلة":"المفضلة"}</button>`;
  return `<div class="cp cp-in" id="cpRoot" lang="ar" dir="rtl">
  <header class="cp-head"><div class="cp-hin"><div class="cp-brand"><div class="cp-ring"><img src="./icon-192.png" alt="ICMPSR"></div><div class="cp-bt"><b>${esc(X.org)}</b><i dir="ltr">International Center for Medical &amp; Pharmaceutical Studies and Research</i><em>${esc(X.dept)}</em></div></div>
   <nav class="cp-nav">${tabs.map(([k,t])=>`<button type="button" data-go="${k}">${t}</button>`).join("")}</nav></div></header>
  <section class="cp-hero cp-hex" id="cp-top"><div class="cp-c"><div class="cp-pill">${esc(c.cat)} · ${esc(c.lvl)}</div><h2>${esc(c.t)}</h2><div class="cp-sub">${esc(ins.n)}</div>
   ${c.d?`<p style="max-width:760px;margin:0 auto 22px;color:#e2e8f0">${esc(c.d)}</p>`:""}
   <div class="cp-met"><div><strong>${AR(c.L.length)}</strong><span>درساً</span></div><div><strong>${c.h?AR(c.h):"—"}</strong><span>ساعة تدريبية</span></div><div><strong>${c.price?money(c.price):"مجانية"}</strong><span>${c.old?`<s style="opacity:.7">${money(c.old)}</s>`:"رسوم الدورة"}</span></div></div>
   <div class="row" style="justify-content:center;margin-top:22px;gap:10px">${actions}</div>${c.cme?cmeHero(c):""}</div></section>
  ${c.o.length?`<section class="cp-sec" id="cp-goals" data-k="goals"><div class="cp-c">${st(X.heads.goals[0],X.heads.goals[1])}<div class="cp-obj">${c.o.map((x,i)=>`<div class="cp-oc"><div class="cp-oi">${AR(i+1)}</div><h4>${esc(x)}</h4></div>`).join("")}</div></div></section>`:""}
  <section class="cp-sec" id="cp-content" data-k="content" style="background:#fff"><div class="cp-c">${st("المادة العلمية والتطبيقية","محتوى الدورة")}
   ${c.ch.map((ch,i)=>`<article class="cp-mod ${i?"shut":""}"><div class="cp-mh"><h4>${esc(ch.t)}</h4><span class="cp-badge">الفصل ${String(i+1).padStart(2,"0")} · ${AR(ch.ls.length)} دروس</span></div><div class="cp-mb"><div class="list">${ch.ls.map(l=>`<div class="li" style="padding:8px 0"><span class="ic">${ico(TYPES[l.ty][1])}</span><div style="flex:1"><b style="font-weight:600">${esc(l.t)}</b><span class="xs muted">${TYPES[l.ty][0]}${l.dur&&l.ty!=="l"?" · "+AR(l.dur)+" دقيقة":""}</span></div>${l.free&&!e?`<a class="tag t-ok" href="#learn-${id}-${l.id}">معاينة مجانية</a>`:e?`<a class="tag t-blue" href="#learn-${id}-${l.id}">افتح</a>`:ico("lock")}</div>`).join("")}</div></div></article>`).join("")}</div></section>
  <section class="cp-sec" id="cp-ins" data-k="ins"><div class="cp-c">${st("عن المحاضر","المحاضر")}<div style="background:#fff;border-radius:18px;border:1px solid var(--s2);box-shadow:var(--sh);padding:20px"><div class="row" style="gap:14px">${ins.ph?`<img src="${esc(ins.ph)}" alt="" style="width:72px;height:72px;border-radius:50%;object-fit:cover">`:`<span class="av" style="width:72px;height:72px;font-size:22px">${esc(initials(ins.n))}</span>`}<div><h3 style="color:var(--n8)">${esc(ins.n)}</h3><p class="muted sm">${esc(ins.t)}</p></div></div>${ins.b?`<p style="margin-top:12px;white-space:pre-wrap">${esc(ins.b)}</p>`:""}${e&&c.ins?`<a class="btn ghost sm" style="margin-top:12px" href="#messages" data-chat="${c.ins}">${ico("chat")}راسل المحاضر</a>`:""}</div></div></section>
  <section class="cp-sec" id="cp-rev" data-k="rev" style="background:#fff"><div class="cp-c">${st("آراء المتدرّبين","التقييمات")}
   ${c.rc?`<div class="row" style="justify-content:center"><b style="font-size:30px">${c.r}</b>${stars(c)}<span class="muted sm">من ${AR(c.rc)} تقييماً</span></div>`:""}<div class="list" style="margin-top:10px;max-width:760px;margin-inline:auto">${rv.map(([n,s,t])=>`<div class="li" style="align-items:start"><span class="av" style="width:38px;height:38px;font-size:13px">${esc(initials(n))}</span><div><b>${esc(n)} <span style="color:#d9a21b">${"★".repeat(s)}</span></b><p class="sm">${esc(t)}</p></div></div>`).join("")||`<p class="muted sm" style="text-align:center">لا توجد تقييمات بعد.</p>`}</div>
   ${e?`<form id="revf" style="margin:14px auto 0;max-width:760px"><label class="f" for="revt">أضف تقييمك</label><div class="row"><select id="revs" style="max-width:120px" aria-label="عدد النجوم">${[5,4,3,2,1].map(n=>`<option value="${n}">${"★".repeat(n)}</option>`).join("")}</select><input type="text" id="revt" placeholder="ما رأيك في الدورة؟" style="flex:1"><button class="btn">إرسال</button></div></form>`:""}</div></section>
  <section class="cp-sec" id="cp-faq" data-k="faq"><div class="cp-c">${st("قبل التسجيل","الأسئلة الشائعة")}<div style="max-width:820px;margin:0 auto">${[["هل أحتاج حضوراً في وقت محدد؟","لا، الدروس المسجلة متاحة في أي وقت، والجلسات المباشرة لها موعد يظهر في جدول الحصص."],["كيف أدفع؟","عبر بنك الكريمي أو محفظة جيب أو InstaPay، ثم ترفع صورة الإيصال ويراجعها فريق المركز ويفعّل الدورة."],["متى تصدر الشهادة؟","فور إكمال كل دروس الدورة، وتظهر في «شهاداتي» برقم تحقق."],["هل يمكنني تنزيل الفيديو؟","لا، المحتوى محمي ويُشاهد داخل البوابة فقط."]].map(([qq,a])=>`<details class="cp-faq"><summary>${qq}</summary><p>${a}</p></details>`).join("")}</div></div></section>
  <footer class="cp-foot"><div class="cp-c">${esc(X.foot)}</div></footer></div>`;
}
/* ---------- صفحة المحاضرة المتحركة بقالب الحقيبة ---------- */
const LECT={}; const LEXAM={};
async function loadLecture(lid){ if(LECT[lid]!==undefined) return; LECT[lid]=null; try{ LECT[lid]=(await q(sb.rpc("tr_lecture",{item:lid})))||{empty:1}; }catch(e){ LECT[lid]={err:errMsg(e)}; } render(); }
const driveOf=u=>(String(u||"").match(/\/file\/d\/([\w-]{10,})/)||String(u||"").match(/[?&]id=([\w-]{10,})/)||[])[1];
function lectureHTML(l){
  const L=LECT[l.id];
  if(L===undefined||L===null) return `<div class="stage">${loading()}</div>`;
  if(L.err) return `<div class="stage"><p style="padding:20px">${esc(L.err)}</p></div>`;
  if(L.empty||!L.id) return `<div class="stage">${empty("play","لم تُربط المحاضرة بعد","")}</div>`;
  /* صفحة المحاضرة نفسها من منصة المحاضر: نفس الجلسة، تتبّع الإكمال (القراءة، الفيديو، التدريبات، أسئلة المشاهدة، الامتحان 75٪) ومحرّك الامتحان */
  return `<div class="lecframe"><iframe id="lecFrame" src="${esc(LECTURE_URL(L.id))}" title="${esc(L.title||l.t)}" allow="autoplay; fullscreen; microphone; clipboard-write" allowfullscreen></iframe></div>`;
}
let lecTimer=null;
function mountLecture(l){
  const f=$("#lecFrame"); if(!f||f.dataset.mounted) return; f.dataset.mounted="1";
  const fit=()=>{ try{ const d=f.contentDocument; if(!d||!d.body) return; const h=Math.max(d.documentElement.scrollHeight,d.body.scrollHeight); if(h>200&&Math.abs(h-f.offsetHeight)>4) f.style.height=h+"px"; }catch(e){} };
  f.addEventListener("load",()=>{ fit(); try{ new ResizeObserver(fit).observe(f.contentDocument.body); }catch(e){} });
  clearInterval(lecTimer); const cid=l.cid, lid=l.id;
  lecTimer=setInterval(async()=>{ const r=route(); if(r.r!=="learn"||r.b!==lid){ clearInterval(lecTimer); return; } fit(); if(document.visibilityState!=="visible"||!S||S.en[cid]?.done.includes(lid)) return; try{ const pr=await q(sb.from("tr_progress").select("item_id").eq("trainee",ME.id).eq("item_id",lid)); if(pr.length){ const nc=await refresh(); toast("أكملت هذه المحاضرة","ok"); if(nc) doneModal(cid); } }catch(e){} },15000);
}
function afterRender(){ const {r,a,b}=route(); if(r==="course"){ const root=$("#cpRoot"); if(root&&!root.dataset.mounted){ root.dataset.mounted="1"; cpBind(root,{}); } } if(r==="learn"){ const l=LI[b]||(CI[a]&&CI[a].L[0]); if(l&&l.ty==="m") mountLecture(l); } }

/* ---------- player ---------- */
let pTab="about", qState=null, pdfPage=1, cardIx=0, cardFlip=false;
function isLocked(c,l){ if(!enrolled(c.id)) return !l.free; if(l.ty==="l"||l.ty==="a") return false; const done=S.en[c.id].done, i=c.L.indexOf(l), f=c.L.findIndex(x=>!done.includes(x.id)); return f!==-1&&i>f&&!done.includes(l.id); }
async function loadContent(lid){ if(CONTENT[lid]!==undefined) return; CONTENT[lid]=null; try{ const r=await q(sb.from("tr_item_content").select("*").eq("item_id",lid).maybeSingle()); CONTENT[lid]=r||{}; }catch(e){ CONTENT[lid]={err:errMsg(e)}; } render(); }
function vLearn(cid,lid){
  const c=CI[cid]; if(!c) return empty("info","الدورة غير موجودة","");
  const l=LI[lid]||c.L[0]; const e=enrolled(cid);
  if(!e&&!l.free) { location.hash="#course-"+cid; return ""; }
  if(e&&S.en[cid].last!==l.id){ S.en[cid].last=l.id; try{ localStorage.setItem("icm_last_"+cid,l.id); }catch(x){} }
  const done=e?S.en[cid].done:[], i=c.L.indexOf(l), p=prog(cid), locked=isLocked(c,l);
  const prev=c.L[i-1], next=c.L[i+1];
  if(!locked&&l.ty==="m"&&LECT[l.id]===undefined) loadLecture(l.id); if(!locked&&l.ty!=="m"&&CONTENT[l.id]===undefined) loadContent(l.id);
  return `<div class="player ${l.ty==="m"&&!locked?"wide":""}"><div class="pmain">
   <div class="ptop"><a class="ib" href="#my" aria-label="رجوع">${ico("x")}</a><div style="flex:1"><b class="sm">${esc(c.t)}</b><div class="bar" style="margin-top:4px"><i style="width:${p}%"></i></div></div><span class="tag t-gold num">${AR(p)}%</span><span class="xs muted num hide-m">${AR(i+1)}/${AR(c.L.length)}</span></div>
   ${locked?`<div class="stage"><div style="text-align:center;padding:20px">${ico("lock")}<h3 style="margin-top:8px">هذا الدرس مقفل</h3><p class="sm" style="color:#c9d3ea">أكمل الدروس السابقة أولاً لفتحه.</p></div></div>`:l.ty==="m"?lectureHTML(l):!CONTENT[l.id]?`<div class="stage">${loading()}</div>`:CONTENT[l.id].err?`<div class="stage"><p style="padding:20px">${esc(CONTENT[l.id].err)}</p></div>`:lessonBody(c,l,CONTENT[l.id])}
   <div class="ssub"><p class="xs muted">${esc(c.ch[l.ci].t)} · الدرس ${AR(i+1)} من ${AR(c.L.length)} · ${TYPES[l.ty][0]}</p><h2 style="margin-top:4px">${esc(l.t)}</h2>
    <div class="row" style="margin-top:12px">${e&&!locked?(done.includes(l.id)?`<span class="btn ok sm" aria-disabled="true">${ico("check")}مكتمل</span>`:(l.ty==="m"?`<span class="tag t-blue">يكتمل بعد القراءة والفيديو والتدريبات واجتياز الامتحان (75٪)</span>`:["q","a"].includes(l.ty)?`<span class="tag t-blue">يكتمل بعد ${l.ty==="a"?"تسليم الواجب":"اجتياز الاختبار"}</span>`:`<button class="btn sm" data-done="${l.id}">${ico("check")}تم، أكملت الدرس</button>`)):""}
     ${e?`<button class="btn ghost sm" data-bm="${l.id}" aria-pressed="${S.bm.includes(l.id)}">${ico("bookmark")}${S.bm.includes(l.id)?"محفوظ":"حفظ"}</button>`:""}<button class="btn ghost sm" data-share="${cid}">${ico("share")}مشاركة</button><span class="sp"></span>
     ${prev?`<a class="btn ghost sm" href="#learn-${cid}-${prev.id}">${ico("prev")}السابق</a>`:""}${next?`<a class="btn sm gold" href="#learn-${cid}-${next.id}">التالي${ico("next")}</a>`:""}</div>
    <div class="tabs" style="margin-top:16px">${[["about","عن الدرس"],["notes","ملاحظاتي"],["files","المرفقات"],["ask","اسأل المدرب"]].map(([k,t])=>`<button class="tab ${pTab===k?"on":""}" data-ptab="${k}">${t}</button>`).join("")}</div>
    <div id="ptab">${playerTab(c,l)}</div>
   </div></div>
   <aside class="plist" aria-label="محتوى الدورة"><div class="pad" style="border-bottom:1px solid var(--line)"><b>محتوى الدورة</b><p class="xs muted">${AR(done.length)} من ${AR(c.L.length)} مكتمل</p></div>
    ${c.ch.map((ch,ci)=>{ const dn=ch.ls.filter(x=>done.includes(x.id)).length; return `<div class="ch"><div class="chh"><span style="flex:1">${AR(ci+1)}. ${esc(ch.t)}</span><span class="xs muted num">${AR(dn)}/${AR(ch.ls.length)}</span></div>${ch.ls.map(x=>{ const lk=isLocked(c,x); return `<a class="ls ${x.id===l.id?"on":""} ${lk?"lock":""}" href="#learn-${cid}-${x.id}"><span class="st ${done.includes(x.id)?"d":""}">${done.includes(x.id)?ico("check"):lk?ico("lock"):""}</span><span style="flex:1"><span style="display:block">${esc(x.t)}</span><small>${ico(TYPES[x.ty][1])}${TYPES[x.ty][0]}${x.dur&&x.ty!=="l"?" · "+AR(x.dur)+" د":""}${x.free?" · مجاني":""}</small></span></a>`; }).join("")}</div>`; }).join("")}
   </aside></div>`;
}
const ytId=u=>{ const m=String(u||"").match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/); return m&&m[1]; };
const driveId=u=>{ const m=String(u||"").match(/\/d\/([\w-]{20,})|[?&]id=([\w-]{20,})/); return m&&(m[1]||m[2]); };
function mediaFrame(u){ const y=ytId(u), d=driveId(u); if(y) return `https://www.youtube-nocookie.com/embed/${y}?rel=0&modestbranding=1`; if(d) return `https://drive.google.com/file/d/${d}/preview`; return null; }
function lessonBody(c,l,x){
  const wm=`<div class="wm" id="wm">${esc(S.user.name)} · ${esc(S.user.phone||S.user.email)}</div>`;
  if(l.ty==="v"){ const u=x.video_url||""; if(!u) return `<div class="stage">${empty("video","لم يُرفع فيديو هذا الدرس بعد","")}</div>`; if(vqOn()&&vqList(x).length&&!vqDrive(u)) return `<div class="stage"><div data-vq="${l.id}" style="width:100%;height:100%"></div>${wm}</div><div id="vqbar" data-l="${l.id}" hidden></div>`; const fr=mediaFrame(u); return `<div class="stage">${fr?`<iframe src="${esc(fr)}" allow="autoplay; encrypted-media; fullscreen" allowfullscreen style="width:100%;height:100%;border:0" title="${esc(l.t)}"></iframe>`:`<video id="vid" src="${esc(u)}" controls controlsList="nodownload" disablePictureInPicture playsinline oncontextmenu="return false" data-l="${l.id}"></video>`}${wm}</div>`; }
  if(l.ty==="f"){ const u=x.file_url||""; const fr=mediaFrame(u)||(u?u:null); return fr?`<div class="stage" style="aspect-ratio:4/5;max-height:80vh"><iframe src="${esc(fr)}" style="width:100%;height:100%;border:0;background:#fff" title="${esc(l.t)}"></iframe>${wm}</div>`:`<div class="stage">${empty("file","لم يُرفع الملف بعد","")}</div>`; }
  if(l.ty==="k"){ const cs=(x.cards||[]).filter(k=>k&&(k[0]||k.front)); if(!cs.length) return `<div class="pad" style="background:var(--soft)">${empty("cards","لا توجد بطاقات بعد","")}</div>`; const cd=cs[cardIx%cs.length]; const f=cd[0]||cd.front, b=cd[1]||cd.back; return `<div class="pad" style="background:var(--soft)"><div class="flash ${cardFlip?"fl":""}" data-flip tabindex="0" role="button" aria-label="اقلب البطاقة"><div class="fi"><div class="fa">${esc(f)}</div><div class="fb">${esc(b)}</div></div></div><div class="row" style="margin-top:12px"><span class="muted sm">بطاقة ${AR(cardIx%cs.length+1)} من ${AR(cs.length)} · اضغط البطاقة لقلبها</span><span class="sp"></span><button class="btn ghost sm" data-card="again">راجعها لاحقاً</button><button class="btn sm" data-card="know">عرفتها</button></div></div>`; }
  if(l.ty==="q") return `<div class="pad" style="background:var(--soft)" id="quizbox">${quizHtml(c,l)}</div>`;
  if(l.ty==="r"){ const ls=(x.attachments||[]).filter(a=>a&&a.url); if(enrolled(c.id)&&!S.en[c.id].done.includes(l.id)) setTimeout(()=>completeLesson(l.id,true),1200); return `<div class="pad" style="background:var(--soft)"><h3>${ico("file")} ${esc(l.t)}</h3>${x.body?`<p class="sm" style="margin-top:6px;white-space:pre-wrap">${esc(x.body)}</p>`:""}<div class="list" style="margin-top:10px">${ls.map(a=>`<a class="li" href="${esc(a.url)}" target="_blank" rel="noopener"><span class="ic">${ico("file")}</span><b style="flex:1">${esc(a.name||a.url)}</b><span class="xs muted">فتح ↗</span></a>`).join("")||empty("file","لا توجد روابط بعد","")}</div></div>`; }
  if(l.ty==="l"&&c.cme&&l.at&&enrolled(c.id)) return `<div class="stage" style="display:grid;place-items:center;text-align:center;padding:24px"><div><span class="cme-tag">CME</span><h2 style="margin-top:8px">${esc(l.t)}</h2><p class="sm" style="margin:6px 0 14px">${fmtDT(l.at)} · ${AR(l.len)} دقيقة. في الدورة المعتمدة يُحتسب حضورك من صفحة الحضور مع أسئلة تحقق أثناء البث.</p><a class="btn gold" href="#attend-${l.id}">${ico("video")}صفحة الحضور والبث</a></div></div>`;
  if(l.ty==="l"){ if(!l.at) return `<div class="stage">${empty("video","لم يُحدَّد موعد الجلسة بعد","")}</div>`; const st=liveState(l); return `<div class="stage" style="background:radial-gradient(500px 260px at 70% 20%,#244f9e,transparent),#06132e"><div style="text-align:center;padding:20px">${ico("video")}<h2 style="color:#fff;margin-top:6px">${esc(l.t)}</h2><p style="color:#c9d3ea" class="sm">${fmtDT(l.at)} · ${AR(l.len)} دقيقة</p>${st==="now"?`<p style="margin:10px 0"><span class="tag t-bad">● مباشر الآن</span></p><button class="btn ok" data-join="${l.id}">${ico("video")}انضم الآن</button>`:st==="soon"?`<p style="color:#c9d3ea;margin-top:12px" class="sm">تبدأ بعد</p><p class="cd" style="font-size:30px;color:var(--gold)" data-cd="${l.at}">${left(l.at-NOW())}</p><p class="xs" style="color:#c9d3ea">يظهر زر الانضمام وقت الجلسة</p>`:`<p style="margin:10px 0"><span class="tag t-blue">انتهت الجلسة</span></p>${x.video_url?`<button class="btn gold" data-rec="${l.id}">${ico("play")}شاهد التسجيل</button>`:`<p class="xs" style="color:#c9d3ea">يُضاف التسجيل هنا عند رفعه</p>`}`}</div></div>`; }
  if(l.ty==="a"){ const sub=S.subs[l.id]; return `<div class="pad" style="background:var(--soft)"><span class="tag ${sub?(sub.grade!=null?"t-ok":"t-blue"):l.due&&l.due<NOW()?"t-bad":"t-warn"}">${sub?(sub.grade!=null?`مُقيَّم: ${AR(sub.grade)} من ${AR(sub.of)}`:"تم التسليم · بانتظار التقييم"):l.due?(l.due<NOW()?"انتهى الموعد":"آخر موعد: "+fmtDT(l.due)):"بدون موعد نهائي"}</span>
   <h3 style="margin-top:10px">نص الواجب</h3><p style="margin-top:6px;white-space:pre-wrap">${esc(x.body||"")}</p>
   ${sub?`<div class="box" style="margin-top:12px;background:var(--card)"><b class="sm">إجابتك</b><p style="margin-top:4px;white-space:pre-wrap">${esc(sub.text)}</p>${sub.file?`<p class="sm muted" style="margin-top:6px">${ico("file")} ${esc(sub.file)}</p>`:""}<p class="xs muted" style="margin-top:6px">سُلّمت ${ago(sub.at)}</p>${sub.fb?`<p class="sm" style="margin-top:8px;color:var(--ok)"><b>ملاحظة المدرب:</b> ${esc(sub.fb)}</p>`:""}</div>`:enrolled(c.id)?`<form id="subf" style="margin-top:10px"><label class="f" for="subt">إجابتك</label><textarea id="subt" placeholder="اكتب إجابتك هنا…"></textarea><label class="f" for="subfile">أو ارفع ملف الحل (صورة أو PDF، حتى 8MB)</label><input type="file" id="subfile" accept="image/*,.pdf"><div class="row" style="margin-top:12px"><span class="sp"></span><button class="btn gold">${ico("upload")}تسليم الواجب</button></div></form>`:""}</div>`; }
  return "";
}
function quizQs(l){ return ((CONTENT[l.id]||{}).questions||[]).filter(x=>x&&x.q&&Array.isArray(x.options)); }
function quizHtml(c,l){
  const qs=quizQs(l), prev=S.quiz[l.id];
  if(!qs.length) return empty("exam","لم تُضف أسئلة هذا الاختبار بعد","");
  if(!qState||qState.l!==l.id) qState={l:l.id,i:0,a:[],done:false};
  if(!qState.started) return `<div style="text-align:center;padding:16px"><div class="stat" style="display:inline-block"><div class="ic" style="margin:0 auto 8px;background:var(--goldbg);color:var(--gold2)">${ico("exam")}</div></div><h2>${esc(l.t)}</h2><p class="muted sm" style="margin-top:4px">${AR(qs.length)} أسئلة اختيار من متعدد · النجاح من 60%</p>${prev?`<p style="margin-top:8px"><span class="tag ${prev.s/prev.t>=.6?"t-ok":"t-bad"}">آخر نتيجة: ${AR(prev.s)} من ${AR(prev.t)}</span></p>`:""}${enrolled(c.id)?`<button class="btn gold" style="margin-top:14px" data-q="start">${prev?"أعد الاختبار":"ابدأ الاختبار"}</button>`:`<p class="sm muted" style="margin-top:10px">سجّل في الدورة لأداء الاختبار</p>`}</div>`;
  if(qState.done){ const s=qState.a.filter((a,i)=>a===+qs[i].answer).length, ok=s/qs.length>=.6; return `<div style="text-align:center"><div class="ring" style="--p:${Math.round(s/qs.length*100)};margin:0 auto"><b style="background:var(--card);color:var(--ink)">${AR(Math.round(s/qs.length*100))}%</b></div><h2 style="margin-top:10px">${ok?"أحسنت! اجتزت الاختبار":"لم تجتز هذه المرة"}</h2><p class="muted">${AR(s)} إجابات صحيحة من ${AR(qs.length)}</p></div><div style="margin-top:14px">${qs.map((qq,i)=>`<div class="box" style="margin-top:10px;background:var(--card)"><b>${AR(i+1)}. ${esc(qq.q)}</b><p class="sm" style="margin-top:6px;color:${qState.a[i]===+qq.answer?"var(--ok)":"var(--bad)"}">${qState.a[i]===+qq.answer?"✓ صحيح":"✗ إجابتك: "+esc(qq.options[qState.a[i]]??"—")}</p><p class="sm" style="margin-top:4px"><b>الصحيح:</b> ${esc(qq.options[+qq.answer])}</p>${qq.why?`<p class="sm muted" style="margin-top:4px">${esc(qq.why)}</p>`:""}</div>`).join("")}</div><div class="row" style="margin-top:14px;justify-content:center"><button class="btn ghost" data-q="start">أعد الاختبار</button></div>`; }
  const qq=qs[qState.i], sel=qState.a[qState.i];
  return `<div class="row"><span class="tag t-blue">سؤال ${AR(qState.i+1)} من ${AR(qs.length)}</span><span class="sp"></span><div class="bar" style="width:140px"><i style="width:${(qState.i)/qs.length*100}%"></i></div></div><h3 style="margin-top:12px;font-size:19px">${esc(qq.q)}</h3>${qq.options.map((o,k)=>`<button class="qopt ${sel===k?"sel":""}" data-opt="${k}"><span class="k">${"أبجدهو"[k]||k+1}</span><span>${esc(o)}</span></button>`).join("")}<div class="row" style="margin-top:14px"><button class="btn ghost sm" data-q="back" ${qState.i===0?"disabled":""}>السابق</button><span class="sp"></span><button class="btn gold" data-q="next" ${sel==null?"disabled":""}>${qState.i===qs.length-1?"إنهاء وإرسال":"التالي"}</button></div>`;
}
function playerTab(c,l){
  const x=CONTENT[l.id]||{};
  if(pTab==="notes") return enrolled(c.id)?`<label class="f" for="note">ملاحظاتك على هذا الدرس (تُحفظ تلقائياً)</label><textarea id="note" data-note="${l.id}" placeholder="اكتب ملاحظاتك…">${esc(S.notes[l.id]||"")}</textarea><p class="xs muted" id="notesaved" style="margin-top:4px">${S.notes[l.id]?"محفوظة":""}</p>`:`<p class="muted sm">الملاحظات متاحة بعد التسجيل في الدورة.</p>`;
  if(pTab==="files"){ const at=(x.attachments||[]).filter(a=>a&&a.url); return at.length?`<div class="list">${at.map(a=>`<div class="li"><span class="ic">${ico("file")}</span><div style="flex:1"><b>${esc(a.name||"مرفق")}</b></div><a class="btn ghost sm" href="${esc(mediaFrame(a.url)||a.url)}" target="_blank" rel="noopener">${ico("eye")}عرض</a></div>`).join("")}</div>`:`<p class="muted sm">لا توجد مرفقات لهذا الدرس.</p>`; }
  if(pTab==="ask"){ const c2=CI[l.cid]; return enrolled(c.id)&&c2.ins?`<p class="sm muted">لم تفهم جزءاً من الدرس؟ اكتب سؤالك ويصل إلى المدرب في «الرسائل».</p><form id="askf" class="row" style="margin-top:10px"><input type="text" id="askq" placeholder="اكتب سؤالك عن «${esc(l.t)}»…" style="flex:1" aria-label="سؤالك"><button class="btn">${ico("send")}أرسل</button></form>`:`<p class="muted sm">الأسئلة للمدرب متاحة بعد التسجيل في الدورة.</p>`; }
  return `<p style="white-space:pre-wrap">${esc(x.body&&l.ty!=="a"?x.body:c.d)}</p><div class="grid g4" style="margin-top:14px">${[["clock","المدة",l.dur?AR(l.dur)+" دقيقة":"—"],["book","القسم",c.ch[l.ci].t],["chart","تقدّمك",AR(prog(c.id))+"%"],["user","المدرب",insOf(c).n]].map(([i,t,v])=>`<div class="card pad stat" style="box-shadow:none"><div class="ic">${ico(i)}</div><b style="font-size:15px">${esc(v)}</b><span>${t}</span></div>`).join("")}</div>`;
}
function doneModal(cid){ modal(`<div style="text-align:center"><div class="ring" style="--p:100;margin:0 auto"><b style="background:var(--card);color:var(--gold2)">${ico("award")}</b></div><h2 style="margin-top:12px">مبروك! أكملت البرنامج</h2><p class="muted" style="margin-top:6px">أكملت كل متطلبات دورة «${esc(CI[cid]?CI[cid].t:"")}». شهادتك الآن بانتظار اعتماد إدارة المركز، ويصلك إشعار عند صدورها.</p><div class="row" style="justify-content:center;margin-top:16px"><a class="btn gold" href="#certs" data-close>شهاداتي</a><button class="btn ghost" data-close>حسناً</button></div></div>`); }
async function completeLesson(lid,silent){
  const l=LI[lid], e=S.en[l.cid]; if(!e||e.done.includes(lid)) return;
  if(l.ty==="v"&&!(await vqOk(lid))){ toast("أجب إجابة صحيحة عن أسئلة الفيديو أولاً، ثم أكمل الدرس","bad"); return; }
  try{ await q(sb.from("tr_progress").insert({trainee:ME.id,item_id:lid,course_id:l.cid})); }catch(err){ if(!/duplicate/.test(err.message||"")){ toast(errMsg(err),"bad"); return; } }
  e.done.push(lid); if(!silent) toast("+ نقاط · إكمال درس","ok");
  const newCert=await refresh();
  if(newCert) doneModal(l.cid);
}
/* ---------- cart & payment ---------- */
let coupon=null, couponPct=0;
const cartTotals=()=>{ const sub=S.cart.reduce((a,id)=>a+(CI[id]?CI[id].price:0),0); const disc=Math.round(sub*couponPct)/100; return {sub,disc,total:Math.round((sub-disc)*100)/100}; };
function vCart(){
  const items=S.cart.map(id=>CI[id]).filter(Boolean); const {sub,disc,total}=cartTotals();
  return `<div class="ph"><div><h1>سلة المشتريات</h1><p>${AR(items.length)} عناصر</p></div></div>
  ${items.length?`<div class="grid" style="grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);align-items:start" id="cartg"><div class="card pad list">${items.map(c=>`<div class="li"><span class="ic" style="background:${esc(c.bg)};color:#fff">${ico(c.ic)}</span><div style="flex:1"><b>${esc(c.t)}</b><span class="xs muted">${esc(insOf(c).n)}${c.h?" · "+AR(c.h)+" ساعات":""}</span></div><b class="num">${money(c.price)}</b><button class="ib" style="color:var(--bad)" data-uncart="${c.id}" aria-label="حذف">${ico("x")}</button></div>`).join("")}</div>
   <div class="card pad"><h2>ملخص الطلب</h2><form id="cpf" class="row" style="margin-top:12px"><input type="text" id="cpi" placeholder="كود الخصم" value="${esc(coupon||"")}" style="flex:1" aria-label="كود الخصم"><button class="btn ghost">تطبيق</button></form>
    <table style="margin-top:10px"><tr><td>المجموع</td><td class="n num">${money(sub)}</td></tr>${coupon?`<tr><td>خصم ${esc(coupon)}</td><td class="n num" style="color:var(--ok)">− ${money(disc)}</td></tr>`:""}<tr><td><b>الإجمالي</b></td><td class="n num"><b>${money(total)}</b></td></tr></table>
    <a class="btn gold" style="width:100%;margin-top:14px" href="#checkout">متابعة الدفع</a></div></div>`:empty("cart","سلتك فارغة","أضف دورات من الكتالوج",`<a class="btn" style="margin-top:12px" href="#catalog">تصفّح الدورات</a>`)}`;
}
let payM=null, receipt=null;
function vCheckout(){
  if(!S.cart.length) return empty("cart","لا توجد عناصر للدفع","",`<a class="btn" style="margin-top:12px" href="#catalog">تصفّح الدورات</a>`);
  if(!PAY.length) return empty("bag","وسائل الدفع غير متاحة حالياً","تواصل مع إدارة المركز");
  if(!payM||!PAY.find(p=>p.code===payM)) payM=PAY[0].code;
  const {sub,total}=cartTotals(), m=PAY.find(p=>p.code===payM);
  return `<a class="sm" style="color:var(--blue)" href="#cart">→ السلة</a><div class="ph" style="margin-top:8px"><div><h1>الدفع</h1><p>حوّل المبلغ ثم ارفع صورة الإيصال، ويفعّل فريق المركز الدورة بعد المراجعة</p></div><span class="tag t-ok">${ico("shield")}مراجعة يدوية آمنة</span></div>
  <div class="grid" style="grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);align-items:start" id="cartg">
   <div class="card pad"><div class="grid g3" style="gap:8px">${PAY.map(p=>`<button class="role ${payM===p.code?"on":""}" data-pay="${p.code}" style="margin:0"><span class="ic">${ico("upload")}</span><span><b style="display:block">${esc(p.label)}</b></span></button>`).join("")}</div>
   <form id="payf" style="margin-top:16px"><div class="box"><b>بيانات التحويل · ${esc(m.label)}</b><p class="sm" style="margin-top:6px;white-space:pre-wrap">${esc(m.details)}</p><p class="sm muted" style="margin-top:8px">المبلغ المطلوب: <b class="num" style="color:var(--ink)">${money(total)}</b></p></div>
     <label class="f" for="pref">رقم العملية / المرجع</label><input type="text" id="pref" placeholder="الرقم المكتوب في إيصال التحويل" required>
     <label class="f" for="prec">صورة الإيصال (صورة أو PDF، حتى 8MB)</label><input type="file" id="prec" accept="image/*,.pdf">${receipt?`<p class="sm" style="color:var(--ok);margin-top:6px">${ico("check")} ${esc(receipt.name)}</p>`:""}
     <button class="btn gold" style="width:100%;margin-top:16px">إرسال طلب الدفع للمراجعة</button><p class="xs muted" style="margin-top:6px">يراجع فريق المركز الإيصال ويفعّل الدورة، ويصلك إشعار عند الموافقة.</p></form>
   </div>
   <div class="card pad"><h2>طلبك</h2><div class="list" style="margin-top:8px">${S.cart.map(id=>`<div class="li"><span style="flex:1" class="sm">${esc(CI[id].t)}</span><b class="num">${money(CI[id].price)}</b></div>`).join("")}</div><table style="margin-top:6px">${coupon?`<tr><td>خصم ${esc(coupon)}</td><td class="n num" style="color:var(--ok)">− ${money(sub-total)}</td></tr>`:""}<tr><td><b>الإجمالي</b></td><td class="n num"><b>${money(total)}</b></td></tr></table></div>
  </div>`;
}
async function placeOrder(ref){
  const path=await upload(receipt,"receipts");
  const o=await q(sb.from("tr_orders").insert({trainee:ME.id,courses:S.cart,coupon:coupon,method:payM,ref,receipt_path:path}).select().single());
  S.cart=[]; coupon=null; couponPct=0; receipt=null; saveCart();
  await refresh();
  modal(`<div style="text-align:center"><div class="ring" style="--p:60;margin:0 auto"><b style="background:var(--card);color:var(--gold2)">${ico("clock")}</b></div><h2 style="margin-top:12px">تم إرسال طلب الدفع</h2><p class="muted" style="margin-top:6px">رقم الطلب ${esc(o.order_no)} بمبلغ ${money(o.total)}. يراجع فريق المركز الإيصال، وستصلك رسالة عند التفعيل.</p><a class="btn gold" style="margin-top:16px" href="#orders" data-close>متابعة الطلب</a></div>`);
}
function vLive(){
  const ls=liveList(); const g={now:ls.filter(l=>liveState(l)==="now"),soon:ls.filter(l=>liveState(l)==="soon"),past:ls.filter(l=>liveState(l)==="past")};
  const row=l=>{ const st=liveState(l), c=CI[l.cid]; return `<div class="card pad row" style="gap:14px"><span class="ic" style="width:52px;height:52px;border-radius:14px;display:grid;place-items:center;background:${esc(c.bg)};color:#fff;flex:none">${ico("video")}</span><div style="flex:1 1 220px"><b>${esc(l.t)}</b><p class="sm muted">${esc(c.t)} · ${esc(insOf(c).n)}</p><p class="sm">${fmtDT(l.at)} · ${AR(l.len)} دقيقة</p></div>${st==="now"?`<span class="tag t-bad">● مباشر الآن</span><button class="btn ok" data-join="${l.id}">${ico("video")}انضم الآن</button>`:st==="soon"?`<div style="text-align:center"><span class="xs muted">تبدأ بعد</span><b class="cd" style="display:block" data-cd="${l.at}">${left(l.at-NOW())}</b></div>`:`<a class="btn gold sm" href="#learn-${c.id}-${l.id}">${ico("play")}التفاصيل</a>`}</div>`; };
  return `<div class="ph"><div><h1>الجلسات المباشرة</h1><p>الجلسات المباشرة مع المدربين في دوراتك. يظهر زر الانضمام وقت الجلسة فقط.</p></div></div>
  ${ls.length?[["now","الآن"],["soon","القادمة"],["past","السابقة"]].map(([k,t])=>g[k].length?`<h2 style="margin:18px 0 10px">${t}</h2><div class="grid">${g[k].map(row).join("")}</div>`:"").join(""):empty("video","لا توجد جلسات","تظهر هنا جلسات الدورات المسجّل فيها")}`;
}
function vRecorded(){
  const vids=C.flatMap(c=>enrolled(c.id)?c.L.filter(l=>l.ty==="v"||l.ty==="m"):[]);
  return `<div class="ph"><div><h1>الجلسات المسجلة</h1><p>كل الفيديوهات والمحاضرات في دوراتك</p></div></div>${vids.length?`<div class="grid g3">${vids.map(l=>{ const c=CI[l.cid]; return `<a class="card cc" href="#learn-${c.id}-${l.id}"><div class="cover" style="background:${esc(c.bg)}"><span class="cat">${TYPES[l.ty][0]}</span><span style="width:54px;height:54px;border-radius:50%;background:#0b2a5bcc;display:grid;place-items:center">${ico("play")}</span></div><div class="bd"><b class="sm">${esc(l.t)}</b><span class="xs muted">${esc(c.t)}${l.dur?" · "+AR(l.dur)+" دقيقة":""}</span>${S.en[c.id].done.includes(l.id)?`<span class="tag t-ok" style="align-self:start">${ico("check")}شاهدته</span>`:""}</div></a>`; }).join("")}</div>`:empty("play","لا توجد تسجيلات بعد","")}`;
}
function vSchedule(){
  const names=["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
  const start=new Date(); start.setHours(0,0,0,0); start.setDate(start.getDate()-((start.getDay()+1)%7));
  const days=[...Array(7)].map((_,i)=>new Date(start.getTime()+i*DAY));
  const dues=pendingTasks().filter(l=>l.due);
  return `<div class="ph"><div><h1>جدول الحصص</h1><p>أسبوعك من السبت إلى الجمعة: الجلسات المباشرة ومواعيد الواجبات</p></div></div><div class="wk">${days.map(d=>{ const dw=d.getDay(); const lv=liveList().filter(l=>new Date(l.at).toDateString()===d.toDateString()); const du=dues.filter(l=>new Date(l.due).toDateString()===d.toDateString()); const isT=d.toDateString()===new Date().toDateString(); return `<div class="d ${isT?"today":""}"><h4>${names[dw]} <span class="muted xs">${d.toLocaleDateString("ar-EG",{day:"numeric",month:"short"})}</span>${isT?` <span class="tag t-gold">اليوم</span>`:""}</h4>${lv.map(l=>`<a class="slot l" style="display:block" href="#learn-${l.cid}-${l.id}"><b>${fmtT(l.at)}</b> · ${esc(l.t)}</a>`).join("")}${du.map(l=>`<a class="slot" style="display:block" href="#learn-${l.cid}-${l.id}"><b>تسليم</b> · ${esc(l.t)}</a>`).join("")}${!lv.length&&!du.length?`<p class="xs muted">لا مواعيد</p>`:""}</div>`; }).join("")}</div>`;
}
let taskTab="pending";
function vTasks(){
  const all=C.flatMap(c=>enrolled(c.id)?c.L.filter(l=>l.ty==="a"):[]); const f=all.filter(l=>taskTab==="pending"?!S.subs[l.id]:!!S.subs[l.id]);
  return `<div class="ph"><div><h1>الواجبات</h1><p>اكتب إجابتك أو ارفع صورة أو PDF قبل الموعد</p></div></div><div class="chips" style="margin-bottom:14px"><button class="chip ${taskTab==="pending"?"on":""}" data-tt="pending">بانتظارك · ${AR(all.filter(l=>!S.subs[l.id]).length)}</button><button class="chip ${taskTab==="done"?"on":""}" data-tt="done">سُلّمت · ${AR(all.filter(l=>S.subs[l.id]).length)}</button></div>
  ${f.length?`<div class="grid">${f.map(l=>{ const s=S.subs[l.id], late=l.due&&l.due<NOW(); return `<a class="card pad row" href="#learn-${l.cid}-${l.id}" style="gap:14px"><span class="ic" style="width:48px;height:48px;border-radius:14px;display:grid;place-items:center;background:var(--goldbg);color:var(--gold2);flex:none">${ico("task")}</span><div style="flex:1 1 220px"><b>${esc(l.t)}</b><p class="sm muted">${esc(CI[l.cid].t)}</p>${l.due?`<p class="xs">${late&&!s?"انتهى الموعد":"آخر موعد"}: ${fmtDT(l.due)}</p>`:""}</div>${s?(s.grade!=null?`<span class="tag t-ok">${AR(s.grade)} / ${AR(s.of)}</span>`:`<span class="tag t-blue">بانتظار التقييم</span>`):late?`<span class="tag t-bad">متأخر</span>`:l.due?`<span class="tag t-warn">متبقٍّ ${left(l.due-NOW())}</span>`:""}</a>`; }).join("")}</div>`:empty("task",taskTab==="pending"?"لا واجبات معلّقة":"لم تسلّم واجبات بعد","")}`;
}
function vExams(){
  return `<div class="ph"><div><h1>الامتحانات الشاملة</h1><p>امتحان نهائي لكل دورة بوقت محدد وعدد محاولات</p></div><a class="btn ghost" href="#results">${ico("chart")}نتائجي</a></div>${EXAMS.length?`<div class="grid g2">${EXAMS.filter(e=>CI[e.cid]).map(e=>{ const en=enrolled(e.cid), at=S.exams[e.id]||[], best=at.reduce((m,a)=>Math.max(m,Math.round(a.s/Math.max(1,a.t)*100)),0), passed=best>=e.pass, rem=e.att-at.length; return `<div class="card pad"><div class="row"><span class="tag t-blue">${esc(CI[e.cid].cat)}</span><span class="sp"></span>${at.length?`<span class="tag ${passed?"t-ok":"t-bad"}">${passed?"ناجح":"لم ينجح"} · ${AR(best)}%</span>`:`<span class="tag t-gold">لم يُقدَّم</span>`}</div><h3 style="margin-top:10px">${esc(e.t)}</h3><div class="meta" style="margin-top:8px"><span>${ico("exam")}${AR(e.qn)} سؤالاً</span><span>${ico("clock")}${AR(e.min)} دقائق</span><span>${ico("check")}النجاح ${AR(e.pass)}%</span><span>محاولات متبقية: ${AR(Math.max(0,rem))}</span></div><div class="row" style="margin-top:14px">${!en?`<span class="muted sm">سجّل في الدورة لفتح الامتحان</span><span class="sp"></span><a class="btn ghost sm" href="#course-${e.cid}">صفحة الدورة</a>`:rem>0&&!passed?`<span class="sp"></span><a class="btn gold" href="#exam-${e.id}">${at.length?"إعادة الامتحان":"ابدأ الامتحان"}</a>`:`<span class="muted sm">${passed?"اجتزت الامتحان":"انتهت المحاولات"}</span>`}</div></div>`; }).join("")}</div>`:empty("exam","لا توجد امتحانات شاملة بعد","")}`;
}
let EX=null;
function vExam(id){
  const e=EXAMS.find(x=>x.id===id); if(!e) return empty("info","الامتحان غير موجود","");
  if(!enrolled(e.cid)) return empty("lock","سجّل في الدورة أولاً","");
  if(!EX||EX.id!==id){ if((S.exams[id]||[]).length>=e.att) return empty("info","انتهت المحاولات","",`<a class="btn" style="margin-top:12px" href="#results">نتائجي</a>`); EX={id,i:0,a:[],started:false,done:false,paper:null}; }
  if(!EX.started) return `<div class="card pad" style="max-width:640px;margin:0 auto;text-align:center"><span class="tag t-blue">امتحان شامل</span><h1 style="margin-top:10px">${esc(e.t)}</h1><div class="grid g3" style="margin-top:16px">${[["exam","الأسئلة",AR(e.qn)],["clock","الوقت",AR(e.min)+" دقائق"],["check","النجاح",AR(e.pass)+"%"]].map(([i,t,v])=>`<div class="card pad stat" style="box-shadow:none"><div class="ic" style="margin:0 auto 8px">${ico(i)}</div><b style="font-size:18px">${v}</b><span>${t}</span></div>`).join("")}</div><p class="sm muted" style="margin-top:14px">يبدأ العدّاد عند الضغط على «ابدأ». يُرسل الامتحان تلقائياً عند انتهاء الوقت، ويُصحَّح في خادم المركز.</p><button class="btn gold" style="margin-top:14px" data-ex="start">ابدأ الامتحان</button></div>`;
  if(EX.done){ const r=EX.res, pct=Math.round(r.score/Math.max(1,r.total)*100), ok=pct>=r.pass; return `<div class="card pad" style="max-width:720px;margin:0 auto;text-align:center"><div class="ring" style="--p:${pct};margin:0 auto"><b style="background:var(--card);color:var(--ink)">${AR(pct)}%</b></div><h1 style="margin-top:12px">${ok?"مبروك! نجحت في الامتحان":"لم تنجح هذه المرة"}</h1><p class="muted">${AR(r.score)} من ${AR(r.total)} إجابات صحيحة · النجاح من ${AR(r.pass)}%</p><div class="row" style="justify-content:center;margin-top:16px"><a class="btn gold" href="#results">نتائجي</a><a class="btn ghost" href="#exams">الامتحانات</a></div></div>`; }
  const qs=EX.paper.questions, qq=qs[EX.i], sel=EX.a[EX.i];
  return `<div class="card pad" style="max-width:760px;margin:0 auto"><div class="row"><b class="sm">${esc(e.t)}</b><span class="sp"></span><span class="tag t-bad cd" data-exend="${EX.end}">${ico("clock")} ${left(EX.end-NOW())}</span></div><div class="bar" style="margin:12px 0"><i style="width:${EX.a.filter(x=>x!=null).length/qs.length*100}%"></i></div>
   <div class="chips" style="gap:6px">${qs.map((_,k)=>`<button class="chip ${k===EX.i?"on":""}" data-exgo="${k}" style="min-width:40px;justify-content:center;${EX.a[k]!=null&&k!==EX.i?"border-color:var(--ok);color:var(--ok)":""}">${AR(k+1)}</button>`).join("")}</div>
   <h3 style="margin-top:16px;font-size:19px">${AR(EX.i+1)}. ${esc(qq.q)}</h3>${(qq.options||[]).map((o,k)=>`<button class="qopt ${sel===k?"sel":""}" data-exopt="${k}"><span class="k">${"أبجدهو"[k]||k+1}</span><span>${esc(o)}</span></button>`).join("")}
   <div class="row" style="margin-top:16px"><button class="btn ghost sm" data-exgo="${EX.i-1}" ${EX.i===0?"disabled":""}>السابق</button><span class="sp"></span>${EX.i<qs.length-1?`<button class="btn" data-exgo="${EX.i+1}">التالي</button>`:""}<button class="btn gold" data-ex="submit">إنهاء وتسليم</button></div></div>`;
}
async function submitExam(){ if(!EX||EX.done||EX.sending) return; EX.sending=true; try{ const qs=EX.paper.questions; const ans=qs.map((_,i)=>EX.a[i]==null?null:EX.a[i]); EX.res=await q(sb.rpc("tr_submit_exam",{e:EX.id,answers:ans})); EX.done=true; await refresh(); }catch(err){ EX.sending=false; toast(errMsg(err),"bad"); } }
let resTab="quiz";
function vResults(){
  const qz=Object.entries(S.quiz).filter(([lid])=>LI[lid]).map(([lid,r])=>({t:LI[lid].t,c:CI[LI[lid].cid].t,...r})); const ex=EXAMS.flatMap(e=>(S.exams[e.id]||[]).map((a,i)=>({t:e.t,n:i+1,pass:e.pass,...a})));
  const rows=resTab==="quiz"?qz:ex; const all=[...qz,...ex];
  return `<div class="ph"><div><h1>نتائج التقييمات</h1><p>أفضل نتائجك وسجل كل المحاولات</p></div></div><div class="grid g3" style="margin-bottom:16px">${[["exam","اختبارات قصيرة",AR(qz.length)],["award","امتحانات شاملة",AR(ex.length)],["chart","متوسط الدرجات",all.length?AR(Math.round(all.reduce((a,r)=>a+r.s/Math.max(1,r.t)*100,0)/all.length))+"%":"—"]].map(([i,t,v])=>`<div class="card pad stat"><div class="ic">${ico(i)}</div><b>${v}</b><span>${t}</span></div>`).join("")}</div>
  <div class="chips" style="margin-bottom:12px"><button class="chip ${resTab==="quiz"?"on":""}" data-rt="quiz">الاختبارات القصيرة</button><button class="chip ${resTab==="exam"?"on":""}" data-rt="exam">الامتحانات الشاملة</button></div>
  <div class="card pad scroll">${rows.length?`<table><thead><tr><th>التقييم</th><th>${resTab==="quiz"?"الدورة":"المحاولة"}</th><th>التاريخ</th><th class="n">الدرجة</th><th class="n">النتيجة</th></tr></thead><tbody>${rows.map(r=>{ const p=Math.round(r.s/Math.max(1,r.t)*100), ok=p>=(r.pass||60); return `<tr><td><b>${esc(r.t)}</b></td><td class="sm">${resTab==="quiz"?esc(r.c):"#"+AR(r.n)}</td><td class="sm num">${fmtD(r.at)}</td><td class="n num">${AR(r.s)}/${AR(r.t)}</td><td class="n"><span class="tag ${ok?"t-ok":"t-bad"}">${ok?"ناجح":"راسب"} ${AR(p)}%</span></td></tr>`; }).join("")}</tbody></table>`:empty("chart","لا نتائج بعد","أدِّ اختباراً من دروسك أولاً")}</div>`;
}
/* ============ الشهادة بنفس قالب منصة المحاضر (app_settings.cert_template) — منقول للعرض ============ */
const certImg=url=>new Promise(r=>{ const i=new Image(); i.crossOrigin="anonymous"; i.onload=()=>r(i); i.onerror=()=>r(null); i.src=url; });
const CERT_MARKS={sig:{x:84,y:75,s:14,op:1},stamp:{x:30,y:80,s:13,op:0.9}};
const certLink=no=>`${location.origin}${location.pathname}#verify-${encodeURIComponent(no)}`;
const loadScript=src=>new Promise((res,rej)=>{ const e=document.createElement("script"); e.src=src; e.onload=res; e.onerror=rej; document.head.append(e); });
async function qrImage(text){ try{ if(!window.qrcode) await loadScript("./vendor/qrcode.min.js"); const q=qrcode(0,"M"); q.addData(text); q.make(); const n=q.getModuleCount(), m=2, s=8; const c=document.createElement("canvas"); c.width=c.height=(n+m*2)*s; const x=c.getContext("2d"); x.fillStyle="#fff"; x.fillRect(0,0,c.width,c.height); x.fillStyle="#0b2a5b"; for(let r=0;r<n;r++) for(let k=0;k<n;k++) if(q.isDark(r,k)) x.fillRect((k+m)*s,(r+m)*s,s,s); return c; }catch(_){ return null; } }
async function drawCertMarks(x,W,H,t,mir=false){ if(!t) return; for(const k of ["stamp","sig"]){ const m=t[k]; if(!m?.url||m.on===false) continue; const im=await certImg(m.url); if(!im) continue;
    const d={...CERT_MARKS[k],...m}, w=W*(+d.s)/100, h=w*im.naturalHeight/im.naturalWidth; x.save(); x.globalAlpha=Math.max(0.2,Math.min(1,+d.op||1)); x.drawImage(im, W*(mir?100-(+d.x):+d.x)/100-w/2, H*(+d.y)/100-h/2, w, h); x.restore(); } }
async function drawCertTpl(cv, c, t){ const im=await certImg(t.url); if(!im) return false;
  const W=im.naturalWidth, H=im.naturalHeight; cv.width=W; cv.height=H; const x=cv.getContext("2d"); x.drawImage(im,0,0,W,H); await drawCertMarks(x,W,H,t);
  const ar=/[؀-ۿ]/.test(c.name); const fam=ar?"Cairo":"Cairo, 'Times New Roman', serif"; const wt=t.bold===false?"600":"800";
  await document.fonts.load(`${wt} 60px Cairo`).catch(()=>{});
  let fs=Math.round(W*(+t.fs||4.2)/100); x.font=`${wt} ${fs}px ${fam}`; const maxW=W*((+t.w||70)/100); while(fs>12&&x.measureText(c.name).width>maxW){ fs-=2; x.font=`${wt} ${fs}px ${fam}`; }
  x.fillStyle=t.color||"#0b2a5b"; x.textAlign="center"; x.textBaseline="middle"; x.direction=ar?"rtl":"ltr"; x.fillText(c.name, W*(+t.x||50)/100, H*(+t.y||50)/100);
  if(t.no!==false&&c.no){ x.font=`600 ${Math.max(12,Math.round(W*0.011))}px Cairo, sans-serif`; x.fillStyle=t.noColor||"#475569"; x.direction="ltr"; x.fillText(`No. ${c.no}  ·  ${certLink(c.no)}`, W/2, H*(+t.noY||96)/100);
    if(t.qr!==false){ const q=await qrImage(certLink(c.no)).catch(()=>null); if(q){ const qs=Math.round(W*(+t.qs||7)/100), qx=W*(+t.qx||8)/100-qs/2, qy=H*(+t.qy||84)/100-qs/2; x.fillStyle="#fff"; x.fillRect(qx-6,qy-6,qs+12,qs+12); x.drawImage(q,qx,qy,qs,qs); } } }
  return true; }
async function drawCert(cv, c, lang="ar", tpl=null){
  if(tpl?.on!==false&&tpl?.url&&await drawCertTpl(cv,c,tpl)) return;
  const en=lang==="en"; const W=2000,H=1414; cv.width=W; cv.height=H; const x=cv.getContext("2d");
  await Promise.all(["800 90px Cairo","700 40px Cairo","500 34px Cairo"].map(f=>document.fonts.load(f).catch(()=>{})));
  const logo=await new Promise(r=>{ const i=new Image(); i.onload=()=>r(i); i.onerror=()=>r(null); i.src="./icon-512.png"; });
  x.fillStyle="#fffdf7"; x.fillRect(0,0,W,H);
  const g=x.createLinearGradient(0,0,W,0); g.addColorStop(0,"#0b2a5b"); g.addColorStop(1,"#2f6db5"); x.fillStyle=g; x.fillRect(0,0,W,22); x.fillRect(0,H-22,W,22);
  x.strokeStyle="#c9a13b"; x.lineWidth=6; x.strokeRect(46,46,W-92,H-92); x.lineWidth=2; x.strokeRect(66,66,W-132,H-132);
  if(logo) x.drawImage(logo,W/2-110,100,220,220);
  x.textAlign="center"; const T=(t,y,f,c2,dir)=>{ x.direction=dir||(/[؀-ۿ]/.test(t)?"rtl":"ltr"); x.font=f; x.fillStyle=c2; x.fillText(t,W/2,y); };
  if(en){ T("International Center for Medical & Pharmaceutical Studies and Research",380,"700 40px Cairo, sans-serif","#0b2a5b","ltr"); T("المركز الدولي للدراسات والأبحاث الطبية والصيدلانية",430,"500 28px Cairo, sans-serif","#8a6a1e","rtl");
    T("Certificate of Completion",540,"800 88px Cairo, sans-serif","#8a6a1e","ltr"); T("This is to certify that",630,"500 36px Cairo, sans-serif","#334155","ltr"); }
  else { T("المركز الدولي للدراسات والأبحاث الطبية والصيدلانية",380,"700 40px Cairo, sans-serif","#0b2a5b","rtl"); T("International Center for Medical and Pharmaceutical Studies and Research",430,"500 26px Cairo, sans-serif","#8a6a1e","ltr");
    T("شهادة إتمام",540,"800 92px Cairo, sans-serif","#8a6a1e","rtl"); T("يشهد المركز بأن المتدرّب/ـة",630,"500 36px Cairo, sans-serif","#334155","rtl"); }
  let fs=88; x.font=`800 ${fs}px Cairo, sans-serif`; while(fs>48&&x.measureText(c.name).width>W-360){ fs-=4; x.font=`800 ${fs}px Cairo, sans-serif`; } T(c.name,745,`800 ${fs}px Cairo, sans-serif`,"#0b2a5b");
  x.fillStyle="#c9a13b"; x.fillRect(W/2-260,775,520,4); await drawCertMarks(x,W,H,tpl,en);
  T(en?"has successfully completed":"قد اجتاز/ت بنجاح دورة",860,"500 36px Cairo, sans-serif","#334155",en?"ltr":"rtl");
  const course=en&&c.course_en?c.course_en:c.course, lesson=en&&c.lesson_en?c.lesson_en:c.lesson;
  fs=56; x.font=`700 ${fs}px Cairo, sans-serif`; while(fs>32&&x.measureText(course).width>W-360){ fs-=2; x.font=`700 ${fs}px Cairo, sans-serif`; } T(course,945,`700 ${fs}px Cairo, sans-serif`,"#0b2a5b");
  if(lesson&&lesson!==course) T((en?"Lecture: ":"المحاضرة: ")+lesson,1010,"500 32px Cairo, sans-serif","#475569");
  if(c.pct!=null) T(en?`with a final exam score of ${c.pct}%`:`بتقدير ${c.pct}٪ في الاختبار النهائي`,1080,"600 34px Cairo, sans-serif","#17663f",en?"ltr":"rtl");
  const SG=tpl?.signer||{}, sgT=(en?SG.en_t:SG.ar_t)||"", sgN=(en?SG.en_n:SG.ar_n)||"", own=!!(sgT||sgN);
  const L=en?[own?sgT:"Lecturer","Date"]:[own?sgT:"المحاضر","التاريخ"], who=own?sgN:(c.lecturer||"—"); x.direction=en?"ltr":"rtl";
  if(own&&c.lecturer){ x.textAlign="center"; x.font="500 28px Cairo, sans-serif"; x.fillStyle="#475569"; x.fillText((en?"Lecturer: ":"المحاضر: ")+c.lecturer,W/2,lesson&&lesson!==course?1046:1012); }
  const put=(t,xx,y,wt,fs2,col,al)=>{ x.textAlign=al; let z=fs2; x.font=`${wt} ${z}px Cairo, sans-serif`; while(z>18&&x.measureText(t).width>560){ z-=2; x.font=`${wt} ${z}px Cairo, sans-serif`; } x.fillStyle=col; x.fillText(t,xx,y); };
  put(en?L[1]:L[0],W-260,1190,600,30,"#334155","right"); put(en?c.date:who,W-260,1240,700,34,"#0b2a5b","right");
  put(en?L[0]:L[1],260,1190,600,30,"#334155","left"); put(en?who:c.date,260,1240,700,34,"#0b2a5b","left");
  x.direction="ltr"; x.textAlign="center"; x.font="600 24px Cairo, sans-serif"; x.fillStyle="#64748b"; x.fillText(`No. ${c.no}  ·  ${certLink(c.no)}`,W/2,1310);
  if(c.no){ const q=await qrImage(certLink(c.no)).catch(()=>null); if(q){ x.fillStyle="#fff"; x.fillRect(W/2-78,1116,156,156); x.drawImage(q,W/2-72,1122,144,144); x.font="600 18px Cairo, sans-serif"; x.fillStyle="#64748b"; x.fillText(en?"Scan to verify":"امسح للتحقق",W/2,1104); } }
}
/* القالب مع هوية الموقِّع: المدرّب المخوَّل يستبدل sig.url وsigner بنفس المواضع */
async function certTemplate(no){ if(CERT_TPL===undefined){ try{ const r=await q(sb.from("app_settings").select("value").eq("key","cert_template").maybeSingle()); CERT_TPL=(r&&r.value)||null; }catch(e){ CERT_TPL=null; } }
  let s=null; try{ s=await q(sb.rpc("tr_cert_sign",{p_no:no})); }catch(e){}
  const t=JSON.parse(JSON.stringify(CERT_TPL||{}));
  if(s&&s.by==="trainer"){ t.signer={ar_n:s.ar_n||"",ar_t:s.ar_t||"",en_n:s.en_n||"",en_t:s.en_t||""}; t.sig={...CERT_MARKS.sig,...(t.sig||{}),url:s.sig_url||null,on:!!s.sig_url}; }
  return t; }
async function certCanvas(x){ const c=CI[x.cid]||{}; const cv=document.createElement("canvas"); const t=await certTemplate(x.no);
  await drawCert(cv,{name:S.user.name,no:x.no,course:c.t||"",lesson:null,pct:null,lecturer:c.ins?insOf(c).n:"",date:new Date(x.at).toLocaleDateString("ar-EG",{day:"numeric",month:"long",year:"numeric"})},"ar",t); return cv; }
/* هوية الموقِّع على الشهادة: المدرّب المخوَّل الذي اعتمدها أو موقِّع المركز من قالب الشهادة، مع ختم المركز */
let CERT_TPL;
async function certSign(no){ if(CERT_TPL===undefined){ try{ const r=await q(sb.from("app_settings").select("value").eq("key","cert_template").maybeSingle()); CERT_TPL=(r&&r.value)||null; }catch(e){ CERT_TPL=null; } } let s=null; try{ s=await q(sb.rpc("tr_cert_sign",{p_no:no})); }catch(e){} const t=CERT_TPL||{}; const who=s&&s.by==="trainer"?s:(t.signer||{}); return {ar_n:who.ar_n||"",ar_t:who.ar_t||"",en_n:who.en_n||"",en_t:who.en_t||"",sig:s&&s.by==="trainer"?s.sig_url:(t.sig&&t.sig.on!==false?t.sig.url:null),stamp:t.stamp&&t.stamp.on!==false?t.stamp:null}; }
function sigBlock(sg){ if(!sg) return `<div class="sig"><div>رئيس قسم التدريب<br><span style="font-size:12px;color:#5b6782">والتعليم المستمر</span></div></div>`;
  return `<div class="sig" style="align-items:flex-end">${sg.stamp&&sg.stamp.url?`<div style="border:0;min-width:120px"><img src="${esc(sg.stamp.url)}" alt="ختم المركز" style="width:110px;height:auto;margin:0 auto;opacity:${+sg.stamp.op||.85};border-radius:0"></div>`:""}<div style="border-top:0;padding-top:0">${sg.sig?`<img src="${esc(sg.sig)}" alt="التوقيع" style="height:58px;width:auto;margin:0 auto 4px;border-radius:0">`:""}<div style="border-top:1.5px solid #1a2440;padding-top:6px;min-width:170px">${esc(sg.ar_n)}<br><span style="font-size:12px;color:#5b6782">${esc(sg.ar_t)}</span>${sg.en_n?`<br><span style="font-size:11px;color:#7a879e;direction:ltr;display:inline-block">${esc(sg.en_n)}${sg.en_t?" · "+esc(sg.en_t):""}</span>`:""}</div></div></div>`; }
function certHtml(x,name,sg){ const c=CI[x.cid]||{t:x.course||"",h:0,ins:null}; return `<div class="cert"><img src="img/logo.png" alt="شعار المركز"><p style="font-weight:700;color:#0b2a5b">المركز الدولي للدراسات والأبحاث الطبية والصيدلانية</p><p style="font-size:12px;direction:ltr;color:#5b6782">International Center for Medical and Pharmaceutical Studies and Research</p><p style="font-size:13px;color:#5b6782">قسم التدريب والتعليم المستمر</p><h2 style="margin-top:14px">شهادة إتمام دورة</h2><p style="margin-top:10px">يشهد المركز بأن المتدرّب</p><p class="nm">${esc(name||S.user.name)}</p><p>قد أتمّ بنجاح متطلبات دورة</p><p style="font-size:20px;font-weight:800;margin:6px 0;color:#0b2a5b">«${esc(c.t)}»</p>${c.h?`<p style="font-size:14px">بعدد ${AR(c.h)} ساعات تدريبية</p>`:""}${sigBlock(sg)}<p style="font-size:12px;color:#5b6782;margin-top:18px">رقم الشهادة: <b style="direction:ltr;display:inline-block">${esc(x.no)}</b> · تاريخ الإصدار: ${fmtD(x.at)} · للتحقق: icmpsr-center.github.io/trainee/#verify</p></div>`; }
function vCerts(){
  return `<div class="ph"><div><h1>شهاداتي</h1><p>شهادات الدورات المكتملة برقم تحقق فريد</p></div><a class="btn ghost" href="#verify">${ico("shield")}التحقق من شهادة</a></div>
  ${S.certs.length?`<div class="grid g2">${S.certs.filter(x=>CI[x.cid]).map(x=>{ const c=CI[x.cid]; return `<div class="card" style="overflow:hidden"><div style="background:${esc(c.bg)};color:#fff;padding:18px" class="row">${ico("award")}<b style="flex:1">${esc(c.t)}</b></div><div class="pad">${x.cme?`<p class="sm"><span class="cme-tag">CME</span> ${hrs(x.cme.hours)} معتمدة${x.cme.body?" · "+esc(x.cme.body):""}</p>`:""}<p class="sm">رقم الشهادة: <b style="direction:ltr;display:inline-block">${esc(x.no)}</b></p><p class="sm muted">تاريخ الإصدار: ${fmtD(x.at)}</p><div class="row" style="margin-top:12px"><button class="btn sm" data-cert="${esc(x.no)}">${ico("eye")}عرض الشهادة</button><button class="btn ghost sm" data-copy="${esc(x.no)}">${ico("copy")}نسخ الرقم</button><button class="btn ghost sm" data-share-cert="${esc(x.no)}">${ico("share")}مشاركة</button></div></div></div>`; }).join("")}</div>`:empty("award","لا توجد شهادات معتمدة بعد","تصدر الشهادة بعد إكمال البرنامج كاملاً واعتمادها من إدارة المركز")}
  ${S.pcerts.filter(x=>CI[x.cid]).length?`<h2 style="margin:24px 0 10px">بانتظار الاعتماد</h2><div class="grid g2">${S.pcerts.filter(x=>CI[x.cid]).map(x=>`<div class="card pad"><div class="row"><b style="flex:1">${esc(CI[x.cid].t)}</b><span class="tag ${x.st==="rejected"?"t-bad":"t-warn"}">${x.st==="rejected"?"لم تُعتمد":"بانتظار الاعتماد"}</span></div><p class="sm muted" style="margin-top:6px">${x.st==="rejected"?esc(x.note||"راجع متطلبات الدورة مع المدرب."):"أكملت البرنامج. تصدر الشهادة بعد اعتماد مدير المنصة أو المدرّب المخوَّل."}</p></div>`).join("")}</div>`:""}
  ${Object.keys(S.en).filter(k=>prog(k)<100).length?`<h2 style="margin:24px 0 10px">في الطريق إلى شهادتك</h2><div class="grid g2">${Object.keys(S.en).filter(k=>prog(k)<100).map(k=>`<a class="card pad" href="#learn-${k}-${S.en[k].last}"><b>${esc(CI[k].t)}</b><div class="bar" style="margin-top:8px"><i style="width:${prog(k)}%"></i></div><p class="xs muted" style="margin-top:4px">${AR(prog(k))}% · متبقٍّ ${AR(CI[k].L.length-S.en[k].done.length)} دروس</p></a>`).join("")}</div>`:""}`;
}
function vVerify(){
  return `<div class="card pad" style="max-width:640px;margin:0 auto"><div style="text-align:center"><span class="av" style="width:70px;height:70px;margin:0 auto;background:var(--soft);color:var(--navy2);border:0">${ico("shield")}</span><h1 style="margin-top:10px">التحقق من شهادة</h1><p class="muted">أدخل رقم الشهادة الموجود أسفلها للتأكد من صحتها</p></div><form id="verf" class="row" style="margin-top:16px"><input type="text" id="vern" placeholder="مثال: ICM-2026-004817" style="flex:1;direction:ltr;text-align:right" aria-label="رقم الشهادة"><button class="btn gold">تحقق الآن</button></form><div id="verr" style="margin-top:16px"></div><p class="xs muted" style="margin-top:10px">تعرض النتيجة اسم المتدرّب والدورة وتاريخ الإصدار فقط، دون أي بيانات حساسة.</p></div>`;
}
let xpTab="over", LB=null;
let lbScope="all", lbCourse="";
function vXP(){
  if(XPC.on===false) return `<div class="ph"><div><h1>النقاط والإنجازات</h1></div></div>`+empty("trophy","نظام النقاط متوقف حالياً","");
  const lv=level(), st=streak(), badges=badgeList(), dn=+XPC.daily||3;
  const lbKey=lbScope+":"+lbCourse; if(xpTab==="lb"&&(!LB||LB.k!==lbKey)){ LB={k:lbKey,r:null}; q(sb.rpc("tr_leaderboard2",{scope:lbScope,c:lbCourse||null})).catch(()=>lbScope==="all"?q(sb.rpc("tr_leaderboard")):[]).then(r=>{ if(LB&&LB.k===lbKey){ LB.r=r||[]; render(); } }).catch(e=>{ LB.r=[]; toast(errMsg(e),"bad"); }); }
  const myC=Object.keys(S.en).filter(k=>CI[k]); if(lbScope==="course"&&!lbCourse&&myC.length){ lbCourse=myC[0]; }
  return `<div class="ph"><div><h1>النقاط والإنجازات</h1><p>اكسب نقاطاً من التعلّم والاختبارات والمشاركة، واستبدلها بمكافآت</p></div></div>
  <div class="hero"><div class="row" style="gap:20px"><div class="ring" style="--p:${lv.cur/lv.need*100}"><b>${AR(lv.lv)}</b></div><div style="flex:1 1 200px"><p class="muted sm">المستوى ${AR(lv.lv)}${lv.name?" · <b style='color:var(--gold)'>"+esc(lv.name)+"</b>":""}</p><h2 style="color:#fff">${AR(S.xp)} نقطة خبرة</h2><p class="muted sm">${AR(lv.need-lv.cur)} نقطة للمستوى التالي</p></div><div><b style="font-size:24px;color:var(--gold)">${AR(S.pts)}</b><p class="muted sm">نقاط قابلة للاستبدال</p></div><div><b style="font-size:24px;color:var(--gold)">${AR(st)}</b><p class="muted sm">أيام متتالية</p></div><div><b style="font-size:24px;color:var(--gold)">${AR(Math.min(todayN(),dn))}/${AR(dn)}</b><p class="muted sm">هدف اليوم</p></div>${XPC.cme==="separate"&&S.cmexp?`<div><b style="font-size:24px;color:var(--gold)">${AR(S.cmexp)}</b><p class="muted sm">نقاط الدورات المعتمدة</p></div>`:""}</div></div>
  <div class="tabs" style="margin-top:16px">${[["over","الإنجازات"],["lb","المتصدرون"],["rw","المكافآت"]].map(([k,t])=>`<button class="tab ${xpTab===k?"on":""}" data-xt="${k}">${t}</button>`).join("")}</div>
  ${xpTab==="over"?`<div class="grid g4">${badges.map(b=>`<div class="badge ${b.ok?"":"no"}"><span class="ic">${ico(b.ic||"award")}</span><div><b class="sm">${esc(b.t)}</b><p class="xs muted">${esc(b.d)}${b.ok?"":` · ${AR(Math.min(b.v,+b.n||1))}/${AR(+b.n||1)}`}</p></div></div>`).join("")}</div><div class="card pad" style="margin-top:16px"><h3>طرق كسب النقاط</h3><div class="grid g4" style="margin-top:10px">${Object.entries(XPC.pts).filter(([k,p])=>+p>0&&XP_LBL[k]).map(([k,p])=>`<div class="row sm"><span style="flex:1">${XP_LBL[k]}</span><span class="tag t-gold">+${AR(p)}</span></div>`).join("")}</div>${XPC.cme==="separate"?`<p class="xs muted" style="margin-top:10px">نقاط الدورات المعتمدة (CME) تُحسب منفصلة ولها لوحة متصدرين خاصة.</p>`:XPC.cme==="exclude"?`<p class="xs muted" style="margin-top:10px">الدورات المعتمدة (CME) لا تدخل في نظام النقاط.</p>`:""}</div>`
  :xpTab==="lb"?`<div class="row" style="gap:8px;margin-bottom:10px;flex-wrap:wrap">${[["all","الترتيب العام"],["week","متصدرو الأسبوع"],["course","متصدرو الدورة"],...(XPC.cme==="separate"?[["cme","الدورات المعتمدة"]]:[])].map(([k,t])=>`<button class="btn sm ${lbScope===k?"gold":"ghost"}" data-lbs="${k}">${t}</button>`).join("")}${lbScope==="course"?`<select id="lbc" style="max-width:260px">${myC.map(k=>`<option value="${k}"${k===lbCourse?" selected":""}>${esc(CI[k].t)}</option>`).join("")}</select>`:""}</div>${!LB||!LB.r?loading():LB.r.length?`<div class="card pad scroll"><table><thead><tr><th>#</th><th>المتدرّب</th><th class="n">النقاط</th></tr></thead><tbody>${LB.r.map((x,i)=>`<tr style="${x.me?"background:var(--goldbg)":""}"><td><span class="tag ${i<3?"t-gold":""}">${AR(i+1)}</span></td><td>${esc(x.full_name)}${x.me?" (أنت)":""}</td><td class="n num">${AR(x.xp)}</td></tr>`).join("")}</tbody></table></div>`:empty("trophy","لا توجد نقاط في هذه اللوحة بعد","كن أول المتصدرين!")}`
  :`<div class="grid g2">${REWARDS.map(r=>{ const got=S.red.includes(r.id); return `<div class="card pad row"><span class="ic" style="width:46px;height:46px;border-radius:12px;display:grid;place-items:center;background:var(--goldbg);color:var(--gold2)">${ico("gift")}</span><div style="flex:1"><b>${esc(r.title)}</b><p class="xs muted">${AR(r.cost)} نقطة${got&&S.redCodes[r.id]?" · الكود: "+esc(S.redCodes[r.id]):""}</p></div>${got?`<span class="tag t-ok">تم الاستبدال</span>`:`<button class="btn sm gold" data-redeem="${r.id}" ${S.pts<r.cost?"disabled":""}>استبدال</button>`}</div>`; }).join("")||empty("gift","لا توجد مكافآت حالياً","")}</div>`}`;
}
let chatWith=null;
function vMessages(){
  const ins=[...new Set([...Object.keys(S.en).map(k=>CI[k].ins).filter(Boolean),...Object.keys(S.msgs)])].filter(i=>INS[i]);
  if(!ins.length) return `<div class="ph"><div><h1>الرسائل</h1><p>تواصل مع مدربي دوراتك</p></div></div>`+empty("chat","لا محادثات بعد","تظهر هنا محادثات مدربي الدورات المشترك فيها",`<a class="btn" style="margin-top:12px" href="#catalog">تصفّح الدورات</a>`);
  if(!chatWith||!ins.includes(chatWith)) chatWith=ins[0];
  const conv=S.msgs[chatWith]||[];
  return `<div class="ph"><div><h1>الرسائل</h1><p>تواصل مع مدربي دوراتك</p></div><button class="btn ghost sm" data-act="reloadmsg">${ico("chat")}تحديث</button></div>
  <div class="card" style="display:grid;grid-template-columns:minmax(0,280px) minmax(0,1fr);overflow:hidden" id="msgg"><div style="border-inline-end:1px solid var(--line)">${ins.map(i=>{ const m=(S.msgs[i]||[]).slice(-1)[0]; return `<button class="li" data-chatw="${i}" style="width:100%;border:0;background:${i===chatWith?"var(--soft)":"none"};padding:12px 14px;cursor:pointer;text-align:start"><span class="av" style="width:42px;height:42px;font-size:14px;border:0">${esc(initials(INS[i].n))}</span><div style="flex:1;min-width:0"><b class="sm">${esc(INS[i].n)}</b><span class="xs muted" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${m?esc(m.t):"ابدأ المحادثة"}</span></div></button>`; }).join("")}</div>
   <div style="display:flex;flex-direction:column;min-height:440px"><div class="row pad" style="border-bottom:1px solid var(--line)"><b>${esc(INS[chatWith].n)}</b><span class="xs muted">${esc(INS[chatWith].t)}</span></div><div class="chat pad" id="chatbox" style="flex:1;max-height:none">${conv.map(m=>`<div class="msg ${m.me?"me":"them"}">${esc(m.t)}<time>${fmtT(m.at)}</time></div>`).join("")||`<p class="muted sm" style="text-align:center">لا رسائل بعد. اكتب سؤالك للمدرب.</p>`}</div>
   <form id="msgf" class="row pad" style="border-top:1px solid var(--line)"><input type="text" id="msgt" placeholder="اكتب رسالة…" style="flex:1" aria-label="رسالتك"><button class="btn">${ico("send")}إرسال</button></form></div></div>`;
}
let grp="all", POSTS=null;
async function loadPosts(){ const ids=Object.keys(S.en); if(!ids.length){ POSTS=[]; return; } const [ps,cm,lk]=await Promise.all([q(sb.from("tr_posts").select("*").in("course_id",ids).order("created_at",{ascending:false}).limit(80)),q(sb.from("tr_comments").select("*").order("created_at")),q(sb.from("tr_likes").select("*"))]); POSTS=ps.map(p=>({id:p.id,g:p.course_id,a:p.author_name,t:p.body,at:T(p.created_at),lk:lk.filter(l=>l.post_id===p.id).length,me:lk.some(l=>l.post_id===p.id&&l.author===ME.id),cm:cm.filter(c=>c.post_id===p.id).map(c=>[c.author_name,c.body])})); }
function vGroups(){
  const gs=Object.keys(S.en); if(!gs.length) return `<div class="ph"><div><h1>مجتمع الدورات</h1></div></div>`+empty("users","لا مجموعات بعد","تنضم تلقائياً لمجموعة كل دورة تسجّل فيها");
  if(!POSTS){ loadPosts().then(render).catch(e=>{ POSTS=[]; toast(errMsg(e),"bad"); render(); }); return `<div class="ph"><div><h1>مجتمع الدورات</h1></div></div>`+loading(); }
  const f=POSTS.filter(p=>grp==="all"?gs.includes(p.g):p.g===grp);
  return `<div class="ph"><div><h1>مجتمع الدورات</h1><p>ناقش زملاءك ومدربيك في كل دورة</p></div></div>
  <div class="chips" style="margin-bottom:14px"><button class="chip ${grp==="all"?"on":""}" data-grp="all">كل المجموعات</button>${gs.map(k=>`<button class="chip ${grp===k?"on":""}" data-grp="${k}">${esc(CI[k].t)}</button>`).join("")}</div>
  <form id="postf" class="card pad"><label class="f" for="postt" style="margin-top:0">شارك سؤالاً أو فكرة</label><textarea id="postt" style="min-height:80px" placeholder="اكتب منشورك… (لا تذكر بيانات مرضى)"></textarea><div class="row" style="margin-top:10px"><select id="postg" style="max-width:300px" aria-label="المجموعة">${gs.map(k=>`<option value="${k}" ${grp===k?"selected":""}>${esc(CI[k].t)}</option>`).join("")}</select><span class="sp"></span><button class="btn">${ico("send")}نشر</button></div></form>
  <div class="grid" style="margin-top:14px">${f.map(p=>`<article class="card pad"><div class="row"><span class="av" style="width:40px;height:40px;font-size:13px;border:0">${esc(initials(p.a))}</span><div style="flex:1"><b class="sm">${esc(p.a)}</b><span class="xs muted" style="display:block">${esc(CI[p.g]?CI[p.g].t:"")} · ${ago(p.at)}</span></div></div><p style="margin-top:10px;white-space:pre-wrap">${esc(p.t)}</p><div class="row" style="margin-top:10px"><button class="btn ghost sm" data-like="${p.id}" style="${p.me?"color:var(--blue);border-color:var(--blue)":""}">${ico("like")}${AR(p.lk)}</button><span class="xs muted">${AR(p.cm.length)} تعليقات</span></div>${p.cm.map(([a,t])=>`<div class="box" style="margin-top:8px;padding:10px"><b class="xs">${esc(a)}</b><p class="sm">${esc(t)}</p></div>`).join("")}<form class="row cmf" data-post="${p.id}" style="margin-top:8px"><input type="text" placeholder="اكتب تعليقاً…" style="flex:1;min-height:40px" aria-label="تعليق"><button class="btn ghost sm">تعليق</button></form></article>`).join("")||empty("users","لا منشورات بعد","كن أول من ينشر")}</div>`;
}
function vNotifs(){
  return `<div class="ph"><div><h1>الإشعارات</h1><p>${AR(unread())} غير مقروءة</p></div>${unread()?`<button class="btn ghost" data-act="readall">${ico("check")}تعيين الكل كمقروء</button>`:""}</div>
  <div class="card pad list">${S.notifs.map(n=>`<div class="li" style="${n.r?"":"background:linear-gradient(90deg,transparent,var(--goldbg))"}"><span class="ic">${ico("bell")}</span><a href="${esc(n.l||"#notifs")}" data-readn="${n.id}" style="flex:1"><b>${esc(n.t)}${n.r?"":` <span class="tag t-gold">جديد</span>`}</b><span class="sm" style="display:block">${esc(n.m)}</span><span class="xs muted">${ago(n.at)}</span></a>${n.r?"":`<button class="btn ghost sm" data-markn="${n.id}">مقروء</button>`}</div>`).join("")||empty("bell","لا إشعارات","")}</div>
  <div class="card pad" style="margin-top:16px"><h3>تفضيلات التنبيه</h3>${[["email","رسائل البريد الإلكتروني"],["wa","رسائل واتساب لي ولولي الأمر"],["remind","تذكير قبل الجلسات والمواعيد"]].map(([k,t])=>`<label class="row" style="margin-top:10px;cursor:pointer"><input type="checkbox" data-pref="${k}" ${S.prefs[k]?"checked":""} style="width:20px;height:20px"><span>${t}</span></label>`).join("")}</div>`;
}
function vOrders(){
  const paid=S.orders.filter(o=>o.status==="مكتمل"); const tot=paid.reduce((a,o)=>a+o.total,0);
  return `<div class="ph"><div><h1>طلباتي وفواتيري</h1><p>كل مشترياتك وحالة كل طلب</p></div></div>
  <div class="grid g3" style="margin-bottom:16px">${[["bag","إجمالي المدفوع",money(tot)],["file","عدد الطلبات",AR(S.orders.length)],["cal","آخر عملية",S.orders[0]?fmtD(S.orders[0].at):"—"]].map(([i,t,v])=>`<div class="card pad stat"><div class="ic">${ico(i)}</div><b class="num" style="font-size:20px">${v}</b><span>${t}</span></div>`).join("")}</div>
  <div class="card pad scroll">${S.orders.length?`<table><thead><tr><th>الطلب</th><th>العناصر</th><th>طريقة الدفع</th><th>التاريخ</th><th class="n">المبلغ</th><th>الحالة</th><th></th></tr></thead><tbody>${S.orders.map(o=>`<tr><td class="num"><b>${esc(o.id)}</b></td><td class="sm">${o.items.map(i=>esc(CI[i]?CI[i].t:"دورة")).join("، ")}</td><td class="sm">${esc(o.method)}</td><td class="sm num">${fmtD(o.at)}</td><td class="n num">${money(o.total)}</td><td><span class="tag ${o.status==="مكتمل"?"t-ok":o.status==="مرفوض"?"t-bad":"t-warn"}">${o.status}</span>${o.note?`<p class="xs muted">${esc(o.note)}</p>`:""}</td><td><button class="btn ghost sm" data-inv="${esc(o.id)}">فاتورة</button></td></tr>`).join("")}</tbody></table>`:empty("bag","لا طلبات بعد","")}</div>`;
}
function vWish(){ const w=S.wish.map(i=>CI[i]).filter(Boolean); return `<div class="ph"><div><h1>المفضلة</h1><p>دورات تريد الالتحاق بها لاحقاً</p></div></div>${w.length?`<div class="grid g3">${w.map(ccard).join("")}</div>`:empty("heart","قائمة المفضلة فارغة","اضغط القلب على أي دورة لحفظها",`<a class="btn" style="margin-top:12px" href="#catalog">تصفّح الدورات</a>`)}`; }
function vProfile(){
  const u=S.user;
  return `<div class="ph"><div><h1>الملف الشخصي</h1><p>بياناتك كما تظهر للمركز والمدربين</p></div></div>
  <div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,2fr);align-items:start" id="profg">
   <div class="card pad" style="text-align:center"><span class="av" style="width:96px;height:96px;font-size:30px;margin:0 auto;border:0">${esc(initials(u.name))}</span><h2 style="margin-top:10px">${esc(u.name)}</h2><p class="muted sm">${esc(u.job||"متدرّب")}${u.city?" · "+esc(u.city):""}</p><p class="sm" style="margin-top:4px;direction:ltr">${esc(u.email)}</p><div class="grid g2" style="margin-top:14px;gap:8px"><div class="card pad stat" style="box-shadow:none"><b>${AR(S.xp)}</b><span>نقطة</span></div><div class="card pad stat" style="box-shadow:none"><b>${AR(S.certs.length)}</b><span>شهادات</span></div></div></div>
   <div class="grid"><form id="proff" class="card pad"><h3>البيانات الشخصية</h3><div class="grid g2" style="gap:0 14px"><div><label class="f" for="pn">الاسم الكامل (كما يظهر في الشهادة)</label><input type="text" id="pn" value="${esc(u.name)}"></div><div><label class="f" for="pe">البريد الإلكتروني</label><input type="email" id="pe" value="${esc(u.email)}" readonly title="يغيّره المركز"></div><div><label class="f" for="pp">رقم الهاتف</label><input type="tel" id="pp" value="${esc(u.phone)}" placeholder="مثال: 777000000"></div><div><label class="f" for="ppa">رقم هاتف ولي الأمر</label><input type="tel" id="ppa" value="${esc(u.parent)}" placeholder="اختياري"></div><div><label class="f" for="pc">المدينة</label><input type="text" id="pc" value="${esc(u.city)}"></div><div><label class="f" for="pj">المهنة</label><input type="text" id="pj" value="${esc(u.job)}"></div></div><label class="f" for="pb">نبذة عنك</label><textarea id="pb" style="min-height:80px">${esc(u.bio)}</textarea><div class="row" style="margin-top:12px"><span class="xs muted">لتغيير البريد تواصل مع إدارة المركز.</span><span class="sp"></span><button class="btn">حفظ التغييرات</button></div></form>
   ${cmeProfileCard()}<form id="pwf" class="card pad"><h3>تغيير كلمة المرور</h3><div class="grid g2" style="gap:0 14px"><div><label class="f" for="pw1">الجديدة</label><input type="password" id="pw1" autocomplete="new-password"></div><div><label class="f" for="pw2">تأكيدها</label><input type="password" id="pw2" autocomplete="new-password"></div></div><div class="row" style="margin-top:12px"><span class="sp"></span><button class="btn ghost">تحديث كلمة المرور</button></div></form></div>
  </div>`;
}
/* ============ ساعات التعليم الطبي المستمر (CME): البوابات الأربع والمحفظة ============ */
const CMEST={}, CMED={}; let CMECR=null, CMEG=true;
/* نصوص المسار المعتمد: يعدّلها المدير من «الساعات المعتمدة CME ← نصوص المسار المعتمد» حسب لوائح الجهة المانحة */
const CMET0={st1:"ملف الممارس الصحي",st1d:"الاسم الرباعي بالعربية والإنجليزية، ورقم الترخيص، والفئة، والتخصص",st2:"إقرار بيان الاستقلالية",st2d:"الاطلاع على بيان الاستقلالية وإقرارات المحاضرين قبل البدء",st3:"إتمام المحتوى",st4:"الاختبار البعدي",st5:"استبيان تقييم الجودة",st5d:"تقييم المادة العلمية والمحاضر ومدى تحقق الأهداف",
 stmt_title:"بيان الاستقلالية العلمية للمتدربين",stmt_sub:"ACCME / YMC Compliance Statement",stmt_intro:"تلتزم منصتنا بأعلى معايير النزاهة والاستقلالية في التعليم الطبي المستمر. تمت مراجعة هذا النشاط العلمي واعتماده لضمان خلوه من أي تأثير تجاري.",
 fund_label:"حالة التمويل:",fund_self:"هذا النشاط التعليمي ممول ذاتياً من المنصة، ولا تملك أي جهة تجارية حق التدخل في اختيار المحاضرين أو صياغة المحتوى العلمي.",fund_grant:"هذا النشاط التعليمي مدعوم بمنحة تعليمية غير مشروطة من {grant}، ولا تملك أي جهة تجارية حق التدخل في اختيار المحاضرين أو صياغة المحتوى العلمي.",
 coi_label:"حالة المحاضرين:",coi_head:"تم التحقق من إقرارات تضارب المصالح لجميع المحاضرين:",coi_none:"لا توجد أي علاقة مالية أو استشارية أو رعاية مع جهة تجارية ذات صلة خلال الـ24 شهراً الماضية.",coi_has:"يوجد إفصاح — {details}، ويتعهد بألا يؤثر ذلك على الموضوعية العلمية للمحتوى.",coi_missing:"لم يُسجَّل إقرار المحاضر بعد.",
 priv_label:"حماية الخصوصية:",privacy:"لن تتم مشاركة بياناتك الشخصية أو سجل حضورك مع أي شركة تجارية أو طرف ثالث، ولا تُعرض أي إعلانات تجارية في صفحات الدورات المعتمدة أو شهاداتها.",
 ack_btn:"أقر بالاطلاع على بيان الاستقلالية وأرغب في بدء الدورة",acked:"أقررت بالاطلاع على هذا البيان.",
 prof_need:"أكمل بيانات «الممارس الصحي» في ملفك الشخصي، فهي تُطبع في شهادتك وكشف ساعاتك.",content_note:"تابع الدروس حتى نهايتها. المحاضرات تُحسب بعد مشاهدة الفيديو كاملاً دون تقديم وإكمال متطلباتها.",exam_note:"الاختبار البعدي: اختيار من متعدد، والنجاح بنسبة {pass}٪ على الأقل.",
 sv_title:"استبيان تقييم جودة الدورة",sv_note:"إلزامي لإصدار الساعات. إجاباتك تصل لإدارة الجودة في المركز.",q1:"جودة المادة العلمية وحداثتها",q2:"كفاءة المحاضر ووضوح العرض",q3:"مدى تحقق الأهداف التعليمية المعلنة",q4:"ارتباط المحتوى بممارستك المهنية",scale:"١ ضعيف · ٥ ممتاز",q5:"هل كان المحتوى خالياً من أي تحيز تجاري أو ترويج لمنتج؟",q6:"ما الذي ستغيّره في ممارستك بعد هذه الدورة؟",q7:"ملاحظات واقتراحات (اختياري)",
 done_title:"أتممت البوابات الأربع",pending:"شهادة CME بانتظار اعتماد إدارة المركز، وتُضاف الساعات إلى محفظتك فور اعتمادها.",
 prof_title:"بيانات الممارس الصحي (للساعات المعتمدة CME)",prof_note:"إلزامية لمن يرغب في الحصول على ساعات معتمدة، وتُطبع في شهادة CME وكشف الساعات كما تكتبها.",
 wallet_title:"محفظة الساعات المعتمدة",wallet_desc:"ساعات التعليم الطبي المستمر (CME) المعتمدة لك، مع كشف سنوي لتقديمه عند تجديد الترخيص",stmt_doc:"كشف حساب ساعات التعليم الطبي المستمر (CME)"};
let CMET={...CMET0}; const CT=(k,v)=>{ let t=String(CMET[k]??CMET0[k]??""); if(v) for(const x in v) t=t.split("{"+x+"}").join(v[x]); return t; };
async function cmeTexts(){ try{ const r=await q(sb.from("app_settings").select("value").eq("key","cme_texts").maybeSingle()); CMET={...CMET0,...Object.fromEntries(Object.entries((r&&r.value)||{}).filter(([,v])=>String(v||"").trim()))}; }catch(e){} }
const CME_CATS=[["doctor","طبيب"],["pharmacist","صيدلي"],["nurse","تمريض"],["tech","فني صحي"]];
const cmeCat=k=>(CME_CATS.find(x=>x[0]===k)||["",k||""])[1];
const hrs=n=>{ const v=Math.round((+n||0)*100)/100; return AR(v)+" "+(v===1?"ساعة":"ساعة"); };
async function cmeLoad(cid,force){ if(!force&&CMEST[cid]!==undefined) return CMEST[cid]; try{ CMEST[cid]=await q(sb.rpc("tr_cme_status",{c:cid})); }catch(e){ CMEST[cid]=null; } return CMEST[cid]; }
async function cmeDisc(cid){ if(CMED[cid]!==undefined) return CMED[cid]; try{ CMED[cid]=await q(sb.rpc("tr_cme_disclosure",{c:cid})); }catch(e){ CMED[cid]=null; } return CMED[cid]; }
const cmeProfOk=()=>{ const u=S.user; return !!(u.n4a&&u.n4e&&u.lic&&u.pcat&&u.spec); };
function cmeHero(c){ const x=c.cme; return `<div class="cme-hero"><span class="cme-b">CME</span><b>دورة معتمدة: ${hrs(x.h)} تعليم طبي مستمر</b>${x.body?`<span>${esc(x.body)}${x.ref?" · رقم الاعتماد "+esc(x.ref):""}</span>`:""}${enrolled(c.id)?`<a class="btn sm gold" href="#cme-${c.id}">${ico("award")}مسار الساعات المعتمدة</a>`:""}</div>`; }
function cmeSteps(c,s){ const st=[
   ["user",CT("st1"),CT("st1d"),s.profile],
   ["shield",CT("st2"),CT("st2d"),s.ack],
   ["play",CT("st3"),`${AR(s.content.done)} من ${AR(s.content.total)} دروس`,s.content.ok],
   ["exam",CT("st4"),s.exam.has?`أعلى نتيجة ${AR(s.exam.best)}٪ · المطلوب ${AR(s.exam.pass)}٪`:"لم يُضف الاختبار بعد",s.exam.ok],
   ["chart",CT("st5"),CT("st5d"),s.survey]];
  const RL=s.rules||{}; const skip=[RL.req_profile===false,RL.req_ack===false,false,false,RL.req_survey===false]; const st2=st.filter((_,k)=>!skip[k]); st.length=0; st.push(...st2);
  const cur=st.findIndex(x=>!x[3]);
  return `<div class="cme-steps">${st.map(([i,t,d,ok],k)=>`<div class="cme-st ${ok?"ok":k===cur?"cur":"lock"}"><span class="n">${ok?ico("check"):AR(k+1)}</span><div><b>${t}</b><small>${d}</small></div></div>`).join("")}</div>`; }
function vCme(cid){
  const c=CI[cid]; if(!c||!c.cme) return empty("info","هذه الدورة غير معتمدة بساعات CME","");
  if(!enrolled(cid)) return empty("lock","سجّل في الدورة أولاً","",`<a class="btn" style="margin-top:12px" href="#course-${cid}">صفحة الدورة</a>`);
  if(CMEST[cid]===undefined||CMED[cid]===undefined){ Promise.all([cmeLoad(cid),cmeDisc(cid)]).then(render); return loading(); }
  const s=CMEST[cid], d=CMED[cid]||{}; if(!s) return empty("info","تعذّر تحميل حالة الساعات المعتمدة","");
  const ex=EXAMS.filter(e=>e.cid===cid); const pe=ex[0];
  const fund=d.funding==="grant"?esc(CT("fund_grant",{grant:d.grant||"جهة مانحة"})):esc(CT("fund_self"));
  const coi=(d.coi||[]).length?(d.coi||[]).map(x=>`<li><b>${esc(x.name)}:</b> ${esc(x.has?CT("coi_has",{details:x.details||""}):CT("coi_none"))}</li>`).join(""):`<li class="muted">${esc(CT("coi_missing"))}</li>`;
  let act="";
  if(!s.profile) act=`<div class="box cme-act"><p>${esc(CT("prof_need"))}</p><a class="btn gold" href="#profile">${ico("user")}إكمال ملف الممارس</a></div>`;
  else if(!s.ack) act=`<div class="box cme-act"><button class="btn gold" data-cmeack="${cid}">${ico("check")}${esc(CT("ack_btn"))}</button></div>`;
  else if(!s.content.ok) act=`<div class="box cme-act"><p>${esc(CT("content_note"))}</p><a class="btn gold" href="#learn-${cid}-${S.en[cid].last}">${ico("play")}متابعة الدروس</a></div>`;
  else if(!s.exam.ok) act=`<div class="box cme-act">${pe?`<p>${esc(CT("exam_note",{pass:AR(s.exam.pass)}))}</p><a class="btn gold" href="#exam-${pe.id}">${ico("exam")}الدخول إلى الاختبار البعدي</a>`:`<p>لم يُنشر الاختبار البعدي لهذه الدورة بعد. سيصلك إشعار عند إتاحته.</p>`}</div>`;
  else if(!s.survey) act=`<form id="cmesf" class="box cme-act" data-c="${cid}"><h3>${esc(CT("sv_title"))}</h3><p class="xs muted">${esc(CT("sv_note"))}</p>
    ${["q1","q2","q3","q4"].map(k=>`<fieldset class="cme-lk"><legend>${esc(CT(k))}</legend>${[1,2,3,4,5].map(n=>`<label><input type="radio" name="${k}" value="${n}" required><span>${AR(n)}</span></label>`).join("")}<small>${esc(CT("scale"))}</small></fieldset>`).join("")}
    <fieldset class="cme-lk"><legend>${esc(CT("q5"))}</legend><label><input type="radio" name="q5" value="yes" required><span>نعم</span></label><label><input type="radio" name="q5" value="no"><span>لا</span></label></fieldset>
    <label class="f" for="q6">${esc(CT("q6"))}</label><textarea id="q6" style="min-height:70px"></textarea>
    <label class="f" for="q7">${esc(CT("q7"))}</label><textarea id="q7" style="min-height:60px"></textarea>
    <div class="row" style="margin-top:12px"><span class="sp"></span><button class="btn gold">إرسال التقييم</button></div></form>`;
  else { const ce=s.cert; act=`<div class="box cme-act" style="border-color:var(--ok);background:var(--okb)"><b style="color:var(--ok)">${ico("check")} ${esc(CT("done_title"))}</b><p class="sm" style="margin-top:6px">${!ce?"جارٍ إنشاء طلب الشهادة…":ce.status==="approved"?`اعتُمدت شهادتك وأُضيفت ${hrs(s.hours)} إلى محفظتك.`:ce.status==="rejected"?"لم تُعتمد الشهادة. راجع المدرب أو إدارة المركز.":esc(CT("pending"))}</p><div class="row" style="margin-top:10px"><a class="btn sm" href="#certs">${ico("award")}شهاداتي</a><a class="btn ghost sm" href="#wallet">محفظة الساعات</a></div></div>`; }
  return `<a class="sm" style="color:var(--blue)" href="#course-${cid}">→ صفحة الدورة</a>
  <div class="ph" style="margin-top:8px"><div><h1>مسار الساعات المعتمدة</h1><p>${esc(c.t)} · ${hrs(s.hours)} CME${s.body?" · "+esc(s.body):""}${s.ref?" · رقم الاعتماد "+esc(s.ref):""}</p></div></div>
  ${s.expired?`<div class="box" style="border-color:var(--bad);margin-bottom:12px"><p class="sm">انتهت صلاحية اعتماد هذه الدورة في ${fmtD(s.until)}. تواصل مع إدارة المركز قبل المتابعة.</p></div>`:""}
  ${s.deadline&&!s.survey?`<div class="box" style="margin-bottom:10px;border-style:solid;border-color:var(--gold)"><p class="sm">${new Date(s.deadline)<new Date()?"انتهت مهلة التقييم بعد الجلسة المباشرة في ":"مهلة الاختبار البعدي واستبيان التقييم تنتهي في "}${fmtDT(s.deadline)}.</p></div>`:""}${cmeSteps(c,s)}${act}
  <details class="card pad cme-disc"${s.ack?"":" open"}><summary><b>${esc(CT("stmt_title"))}</b> <small class="muted">${esc(CT("stmt_sub"))}</small></summary>
   <p>${esc(CT("stmt_intro"))}</p>
   <ul><li><b>${esc(CT("fund_label"))}</b> ${fund}</li><li><b>${esc(CT("coi_label"))}</b> ${esc(CT("coi_head"))}<ul>${coi}</ul></li><li><b>${esc(CT("priv_label"))}</b> ${esc(CT("privacy"))}</li></ul>
   ${s.ack?`<p class="xs muted">${ico("check")} ${esc(CT("acked"))}</p>`:""}</details>`;
}
async function cmeCredits(){ if(CMECR) return CMECR; CMECR=await q(sb.from("tr_cme_credits").select("*").eq("trainee",ME.id).order("earned_at",{ascending:false})).catch(()=>[]); return CMECR; }
let walletYear="all";
function vWallet(){
  if(!CMECR){ cmeCredits().then(render); return loading(); }
  const yrs=[...new Set(CMECR.map(x=>new Date(x.earned_at).getFullYear()))].sort((a,b)=>b-a);
  const rows=CMECR.filter(x=>walletYear==="all"||new Date(x.earned_at).getFullYear()==walletYear), tot=rows.reduce((a,x)=>a+(+x.hours||0),0), all=CMECR.reduce((a,x)=>a+(+x.hours||0),0);
  const cur=CI&&C.filter(c=>c.cme&&enrolled(c.id)&&!CMECR.some(x=>x.course_id===c.id));
  return `<div class="ph"><div><h1>${esc(CT("wallet_title"))}</h1><p>${esc(CT("wallet_desc"))}</p></div>${CMECR.length?`<button class="btn gold" data-act="cmestmt">${ico("dl")}كشف حساب الساعات</button>`:""}</div>
  ${!cmeProfOk()?`<div class="box" style="border-color:var(--gold);background:var(--goldbg);margin-bottom:12px"><p class="sm">أكمل بيانات «الممارس الصحي» (الاسم الرباعي ورقم الترخيص والفئة والتخصص) في <a href="#profile">ملفك الشخصي</a>، فهي شرط لاحتساب الساعات وتُطبع في الكشف.</p></div>`:""}
  <div class="grid g3"><div class="card pad stat"><b>${hrs(all)}</b><span>إجمالي الساعات المعتمدة</span></div><div class="card pad stat"><b>${hrs(CMECR.filter(x=>new Date(x.earned_at).getFullYear()===new Date().getFullYear()).reduce((a,x)=>a+(+x.hours||0),0))}</b><span>ساعات ${AR(new Date().getFullYear()).replace(/٬/g,"")}</span></div><div class="card pad stat"><b>${AR(CMECR.length)}</b><span>نشاطاً معتمداً</span></div></div>
  ${yrs.length>1?`<div class="chips" style="margin-top:14px"><button class="chip ${walletYear==="all"?"on":""}" data-wy="all">كل السنوات</button>${yrs.map(y=>`<button class="chip ${walletYear==y?"on":""}" data-wy="${y}">${y}</button>`).join("")}</div>`:""}
  ${rows.length?`<div class="card pad list" style="margin-top:14px">${rows.map(x=>`<div class="li"><span class="ic">${ico("award")}</span><div style="flex:1"><b>${esc(x.course_title||"")}</b><span class="xs muted">${fmtD(x.earned_at)}${x.body?" · "+esc(x.body):""}${x.ref?" · "+esc(x.ref):""} · <span style="direction:ltr;display:inline-block">${esc(x.cert_no)}</span></span></div><b class="num">${hrs(x.hours)}</b></div>`).join("")}<div class="li"><b style="flex:1">المجموع</b><b class="num">${hrs(tot)}</b></div></div>`:empty("award","لا توجد ساعات معتمدة بعد","تُضاف الساعات هنا بعد إتمام البوابات الأربع في دورة معتمدة واعتماد شهادتها")}
  ${cur.length?`<h2 style="margin:22px 0 10px">دورات معتمدة قيد الإنجاز</h2><div class="grid g2">${cur.map(c=>`<a class="card pad" href="#cme-${c.id}"><b>${esc(c.t)}</b><p class="xs muted" style="margin-top:4px">${hrs(c.cme.h)} CME · ${AR(prog(c.id))}% من المحتوى</p></a>`).join("")}</div>`:""}`;
}
function cmeStatement(){ const u=S.user, rows=CMECR.filter(x=>walletYear==="all"||new Date(x.earned_at).getFullYear()==walletYear), tot=rows.reduce((a,x)=>a+(+x.hours||0),0);
  const w=window.open("","_blank"); if(!w){ toast("اسمح بالنوافذ المنبثقة لطباعة الكشف","bad"); return; }
  w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>كشف ساعات CME — ${esc(u.n4a||u.name)}</title><style>body{font-family:Cairo,Tahoma,sans-serif;color:#0b2a5b;margin:28px}h1{font-size:20px;margin:6px 0}table{width:100%;border-collapse:collapse;margin-top:14px;font-size:13px}td,th{border:1px solid #c9d3ea;padding:7px;text-align:right}th{background:#eef3fb}.hd{display:flex;gap:14px;align-items:center;border-bottom:3px solid #c9a13b;padding-bottom:10px}.hd img{width:64px}.k{color:#5b6782;font-size:12px}.f{margin-top:18px;font-size:12px;color:#5b6782}@media print{button{display:none}}</style></head><body>
   <div class="hd"><img src="${location.origin}${location.pathname.replace(/[^/]*$/,"")}img/logo.png" alt=""><div><b>المركز الدولي للدراسات والأبحاث الطبية والصيدلانية</b><div class="k" dir="ltr">International Center for Medical and Pharmaceutical Studies and Research</div><h1>${esc(CT("stmt_doc"))}</h1></div></div>
   <p>الاسم: <b>${esc(u.n4a||u.name)}</b> · <span dir="ltr">${esc(u.n4e||"")}</span><br>رقم الترخيص المهني: <b>${esc(u.lic||"—")}</b> · الفئة: ${esc(cmeCat(u.pcat))} · التخصص: ${esc(u.spec||"—")}<br>الفترة: ${walletYear==="all"?"كل السنوات":walletYear} · تاريخ الإصدار: ${new Date().toLocaleDateString("ar-EG")}</p>
   <table><tr><th>#</th><th>النشاط التعليمي</th><th>الجهة المعتمِدة</th><th>رقم الاعتماد</th><th>رقم الشهادة</th><th>التاريخ</th><th>الساعات</th></tr>${rows.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.course_title||"")}</td><td>${esc(x.body||"")}</td><td>${esc(x.ref||"")}</td><td dir="ltr">${esc(x.cert_no)}</td><td>${new Date(x.earned_at).toLocaleDateString("ar-EG")}</td><td>${(+x.hours).toFixed(2)}</td></tr>`).join("")}<tr><th colspan="6">المجموع</th><th>${tot.toFixed(2)}</th></tr></table>
   <p class="f">يمكن التحقق من كل شهادة برقمها على: ${location.origin}${location.pathname}#verify</p><button onclick="print()">طباعة / حفظ PDF</button><script>setTimeout(()=>print(),400)<\/script></body></html>`); w.document.close(); }
function cmeProfileCard(){ const u=S.user; return `<form id="cmepf" class="card pad"><h3>${esc(CT("prof_title"))}</h3><p class="xs muted">${esc(CT("prof_note"))}</p><div class="grid g2" style="gap:0 14px">
   <div><label class="f" for="cn4a">الاسم الرباعي بالعربية</label><input type="text" id="cn4a" value="${esc(u.n4a)}" placeholder="الاسم الأول والأب والجد واللقب"></div>
   <div><label class="f" for="cn4e">Full name in English</label><input type="text" id="cn4e" dir="ltr" value="${esc(u.n4e)}" placeholder="First Father Grandfather Family"></div>
   <div><label class="f" for="clic">رقم الترخيص المهني (رقم القيد بالمجلس الطبي)</label><input type="text" id="clic" dir="ltr" value="${esc(u.lic)}"></div>
   <div><label class="f" for="ccat">الفئة المهنية</label><select id="ccat"><option value="">— اختر —</option>${CME_CATS.map(([k,t])=>`<option value="${k}" ${u.pcat===k?"selected":""}>${t}</option>`).join("")}</select></div>
   <div style="grid-column:1/-1"><label class="f" for="cspec">التخصص الدقيق</label><input type="text" id="cspec" value="${esc(u.spec)}" placeholder="مثال: صيدلة سريرية — أمراض القلب"></div></div>
   <div class="row" style="margin-top:12px">${cmeProfOk()?`<span class="tag t-ok">${ico("check")} مكتمل</span>`:`<span class="tag t-warn">غير مكتمل</span>`}<span class="sp"></span><button class="btn gold">حفظ بيانات الممارس</button></div></form>`; }
document.addEventListener("click",async e=>{ const t=e.target.closest("[data-cmeack],[data-wy],[data-act='cmestmt']"); if(!t) return; const d=t.dataset;
  if(d.cmeack){ await busy(t,async()=>{ CMEST[d.cmeack]=await q(sb.rpc("tr_cme_ack_course",{c:d.cmeack})); toast("سُجّل إقرارك. ابدأ الدورة الآن","ok"); render(); }); return; }
  if(d.wy){ walletYear=d.wy; render(); return; }
  if(d.act==="cmestmt"){ cmeStatement(); return; }
});
document.addEventListener("submit",async e=>{ const f=e.target; if(f.id!=="cmepf"&&f.id!=="cmesf") return; e.preventDefault(); e.stopImmediatePropagation(); const btn=f.querySelector("button:not([type=button])");
  if(f.id==="cmepf"){ const upd={cme_name_ar:$("#cn4a").value.trim(),cme_name_en:$("#cn4e").value.trim(),license_no:$("#clic").value.trim(),prof_cat:$("#ccat").value,specialty:$("#cspec").value.trim()};
    if(upd.cme_name_ar&&upd.cme_name_ar.split(/\s+/).length<4){ toast("اكتب الاسم الرباعي كاملاً بالعربية","bad"); return; }
    if(upd.cme_name_en&&!/^[A-Za-z .'-]+$/.test(upd.cme_name_en)){ toast("اكتب الاسم الإنجليزي بحروف إنجليزية فقط","bad"); return; }
    await busy(btn,async()=>{ await q(sb.from("trainees").update(upd).eq("id",ME.id)); Object.keys(CMEST).forEach(k=>delete CMEST[k]); await refresh(); toast("حُفظت بيانات الممارس الصحي","ok"); }); return; }
  if(f.id==="cmesf"){ const cid=f.dataset.c, v=n=>(f.querySelector(`[name=${n}]:checked`)||{}).value; const a={q1:+v("q1"),q2:+v("q2"),q3:+v("q3"),q4:+v("q4"),q5:v("q5"),q6:$("#q6").value.trim(),q7:$("#q7").value.trim()};
    if(!a.q1||!a.q2||!a.q3||!a.q4||!a.q5){ toast("أجب عن كل أسئلة التقييم","bad"); return; }
    await busy(btn,async()=>{ CMEST[cid]=await q(sb.rpc("tr_cme_survey_submit",{c:cid,a})); await refresh(); toast("شكراً لتقييمك","ok"); }); return; }
},true);
/* ============ الجلسة المباشرة في الدورة المعتمدة: صفحة الحضور (نبض كل 30 ثانية + أسئلة تحقق عشوائية) ============ */
let LV=null;
const mm=s=>{ s=Math.max(0,Math.round(+s||0)); return AR(Math.floor(s/60))+" د"+(s%60?" "+AR(s%60)+" ث":""); };
async function liveTick(){ const r=route(); if(!LV||r.r!=="attend"||r.a!==LV.id) return;
  try{ LV.ev=await q(sb.rpc("tr_live_beat",{p_item:LV.id})); LV.err=null; }catch(e){ LV.err=errMsg(e); }
  await livePoll(true); render(); }
async function livePoll(silent){ const r=route(); if(!LV||r.r!=="attend"||r.a!==LV.id) return; let p=[]; try{ p=await q(sb.rpc("tr_live_pending",{p_item:LV.id})); }catch(e){}
  const k=(p||[]).find(x=>!LV.shown.has(x.id)); if(k){ LV.shown.add(k.id); liveCheck(k); } }
function liveCheck(k){ try{ navigator.vibrate&&navigator.vibrate([250,120,250]); const a=new (window.AudioContext||window.webkitAudioContext)(), o=a.createOscillator(); o.connect(a.destination); o.frequency.value=880; o.start(); setTimeout(()=>{ o.stop(); a.close(); },400); }catch(e){}
  const t0=document.title; let n=0; const fl=setInterval(()=>{ document.title=(n++%2?"🔔 سؤال تحقق":t0); if(n>12){ clearInterval(fl); document.title=t0; } },800);
  modal(`<div style="text-align:center"><span class="cme-tag">سؤال تحقق من الحضور</span><h2 style="margin-top:10px">${esc(k.q)}</h2><p class="xs muted">أجب خلال ٣ دقائق ليُحتسب حضورك.</p><div class="grid" style="gap:8px;margin-top:12px">${(k.options||[]).map((o,i)=>`<button class="btn ${i?"ghost":"gold"}" data-lans="${k.id}:${i}">${esc(o)}</button>`).join("")}</div></div>`); }
function vAttend(id){ const l=LI[id]; if(!l) return empty("info","الجلسة غير موجودة",""); const c=CI[l.cid];
  if(!c.cme){ location.hash="#learn-"+c.id+"-"+id; return ""; }
  if(!enrolled(c.id)) return empty("lock","سجّل في الدورة أولاً","");
  if(!LV||LV.id!==id){ LV={id,ev:null,shown:new Set()}; liveTick(); return loading(); }
  const e=LV.ev||{}, st=liveState(l), pct=e.need?Math.min(100,Math.round((e.secs||0)/e.need*100)):0;
  return `<a class="sm" style="color:var(--blue)" href="#cme-${c.id}">→ مسار الساعات المعتمدة</a>
  <div class="ph" style="margin-top:8px"><div><h1>${esc(l.t)}</h1><p>${esc(c.t)} · ${fmtDT(l.at)} · ${AR(l.len)} دقيقة</p></div>${st==="now"?`<span class="tag t-bad">● مباشر الآن</span>`:st==="soon"?`<span class="tag t-blue">لم تبدأ بعد</span>`:`<span class="tag">انتهت</span>`}</div>
  ${LV.err?`<div class="box" style="border-color:var(--bad);margin-bottom:12px"><p class="sm">${esc(LV.err)}</p></div>`:""}
  <div class="card pad"><div class="row" style="flex-wrap:wrap;gap:10px"><button class="btn gold" data-golive="${id}" ${st==="past"?"disabled":""}>${ico("video")}افتح البث المباشر</button><span class="sm muted" style="flex:1;min-width:220px">افتح البث في تطبيق Zoom أو Meet، <b>وأبقِ هذه الصفحة مفتوحة</b> طوال الجلسة: منها يُحتسب حضورك وتظهر أسئلة التحقق.</span></div></div>
  <div class="grid g2" style="margin-top:14px"><div class="card pad"><b>دقائق الحضور الصافية</b><div class="bar" style="margin:10px 0"><i style="width:${pct}%"></i></div><p class="sm">${mm(e.secs)} من ${mm(e.need)} مطلوبة (${AR(e.pct||80)}٪ من ${AR(e.net_min||l.len)} دقيقة علمية)</p></div>
   <div class="card pad"><b>أسئلة التحقق</b><p class="sm" style="margin-top:10px">أجبت عن ${AR(e.answered||0)} من ${AR(e.checks_due||0)} سؤالاً ظهر حتى الآن. تظهر الأسئلة في أوقات عشوائية أثناء البث.</p></div></div>
  <div class="box" style="margin-top:14px;border-style:solid;${e.ended?(e.done?"border-color:var(--ok);background:var(--okb)":"border-color:var(--bad)"):""}"><p class="sm">${!e.ended?"يُحدَّث حضورك تلقائياً كل ٣٠ ثانية.":e.done?`✔ استوفيت شرط الحضور. أكمل الاختبار البعدي واستبيان التقييم قبل ${fmtDT(e.deadline)} من <a href="#cme-${c.id}">مسار الساعات المعتمدة</a>.`:"لم يُستوفَ شرط الحضور لهذه الجلسة (نسبة الحضور أو أسئلة التحقق)، فلا تُحتسب ساعاتها."}</p></div>`; }
setInterval(()=>{ liveTick(); },30000);
setInterval(()=>{ livePoll(); },15000);
document.addEventListener("click",async e=>{ const t=e.target.closest("[data-lans],[data-golive]"); if(!t) return; const d=t.dataset;
  if(d.golive){ const x=CONTENT[d.golive]||await q(sb.from("tr_item_content").select("*").eq("item_id",d.golive).maybeSingle()).catch(()=>null)||{}; CONTENT[d.golive]=x; if(!x.meeting_url){ toast("لم يُضف رابط الجلسة بعد. تواصل مع المدرب","bad"); return; } window.open(x.meeting_url,"_blank","noopener"); liveTick(); return; }
  if(d.lans){ const [k,i]=d.lans.split(":"); await busy(t,async()=>{ LV.ev=await q(sb.rpc("tr_live_answer",{p_check:+k,p_answer:+i})); closeModal(); toast("سُجّلت إجابتك وحضورك","ok"); render(); }); } });
/* ---------- auth ---------- */
let authMode="in";
function vAuth(msg){
  return `<div class="auth"><div class="art"><img src="img/logo.png" alt="شعار ICMPSR"><h1>بوابة <span>المتدرّب</span></h1><p style="color:#c9d3ea;max-width:46ch">المركز الدولي للدراسات والأبحاث الطبية والصيدلانية · قسم التدريب والتعليم المستمر<br><span style="direction:ltr;display:inline-block;font-size:13px;color:#9fb0d4;font-family:'Plus Jakarta Sans',sans-serif">International Center for Medical and Pharmaceutical Studies and Research</span></p>
   <div class="feats">${[["play","محاضرات مسجلة وجلسات مباشرة"],["exam","اختبارات وامتحانات شاملة"],["award","شهادات برقم تحقق"],["chat","تواصل مباشر مع المدربين"]].map(([i,t])=>`<div>${ico(i)}<span>${t}</span></div>`).join("")}</div></div>
   <div class="frm"><div class="card pad" style="padding:clamp(18px,3vw,30px)">${msg?`<div class="box" style="margin-bottom:14px;border-style:solid;border-color:var(--gold);background:var(--goldbg)"><p class="sm">${msg}</p></div>`:""}<div class="chips" style="background:var(--soft);padding:4px;border-radius:14px;display:grid;grid-template-columns:1fr 1fr"><button class="chip ${authMode==="in"?"on":""}" data-am="in" style="justify-content:center;border:0">تسجيل الدخول</button><button class="chip ${authMode==="up"?"on":""}" data-am="up" style="justify-content:center;border:0">حساب متدرّب جديد</button></div>
    ${authMode==="in"?`<form id="loginf"><h2 style="margin-top:18px">مرحباً بعودتك</h2><p class="muted sm">ادخل لمتابعة دوراتك</p><label class="f" for="le">البريد الإلكتروني</label><input type="email" id="le" autocomplete="username" required style="direction:ltr"><label class="f" for="lp">كلمة المرور</label><input type="password" id="lp" autocomplete="current-password" required><div class="row" style="margin-top:10px"><span class="sp"></span><button type="button" class="sm" style="border:0;background:none;color:var(--blue);cursor:pointer" data-act="forgot">نسيت كلمة المرور؟</button></div><button class="btn gold" style="width:100%;margin-top:16px">دخول</button><div style="text-align:center;margin-top:12px">${installBtn()}</div><p class="xs muted" style="margin-top:12px;text-align:center">المحاضرون والإدارة: <a href="./teach.html" style="color:var(--blue)">إدارة البوابة</a></p></form>`
    :`<form id="regf"><h2 style="margin-top:18px">إنشاء حساب متدرّب</h2><p class="muted sm">حساب مجاني تسجّل به في دورات المركز</p><label class="f" for="rn">الاسم الكامل</label><input type="text" id="rn" placeholder="كما سيظهر في الشهادة" required><label class="f" for="rph">رقم الهاتف / واتساب</label><input type="tel" id="rph" placeholder="مثال: 777000000" required style="direction:ltr"><label class="f" for="re">البريد الإلكتروني</label><input type="email" id="re" placeholder="name@example.com" required style="direction:ltr"><label class="f" for="rp">كلمة المرور</label><input type="password" id="rp" minlength="6" required autocomplete="new-password"><button class="btn gold" style="width:100%;margin-top:16px">إنشاء الحساب</button><p class="xs muted" style="margin-top:10px">حسابات المحاضرين تُنشأ من منصة المحاضر الذكية بموافقة الإدارة.</p></form>`}
   </div></div></div>`;
}

/* ============ router ============ */
function route(){ const h=decodeURIComponent(location.hash.slice(1))||"home"; let m=h.match(/^learn-([0-9a-f-]{36})-([0-9a-f-]{36})$/); if(m) return {r:"learn",a:m[1],b:m[2]}; m=h.match(/^learn-([0-9a-f-]{36})$/); if(m) return {r:"learn",a:m[1]}; m=h.match(/^cme-([0-9a-f-]{36})$/); if(m) return {r:"cme",a:m[1]}; m=h.match(/^attend-([0-9a-f-]{36})$/); if(m) return {r:"attend",a:m[1]}; m=h.match(/^(course|exam)-([0-9a-f-]{36})$/); if(m) return {r:m[1],a:m[2]}; return {r:h}; }
let lastKey="", AUTHMSG="";
function render(){
  const {r,a,b}=route();
  if(READY&&S&&!CATON&&SHOP.includes(r)){ location.replace("#my"); return; }
  if(!READY){ $("#app").innerHTML=`<div style="min-height:100vh;display:grid;place-items:center">${loading("جارٍ فتح بوابة المتدرّب…")}</div>`; return; }
  if(r.startsWith("verify-")){ const no=decodeURIComponent(r.slice(7)); location.replace("#verify"); setTimeout(()=>{ const i=$("#vern"); if(i){ i.value=no; $("#verf button")?.click(); } },60); return; }
  if(!S&&r==="verify"){ $("#app").innerHTML=`<main style="padding-top:40px">${vVerify()}<p class="foot"><a href="#home" style="color:var(--blue)">→ بوابة المتدرّب</a></p></main>`; return; }
  if(!S){ $("#app").innerHTML=vAuth(AUTHMSG); return; }
  const key=r+(a||"")+(b||""); if(key!==lastKey){ if(r==="cme"){ delete CMEST[a]; delete CMED[a]; } if(r==="wallet") CMECR=null; if(r==="learn"&&!lastKey.startsWith("learn")) pTab="about"; if(r==="learn"){ qState=null; pdfPage=1; cardIx=0; cardFlip=false; } if(r!=="exam") EX=EX&&EX.started&&!EX.done?EX:null; if(r==="groups") POSTS=null; if(r==="xp") LB=null; }
  const V={home:vHome,my:vMy,catalog:vCatalog,cart:vCart,checkout:vCheckout,live:vLive,recorded:vRecorded,schedule:vSchedule,tasks:vTasks,exams:vExams,results:vResults,certs:vCerts,verify:vVerify,xp:vXP,messages:vMessages,groups:vGroups,notifs:vNotifs,orders:vOrders,wish:vWish,profile:vProfile,wallet:vWallet};
  let body; if(r==="course") body=vCourse(a); else if(r==="cme") body=vCme(a); else if(r==="attend") body=vAttend(a); else if(r==="learn"&&CI[a]&&CI[a].cme&&enrolled(a)&&(CMEST[a]===undefined||!(CMEST[a]&&CMEST[a].ack))){ if(CMEST[a]===undefined){ cmeLoad(a).then(render); body=loading(); } else body=vCme(a); } else if(r==="learn") body=vLearn(a,b||(CI[a]&&(S.en[a]?S.en[a].last:CI[a].L[0].id))); else if(r==="exam") body=vExam(a); else body=(V[r]||vHome)();
  if(body==="") return;
  const navR=r==="attend"?"live":r==="cme"?"my":r==="course"?"catalog":r==="exam"?"exams":r==="learn"?"my":r;
  const y=key===lastKey?window.scrollY:0;
  const ae=document.activeElement, aid=ae&&ae.id, sel=aid&&ae.selectionStart;
  $("#app").innerHTML=shell(navR,body,key!==lastKey);
  window.scrollTo(0,y); lastKey=key;
  if(aid&&(aid==="myq"||aid==="catq")){ const n=$("#"+aid); if(n){ n.focus(); try{ n.setSelectionRange(sel,sel); }catch(e){} } }
  const cb=$("#chatbox"); if(cb) cb.scrollTop=cb.scrollHeight;
  afterRender();
  document.title=(({home:"الرئيسية",my:"دوراتي",catalog:"الدورات",learn:"الدرس",course:"الدورة"})[r]||"بوابة المتدرّب")+" · ICMPSR";
}
window.addEventListener("hashchange",render);

/* ============ events ============ */
document.addEventListener("click",async e=>{
  const t=e.target.closest("button,a,[data-flip],[data-close]"); if(!t) return; const d=t.dataset;
  if(d.close!==undefined){ if(t.tagName!=="A") e.preventDefault(); closeModal(); return; }
  if(d.am){ authMode=d.am; render(); return; }
  if(d.act==="logout"){ closeModal(); await sb.auth.signOut(); S=null; ME=null; location.hash="#home"; render(); return; }
  if(d.act==="forgot"){ modal(`<h2>استعادة كلمة المرور</h2><p class="muted sm" style="margin-top:6px">أدخل بريدك وسنرسل رابط إعادة التعيين.</p><input type="email" id="fge" style="margin-top:12px;direction:ltr" value="${esc($("#le")?.value||"")}" aria-label="البريد"><div class="row" style="margin-top:14px"><span class="sp"></span><button class="btn ghost" data-close>إلغاء</button><button class="btn gold" data-act="sentreset">إرسال الرابط</button></div>`); return; }
  if(d.act==="sentreset"){ const em=$("#fge").value.trim(); if(!em){ toast("اكتب بريدك","bad"); return; } await busy(t,async()=>{ await q(sb.auth.resetPasswordForEmail(em,{redirectTo:location.origin+location.pathname+"#profile"})); closeModal(); toast("أرسلنا رابط إعادة التعيين إلى بريدك","ok"); }); return; }
  if(d.act==="menu"){ modal(`<div class="row"><span class="av" style="border:0">${esc(initials(S.user.name))}</span><div style="flex:1"><b>${esc(S.user.name)}</b><p class="xs muted">${esc(S.user.email)}</p></div><button class="ib" data-close aria-label="إغلاق">${ico("x")}</button></div><div class="grid" style="gap:4px;margin-top:12px"><a class="nl" href="#profile" data-close>${ico("user")}الملف الشخصي</a><a class="nl" href="#orders" data-close>${ico("bag")}طلباتي وفواتيري</a><a class="nl" href="#cart" data-close>${ico("cart")}السلة</a><a class="nl" href="#xp" data-close>${ico("trophy")}النقاط والإنجازات</a>${STANDALONE()?"":`<button class="nl" data-act="install" style="border:0;background:none;cursor:pointer;width:100%">${ico("dl")}ثبّت التطبيق على جهازك</button>`}<button class="nl" data-act="logout" style="border:0;background:none;cursor:pointer;width:100%">${ico("out")}تسجيل الخروج</button></div>`); return; }
  if(d.act==="more"){ moreMenu(); return; }
  if(d.act==="install"){ closeModal(); doInstall(); return; }
  if(d.act==="readall"){ await busy(t,async()=>{ await q(sb.from("tr_notifications").update({read:true}).eq("trainee",ME.id).eq("read",false)); S.notifs.forEach(n=>n.r=1); render(); }); return; }
  if(d.act==="reloadmsg"){ await busy(t,refresh); return; }
  if(d.wish){ e.preventDefault(); const id=d.wish; const on=S.wish.includes(id); try{ if(on) await q(sb.from("tr_wishlist").delete().eq("trainee",ME.id).eq("course_id",id)); else await q(sb.from("tr_wishlist").insert({trainee:ME.id,course_id:id})); S.wish=on?S.wish.filter(x=>x!==id):[...S.wish,id]; toast(on?"أزيلت من المفضلة":"أضيفت للمفضلة"); render(); }catch(err){ toast(errMsg(err),"bad"); } return; }
  if(d.cart){ const id=d.cart; if(S.cart.includes(id)){ location.hash="#cart"; return; } S.cart.push(id); saveCart(); toast("أضيفت إلى السلة","ok"); render(); return; }
  if(d.buy){ if(!S.cart.includes(d.buy)) S.cart.push(d.buy); saveCart(); location.hash="#checkout"; return; }
  if(d.uncart){ S.cart=S.cart.filter(x=>x!==d.uncart); saveCart(); render(); return; }
  if(d.free){ const id=d.free; await busy(t,async()=>{ await q(sb.rpc("tr_enroll_free",{c:id})); await refresh(); toast("سُجّلت في الدورة. ابدأ التعلم الآن","ok"); location.hash="#learn-"+id+"-"+CI[id].L[0].id; }); return; }
  if(d.mytab){ myTab=d.mytab; render(); return; }
  if(d.cat!==undefined){ catCat=d.cat; render(); return; }
  if(d.ptab){ pTab=d.ptab; $$(".tab[data-ptab]").forEach(x=>x.classList.toggle("on",x===t)); const {a,b}=route(); const c=CI[a]; $("#ptab").innerHTML=playerTab(c,LI[b]||c.L[0]); return; }
  if(d.done){ await busy(t,()=>completeLesson(d.done)); return; }
  if(d.bm){ const id=d.bm, on=S.bm.includes(id); try{ await q(sb.from("tr_notes").upsert({trainee:ME.id,item_id:id,body:S.notes[id]||"",bookmarked:!on,updated_at:new Date().toISOString()})); S.bm=on?S.bm.filter(x=>x!==id):[...S.bm,id]; toast(on?"أُزيل الحفظ":"حُفظ الدرس"); render(); }catch(err){ toast(errMsg(err),"bad"); } return; }
  if(d.share){ copy(`دورة «${CI[d.share].t}» على بوابة متدرّبي ICMPSR: ${location.origin+location.pathname}#course-${d.share}`); return; }
  if(d.flip!==undefined){ cardFlip=!cardFlip; t.classList.toggle("fl",cardFlip); return; }
  if(d.card){ const {a,b}=route(); const cs=((CONTENT[b]||{}).cards||[]); cardIx++; cardFlip=false; if(cardIx>=cs.length&&enrolled(a)){ cardIx=0; if(!S.en[a].done.includes(b)){ await completeLesson(b,true); toast("أنهيت البطاقات","ok"); return; } } render(); return; }
  if(d.q){ const {a,b}=route(); const qs=quizQs(LI[b]); if(d.q==="start"){ qState={l:b,i:0,a:[],started:true,done:false}; } else if(d.q==="back"){ qState.i--; } else if(d.q==="next"){ if(qState.i<qs.length-1) qState.i++; else { qState.done=true; const s=qState.a.filter((x,i)=>x===+qs[i].answer).length; try{ await q(sb.from("tr_quiz_results").insert({trainee:ME.id,item_id:b,course_id:a,score:s,total:qs.length})); S.quiz[b]={s,t:qs.length,at:NOW()}; }catch(err){ toast(errMsg(err),"bad"); } if(s/qs.length>=.6&&enrolled(a)&&!S.en[a].done.includes(b)){ await completeLesson(b,true); return; } } } $("#quizbox").innerHTML=quizHtml(CI[a],LI[b]); if(qState.done) render(); return; }
  if(d.opt){ const {a,b}=route(); qState.a[qState.i]=+d.opt; $("#quizbox").innerHTML=quizHtml(CI[a],LI[b]); return; }
  if(d.join&&LI[d.join]&&CI[LI[d.join].cid]&&CI[LI[d.join].cid].cme){ location.hash="#attend-"+d.join; return; }
  if(d.join){ const l=LI[d.join]; const x=CONTENT[l.id]||await q(sb.from("tr_item_content").select("*").eq("item_id",l.id).maybeSingle()).catch(()=>null)||{}; CONTENT[l.id]=x; if(!x.meeting_url){ toast("لم يُضف رابط الجلسة بعد. تواصل مع المدرب","bad"); return; } window.open(x.meeting_url,"_blank","noopener"); if(enrolled(l.cid)&&!S.en[l.cid].done.includes(l.id)) await completeLesson(l.id,true); return; }
  if(d.rec){ const x=CONTENT[d.rec]||{}; if(x.video_url) window.open(mediaFrame(x.video_url)||x.video_url,"_blank","noopener"); return; }
  if(d.tt){ taskTab=d.tt; render(); return; }
  if(d.ex){ if(d.ex==="start"){ await busy(t,async()=>{ EX.paper=await q(sb.rpc("tr_exam_paper",{e:EX.id})); EX.started=true; EX.end=NOW()+EX.paper.minutes*6e4; render(); }); return; } if(d.ex==="submit"){ const un=EX.paper.questions.length-EX.a.filter(x=>x!=null).length; if(un>0&&!t.dataset.sure){ modal(`<h2>تسليم الامتحان؟</h2><p class="muted" style="margin-top:6px">لم تجب عن ${AR(un)} أسئلة. هل تريد التسليم الآن؟</p><div class="row" style="margin-top:16px"><span class="sp"></span><button class="btn ghost" data-close>متابعة الحل</button><button class="btn gold" data-ex="submit" data-sure="1">تسليم</button></div>`); return; } closeModal(); await busy(t,submitExam); return; } return; }
  if(d.exgo!==undefined){ EX.i=Math.max(0,+d.exgo); render(); return; }
  if(d.exopt){ EX.a[EX.i]=+d.exopt; render(); return; }
  if(d.rt){ resTab=d.rt; render(); return; }
  if(d.cert){ const x=S.certs.find(c=>c.no===d.cert); const u=`https://icmpsr-center.github.io/smart-trainer/#cert-${encodeURIComponent(x.no)}`; modal(`<div class="row" style="margin-bottom:12px"><h2 style="flex:1">الشهادة</h2><a class="btn ghost sm" href="${u}" target="_blank" rel="noopener">${ico("eye")}فتح في صفحة مستقلة</a><button class="ib" data-close aria-label="إغلاق">${ico("x")}</button></div><iframe src="${u}" title="شهادة ${esc(x.no)}" style="width:100%;height:78vh;border:0;border-radius:10px;background:#fff"></iframe><div class="row" style="margin-top:10px"><button class="btn ghost sm" data-copy="${esc(x.no)}">${ico("copy")}نسخ رقم الشهادة</button><span class="sp"></span><span class="xs muted">تُعرض من صفحة شهادات المركز نفسها، فتطابق قالبها دائماً.</span></div>`,1); return; }
  if(d.act==="printcert"){ document.body.classList.add("printing"); window.print(); setTimeout(()=>document.body.classList.remove("printing"),500); return; }
  if(d.copy){ copy(d.copy); return; }
  if(d.shareCert){ const x=S.certs.find(c=>c.no===d.shareCert); copy(`أكملت دورة «${CI[x.cid].t}» من المركز الدولي للدراسات والأبحاث الطبية والصيدلانية (ICMPSR). رقم الشهادة: ${x.no} — للتحقق: ${location.origin+location.pathname}#verify`); return; }
  if(d.xt){ xpTab=d.xt; render(); return; }
  if(d.lbs){ lbScope=d.lbs; LB=null; render(); return; }
  if(d.redeem){ const r=REWARDS.find(x=>x.id===d.redeem); await busy(t,async()=>{ const code=await q(sb.rpc("tr_redeem",{r:r.id})); await refresh(); modal(`<div style="text-align:center"><span class="av" style="width:70px;height:70px;margin:0 auto;background:var(--goldbg);color:var(--gold2);border:0">${ico("gift")}</span><h2 style="margin-top:10px">تم الاستبدال</h2><p class="muted" style="margin-top:6px">${esc(r.title)}${code?`<br>استخدم الكود <b style="direction:ltr;display:inline-block">${esc(code)}</b> في السلة.`:"<br>سيتواصل معك فريق المركز."}</p><button class="btn gold" style="margin-top:14px" data-close>تم</button></div>`); }); return; }
  if(d.chatw){ chatWith=d.chatw; render(); return; }
  if(d.chat){ chatWith=d.chat; return; }
  if(d.grp){ grp=d.grp; render(); return; }
  if(d.like){ const p=POSTS.find(x=>x.id==d.like); try{ if(p.me) await q(sb.from("tr_likes").delete().eq("post_id",p.id).eq("author",ME.id)); else await q(sb.from("tr_likes").insert({post_id:p.id})); p.me=!p.me; p.lk+=p.me?1:-1; render(); }catch(err){ toast(errMsg(err),"bad"); } return; }
  if(d.readn){ const n=S.notifs.find(x=>x.id==d.readn); if(n&&!n.r){ n.r=1; sb.from("tr_notifications").update({read:true}).eq("id",n.id).then(()=>{}); } return; }
  if(d.markn){ const n=S.notifs.find(x=>x.id==d.markn); n.r=1; render(); sb.from("tr_notifications").update({read:true}).eq("id",n.id).then(()=>{}); return; }
  if(d.inv){ const o=S.orders.find(x=>x.id===d.inv); modal(`<div class="row"><img src="img/logo.png" alt="" style="width:54px;border-radius:50%"><div style="flex:1"><b>فاتورة ${esc(o.id)}</b><p class="xs muted">المركز الدولي للدراسات والأبحاث الطبية والصيدلانية</p></div><button class="ib" data-close aria-label="إغلاق">${ico("x")}</button></div><table style="margin-top:14px"><tr><td>المتدرّب</td><td class="n">${esc(S.user.name)}</td></tr><tr><td>التاريخ</td><td class="n">${fmtD(o.at)}</td></tr><tr><td>طريقة الدفع</td><td class="n">${esc(o.method)}</td></tr><tr><td>المرجع</td><td class="n num">${esc(o.ref||"—")}</td></tr>${o.items.map(i=>`<tr><td>${esc(CI[i]?CI[i].t:"دورة")}</td><td class="n num">${CI[i]?money(CI[i].price):""}</td></tr>`).join("")}${o.disc?`<tr><td>خصم</td><td class="n num">− ${money(o.disc)}</td></tr>`:""}<tr><td><b>الإجمالي</b></td><td class="n num"><b>${money(o.total)}</b></td></tr><tr><td>الحالة</td><td class="n"><span class="tag ${o.status==="مكتمل"?"t-ok":o.status==="مرفوض"?"t-bad":"t-warn"}">${o.status}</span></td></tr></table>`); return; }
  if(d.pay){ payM=d.pay; render(); return; }
});
document.addEventListener("keydown",e=>{ if((e.key==="Enter"||e.key===" ")&&e.target.dataset&&e.target.dataset.flip!==undefined){ e.preventDefault(); e.target.click(); } });
let noteTimer=null;
document.addEventListener("input",e=>{
  const t=e.target;
  if(t.id==="myq"){ myQ=t.value; render(); }
  if(t.id==="catq"){ catQ=t.value; render(); }
  if(t.dataset.note){ const id=t.dataset.note; S.notes[id]=t.value; clearTimeout(noteTimer); const s=$("#notesaved"); if(s) s.textContent="جارٍ الحفظ…"; noteTimer=setTimeout(async()=>{ try{ await q(sb.from("tr_notes").upsert({trainee:ME.id,item_id:id,body:S.notes[id],bookmarked:S.bm.includes(id),updated_at:new Date().toISOString()})); const s2=$("#notesaved"); if(s2) s2.textContent="حُفظت ✓"; }catch(err){ toast(errMsg(err),"bad"); } },700); }
});
document.addEventListener("change",async e=>{
  const t=e.target;
  if(t.id==="catsort"){ catSort=t.value; render(); }
  if(t.id==="lbc"){ lbCourse=t.value; LB=null; render(); }
  if(t.id==="catlvl"){ catLvl=t.value; render(); }
  if(t.dataset.pref){ S.prefs[t.dataset.pref]=t.checked?1:0; try{ await q(sb.from("trainees").update({prefs:S.prefs}).eq("id",ME.id)); toast("حُفظت التفضيلات","ok"); }catch(err){ toast(errMsg(err),"bad"); } }
  if(t.id==="prec"&&t.files[0]){ const f=t.files[0]; if(f.size>8*1024*1024){ toast("حجم الملف كبير جداً (الحد 8MB)","bad"); t.value=""; return; } receipt=f; toast("تم اختيار الإيصال","ok"); }
  if(t.id==="subfile"&&t.files[0]&&t.files[0].size>8*1024*1024){ toast("حجم الملف كبير جداً (الحد 8MB)","bad"); t.value=""; }
});
document.addEventListener("submit",async e=>{
  e.preventDefault(); const f=e.target, btn=f.querySelector("button:not([type=button])");
  if(f.id==="loginf"){ const em=$("#le").value.trim(), p=$("#lp").value; if(!em||!p){ toast("اكتب البريد وكلمة المرور","bad"); return; } await busy(btn,async()=>{ await q(sb.auth.signInWithPassword({email:em,password:p})); await boot(); }); return; }
  if(f.id==="regf"){ const n=$("#rn").value.trim(), ph=$("#rph").value.trim(), em=$("#re").value.trim(), pw=$("#rp").value; if(n.split(" ").filter(Boolean).length<2){ toast("اكتب اسمك الكامل (اسمان على الأقل)","bad"); return; } if(pw.length<6){ toast("كلمة المرور 6 أحرف على الأقل","bad"); return; }
    await busy(btn,async()=>{ const r=await q(sb.auth.signUp({email:em,password:pw,options:{data:{kind:"trainee",full_name:n,phone:ph},emailRedirectTo:location.origin+location.pathname}})); if(!r.session){ authMode="in"; AUTHMSG="تم إنشاء حسابك. افتح رسالة التأكيد المرسلة إلى بريدك ثم سجّل الدخول."; render(); return; } await boot(); toast("تم إنشاء حسابك. أهلاً بك","ok"); }); return; }
  if(f.id==="askf"){ const qq=$("#askq").value.trim(); if(!qq) return; const {a,b}=route(); const c=CI[a]; await busy(btn,async()=>{ await q(sb.from("tr_messages").insert({trainee:ME.id,instructor:c.ins,from_trainee:true,body:`سؤال عن «${LI[b]?LI[b].t:c.t}»:\n${qq}`})); $("#askq").value=""; toast("وصل سؤالك إلى المدرب. سيظهر الرد في «الرسائل»","ok"); await refresh(); }); return; }
  if(f.id==="subf"){ const tx=$("#subt").value.trim(), fl=$("#subfile").files[0]; if(!tx&&!fl){ toast("اكتب إجابة أو ارفع ملف الحل","bad"); return; } const {a,b}=route(); await busy(btn,async()=>{ let path=null; if(fl) path=await upload(fl,"submissions"); await q(sb.from("tr_submissions").insert({trainee:ME.id,item_id:b,course_id:a,body:tx||"(ملف مرفق)",file_path:path,file_name:fl?fl.name:null})); await completeLesson(b,true); toast("تم تسليم الواجب","ok"); }); return; }
  if(f.id==="cpf"){ const v=$("#cpi").value.trim().toUpperCase(); if(!v){ coupon=null; couponPct=0; render(); return; } await busy(btn,async()=>{ const pct=await q(sb.rpc("tr_check_coupon",{code:v})); if(pct){ coupon=v; couponPct=+pct; toast("تم تطبيق الخصم","ok"); } else { coupon=null; couponPct=0; toast("كود الخصم غير صالح","bad"); } render(); }); return; }
  if(f.id==="payf"){ const ref=$("#pref").value.trim(); if(!ref){ toast("أدخل رقم العملية","bad"); return; } if(!receipt){ toast("ارفع صورة الإيصال أولاً","bad"); return; } await busy(btn,()=>placeOrder(ref)); return; }
  if(f.id==="verf"){ const n=$("#vern").value.trim().toUpperCase(); if(!n) return; await busy(btn,async()=>{ const r=await q(sb.rpc("tr_verify_cert",{no:n})); const x=r&&r[0]; const sg=x?await certSign(n):null; $("#verr").innerHTML=x?`<div class="box" style="border-style:solid;border-color:var(--ok);background:var(--okb)"><b style="color:var(--ok)">${ico("check")} شهادة صالحة وموثّقة</b><p style="margin-top:6px">المتدرّب: <b>${esc(x.trainee_name)}</b></p><p>الدورة: <b>${esc(x.course_title)}</b></p><p class="sm">تاريخ الإصدار: ${fmtD(x.issued_at)}</p>${sg&&sg.ar_n?`<p class="sm">اعتمدها: <b>${esc(sg.ar_n)}</b>${sg.ar_t?" — "+esc(sg.ar_t):""}</p>`:""}</div>`:`<div class="box" style="border-style:solid;border-color:var(--bad);background:var(--badb)"><b style="color:var(--bad)">لم نجد شهادة بهذا الرقم</b><p class="sm" style="margin-top:4px">تأكد من الرقم كما هو مكتوب أسفل الشهادة.</p></div>`; }); return; }
  if(f.id==="msgf"){ const tx=$("#msgt").value.trim(); if(!tx) return; const w=chatWith; await busy(btn,async()=>{ await q(sb.from("tr_messages").insert({trainee:ME.id,instructor:w,from_trainee:true,body:tx})); (S.msgs[w]=S.msgs[w]||[]).push({me:1,t:tx,at:NOW()}); render(); $("#msgt")?.focus(); }); return; }
  if(f.id==="postf"){ const tx=$("#postt").value.trim(); if(!tx){ toast("اكتب منشورك","bad"); return; } await busy(btn,async()=>{ await q(sb.from("tr_posts").insert({course_id:$("#postg").value,author_name:S.user.name,body:tx})); await loadPosts(); await refresh(); toast("نُشر منشورك","ok"); }); return; }
  if(f.classList.contains("cmf")){ const inp=f.querySelector("input"), tx=inp.value.trim(); if(!tx) return; await busy(btn,async()=>{ await q(sb.from("tr_comments").insert({post_id:+f.dataset.post,author_name:S.user.name,body:tx})); await loadPosts(); render(); }); return; }
  if(f.id==="proff"){ const upd={full_name:$("#pn").value.trim()||S.user.name,phone:$("#pp").value.trim(),parent_phone:$("#ppa").value.trim(),city:$("#pc").value.trim(),job:$("#pj").value.trim(),bio:$("#pb").value.trim()}; await busy(btn,async()=>{ await q(sb.from("trainees").update(upd).eq("id",ME.id)); await refresh(); toast("تم حفظ التغييرات","ok"); }); return; }
  if(f.id==="pwf"){ const b1=$("#pw1").value,c1=$("#pw2").value; if(b1.length<6){ toast("كلمة المرور الجديدة 6 أحرف على الأقل","bad"); return; } if(b1!==c1){ toast("كلمتا المرور غير متطابقتين","bad"); return; } await busy(btn,async()=>{ await q(sb.auth.updateUser({password:b1})); f.reset(); toast("تم تحديث كلمة المرور","ok"); }); return; }
  if(f.id==="revf"){ const tx=$("#revt").value.trim(); if(!tx){ toast("اكتب تقييمك","bad"); return; } const {a}=route(); await busy(btn,async()=>{ await q(sb.from("tr_reviews").upsert({trainee:ME.id,course_id:a,author_name:S.user.name,stars:+$("#revs").value,body:tx})); await loadCatalog(); toast("شكراً! نُشر تقييمك","ok"); render(); }); return; }
});
document.addEventListener("ended",e=>{ if(e.target.id==="vid"){ const l=e.target.dataset.l; if(LI[l]&&enrolled(LI[l].cid)&&!S.en[LI[l].cid].done.includes(l)){ completeLesson(l); } } },true);
/* العلامة المائية تتحرك كل 7 ثوانٍ */
setInterval(()=>{ const w=$("#wm"); if(w){ w.style.top=(8+Math.random()*70)+"%"; w.style.left=(5+Math.random()*55)+"%"; } },7000);
setInterval(()=>{ $$("[data-cd]").forEach(el=>{ const t=+el.dataset.cd; el.textContent=left(t-NOW()); if(t-NOW()<=0&&!el.dataset.fired){ el.dataset.fired=1; render(); } }); const ex=$("[data-exend]"); if(ex){ const t=+ex.dataset.exend; ex.innerHTML=ico("clock")+" "+left(t-NOW()); if(t<=NOW()&&EX&&!EX.done&&!EX.sending){ toast("انتهى الوقت وتم تسليم الامتحان"); submitExam(); } } },1000);

/* ============ تثبيت التطبيق (PWA) ============ */
let INSTALL=null; const STANDALONE=()=>matchMedia("(display-mode: standalone)").matches||navigator.standalone;
const IOS=/iphone|ipad|ipod/i.test(navigator.userAgent);
window.addEventListener("beforeinstallprompt",e=>{ e.preventDefault(); INSTALL=e; if(!$("#modal").innerHTML) render(); });
window.addEventListener("appinstalled",()=>{ INSTALL=null; toast("تم تثبيت بوابة المتدرّب على جهازك","ok"); render(); });
const installBtn=(cls="btn ghost sm")=>STANDALONE()?"":`<button type="button" class="${cls}" data-act="install">${ico("dl")}ثبّت التطبيق على جهازك</button>`;
async function doInstall(){
  if(INSTALL){ INSTALL.prompt(); const r=await INSTALL.userChoice; INSTALL=null; if(r&&r.outcome==="accepted") toast("جارٍ التثبيت…","ok"); return; }
  modal(`<div class="row"><h2 style="flex:1">تثبيت بوابة المتدرّب</h2><button class="ib" data-close aria-label="إغلاق">${ico("x")}</button></div>${IOS?`<ol style="margin-top:12px;padding-inline-start:20px;line-height:2"><li>افتح البوابة في متصفح <b>Safari</b>.</li><li>اضغط زر المشاركة <b>⬆︎</b> أسفل الشاشة.</li><li>اختر <b>«إضافة إلى الشاشة الرئيسية»</b> ثم <b>«إضافة»</b>.</li></ol>`:`<ol style="margin-top:12px;padding-inline-start:20px;line-height:2"><li>افتح البوابة في متصفح <b>Chrome</b>.</li><li>اضغط قائمة النقاط الثلاث <b>⋮</b> أعلى الشاشة.</li><li>اختر <b>«تثبيت التطبيق»</b> أو <b>«إضافة إلى الشاشة الرئيسية»</b>.</li></ol>`}<p class="sm muted" style="margin-top:10px">بعدها تفتح البوابة من أيقونة المركز مثل أي تطبيق، وتصلك التحديثات تلقائياً.</p>`);
}

/* ============ boot ============ */
async function boot(){
  try{
    const {data:{session}}=await sb.auth.getSession();
    ME=session?session.user:null;
    await loadCatalog();
    if(ME){
      const ok=await loadMe();
      if(!ok){ S=null; AUTHMSG=`هذا الحساب (${esc(ME.email)}) ليس حساب متدرّب. إن كنت محاضراً أو من الإدارة فادخل من <a href="./teach.html" style="color:var(--blue);font-weight:700">إدارة البوابة</a>.`; }
      else AUTHMSG="";
    } else S=null;
  }catch(err){ console.error(err); toast(errMsg(err),"bad"); }
  READY=true; render(); setTimeout(xpCheck,800);
}
sb.auth.onAuthStateChange((ev)=>{ if(ev==="SIGNED_OUT"&&S){ S=null; ME=null; render(); } if(ev==="PASSWORD_RECOVERY"){ location.hash="#profile"; toast("اكتب كلمة مرور جديدة في «تغيير كلمة المرور»"); } });
render(); boot();

/* ---------- الأسئلة التفاعلية داخل الفيديو (مشترك) ---------- */
const vqYt=u=>{ const m=String(u||"").match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/); return m&&m[1]; };
const vqDrive=u=>/drive\.google\.com|docs\.google\.com/.test(String(u||""));
const vqFmt=t=>{ t=Math.max(0,Math.round(+t||0)); return Math.floor(t/60)+":"+String(t%60).padStart(2,"0"); };
const vqParse=s=>{ const m=String(s||"").trim().replace(/[٠-٩]/g,d=>"٠١٢٣٤٥٦٧٨٩".indexOf(d)).match(/^(\d+)(?:[:：.](\d{1,2}))?$/); if(!m) return null; return m[2]!=null?(+m[1])*60+(+m[2]):+m[1]; };
const vqList=x=>((x&&x.questions)||[]).map((q,qi)=>({...q,qi})).filter(q=>q&&q.t!=null&&q.q&&Array.isArray(q.o)&&q.o.filter(Boolean).length>=2).sort((a,b)=>a.t-b.t);
let YTP=null; const ytApi=()=>YTP||(YTP=new Promise((ok,no)=>{ if(window.YT&&window.YT.Player) return ok(); const prev=window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady=()=>{ try{ prev&&prev(); }catch(_){} ok(); }; const s=document.createElement("script"); s.src="https://www.youtube.com/iframe_api"; s.onerror=()=>{ YTP=null; no(new Error("تعذّر تحميل مشغّل YouTube")); }; document.head.append(s); }));
// واجهة موحّدة للتحكم في فيديو MP4 أو YouTube (روابط Google Drive لا تسمح بالتحكم في الوقت)
async function vqPlayer(host,url){
  const y=vqYt(url);
  if(y){ await ytApi(); const d=document.createElement("div"); host.innerHTML=""; host.append(d); let P; await new Promise(ok=>{ P=new YT.Player(d,{videoId:y,host:"https://www.youtube-nocookie.com",width:"100%",height:"100%",playerVars:{rel:0,modestbranding:1,playsinline:1},events:{onReady:ok}}); });
    return {kind:"yt",el:P.getIframe(),time:()=>P.getCurrentTime?.()||0,dur:()=>P.getDuration?.()||0,pause:()=>P.pauseVideo?.(),play:()=>P.playVideo?.(),seek:t=>P.seekTo?.(t,true),playing:()=>P.getPlayerState?.()===1,destroy:()=>{ try{ P.destroy(); }catch(_){} }}; }
  if(vqDrive(url)) return null;
  let v=host.tagName==="VIDEO"?host:host.querySelector("video"); if(!v){ v=document.createElement("video"); v.src=url; v.controls=true; v.playsInline=true; v.setAttribute("controlsList","nodownload"); v.disablePictureInPicture=true; v.oncontextmenu=()=>false; v.style.cssText="width:100%;height:100%;background:#000;display:block"; host.innerHTML=""; host.append(v); }
  return {kind:"mp4",el:v,time:()=>v.currentTime||0,dur:()=>v.duration||0,pause:()=>v.pause(),play:()=>v.play().catch(()=>{}),seek:t=>{ v.currentTime=t; },playing:()=>!v.paused&&!v.ended,destroy:()=>{ try{ v.pause(); }catch(_){} }};
}

/* ---------- الأسئلة التفاعلية داخل الفيديو: جهة المتدرّب ---------- */
const VQS={}; // VQS[درس] = {qi: true/false} إجابات المتدرّب المحفوظة
async function vqLoad(lid){ if(VQS[lid]) return VQS[lid]; const m={}; try{ const r=await q(sb.from("tr_vq_answers").select("qi,correct").eq("item_id",lid)); (r||[]).forEach(a=>m[a.qi]=!!a.correct); }catch(_){} VQS[lid]=m; return m; }
const vqOn=()=>XPC.vq_on!==false;
async function vqOk(lid){ const x=CONTENT[lid]; if(!vqOn()||!x||vqDrive(x.video_url)) return true; const req=vqList(x).filter(q=>q.req); if(!req.length) return true; const m=await vqLoad(lid); return req.every(q=>m[q.qi]); }
function vqBar(lid,P){ const b=document.getElementById("vqbar"); if(!b||b.dataset.l!==lid) return; const d=P.dur(), qs=vqList(CONTENT[lid]), m=VQS[lid]||{}; if(!d||!qs.length){ b.hidden=true; return; } b.hidden=false;
  b.innerHTML=`<span class="xs muted">${ico("exam")} ${AR(qs.length)} أسئلة داخل الفيديو${qs.some(q=>q.req)?" · الإجابة مطلوبة لإكمال الدرس":""}</span><div class="vq-track" dir="ltr">${qs.map(q=>`<i class="${m[q.qi]?"ok":m[q.qi]===false?"bad":""}" style="left:${Math.min(99,q.t/d*100)}%" title="${vqFmt(q.t)}"></i>`).join("")}</div>`; }
function vqAsk(lid,q,P,done){
  try{ if(document.fullscreenElement) document.exitFullscreen(); }catch(_){}
  const ov=document.createElement("div"); ov.className="vq-ov"; document.body.append(ov);
  const opts=(q.o||[]).map((o,i)=>[o,i]).filter(([o])=>o);
  const ask=()=>{ ov.innerHTML=`<div class="vq-box" role="dialog" aria-modal="true"><div class="vq-h">${ico("exam")}<b>سؤال سريع</b><span class="sp"></span><span class="xs">${vqFmt(q.t)}</span></div><p class="vq-q">${esc(q.q)}</p><div class="vq-o">${opts.map(([o,i])=>`<button type="button" class="btn ghost" data-vqa="${i}">${esc(o)}</button>`).join("")}</div>${q.req?`<p class="xs muted" style="margin-top:10px">الإجابة مطلوبة لمتابعة الفيديو</p>`:`<div class="row" style="margin-top:10px"><span class="sp"></span><button type="button" class="btn ghost sm" data-vqs>تخطَّ</button></div>`}</div>`; };
  ask();
  ov.onclick=async e=>{ const t=e.target.closest("[data-vqa],[data-vqs],[data-vqn],[data-vqr],[data-vqt]"); if(!t) return;
    if(t.dataset.vqs!==undefined||t.dataset.vqn!==undefined){ ov.remove(); done(); return; }
    if(t.dataset.vqt!==undefined){ ask(); return; }
    if(t.dataset.vqr!==undefined){ ov.remove(); const prev=vqList(CONTENT[lid]).filter(x=>x.t<q.t).pop(); P.seek(Math.max(prev?prev.t+0.5:0,q.t-45)); done(true); return; }
    const ch=+t.dataset.vqa; ov.querySelectorAll("[data-vqa]").forEach(b=>b.disabled=true);
    let ok=ch===+q.a, pts=0;
    if(enrolled(LI[lid]?.cid)){ try{ const r=await q2(sb.rpc("tr_vq_answer",{item:lid,qi:q.qi,choice:ch})); ok=!!r.correct; pts=+r.pts||0; }catch(err){ toast(errMsg(err),"bad"); } }
    const m=VQS[lid]||(VQS[lid]={}); m[q.qi]=ok||!!m[q.qi]; if(pts>0){ toast(`+${AR(pts)} نقطة · إجابة صحيحة`,"ok"); try{ xpCheck&&xpCheck(); }catch(_){} }
    ov.innerHTML=`<div class="vq-box ${ok?"ok":"bad"}" role="dialog" aria-modal="true"><div class="vq-h">${ico(ok?"check":"info")}<b>${ok?"إجابة صحيحة":"إجابة غير صحيحة"}</b></div><p class="vq-q">${esc(q.q)}</p>${ok?`<p class="sm"><b>${esc(q.o[ch])}</b></p>`:`<p class="sm">اخترت: ${esc(q.o[ch]||"")}${q.req?"":` · الصحيح: <b>${esc(q.o[+q.a]||"")}</b>`}</p>`}${q.ex&&(ok||!q.req)?`<p class="sm vq-ex">${esc(q.ex)}</p>`:""}
      <div class="row" style="margin-top:12px;gap:8px;flex-wrap:wrap"><span class="sp"></span>${ok||!q.req?`<button type="button" class="btn gold" data-vqn>متابعة الفيديو</button>`:`<button type="button" class="btn ghost" data-vqr>أعد مشاهدة المقطع</button><button type="button" class="btn gold" data-vqt>حاول مرة أخرى</button>`}</div></div>`;
  };
}
const q2=async p=>{ const {data,error}=await p; if(error) throw error; return data; };
async function vqMount(el){
  const lid=el.dataset.vq, x=CONTENT[lid]; if(!x) return; const qs=vqList(x); await vqLoad(lid);
  let P; try{ P=await vqPlayer(el,x.video_url); }catch(e){ toast(errMsg(e),"bad"); return; } if(!P) return;
  const shown=new Set(); let last=P.time(), busyQ=false;
  const iv=setInterval(()=>{ if(!document.body.contains(el)){ clearInterval(iv); P.destroy(); return; } if(busyQ) return; const t=P.time(), m=VQS[lid]||{};
    vqBar(lid,P);
    // سؤال إجباري لم يُجب عليه وتجاوزه المتدرّب بالتقديم: نعيده إلى موضع السؤال
    const skip=qs.find(q=>q.req&&!m[q.qi]&&t>q.t+1.2&&!(last>=q.t-0.6&&last<=q.t+1.2));
    const hit=skip||qs.find(q=>!shown.has(q.qi)&&!m[q.qi]&&last<q.t&&t>=q.t&&t-q.t<3);
    last=t; if(!hit) return;
    busyQ=true; P.pause(); if(skip){ P.seek(hit.t); last=hit.t; } shown.add(hit.qi);
    setTimeout(()=>vqAsk(lid,hit,P,(rewind)=>{ busyQ=false; last=P.time(); vqBar(lid,P); if(!rewind&&!(VQS[lid]||{})[hit.qi]&&hit.req) return; P.play(); }),skip?350:0);
  },300);
}
new MutationObserver(()=>{ document.querySelectorAll("[data-vq]:not([data-vqm])").forEach(el=>{ el.dataset.vqm="1"; vqMount(el); }); }).observe(document.body,{childList:true,subtree:true});
