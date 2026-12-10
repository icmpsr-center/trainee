const ico=(n,c="")=>`<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${P[n]||P.info}</svg>`;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const AR=n=>Number(n||0).toLocaleString("ar-EG");
const money=n=>"$"+(Math.round((+n||0)*100)/100).toLocaleString("en-US");
const DAY=864e5, HOUR=36e5, NOW=()=>Date.now();
// التحفيز والنقاط: القيم الافتراضية، وكلها قابلة للتعديل من «إدارة البوابة ← التحفيز والنقاط»
const XP_DEF={on:true, cme:"separate", level_xp:500, daily:3, levels:["مبتدئ","متعلّم","مجتهد","متقدّم","خبير","سفير المركز"],
  pts:{lesson:20,vq:10,lecture:60,quiz:40,assignment:50,live:40,exam_pass:150,exam_try:30,cert:200,post:10,enroll:30,enroll_free:10},
  badges:[{id:"streak",ic:"flame",t:"متعلّم مثابر",d:"نشاط {n} أيام متتالية",r:"streak",n:5,on:true},{id:"reader",ic:"book",t:"قارئ نهم",d:"التسجيل في {n} دورات",r:"enrolled",n:3,on:true},{id:"cert1",ic:"award",t:"أول شهادة",d:"إصدار {n} شهادة",r:"certs",n:1,on:true},{id:"ace",ic:"exam",t:"نجم الاختبارات",d:"الدرجة الكاملة في اختبار",r:"perfect",n:1,on:true},{id:"tasks",ic:"task",t:"ملتزم بالمواعيد",d:"تسليم {n} واجبات",r:"subs",n:2,on:true},{id:"done10",ic:"check",t:"منجز",d:"إكمال {n} دروس",r:"lessons",n:10,on:true},{id:"expert",ic:"trophy",t:"خبير",d:"{n} شهادات",r:"certs",n:3,on:true},{id:"talk",ic:"chat",t:"متواصل",d:"مراسلة مدرب",r:"msg",n:1,on:true},{id:"lvl5",ic:"trophy",t:"صاعد",d:"الوصول إلى المستوى {n}",r:"level",n:5,on:true},{id:"daily7",ic:"flame",t:"يومي",d:"تحقيق الهدف اليومي {n} أيام",r:"daily",n:7,on:true}]};
const XP_LBL={lesson:"إكمال درس",vq:"إجابة صحيحة على سؤال داخل الفيديو (أول محاولة)",lecture:"إكمال محاضرة مسجّلة (المشاهدة حتى النهاية)",quiz:"اجتياز اختبار قصير",assignment:"تسليم واجب",live:"حضور جلسة مباشرة",exam_pass:"نجاح في امتحان شامل",exam_try:"محاولة امتحان شامل",cert:"إصدار شهادة",post:"نشر في المجتمع",enroll:"تفعيل دورة مدفوعة",enroll_free:"التسجيل في دورة مجانية"};
const XP_RULES={streak:"أيام متتالية",enrolled:"عدد الدورات المسجّلة",certs:"عدد الشهادات",perfect:"درجة كاملة في اختبار",subs:"عدد الواجبات المسلّمة",lessons:"عدد الدروس المكتملة",msg:"مراسلة مدرب",level:"المستوى",daily:"أيام تحقيق الهدف اليومي"};
let XPC={...XP_DEF};
const xpMerge=v=>{ v=v||{}; return {...XP_DEF, ...v, pts:{...XP_DEF.pts, ...(v.pts||{})}, levels:Array.isArray(v.levels)&&v.levels.length?v.levels:XP_DEF.levels, badges:Array.isArray(v.badges)&&v.badges.length?v.badges:XP_DEF.badges}; };
const T=t=>typeof t==="number"?t:Date.parse(t);
const fmtD=t=>new Date(T(t)).toLocaleDateString("ar-EG",{day:"numeric",month:"long",year:"numeric"});
const fmtDT=t=>new Date(T(t)).toLocaleString("ar-EG",{weekday:"long",day:"numeric",month:"long",hour:"numeric",minute:"2-digit"});
const fmtT=t=>new Date(T(t)).toLocaleTimeString("ar-EG",{hour:"numeric",minute:"2-digit"});
const ago=t=>{const d=(NOW()-T(t))/1000; if(d<60) return "الآن"; if(d<3600) return "منذ "+AR(Math.floor(d/60))+" دقيقة"; if(d<86400) return "منذ "+AR(Math.floor(d/3600))+" ساعة"; return "منذ "+AR(Math.floor(d/86400))+" يوم";};
const left=ms=>{ if(ms<=0) return "الآن"; const d=Math.floor(ms/DAY),h=Math.floor(ms%DAY/HOUR),m=Math.floor(ms%HOUR/6e4),s=Math.floor(ms%6e4/1e3); return d? `${AR(d)} يوم ${AR(h)} ساعة` : `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`; };
const initials=n=>String(n||"؟").replace(/^د\.\s*/,"").split(" ").filter(Boolean).slice(0,2).map(w=>w[0]).join(" ")||"؟";
const dayKey=d=>{ const x=new Date(d); return x.getFullYear()+"-"+String(x.getMonth()+1).padStart(2,"0")+"-"+String(x.getDate()).padStart(2,"0"); };

/* ============ Supabase (نفس مشروع منصة المحاضر — جداول tr_ فقط) ============ */
const SB_URL="https://xrjzmnnonrlpejyxlkat.supabase.co";
const SB_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhyanptbm5vbnJscGVqeXhsa2F0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0MTkyNjQsImV4cCI6MjExMDk5NTI2NH0.rEQLFvcCHNG99Ctn_RNOWJm2jaT_a33KveWQQsmHnaU";
const sb=supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true}});
const ERR={"Invalid login credentials":"البريد أو كلمة المرور غير صحيحة","User already registered":"هذا البريد مسجّل من قبل. سجّل الدخول بدلاً من ذلك","Email not confirmed":"لم يُؤكَّد البريد بعد. افتح رسالة التأكيد في بريدك","Password should be at least 6 characters":"كلمة المرور 6 أحرف على الأقل","Failed to fetch":"تعذّر الاتصال. تحقّق من الإنترنت"};
const errMsg=e=>{ const m=(e&&(e.message||e.error_description||e))||"خطأ غير معروف"; for(const k in ERR) if(String(m).includes(k)) return ERR[k]; return String(m).replace(/^.*?:\s*/,""); };
async function q(p){ const {data,error}=await p; if(error) throw error; return data; }
/* ============ نصوص البوابة وشعارها قابلة للتعديل من الإدارة ============ */
/* المدير يستبدل أي نص ظاهر (بما فيه صفحة الدخول والواجهة الرئيسية) ويغيّر الشعار، من «إدارة البوابة ← نصوص البوابة وشعارها» */
let TXO={pairs:[],logo:""}, TXR=0;
function txApply(root){ if(!root) return; const P=(TXO.pairs||[]).filter(p=>p&&p[0]&&p[0]!==p[1]);
  if(P.length){ const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT); let n; while((n=w.nextNode())){ const pe=n.parentElement; if(!pe||pe.closest("textarea,script,style,[data-notx]")) continue; let t=n.nodeValue; const o=t; for(const [a,b] of P) if(t.includes(a)) t=t.split(a).join(b||""); if(t!==o) n.nodeValue=t; }
    // نص موزّع على أكثر من عنصر (مثل عنوان فيه جزء ملوّن): يُستبدل العنصر كاملاً إذا طابق نصه النص المطلوب
    root.querySelectorAll&&root.querySelectorAll("h1,h2,h3,h4,p,b,strong,a,button,label,small,span,li,legend,summary,div").forEach(el=>{ if(!el.children.length||el.closest("textarea,[data-notx]")) return; const tc=el.textContent.replace(/\s+/g," ").trim(); if(!tc||tc.length>300) return; for(const [a,b] of P) if(tc===a.replace(/\s+/g," ").trim()&&![...el.children].some(c=>/^(DIV|P|UL|OL|SECTION|ARTICLE|IMG|SVG|INPUT|BUTTON)$/i.test(c.tagName))){ el.textContent=b||""; break; } });
    root.querySelectorAll&&root.querySelectorAll("[placeholder],[title],[aria-label]").forEach(el=>{ if(el.closest("[data-notx]")) return; for(const at of ["placeholder","title","aria-label"]){ const v=el.getAttribute(at); if(!v) continue; let t=v; for(const [a,b] of P) if(t.includes(a)) t=t.split(a).join(b||""); if(t!==v) el.setAttribute(at,t); } }); }
  if(TXO.logo&&root.querySelectorAll) root.querySelectorAll('img[src="img/logo.png"],img[src="./img/logo.png"]').forEach(i=>{ if(!i.closest("[data-notx]")) i.src=TXO.logo; }); }
async function txLoad(){ try{ const r=await q(sb.from("app_settings").select("value").eq("key","tr_texts").maybeSingle()); TXO={pairs:[],logo:"",...((r&&r.value)||{})}; }catch(e){} txApply(document.body); }
new MutationObserver(()=>{ if(TXR) return; TXR=requestAnimationFrame(()=>{ TXR=0; txApply(document.body); }); }).observe(document.documentElement,{childList:true,subtree:true});
txLoad();

function toast(m,k=""){ const el=document.createElement("div"); el.className="toast "+k; el.innerHTML=ico(k==="bad"?"info":k==="ok"?"check":"info")+`<span>${esc(m)}</span>`; $("#toasts").append(el); setTimeout(()=>el.remove(),3800); }
function modal(html,wide){ $("#modal").innerHTML=`<div class="mb"><div class="md ${wide?"w":""}" role="dialog" aria-modal="true">${html}</div></div>`; const f=$("#modal .md input, #modal .md textarea, #modal .md button"); f&&f.focus(); }
function closeModal(){ $("#modal").innerHTML=""; }
async function copy(t){ try{ await navigator.clipboard.writeText(t); toast("تم النسخ","ok"); }catch(e){ modal(`<h2>انسخ النص</h2><p class="muted sm" style="margin:6px 0 10px">لم يسمح المتصفح بالنسخ التلقائي، انسخه يدوياً:</p><input type="text" readonly value="${esc(t)}" onclick="this.select()"><div class="row" style="margin-top:14px"><span class="sp"></span><button class="btn" data-close>تم</button></div>`); } }
const empty=(ic,t,s,btn)=>`<div class="empty">${ico(ic)}<h3 style="color:var(--ink)">${esc(t)}</h3><p class="sm" style="margin-top:4px">${esc(s||"")}</p>${btn||""}</div>`;
const loading=(t="جارٍ التحميل…")=>`<div class="empty"><div class="spin"></div><p class="sm" style="margin-top:10px">${esc(t)}</p></div>`;
async function busy(btn,fn){ const old=btn&&btn.innerHTML; if(btn){ btn.disabled=true; btn.innerHTML=`<span class="spin sm"></span>`; } try{ return await fn(); }catch(e){ toast(errMsg(e),"bad"); console.error(e); }finally{ if(btn&&document.body.contains(btn)){ btn.disabled=false; btn.innerHTML=old; } } }
async function upload(file,folder){ const uid=(await sb.auth.getUser()).data.user.id; const ext=(file.name.split(".").pop()||"bin").toLowerCase().replace(/[^a-z0-9]/g,""); const path=`${uid}/${folder}/${Date.now()}.${ext}`; await q(sb.storage.from("tr-private").upload(path,file,{upsert:false,contentType:file.type||undefined})); return path; }
async function signedUrl(path){ if(!path) return null; const {data}=await sb.storage.from("tr-private").createSignedUrl(path,600); return data&&data.signedUrl; }
document.addEventListener("click",e=>{ if(e.target.classList&&e.target.classList.contains("mb")) closeModal(); });
document.addEventListener("keydown",e=>{ if(e.key==="Escape") closeModal(); });
