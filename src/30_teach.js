/* ============ إدارة بوابة المتدرّب ============ */
const KINDS=[["video","فيديو","video"],["lecture","محاضرة متحركة من منصة المحاضر","play"],["file","ملف PDF","file"],["quiz","اختبار قصير","exam"],["assignment","واجب","task"],["cards","بطاقات مراجعة","cards"],["live","جلسة مباشرة","live"],["link","مراجع وروابط","file"]];
const KN=Object.fromEntries(KINDS.map(k=>[k[0],k]));
const ICONS=["book","pill","heartp","shield","flask","pen","icu","award","users","chart"];
const COLORS=["linear-gradient(135deg,#0b2a5b,#2f6db5)","linear-gradient(135deg,#123a63,#0f7a8a)","linear-gradient(135deg,#3b2a7a,#6b46c1)","linear-gradient(135deg,#0f5132,#2f9e6e)","linear-gradient(135deg,#7a2a2a,#c2552d)","linear-gradient(135deg,#5c3d0a,#b8860b)"];
let CERTOK=false, ME=null, PRO=null, ADMIN=false, READY=false, MSG="";
let COURSES=[], CH={}, ITEMS={}, CONTENT={}, EXAMS={}, PROFS=[], LESSONS=[];

async function loadBase(){
  PRO=await q(sb.from("profiles").select("id,full_name,email,role,approved").eq("id",ME.id).maybeSingle());
  if(!PRO) return false;
  ADMIN=PRO.role==="admin";
  CERTOK=ADMIN||(await q(sb.from("tr_cert_approvers").select("profile_id").eq("profile_id",ME.id)).catch(()=>[])).length>0;
  try{ CMEON=(await q(sb.rpc("tr_cme_global")))!==false; }catch(e){ CMEON=true; } await cmeTexts(); CMEOK=ADMIN||(CMEON&&(await q(sb.from("tr_cme_lecturers").select("profile_id").eq("profile_id",ME.id)).catch(()=>[])).length>0);
  let cq=sb.from("tr_courses").select("*").order("sort").order("created_at");
  if(!ADMIN) cq=cq.eq("instructor",ME.id);
  COURSES=await q(cq);
  PROFS=ADMIN?await q(sb.from("profiles").select("id,full_name,email,role,approved").order("full_name")):[PRO];
  return true;
}
async function loadCourse(id){
  const [ch,it,ex]=await Promise.all([q(sb.from("tr_chapters").select("*").eq("course_id",id).order("sort")),q(sb.from("tr_items").select("*").eq("course_id",id).order("sort").order("created_at")),q(sb.from("tr_exams").select("*").eq("course_id",id).order("created_at"))]);
  CH[id]=ch; ITEMS[id]=it; EXAMS[id]=ex;
  const ids=it.map(i=>i.id); if(ids.length){ const cs=await q(sb.from("tr_item_content").select("*").in("item_id",ids)); cs.forEach(c=>CONTENT[c.item_id]=c); const lc=await q(sb.from("tr_live_cfg").select("*").in("item_id",ids)).catch(()=>[]); lc.forEach(x=>LCFG[x.item_id]=x); }
}
async function loadLessons(){ if(LESSONS.length) return; try{ LESSONS=await q(sb.from("lessons").select("id,title,owner,is_public,duration_min").order("created_at",{ascending:false}).limit(200)); }catch(e){ LESSONS=[]; } }
const profName=id=>(PROFS.find(p=>p.id===id)||{}).full_name||"—";

/* ---------- صيغة الأسئلة ---------- */
const QHELP=`اكتب كل سؤال هكذا (سطر فارغ بين الأسئلة):
س: نص السؤال
- خيار خاطئ
* الخيار الصحيح (يبدأ بنجمة)
- خيار خاطئ
؟ شرح الإجابة (اختياري)`;
function qToText(qs){ return (qs||[]).map(x=>["س: "+x.q,...(x.options||[]).map((o,i)=>(i===+x.answer?"* ":"- ")+o),x.why?"؟ "+x.why:""].filter(Boolean).join("\n")).join("\n\n"); }
function textToQ(t){ const out=[]; for(const blk of String(t||"").split(/\n\s*\n/)){ const ls=blk.split("\n").map(s=>s.trim()).filter(Boolean); if(!ls.length) continue; const x={q:"",options:[],answer:0,why:""}; for(const l of ls){ if(/^س\s*[:：]/.test(l)) x.q=l.replace(/^س\s*[:：]\s*/,""); else if(/^\*/.test(l)){ x.answer=x.options.length; x.options.push(l.replace(/^\*\s*/,"")); } else if(/^-/.test(l)) x.options.push(l.replace(/^-\s*/,"")); else if(/^[؟?]/.test(l)) x.why=l.replace(/^[؟?]\s*/,""); else if(!x.q) x.q=l; } if(x.q&&x.options.length>=2) out.push(x); else throw new Error("سؤال غير مكتمل: «"+(x.q||ls[0]).slice(0,40)+"» — يحتاج نص السؤال وخيارين على الأقل"); } return out; }
const pairsToText=(arr,a,b)=>(arr||[]).map(x=>Array.isArray(x)?x.join(" | "):`${x[a]||""} | ${x[b]||""}`).join("\n");
const textToPairs=t=>String(t||"").split("\n").map(s=>s.split("|").map(x=>x.trim())).filter(x=>x[0]&&x[1]);
const toLocal=v=>{ if(!v) return ""; const d=new Date(v); d.setMinutes(d.getMinutes()-d.getTimezoneOffset()); return d.toISOString().slice(0,16); };
const fromLocal=v=>v?new Date(v).toISOString():null;

/* ---------- shell ---------- */
function nav(){ const n=[["المحتوى",[["courses","grid","الدورات"],["students","users","الطلاب المسجّلون"],["grading","task","تصحيح الواجبات"],["messages","chat","رسائل الطلاب"]]]]; if(CERTOK) n[0][1].push(["certs","award","اعتماد الشهادات"]); if(ADMIN) n.push(["الإدارة",[["cme","award","الساعات المعتمدة CME"],["texts","pen","نصوص البوابة وشعارها"],["orders","bag","طلبات الدفع"],["payments","shield","وسائل الدفع"],["coupons","gift","الكوبونات"],["xp","trophy","التحفيز والنقاط"]]]); return n; }
function shell(route,body,anim){
  return `<header class="top"><div class="in">
   <a class="lg" href="./" aria-label="بوابة المتدرّب"><img src="img/logo.png" alt="شعار ICMPSR"></a>
   <a class="brand" href="#courses"><b>${ADMIN?"إدارة بوابة المتدرّب":"لوحة المحاضر"}</b><small>${ADMIN?"الدورات والطلاب والدفع والشهادات":"دوراتك وطلابك في بوابة المتدرّب"} · قسم التدريب والتعليم المستمر<i>International Center for Medical and Pharmaceutical Studies and Research</i></small></a>
   <div class="acts"><a class="btn ghost sm hide-s" href="./" target="_blank">${ico("eye")}بوابة المتدرّب</a><button class="av" data-act="logout" title="تسجيل الخروج" aria-label="تسجيل الخروج">${esc(initials(PRO.full_name))}</button></div>
  </div></header>
  <div class="shell"><aside class="side" aria-label="القائمة">
   <div class="me"><span class="av">${esc(initials(PRO.full_name))}</span><div style="flex:1"><b>${esc(PRO.full_name||PRO.email)}</b><span>${ADMIN?"مدير المنصة":"محاضر"}</span></div></div>
   ${nav().map(([g,items])=>`<div class="navg">${g}</div>`+items.map(([r,ic,t])=>`<a class="nl ${route===r?"on":""}" href="#${r}">${ico(ic)}${t}</a>`).join("")).join("")}
   <button class="nl" data-act="logout" style="width:100%;border:0;background:none;cursor:pointer;margin-top:10px">${ico("out")}تسجيل الخروج</button>
  </aside><main><div class="${anim?"view":""}">${body}</div><p class="foot">© 2026 ICMPSR · قسم التدريب والتعليم المستمر</p></main></div>
  <nav class="bnav" aria-label="التنقل السفلي">${[["courses","grid","الدورات"],["students","users","الطلاب"],["grading","task","الواجبات"],["messages","chat","الرسائل"]].map(([r,i,t])=>`<a href="#${r}" class="${route===r?"on":""}">${ico(i)}${t}</a>`).join("")}<button data-act="more">${ico("menu")}المزيد</button></nav>`;
}

/* الجلسة المباشرة في الدورة المعتمدة: إعدادات الحضور ولوحة المحاضر */
const LCFG={};
function cmeLiveFields(it){ if(it.kind!=="live"||!CMEON) return ""; const ch=Object.values(CH).flat().find(x=>x.id===it.chapter_id); const c=ch&&COURSES.find(x=>x.id===ch.course_id); if(!c||!c.cme_on) return "";
  const g=LCFG[it.id]||{};
  return `<fieldset class="cme-fs"><legend><span class="cme-tag">CME</span> حضور الجلسة المعتمدة</legend><div class="grid g2" style="gap:0 14px">
   <div><label class="f" for="lvnet">صافي الوقت العلمي بالدقائق (دون الاستراحات)</label><input type="number" id="lvnet" min="1" value="${g.net_min??(it.duration_min||"")}"></div>
   <div><label class="f" for="lvpct">نسبة الحضور المطلوبة %</label><select id="lvpct">${[80,85,90,100].map(p=>`<option ${(+g.att_pct||80)===p?"selected":""}>${p}</option>`).join("")}</select></div>
   <div><label class="f" for="lvchk">عدد أسئلة التحقق العشوائية</label><input type="number" id="lvchk" min="0" max="10" value="${g.checks??3}"></div>
   <div><label class="f" for="lvwin">مهلة التقييم بعد البث (ساعة)</label><select id="lvwin">${[24,48,72,96,168].map(h=>`<option value="${h}" ${(+g.window_h||72)===h?"selected":""}>${h}</option>`).join("")}</select></div></div>
   <p class="xs muted">يُحتسب الحضور من صفحة الحضور في البوابة (نبض كل 30 ثانية داخل زمن الجلسة)، وتظهر أسئلة التحقق في أوقات عشوائية ومهلة الإجابة 3 دقائق. يمكنك أيضاً إطلاق سؤال فوري من «لوحة الحضور».</p></fieldset>`; }
async function cmeLiveSave(iid){ if(!$("#lvnet")) return; await q(sb.from("tr_live_cfg").upsert({item_id:iid,net_min:+$("#lvnet").value||null,att_pct:+$("#lvpct").value||80,checks:Math.max(0,Math.min(10,+$("#lvchk").value||0)),window_h:+$("#lvwin").value||72})); }
async function liveBoard(iid){ let b; try{ b=await q(sb.rpc("tr_live_board",{p_item:iid})); }catch(e){ toast(errMsg(e),"bad"); return; } const it=Object.values(ITEMS).flat().find(x=>x.id===iid)||{};
  const rows=(b.rows||[]).filter(r=>r.ev);
  modal(`<div class="row"><h2 style="flex:1">لوحة الحضور · ${esc(it.title||"")}</h2><button class="ib" data-close aria-label="إغلاق">${ico("x")}</button></div>
   <form id="lvpush" data-i="${iid}" class="box" style="margin-top:10px;border-style:solid"><b>إطلاق سؤال تحقق الآن</b><input type="text" id="lvq" placeholder="السؤال (مثال: ما الجرعة القصوى التي ذُكرت قبل قليل؟)" style="margin-top:6px"><textarea id="lvo" placeholder="الخيارات: سطر لكل خيار (اتركها فارغة لزر «أنا حاضر وأتابع»)" style="min-height:60px;margin-top:6px"></textarea><div class="row" style="margin-top:6px"><span class="xs muted">يظهر للمتدرّبين خلال 15 ثانية، ومهلة الإجابة 3 دقائق.</span><span class="sp"></span><button class="btn gold sm">إطلاق</button></div></form>
   <p class="sm muted" style="margin-top:10px">أسئلة ظهرت حتى الآن: ${AR(b.checks||0)}</p>
   <div class="list" style="margin-top:6px">${rows.length?rows.map(r=>{ const e=r.ev; return `<div class="li"><span class="ic">${ico("users")}</span><div style="flex:1"><b>${esc(r.name)}</b><span class="xs muted">حضور ${AR(Math.round(e.secs/60))} من ${AR(Math.round(e.need/60))} دقيقة · أسئلة ${AR(e.answered)}/${AR(e.checks_due)}</span></div><span class="tag ${e.ok?"t-ok":"t-warn"}">${e.ok?"مستوفٍ":"غير مستوفٍ"}</span></div>`; }).join(""):`<p class="muted sm">لا يوجد متدرّبون مسجّلون.</p>`}</div>
   <div class="row" style="margin-top:10px"><span class="sp"></span><button class="btn ghost sm" data-lvboard="${iid}">تحديث</button></div>`,1); }
document.addEventListener("click",e=>{ const t=e.target.closest("[data-lvboard]"); if(!t) return; e.preventDefault(); liveBoard(t.dataset.lvboard); });
document.addEventListener("submit",async e=>{ const f=e.target; if(f.id!=="lvpush") return; e.preventDefault(); e.stopImmediatePropagation(); const btn=f.querySelector("button");
  const opts=$("#lvo").value.split("\n").map(s=>s.trim()).filter(Boolean);
  await busy(btn,async()=>{ await q(sb.rpc("tr_live_push",{p_item:f.dataset.i,p_q:$("#lvq").value.trim(),p_options:opts})); toast("أُطلق السؤال للمتدرّبين","ok"); liveBoard(f.dataset.i); }); },true);
/* نصوص المسار المعتمد (يعدّلها المدير حسب لوائح الجهة المانحة) */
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
 wallet_title:"محفظة الساعات المعتمدة",wallet_desc:"ساعات التعليم الطبي المستمر (CME) المعتمدة لك، مع كشف سنوي لتقديمه عند تجديد الترخيص",stmt_doc:"كشف حساب ساعات التعليم الطبي المستمر (CME)",coi_decl:"أقر أنا المحاضر/المعد للمادة العلمية بأن محتوى هذه الدورة قد أُعد بناءً على أحدث الأدلة والبراهين العلمية المعتمدة (Evidence-Based Medicine)، وبعيداً عن أي تحيز تجاري أو ترويجي لأي منتج دوائي أو جهاز طبي.",coi_opt_no:"أقر بعدم وجود أي علاقة مالية أو استشارية أو رعاية لي أو لأي من أفراد أسرتي من الدرجة الأولى مع أي جهة تجارية ذات صلة بموضوع هذه الدورة خلال الـ24 شهراً الماضية.",coi_opt_yes:"أقر بوجود علاقة مالية/استشارية مع الجهات المذكورة أدناه، وأتعهد بألا يؤثر ذلك على الموضوعية العلمية للمحتوى المقدم.",path_note:"المسار المعتمد يُلزم المتدرّب بالبوابات الأربع (بيان الاستقلالية، إتمام المحتوى بمشاهدة الفيديو كاملاً 100٪ دون تقديم، الاختبار البعدي، استبيان الجودة)، وتُضاف الساعات لمحفظته بعد اعتماد شهادته."};
const CMEL0={st1:"البوابة ١: الاسم",st1d:"البوابة ١: الوصف",st2:"البوابة ٢: الاسم",st2d:"البوابة ٢: الوصف",st3:"البوابة ٣: الاسم",st4:"البوابة ٤: الاسم",st5:"البوابة ٥: الاسم",st5d:"البوابة ٥: الوصف",stmt_title:"عنوان بيان الاستقلالية",stmt_sub:"العنوان الفرعي للبيان",stmt_intro:"مقدمة البيان",fund_label:"عنوان حالة التمويل",fund_self:"نص التمويل الذاتي",fund_grant:"نص المنحة — {grant} مكان اسم الجهة",coi_label:"عنوان حالة المحاضرين",coi_head:"تمهيد إقرارات المحاضرين",coi_none:"عرض إقرار «لا يوجد»",coi_has:"عرض إقرار «يوجد إفصاح» — {details} مكان التفاصيل",coi_missing:"عند عدم توقيع المحاضر",priv_label:"عنوان حماية الخصوصية",privacy:"نص حماية الخصوصية",ack_btn:"زر الموافقة الإلزامي",acked:"تأكيد الإقرار",prof_need:"تنبيه إكمال ملف الممارس",content_note:"تنبيه إتمام المحتوى",exam_note:"تنبيه الاختبار البعدي — {pass} مكان النسبة",sv_title:"عنوان الاستبيان",sv_note:"ملاحظة الاستبيان",q1:"سؤال الاستبيان ١",q2:"سؤال الاستبيان ٢",q3:"سؤال الاستبيان ٣",q4:"سؤال الاستبيان ٤",scale:"شرح مقياس التقييم",q5:"سؤال التحيز التجاري",q6:"سؤال تغيير الممارسة",q7:"سؤال الملاحظات",done_title:"عند إتمام البوابات",pending:"الشهادة بانتظار الاعتماد",prof_title:"عنوان بيانات الممارس",prof_note:"ملاحظة بيانات الممارس",wallet_title:"عنوان محفظة الساعات",wallet_desc:"وصف المحفظة",stmt_doc:"عنوان كشف الحساب المطبوع",coi_decl:"إقرار المحاضر: النص الرئيسي",coi_opt_no:"إقرار المحاضر: خيار «لا يوجد»",coi_opt_yes:"إقرار المحاضر: خيار «يوجد إفصاح»",path_note:"شرح المسار المعتمد في نموذج الدورة"};
let CMET={...CMET0}; const CT=(k,v)=>{ let t=String(CMET[k]??CMET0[k]??""); if(v) for(const x in v) t=t.split("{"+x+"}").join(v[x]); return t; };
async function cmeTexts(){ try{ const r=await q(sb.from("app_settings").select("value").eq("key","cme_texts").maybeSingle()); CMET={...CMET0,...Object.fromEntries(Object.entries((r&&r.value)||{}).filter(([,v])=>String(v||"").trim()))}; }catch(e){} }
function cmeTextsEditor(){ return `<details class="card pad" style="margin-top:14px" data-notx><summary style="cursor:pointer"><b>✏️ نصوص المسار المعتمد</b> <small class="muted">عدّلها حسب لوائح الجهة المانحة؛ الخانة الفارغة تعيد النص الافتراضي</small></summary>
  <form id="cmetf" class="grid" style="gap:10px;margin-top:10px">${Object.keys(CMET0).map(k=>`<div><label class="f" for="ct_${k}">${esc(CMEL0[k]||k)}</label><textarea id="ct_${k}" data-ck="${k}" style="min-height:${CMET0[k].length>90?80:44}px">${esc(CMET[k]!==CMET0[k]?CMET[k]:"")}</textarea><span class="xs muted">الافتراضي: ${esc(CMET0[k])}</span></div>`).join("")}
  <div class="row"><span class="sp"></span><button class="btn gold">حفظ النصوص</button></div></form></details>`; }
document.addEventListener("submit",async e=>{ const f=e.target; if(f.id!=="cmetf") return; e.preventDefault(); e.stopImmediatePropagation(); const btn=f.querySelector("button");
  const v={}; f.querySelectorAll("[data-ck]").forEach(t=>{ const x=t.value.trim(); if(x) v[t.dataset.ck]=x; });
  await busy(btn,async()=>{ await q(sb.from("app_settings").upsert({key:"cme_texts",value:v,updated_at:new Date().toISOString()})); await cmeTexts(); toast("حُفظت نصوص المسار المعتمد، وتظهر للمتدرّبين فوراً","ok"); render(); }); },true);
/* محرر نصوص البوابة وشعارها (للمدير) */
let TXE=null;
/* ---------- التحفيز والنقاط (للمدير) ---------- */
let XPA=null, RWA=null; const XP_ICS=["flame","book","award","exam","task","check","trophy","chat","star","heart","bell","video","play","gift","shield","user"];
function vXpAdmin(){ if(!ADMIN) return empty("lock","للمدير فقط","");
  if(!XPA){ Promise.all([q(sb.from("tr_xp_cfg").select("value").eq("id",1).maybeSingle()).catch(()=>null), q(sb.from("tr_rewards").select("*").order("cost")).catch(()=>[])]).then(([c,r])=>{ XPA=xpMerge(c&&c.value); RWA=r||[]; render(); }); return loading(); }
  const C=XPA;
  return `<div class="ph"><div><h1>التحفيز والنقاط</h1><p>نقاط كل نشاط، والمستويات، والشارات، والهدف اليومي، والمكافآت، وفصل الدورات المعتمدة. يُطبَّق فوراً على كل المتدرّبين.</p></div></div>
  <form id="xpf" class="stack" style="gap:14px">
   <div class="card pad stack" style="gap:10px"><label class="row" style="gap:8px"><input type="checkbox" id="xpOn" ${C.on!==false?"checked":""} style="width:auto"> تشغيل نظام النقاط والإنجازات</label>
    <label class="row" style="gap:8px"><input type="checkbox" id="xpVq" ${C.vq_on!==false?"checked":""} style="width:auto"> تشغيل الأسئلة التفاعلية داخل الفيديو (عند إيقافها لا تظهر الأسئلة ولا تُمنح نقاطها)</label>
    <label class="f" for="xpCme">الدورات المعتمدة (CME)</label><select id="xpCme"><option value="separate"${C.cme==="separate"?" selected":""}>نقاط منفصلة ولوحة متصدرين خاصة (لا تدخل في الترتيب العام ولا في المكافآت)</option><option value="exclude"${C.cme==="exclude"?" selected":""}>مستثناة من النقاط كلياً</option><option value="same"${C.cme==="same"?" selected":""}>مثل الدورات الاعتيادية</option></select>
    <div class="row" style="gap:10px;flex-wrap:wrap"><label class="f" style="flex:1 1 180px">نقاط كل مستوى<input type="number" id="xpLx" min="50" value="${+C.level_xp||500}"></label><label class="f" style="flex:1 1 180px">الهدف اليومي (عدد الأنشطة)<input type="number" id="xpDaily" min="1" max="20" value="${+C.daily||3}"></label></div>
    <label class="f" for="xpLv">أسماء المستويات بالترتيب (سطر لكل مستوى؛ ما بعد الأخير يأخذ آخر اسم)</label><textarea id="xpLv" rows="4">${esc((C.levels||[]).join("\n"))}</textarea></div>
   <div class="card pad"><h3>نقاط كل نشاط</h3><p class="xs muted">ضع 0 لإيقاف النقاط على نشاط معيّن.</p><div class="scroll"><table class="xpt"><tbody>${Object.keys(XP_LBL).map(k=>`<tr><td>${XP_LBL[k]}</td><td style="width:120px"><input type="number" min="0" data-pk="${k}" value="${+C.pts[k]||0}"></td></tr>`).join("")}</tbody></table></div></div>
   <div class="card pad"><div class="row"><h3 style="flex:1">الشارات</h3><button type="button" class="btn sm ghost" data-xpb="add">+ شارة</button></div><p class="xs muted">في الوصف اكتب {n} ليظهر الرقم المطلوب.</p><div class="scroll"><table class="xpt"><thead><tr><th>مفعّلة</th><th>الاسم</th><th>الوصف</th><th>الشرط</th><th>العدد</th><th>الأيقونة</th><th></th></tr></thead><tbody>${(C.badges||[]).map((b,i)=>`<tr data-bi="${i}"><td><input type="checkbox" data-bf="on" ${b.on!==false?"checked":""} style="width:auto"></td><td><input data-bf="t" value="${esc(b.t||"")}"></td><td><input data-bf="d" value="${esc(b.d||"")}"></td><td><select data-bf="r">${Object.entries(XP_RULES).map(([k,n])=>`<option value="${k}"${k===b.r?" selected":""}>${n}</option>`).join("")}</select></td><td style="width:90px"><input type="number" min="1" data-bf="n" value="${+b.n||1}"></td><td><select data-bf="ic">${XP_ICS.map(x=>`<option${x===b.ic?" selected":""}>${x}</option>`).join("")}</select></td><td><button type="button" class="btn sm ghost" data-xpb="del" data-i="${i}">${ico("x")}</button></td></tr>`).join("")}</tbody></table></div></div>
   <div class="row"><button class="btn gold">حفظ إعدادات التحفيز</button><button type="button" class="btn ghost" data-xpb="def">القيم الافتراضية</button></div></form>
  <div class="card pad" style="margin-top:16px"><h3>المكافآت (تُستبدل بالنقاط)</h3><div class="stack" style="gap:8px;margin-top:10px">${RWA.map(r=>`<form class="row rwf" data-id="${esc(r.id)}" style="gap:8px;flex-wrap:wrap"><input value="${esc(r.title)}" style="flex:2 1 220px" aria-label="المكافأة"><input type="number" min="1" value="${r.cost}" style="max-width:120px" aria-label="النقاط"><input value="${esc(r.coupon||"")}" placeholder="كود كوبون مرتبط (اختياري)" style="max-width:200px;direction:ltr"><label class="row sm" style="gap:6px"><input type="checkbox" ${r.active?"checked":""} style="width:auto"> مفعّلة</label><button class="btn sm">حفظ</button></form>`).join("")}
   <form id="rwnf" class="row" style="gap:8px;flex-wrap:wrap;border-top:1px dashed var(--line);padding-top:10px"><input id="rwT" placeholder="مكافأة جديدة، مثل: خصم 20% على دورة" style="flex:2 1 220px" required><input type="number" id="rwC" min="1" placeholder="النقاط" style="max-width:120px" required><input id="rwK" placeholder="كود كوبون (اختياري)" style="max-width:200px;direction:ltr"><button class="btn sm gold">إضافة</button></form></div></div>`; }
function xpRead(){ const C={...XPA}; C.on=$("#xpOn").checked; C.vq_on=$("#xpVq").checked; C.cme=$("#xpCme").value; C.level_xp=Math.max(50,+$("#xpLx").value||500); C.daily=Math.max(1,+$("#xpDaily").value||3); C.levels=$("#xpLv").value.split("\n").map(x=>x.trim()).filter(Boolean);
  C.pts={}; document.querySelectorAll("[data-pk]").forEach(i=>C.pts[i.dataset.pk]=Math.max(0,+i.value||0));
  C.badges=[...document.querySelectorAll("[data-bi]")].map((tr,i)=>{ const g=k=>tr.querySelector(`[data-bf="${k}"]`); return {id:(XPA.badges[i]||{}).id||("b"+Date.now()+i), on:g("on").checked, t:g("t").value.trim(), d:g("d").value.trim(), r:g("r").value, n:Math.max(1,+g("n").value||1), ic:g("ic").value}; }).filter(b=>b.t); return C; }
document.addEventListener("click",e=>{ const t=e.target.closest("[data-xpb]"); if(!t||!XPA) return; e.preventDefault(); e.stopImmediatePropagation(); const a=t.dataset.xpb; XPA=xpRead();
  if(a==="add") XPA.badges.push({id:"b"+Date.now(),on:true,t:"شارة جديدة",d:"إكمال {n} دروس",r:"lessons",n:5,ic:"star"});
  else if(a==="del") XPA.badges.splice(+t.dataset.i,1); else if(a==="def"){ XPA=xpMerge({}); } render(); });
document.addEventListener("submit",async e=>{ const f=e.target; if(!(f.id==="xpf"||f.id==="rwnf"||f.classList.contains("rwf"))) return; e.preventDefault(); e.stopImmediatePropagation(); const btn=f.querySelector("button:not([type=button])");
  if(f.id==="xpf"){ const C=xpRead(); await busy(btn,async()=>{ await q(sb.from("tr_xp_cfg").upsert({id:1,value:C,updated_at:new Date().toISOString()})); XPA=C; toast("حُفظت إعدادات التحفيز وتُطبَّق على كل المتدرّبين","ok"); }); return; }
  if(f.id==="rwnf"){ await busy(btn,async()=>{ await q(sb.from("tr_rewards").insert({id:"r"+Date.now().toString(36),title:$("#rwT").value.trim(),cost:+$("#rwC").value,coupon:$("#rwK").value.trim()||null,active:true})); XPA=null; toast("أُضيفت المكافأة","ok"); render(); }); return; }
  const [ti,co,cp,ac]=f.querySelectorAll("input"); await busy(btn,async()=>{ await q(sb.from("tr_rewards").update({title:ti.value.trim(),cost:+co.value,coupon:cp.value.trim()||null,active:ac.checked}).eq("id",f.dataset.id)); toast("حُفظت المكافأة","ok"); }); });
function vTexts(){ if(!ADMIN) return empty("lock","للمدير فقط","");
  if(!TXE) TXE={pairs:(TXO.pairs||[]).map(p=>[...p]),logo:TXO.logo||""};
  return `<div data-notx><div class="ph"><div><h1>نصوص البوابة وشعارها</h1><p>غيّر أي نص يظهر في بوابة المتدرّب ولوحة المحاضر، بما فيها صفحة تسجيل الدخول والواجهة الرئيسية، وغيّر الشعار. انسخ النص كما يظهر في الصفحة، واكتب بديله.</p></div></div>
   <div class="card pad"><h3>الشعار</h3><div class="row" style="gap:10px;margin-top:8px;flex-wrap:wrap"><img src="${esc(TXE.logo||"img/logo.png")}" alt="" style="height:64px;width:auto;border-radius:12px;background:var(--soft)"><label class="btn gold sm" style="cursor:pointer">رفع شعار جديد<input type="file" id="txlogo" accept="image/png,image/jpeg,image/webp" hidden></label>${TXE.logo?`<button type="button" class="btn ghost sm" data-txlogo="0">العودة للشعار الأصلي</button>`:""}</div><p class="xs muted" style="margin-top:6px">يُستبدل في صفحة الدخول والشريط العلوي وكل مكان يظهر فيه شعار البوابة.</p></div>
   <div class="card pad" style="margin-top:14px"><h3>استبدال النصوص</h3><p class="xs muted">يُستبدل النص في كل مكان يظهر فيه حرفياً. اترك البديل فارغاً لإخفاء النص.</p>
    <div class="grid" style="gap:8px;margin-top:8px">${TXE.pairs.map((p,i)=>`<div class="grid g2" style="gap:8px;align-items:start;border:1px solid var(--s2);border-radius:12px;padding:8px"><textarea data-txa="${i}" placeholder="النص الحالي كما يظهر" style="min-height:48px">${esc(p[0])}</textarea><div class="row" style="gap:6px;align-items:start"><textarea data-txb="${i}" placeholder="النص البديل" style="min-height:48px;flex:1">${esc(p[1]||"")}</textarea><button type="button" class="ib" data-txdel="${i}" aria-label="حذف">${ico("x")}</button></div></div>`).join("")||`<p class="muted sm">لا توجد استبدالات بعد.</p>`}</div>
    <div class="row" style="margin-top:10px"><button type="button" class="btn ghost sm" data-txadd="1">+ إضافة نص</button><span class="sp"></span><button type="button" class="btn gold" data-txsave="1">حفظ النصوص والشعار</button></div></div>
   ${cmeTextsEditor()}</div>`; }
document.addEventListener("input",e=>{ const t=e.target; if(!TXE) return; if(t.dataset.txa) TXE.pairs[+t.dataset.txa][0]=t.value; if(t.dataset.txb) TXE.pairs[+t.dataset.txb][1]=t.value; });
document.addEventListener("click",async e=>{ const t=e.target.closest("[data-txadd],[data-txdel],[data-txsave],[data-txlogo]"); if(!t||!TXE) return; e.preventDefault();
  if(t.dataset.txadd){ TXE.pairs.push(["",""]); render(); return; }
  if(t.dataset.txdel){ TXE.pairs.splice(+t.dataset.txdel,1); render(); return; }
  if(t.dataset.txlogo==="0"){ TXE.logo=""; render(); return; }
  if(t.dataset.txsave){ const v={pairs:TXE.pairs.map(p=>[String(p[0]||"").trim(),String(p[1]||"").trim()]).filter(p=>p[0]),logo:TXE.logo||""};
    await busy(t,async()=>{ await q(sb.from("app_settings").upsert({key:"tr_texts",value:v,updated_at:new Date().toISOString()})); TXO=v; TXE=null; toast("حُفظت النصوص والشعار، وتظهر للجميع فوراً","ok"); location.reload(); }); } });
document.addEventListener("change",async e=>{ const t=e.target; if(t.id!=="txlogo"||!t.files[0]) return; const f=t.files[0]; if(f.size>4*1024*1024){ toast("حجم الشعار أكبر من 4 ميغابايت","bad"); return; }
  try{ const path=`${ME.id}/brand/portal-logo-${Date.now()}.${(f.type.split("/")[1]||"png").replace("jpeg","jpg")}`; await q(sb.storage.from("audio").upload(path,f,{contentType:f.type,upsert:true})); TXE.logo=sb.storage.from("audio").getPublicUrl(path).data.publicUrl; toast("رُفع الشعار؛ اضغط «حفظ النصوص والشعار»","ok"); render(); }catch(err){ toast(errMsg(err),"bad"); } });
/* معايير الاعتماد: يشدّدها المدير أو يخففها */
let CMER=null; const CMER0={video_pct:100,reg_video_pct:100,no_seek:true,active_only:true,checks:"all",req_profile:true,req_ack:true,req_survey:true};
function cmeRulesCard(){ if(!CMER){ q(sb.rpc("tr_cme_rules")).then(r=>{ CMER={...CMER0,...(r||{})}; render(); }).catch(()=>{ CMER={...CMER0}; render(); }); return `<div class="card pad" style="margin-top:14px">${loading()}</div>`; }
  const R=CMER, sel=(id,v,opts)=>`<select id="${id}">${opts.map(([k,t])=>`<option value="${k}" ${String(v)===String(k)?"selected":""}>${t}</option>`).join("")}</select>`, ck=(id,v,t,d)=>`<label class="row" style="cursor:pointer;gap:8px;align-items:flex-start;margin-top:8px"><input type="checkbox" id="${id}" ${v?"checked":""} style="width:20px;height:20px;margin-top:2px"><div><b>${t}</b><p class="xs muted">${d}</p></div></label>`;
  return `<form id="cmerf" class="card pad" style="margin-top:14px" data-notx><h3>معايير الاعتماد</h3><p class="xs muted">القيم الافتراضية هي الأشد. خفّفها حسب لوائح الجهة المانحة أو طبيعة الدورة، وتُطبَّق فوراً على كل المتدرّبين.</p>
   <div class="grid g2" style="gap:0 14px"><div><label class="f" for="rvp">مشاهدة فيديو المحاضرة في الدورات المعتمدة</label>${sel("rvp",R.video_pct,[[100,"100٪ (كامل)"],[95,"95٪"],[90,"90٪"],[80,"80٪"]])}</div>
    <div><label class="f" for="rrp">مشاهدة فيديو المحاضرة في الدورات الاعتيادية</label>${sel("rrp",R.reg_video_pct,[[100,"100٪ (كامل)"],[90,"90٪"],[80,"80٪"],[70,"70٪"],[50,"50٪"]])}</div>
    <div><label class="f" for="rck">أسئلة التحقق في الجلسات المباشرة المعتمدة</label>${sel("rck",R.checks,[["all","الإجابة عن كل الأسئلة"],["most","الإجابة عن 80٪ منها"],["none","غير مشروطة (للتفاعل فقط)"]])}</div></div>
   ${ck("rns",R.no_seek,"منع التقديم في فيديو الدورات المعتمدة","عند الإلغاء يستطيع المتدرّب القفز داخل الفيديو، ويبقى شرط وقت المشاهدة.")}
   ${ck("rao",R.active_only,"احتساب المشاهدة والصفحة نشطة فقط","عند الإلغاء يُحتسب التشغيل ولو كانت الصفحة في الخلفية.")}
   ${ck("rpf",R.req_profile,"إلزام بيانات الممارس الصحي","الاسم الرباعي ورقم الترخيص والفئة والتخصص قبل إصدار الساعات.")}
   ${ck("rak",R.req_ack,"إلزام إقرار بيان الاستقلالية قبل بدء الدورة","عند الإلغاء يبقى البيان معروضاً للاطلاع دون زر موافقة إلزامي.")}
   ${ck("rsv",R.req_survey,"إلزام استبيان تقييم الجودة","عند الإلغاء يصبح الاستبيان اختيارياً ولا يوقف إصدار الشهادة.")}
   <div class="row" style="margin-top:12px"><button type="button" class="btn ghost sm" data-cmerdef="1">إعادة الأشد (الافتراضي)</button><span class="sp"></span><button class="btn gold">حفظ المعايير</button></div></form>`; }
document.addEventListener("click",e=>{ const t=e.target.closest("[data-cmerdef]"); if(!t) return; e.preventDefault(); CMER={...CMER0}; render(); });
document.addEventListener("submit",async e=>{ const f=e.target; if(f.id!=="cmerf") return; e.preventDefault(); e.stopImmediatePropagation(); const btn=f.querySelector("button.gold");
  const v={video_pct:+$("#rvp").value,reg_video_pct:+$("#rrp").value,checks:$("#rck").value,no_seek:$("#rns").checked,active_only:$("#rao").checked,req_profile:$("#rpf").checked,req_ack:$("#rak").checked,req_survey:$("#rsv").checked};
  await busy(btn,async()=>{ await q(sb.from("app_settings").upsert({key:"cme_rules",value:v,updated_at:new Date().toISOString()})); CMER=v; toast("حُفظت معايير الاعتماد، وتُطبَّق فوراً","ok"); render(); }); },true);
/* تحكم المدير: تفعيل نظام CME عامّاً، وتحديد المحاضرين المخوّلين بإنشاء دورات بالمسار المعتمد */
let CMEON=true, CMEOK=false, CMEL=null;
function vCmeAdmin(){ if(!ADMIN) return empty("lock","للمدير فقط","");
  if(!CMEL){ q(sb.from("tr_cme_lecturers").select("profile_id")).then(r=>{ CMEL=r.map(x=>x.profile_id); render(); }).catch(e=>toast(errMsg(e),"bad")); return loading(); }
  const L=PROFS.filter(p=>p.approved&&p.role!=="admin");
  return `<div class="ph"><div><h1><span class="cme-tag">CME</span> الساعات المعتمدة</h1><p>تحكم في نظام ساعات التعليم الطبي المستمر: تشغيله لكل المنصة، ومن يحق له من المحاضرين إنشاء دورات بالمسار المعتمد.</p></div></div>
  <div class="card pad"><label class="row" style="cursor:pointer;gap:10px"><input type="checkbox" id="cmeglob" ${CMEON?"checked":""} style="width:22px;height:22px"><div><b>تفعيل نظام الساعات المعتمدة (CME) في المنصة</b><p class="xs muted">عند الإيقاف تعمل كل الدورات بالمسار الاعتيادي للمحاضرين والمتدرّبين، وتبقى إعدادات الدورات المعتمدة محفوظة لحين إعادة التفعيل. الساعات المضافة سابقاً تبقى في محافظ المتدرّبين.</p></div></label></div>
  <div class="card pad" style="margin-top:14px;${CMEON?"":"opacity:.55"}"><h3>المحاضرون المخوّلون بالمسار المعتمد</h3><p class="xs muted">المحاضر المخوّل يرى عند إنشاء الدورة خيار «مسار معتمد CME أو مسار اعتيادي» ويضبط إعدادات اعتمادها. غير المخوّل ينشئ دورات اعتيادية فقط. المدير يستطيع دائماً جعل أي دورة معتمدة.</p>
   <div class="list" style="margin-top:8px">${L.length?L.map(p=>`<label class="li" style="cursor:pointer"><input type="checkbox" data-cmel="${p.id}" ${CMEL.includes(p.id)?"checked":""} style="width:20px;height:20px"><div style="flex:1"><b>${esc(p.full_name||p.email)}</b><span class="xs muted" style="direction:ltr">${esc(p.email||"")}</span></div><span class="tag ${CMEL.includes(p.id)?"t-ok":""}">${CMEL.includes(p.id)?"مخوّل":"اعتيادي فقط"}</span></label>`).join(""):`<p class="muted sm">لا يوجد محاضرون مفعّلون بعد.</p>`}</div></div>${cmeRulesCard()}<div data-notx>${cmeTextsEditor()}</div>`; }
document.addEventListener("change",async e=>{ const t=e.target;
  if(t.id==="cmeglob"){ const v=t.checked; try{ await q(sb.from("app_settings").upsert({key:"cme_system",value:{on:v},updated_at:new Date().toISOString()})); CMEON=v; toast(v?"فُعّل نظام الساعات المعتمدة":"أُوقف نظام الساعات المعتمدة؛ كل الدورات بالمسار الاعتيادي","ok"); render(); }catch(err){ t.checked=!v; toast(errMsg(err),"bad"); } return; }
  if(t.dataset&&t.dataset.cmel){ const id=t.dataset.cmel, v=t.checked; try{ if(v) await q(sb.from("tr_cme_lecturers").insert({profile_id:id,added_by:ME.id})); else await q(sb.from("tr_cme_lecturers").delete().eq("profile_id",id)); CMEL=v?[...CMEL,id]:CMEL.filter(x=>x!==id); toast(v?"خُوّل المحاضر بالمسار المعتمد":"أصبح المحاضر بالمسار الاعتيادي فقط","ok"); render(); }catch(err){ t.checked=!v; toast(errMsg(err),"bad"); } return; }
  if(t.name==="cmepath"){ const on=t.value==="cme"; const d=$("#cmedet"); if(d) d.style.display=on?"":"none"; }
});
/* ============ ساعات التعليم الطبي المستمر (CME): إعدادات الاعتماد وإقرار المحاضر ============ */
const COI={}, CMESV={}; let CMEEXP=null;
function cmeForm(c){ const ex=(c.id&&EXAMS[c.id])||[]; const dis="";
  if(!CMEOK||!CMEON&&!ADMIN) return "";
  return `<fieldset class="cme-fs"><legend><span class="cme-tag">CME</span> مسار الدورة</legend>${!CMEON?`<p class="xs" style="color:var(--bad)">نظام الساعات المعتمدة موقوف حالياً من «الساعات المعتمدة CME»، فتعمل كل الدورات بالمسار الاعتيادي.</p>`:""}
   <div class="row" style="gap:16px;flex-wrap:wrap"><label class="row" style="cursor:pointer;gap:6px"><input type="radio" name="cmepath" value="std" ${c.cme_on?"":"checked"} style="width:18px;height:18px"><b>مسار اعتيادي</b></label><label class="row" style="cursor:pointer;gap:6px"><input type="radio" name="cmepath" id="cmeon" value="cme" ${c.cme_on?"checked":""} style="width:18px;height:18px"><b>مسار معتمد بساعات CME</b></label></div>
   <p class="xs muted">${esc(CT("path_note"))}</p>
   <div class="grid g2" id="cmedet" style="gap:0 14px;${c.cme_on?"":"display:none"}">
    <div><label class="f" for="cmeh">عدد الساعات المعتمدة</label><div class="row" style="gap:6px"><input type="number" id="cmeh" min="0.25" max="30" step="0.25" value="${c.cme_hours??""}" ${dis} style="flex:1">${c.id?`<button type="button" class="btn ghost sm" data-cmesug="${c.id}">اقتراح من المحتوى</button>`:""}</div><span class="xs muted" id="cmesugr">كل 60 دقيقة = ساعة، والكسور بالربع ساعة، من 0.25 إلى 30. عدّلها لتطابق خطاب الاعتماد.</span></div>
    <div><label class="f" for="cmep">نسبة النجاح في الاختبار البعدي %</label><input type="number" id="cmep" min="50" max="100" value="${c.cme_pass||75}" ${dis}></div>
    <div><label class="f" for="cmeb">الجهة المانحة للاعتماد</label><input type="text" id="cmeb" value="${esc(c.cme_body||"")}" placeholder="المجلس الطبي الأعلى اليمني" ${dis}></div>
    <div><label class="f" for="cmer">الرقم المرجعي للاعتماد</label><input type="text" id="cmer" dir="ltr" value="${esc(c.cme_ref||"")}" ${dis}></div>
    <div><label class="f" for="cmef">تاريخ الاعتماد / النشر</label><input type="date" id="cmef" value="${c.cme_from||""}" ${dis}></div>
    <div><label class="f" for="cmeu">تاريخ انتهاء صلاحية الاعتماد</label><input type="date" id="cmeu" value="${c.cme_until||""}" ${dis}><span class="xs muted">يُضبط تلقائياً بعد سنتين إن تُرك فارغاً، وتصلك تنبيهات قبل انتهائه بـ60 يوماً.</span></div>
    <div><label class="f" for="cmefd">حالة التمويل</label><select id="cmefd" ${dis}><option value="self" ${c.cme_funding!=="grant"?"selected":""}>ممول ذاتياً من المنصة</option><option value="grant" ${c.cme_funding==="grant"?"selected":""}>منحة تعليمية غير مشروطة</option></select></div>
    <div><label class="f" for="cmeg">الجهة المانحة للمنحة (إن وُجدت)</label><input type="text" id="cmeg" value="${esc(c.cme_grant||"")}" ${dis}></div>
    <div style="grid-column:1/-1"><label class="f" for="cmex">الاختبار البعدي</label><select id="cmex" ${dis}><option value="">أي امتحان شامل منشور في الدورة</option>${ex.map(e=>`<option value="${e.id}" ${c.cme_exam===e.id?"selected":""}>${esc(e.title)}</option>`).join("")}</select></div>
   </div></fieldset>`; }
function cmeRow(){ if(!CMEOK||!$("#cmeon")) return {}; return {cme_on:$("#cmeon").checked,cme_hours:$("#cmeh").value?Math.min(30,Math.max(0.25,Math.round(+$("#cmeh").value*4)/4)):null,cme_pass:+$("#cmep").value||75,cme_body:$("#cmeb").value.trim()||null,cme_ref:$("#cmer").value.trim()||null,cme_from:$("#cmef").value||null,cme_until:$("#cmeu").value||null,cme_funding:$("#cmefd").value,cme_grant:$("#cmeg").value.trim()||null,cme_exam:$("#cmex").value||null}; }
async function cmeCoi(cid,force){ if(!force&&COI[cid]) return COI[cid]; COI[cid]=await q(sb.from("tr_coi").select("*").eq("course_id",cid)).catch(()=>[]); return COI[cid]; }
async function cmeSurvey(cid){ if(CMESV[cid]) return CMESV[cid]; CMESV[cid]=await q(sb.from("tr_cme_survey").select("answers,created_at").eq("course_id",cid)).catch(()=>[]); return CMESV[cid]; }
function cmeCourseBox(c){ if(!CMEON&&!ADMIN) return ""; if(!c.cme_on&&!CMEOK) return "";
  if(!COI[c.id]||!CMESV[c.id]){ Promise.all([cmeCoi(c.id),cmeSurvey(c.id)]).then(render); return ""; }
  const mine=COI[c.id].find(x=>x.profile_id===ME.id), canSign=c.instructor===ME.id||ADMIN;
  const sv=CMESV[c.id], avg=k=>sv.length?(sv.reduce((a,x)=>a+(+x.answers[k]||0),0)/sv.length).toFixed(1):"—";
  return `<div class="card pad cme-box" style="margin:14px 0"><div class="row"><h2 style="flex:1"><span class="cme-tag">CME</span> الساعات المعتمدة</h2>${c.cme_on?`<span class="tag t-ok">معتمدة · ${(+c.cme_hours||0)} ساعة</span>`:`<span class="tag">غير معتمدة</span>`}</div>
   ${c.cme_on?`<p class="sm muted" style="margin-top:4px">${esc(c.cme_body||"الجهة غير محددة")}${c.cme_ref?" · رقم "+esc(c.cme_ref):""} · النجاح ${c.cme_pass}%${c.cme_until?" · صالحة حتى "+fmtD(c.cme_until):""}</p>`:`<p class="sm muted" style="margin-top:4px">${ADMIN?"فعّل الاعتماد من «بيانات الدورة».":"يفعّل المدير الاعتماد بعد صدور خطاب المجلس."}</p>`}
   <h3 style="margin-top:14px">إقرار الإفصاح عن تضارب المصالح</h3>
   ${COI[c.id].length?`<div class="list">${COI[c.id].map(x=>`<div class="li"><span class="ic">${ico("shield")}</span><div style="flex:1"><b>${esc(profName(x.profile_id))}</b><span class="xs muted">${x.has_rel?"يوجد إفصاح: "+esc(x.details||""):"لا يوجد"} · ${fmtD(x.signed_at)}</span></div></div>`).join("")}</div>`:`<p class="sm muted">لم يوقّع المحاضر الإقرار بعد${c.cme_on?" — مطلوب قبل إتاحة الدورة المعتمدة":""}.</p>`}
   ${canSign&&c.instructor===ME.id?`<form id="coif" data-c="${c.id}" class="box" style="margin-top:10px;border-style:solid"><p class="sm">${esc(CT("coi_decl"))}</p>
     <label class="row" style="gap:8px;margin-top:8px;cursor:pointer;align-items:flex-start"><input type="radio" name="coi" value="no" ${mine&&!mine.has_rel?"checked":""} style="width:auto;margin-top:4px"><span class="sm"><b>لا يوجد:</b> ${esc(CT("coi_opt_no"))}</span></label>
     <label class="row" style="gap:8px;margin-top:6px;cursor:pointer;align-items:flex-start"><input type="radio" name="coi" value="yes" ${mine&&mine.has_rel?"checked":""} style="width:auto;margin-top:4px"><span class="sm"><b>يوجد إفصاح:</b> ${esc(CT("coi_opt_yes"))}</span></label>
     <textarea id="coid" placeholder="اسم الشركة ونوع العلاقة" style="margin-top:6px;min-height:60px">${esc(mine&&mine.details||"")}</textarea>
     <div class="row" style="margin-top:8px"><span class="sp"></span><button class="btn gold sm">${mine?"تحديث الإقرار":"توقيع الإقرار"}</button></div></form>`:""}
   ${c.cme_on?`<h3 style="margin-top:14px">نتائج استبيان الجودة (${AR(sv.length)})</h3>${sv.length?`<div class="grid g2" style="gap:6px;margin-top:6px">${[["q1","المادة العلمية"],["q2","المحاضر"],["q3","تحقق الأهداف"],["q4","الارتباط بالممارسة"]].map(([k,t])=>`<div class="sm">${t}: <b>${avg(k)}</b> / ٥</div>`).join("")}<div class="sm">خالٍ من التحيز التجاري: <b>${AR(sv.filter(x=>x.answers.q5==="yes").length)}</b> من ${AR(sv.length)}</div></div>${sv.some(x=>x.answers.q6||x.answers.q7)?`<details style="margin-top:8px"><summary class="sm" style="cursor:pointer">التعليقات</summary><ul class="sm" style="padding-inline-start:18px">${sv.filter(x=>x.answers.q6||x.answers.q7).map(x=>`<li>${esc([x.answers.q6,x.answers.q7].filter(Boolean).join(" — "))}</li>`).join("")}</ul></details>`:""}`:`<p class="sm muted">لا تقييمات بعد.</p>`}`:""}</div>`; }
function cmeExpiring(){ if(!ADMIN) return ""; if(CMEEXP===null){ CMEEXP=[]; q(sb.rpc("tr_cme_expiring")).then(r=>{ CMEEXP=r||[]; if(CMEEXP.length) render(); }).catch(()=>{}); return ""; }
  return CMEEXP.length?`<div class="box" style="border-style:solid;border-color:var(--bad);background:#fff5f5;margin-bottom:14px"><b>${ico("info")} تنبيه صلاحية اعتماد CME</b>${CMEEXP.map(x=>`<p class="sm" style="margin-top:4px"><a href="#course-${x.id}">${esc(x.title)}</a>: ${x.days<0?"انتهى الاعتماد منذ "+AR(-x.days)+" يوماً":"ينتهي الاعتماد خلال "+AR(x.days)+" يوماً"} (${fmtD(x.cme_until)})</p>`).join("")}</div>`:""; }
document.addEventListener("click",async e=>{ const t=e.target.closest("[data-cmesug]"); if(!t) return; e.preventDefault();
  await busy(t,async()=>{ const r=await q(sb.rpc("tr_cme_suggest",{c:t.dataset.cmesug})); $("#cmeh").value=r.hours; $("#cmesugr").textContent=`مجموع دقائق المحتوى ${AR(r.minutes)} دقيقة ← المقترح ${r.hours} ساعة. عدّلها لتطابق خطاب الاعتماد.`; }); });
document.addEventListener("submit",async e=>{ const f=e.target; if(f.id!=="coif") return; e.preventDefault(); e.stopImmediatePropagation(); const btn=f.querySelector("button"); const v=(f.querySelector("[name=coi]:checked")||{}).value;
  if(!v){ toast("اختر «لا يوجد» أو «يوجد إفصاح»","bad"); return; } const det=$("#coid").value.trim(); if(v==="yes"&&!det){ toast("اكتب اسم الشركة ونوع العلاقة","bad"); return; }
  await busy(btn,async()=>{ await q(sb.from("tr_coi").upsert({course_id:f.dataset.c,profile_id:ME.id,has_rel:v==="yes",details:v==="yes"?det:null,signed_at:new Date().toISOString()})); await cmeCoi(f.dataset.c,true); toast("حُفظ إقرار تضارب المصالح","ok"); render(); }); },true);
/* ---------- الدورات ---------- */
const pubTag=c=>`<span class="tag ${c.published?"t-ok":c.submitted?"t-blue":"t-warn"}">${c.published?"منشورة":c.submitted?"بانتظار نشر المدير":"مسودة"}</span>`;
function vCourses(){
  return `<div class="ph"><div><h1>الدورات</h1><p>${ADMIN?"كل دورات بوابة المتدرّب":"دوراتك في بوابة المتدرّب"}. الدورة لا تظهر للمتدرّبين إلا بعد أن ينشرها المدير ويعتمد سعرها.</p></div><button class="btn gold" data-act="newcourse">${ico("book")}دورة جديدة</button></div>
  ${cmeExpiring()}${COURSES.length?`<div class="grid g3">${[...COURSES].sort((a,b)=>(b.submitted&&!b.published)-(a.submitted&&!a.published)).map(c=>`<a class="card cc" href="#course-${c.id}"><div class="cover" style="background:${esc(c.color)}"><span class="cat">${esc(c.category||"")}</span>${ico(c.icon||"book")}</div><div class="bd"><h3>${esc(c.title)}</h3><span class="sm muted">${esc(profName(c.instructor))}</span><div class="row">${pubTag(c)}<span class="sp"></span><b class="num">${+c.price?money(c.price):"مجانية"}</b></div></div></a>`).join("")}</div>`:empty("grid","لا توجد دورات بعد","ابدأ بإنشاء أول دورة، ثم أضف فصولها ودروسها")}`;
}
function courseForm(c){
  c=c||{level:"مبتدئ",price:0,icon:"book",color:COLORS[0],objectives:[],instructor:ME.id};
  return `<form id="coursef" data-id="${c.id||""}"><div class="grid g2" style="gap:0 14px">
   <div style="grid-column:1/-1"><label class="f" for="ct">اسم الدورة</label><input type="text" id="ct" value="${esc(c.title||"")}" required></div>
   <div style="grid-column:1/-1"><label class="f" for="cd">الوصف</label><textarea id="cd">${esc(c.description||"")}</textarea></div>
   <div><label class="f" for="ccat">التصنيف</label><input type="text" id="ccat" value="${esc(c.category||"")}" placeholder="مثال: علم الأدوية"></div>
   <div><label class="f" for="clvl">المستوى</label><select id="clvl">${["مبتدئ","متوسط","متقدم"].map(x=>`<option ${x===c.level?"selected":""}>${x}</option>`).join("")}</select></div>
   <div><label class="f" for="cpr">${ADMIN?"السعر بالدولار (0 = مجانية)":"السعر المقترح بالدولار (يعتمده المدير)"}</label><input type="number" id="cpr" min="0" step="0.01" value="${+c.price||0}" ${!ADMIN&&c.published?"disabled":""}></div>
   <div><label class="f" for="cold">السعر قبل الخصم (اختياري)</label><input type="number" id="cold" min="0" step="0.01" value="${c.old_price||""}" ${!ADMIN&&c.published?"disabled":""}></div>
   <div><label class="f" for="chr">عدد الساعات</label><input type="number" id="chr" min="0" step="0.5" value="${+c.hours||0}"></div>
   ${ADMIN?`<div><label class="f" for="cins">المحاضر</label><select id="cins">${PROFS.filter(p=>p.approved).map(p=>`<option value="${p.id}" ${p.id===c.instructor?"selected":""}>${esc(p.full_name||p.email)}</option>`).join("")}</select></div>`:""}
   <div style="grid-column:1/-1"><label class="f" for="cobj">ماذا سيتعلم المتدرّب (سطر لكل هدف)</label><textarea id="cobj" style="min-height:80px">${esc((c.objectives||[]).join("\n"))}</textarea></div>
   <div style="grid-column:1/-1"><label class="f" for="caud">لمن هذه الدورة</label><input type="text" id="caud" value="${esc(c.audience||"")}"></div>
  </div>
  ${cmeForm(c)}
  <label class="f">الأيقونة</label><div class="chips">${ICONS.map(i=>`<label class="chip"><input type="radio" name="cic" value="${i}" ${i===c.icon?"checked":""}>${ico(i)}</label>`).join("")}</div>
  <label class="f">اللون</label><div class="chips">${COLORS.map(x=>`<label class="chip" style="background:${x};color:#fff"><input type="radio" name="ccol" value="${x}" ${x===c.color?"checked":""}> </label>`).join("")}</div>
  ${ADMIN?`<label class="row" style="margin-top:14px;cursor:pointer"><input type="checkbox" id="cpub" ${c.published?"checked":""} style="width:20px;height:20px"><b>منشورة للمتدرّبين</b>${c.submitted&&!c.published?` <span class="tag t-blue">طلب المحاضر نشرها</span>`:""}</label>`:c.published?`<p class="sm" style="margin-top:14px">${pubTag(c)} السعر والنشر بيد المدير. لتغيير السعر تواصل مع الإدارة.</p>`:`<label class="row" style="margin-top:14px;cursor:pointer"><input type="checkbox" id="csub" ${c.submitted?"checked":""} style="width:20px;height:20px"><b>جاهزة: أرسلها للمدير ليعتمد السعر وينشرها</b></label>`}
  <div class="row" style="margin-top:16px">${c.id&&ADMIN?`<button type="button" class="btn ghost sm" style="color:var(--bad)" data-delcourse="${c.id}">حذف الدورة</button>`:""}<span class="sp"></span><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn gold">حفظ</button></div></form>`;
}
function vCourse(id){
  const c=COURSES.find(x=>x.id===id); if(!c) return empty("info","الدورة غير موجودة","");
  if(!ITEMS[id]){ loadCourse(id).then(render).catch(e=>toast(errMsg(e),"bad")); return loading(); }
  const chs=CH[id], its=ITEMS[id], exs=EXAMS[id];
  return `<a class="sm" style="color:var(--blue)" href="#courses">→ الدورات</a>
  <div class="ph" style="margin-top:8px"><div><h1>${esc(c.title)}</h1><p>${esc(profName(c.instructor))} · ${+c.price?money(c.price):"مجانية"} · ${pubTag(c)}</p></div><div class="row"><button class="btn ghost" data-editcourse="${id}">${ico("pen")}بيانات الدورة</button><a class="btn ghost" href="#students-${id}">${ico("users")}الطلاب</a><a class="btn ghost" href="./#course-${id}" target="_blank">${ico("eye")}معاينة</a></div></div>
  ${cmeCourseBox(c)}
  ${!its.length?`<div class="box" style="margin-bottom:14px;border-color:var(--gold);background:var(--goldbg)"><p class="sm">الدورة تظهر في الكتالوج بعد إضافة درس واحد على الأقل ونشرها.</p></div>`:""}
  ${chs.map((ch,ci)=>`<div class="card pad" style="margin-bottom:14px"><div class="row"><h3 style="flex:1">الفصل ${AR(ci+1)}: ${esc(ch.title)}</h3><button class="btn ghost sm" data-editch="${ch.id}">${ico("pen")}</button><button class="btn sm" data-newitem="${ch.id}">${ico("book")}إضافة درس</button></div>
   <div class="list" style="margin-top:8px">${its.filter(i=>i.chapter_id===ch.id).map(i=>{ const k=KN[i.kind]||KINDS[0]; const x=CONTENT[i.id]||{}; const miss=(i.kind==="video"&&!x.video_url)||(i.kind==="lecture"&&!x.lesson_id)||(i.kind==="file"&&!x.file_url)||(i.kind==="quiz"&&!(x.questions||[]).length)||(i.kind==="live"&&(!i.starts_at||!x.meeting_url))||(i.kind==="cards"&&!(x.cards||[]).length); return `<div class="li"><span class="ic">${ico(k[2])}</span><div style="flex:1"><b>${esc(i.title)}</b><span class="xs muted">${k[1]}${i.duration_min?" · "+AR(i.duration_min)+" دقيقة":""}${i.free_preview?" · معاينة مجانية":""}${i.starts_at?" · "+fmtDT(i.starts_at):""}${i.due_at?" · التسليم "+fmtDT(i.due_at):""}</span></div>${miss?`<span class="tag t-warn">ناقص المحتوى</span>`:""}${i.kind==="live"&&c.cme_on&&CMEON?`<button class="btn ghost sm" data-lvboard="${i.id}">${ico("users")}لوحة الحضور</button>`:""}<button class="btn ghost sm" data-edititem="${i.id}">${ico("pen")}تعديل</button></div>`; }).join("")||`<p class="muted sm">لا دروس في هذا الفصل بعد.</p>`}</div></div>`).join("")}
  <button class="btn ghost" data-newch="${id}">${ico("book")}إضافة فصل</button>
  <div class="ph" style="margin-top:26px"><div><h2>الامتحانات الشاملة</h2><p>تُصحَّح في الخادم، والإجابات الصحيحة لا تصل للمتدرّب</p></div><button class="btn ghost" data-newexam="${id}">${ico("exam")}امتحان جديد</button></div>
  ${exs.length?`<div class="card pad list">${exs.map(e=>`<div class="li"><span class="ic">${ico("exam")}</span><div style="flex:1"><b>${esc(e.title)}</b><span class="xs muted">${AR((e.questions||[]).length)} سؤالاً · ${AR(e.minutes)} دقائق · النجاح ${AR(e.pass_pct)}% · ${AR(e.attempts)} محاولات</span></div><button class="btn ghost sm" data-editexam="${e.id}">${ico("pen")}تعديل</button></div>`).join("")}</div>`:`<p class="muted sm">لا امتحانات بعد.</p>`}`;
}
function itemForm(it,chapterId){
  it=it||{kind:"video",chapter_id:chapterId,duration_min:0};
  const x=CONTENT[it.id]||{}, k=it.kind;
  const show=(kinds)=>kinds.includes(k)?"":"hidden";
  return `<form id="itemf" data-id="${it.id||""}" data-ch="${it.chapter_id}"><h2>${it.id?"تعديل درس":"درس جديد"}</h2>
   <label class="f" for="ik">نوع الدرس</label><select id="ik">${KINDS.map(([v,t])=>`<option value="${v}" ${v===k?"selected":""}>${t}</option>`).join("")}</select>
   <label class="f" for="itt">العنوان</label><input type="text" id="itt" value="${esc(it.title||"")}" required>
   <div class="grid g2" style="gap:0 14px"><div><label class="f" for="idur">المدة بالدقائق</label><input type="number" id="idur" min="0" value="${it.duration_min||0}"></div>
   <div class="${show(["live"])}"><label class="f" for="ist">موعد الجلسة</label><input type="datetime-local" id="ist" value="${toLocal(it.starts_at)}"></div>
   <div class="${show(["assignment"])}"><label class="f" for="idue">آخر موعد للتسليم</label><input type="datetime-local" id="idue" value="${toLocal(it.due_at)}"></div></div>
   ${k==="video"?(vqEdInit(it,x),""):""}<div class="${show(["video","live"])}"><label class="f" for="ivid">${k==="live"?"رابط تسجيل الجلسة (بعد انتهائها)":"رابط الفيديو"} — YouTube (غير مُدرج) أو Google Drive أو MP4</label><input type="url" id="ivid" value="${esc(x.video_url||"")}" style="direction:ltr"></div>
   <div class="${show(["live"])}"><p class="xs" style="background:var(--goldbg);border-radius:10px;padding:8px 10px;margin-top:10px">الأسهل: أنشئ الجلسات المباشرة من <a href="https://icmpsr-center.github.io/smart-trainer/#live" target="_blank" rel="noopener"><b>القاعات الذكية</b></a> في منصة المحاضر، واختر هناك الدورة ومسارها (اعتيادية أو معتمدة CME)، فتظهر هنا تلقائياً برابطها وموعدها.</p></div>
   <div class="${show(["live"])}"><label class="f" for="imeet">رابط الجلسة (Meet / Zoom / Teams) — لا يراه إلا المسجّلون</label><input type="url" id="imeet" value="${esc(x.meeting_url||"")}" style="direction:ltr"></div>
   ${cmeLiveFields(it)}
   <div class="${show(["file"])}"><label class="f" for="ifile">رابط الملف (Google Drive أو رابط PDF)</label><input type="url" id="ifile" value="${esc(x.file_url||"")}" style="direction:ltr"></div>
   <div class="${show(["lecture"])}"><label class="f" for="iles">المحاضرة المتحركة من منصة المحاضر الذكية</label><select id="iles"><option value="">— اختر —</option>${LESSONS.map(l=>`<option value="${l.id}" ${l.id===x.lesson_id?"selected":""}>${esc(l.title)}${l.is_public?"":" (غير منشورة)"}</option>`).join("")}</select><p class="xs muted">تظهر للمتدرّب داخل البوابة بقالب صفحة الحقيبة، بشرط تشغيل «ربط بوابة المتدرّب» من إدارة منصة المحاضر. يكتمل الدرس بعد القراءة والفيديو والتدريبات واجتياز الامتحان بـ 75٪.</p></div>
   <div class="${show(["assignment","video","file","lecture"])}"><label class="f" for="ibody">${k==="assignment"?"نص الواجب":"وصف الدرس (اختياري)"}</label><textarea id="ibody">${esc(x.body||"")}</textarea></div>
   <div class="${show(["quiz"])}"><label class="f" for="iq">الأسئلة</label><textarea id="iq" style="min-height:220px" placeholder="${esc(QHELP)}">${esc(qToText(x.questions))}</textarea><p class="xs muted" style="white-space:pre-wrap">${esc(QHELP)}</p></div>
   <div class="${show(["cards"])}"><label class="f" for="icards">البطاقات (سطر لكل بطاقة: الوجه | الظهر)</label><textarea id="icards" style="min-height:160px" placeholder="ACE inhibitors | تمنع تحويل Angiotensin I إلى II">${esc(pairsToText(x.cards))}</textarea></div>
   ${k==="video"?vqEdHtml(it):""}
   <label class="f" for="iatt">المرفقات (سطر لكل مرفق: الاسم | الرابط)</label><textarea id="iatt" style="min-height:70px" placeholder="ملخص المحاضرة | https://drive.google.com/...">${esc(pairsToText(x.attachments,"name","url"))}</textarea>
   <label class="row" style="margin-top:12px;cursor:pointer"><input type="checkbox" id="ifree" ${it.free_preview?"checked":""} style="width:20px;height:20px">معاينة مجانية لغير المسجّلين</label>
   <label class="f" for="isort">الترتيب داخل الفصل</label><input type="number" id="isort" value="${it.sort||0}" style="max-width:120px">
   <div class="row" style="margin-top:16px">${it.id?`<button type="button" class="btn ghost sm" style="color:var(--bad)" data-delitem="${it.id}">حذف الدرس</button>`:""}<span class="sp"></span><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn gold">حفظ</button></div></form>`;
}
function examForm(e,courseId){
  e=e||{course_id:courseId,minutes:15,pass_pct:60,attempts:2,questions:[],published:true};
  return `<form id="examf" data-id="${e.id||""}" data-course="${e.course_id}"><h2>${e.id?"تعديل امتحان":"امتحان شامل جديد"}</h2>
   <label class="f" for="et">العنوان</label><input type="text" id="et" value="${esc(e.title||"")}" required>
   <div class="grid g3" style="gap:0 14px"><div><label class="f" for="em">المدة (دقائق)</label><input type="number" id="em" min="1" value="${e.minutes}"></div><div><label class="f" for="ep">نسبة النجاح %</label><input type="number" id="ep" min="1" max="100" value="${e.pass_pct}"></div><div><label class="f" for="ea">عدد المحاولات</label><input type="number" id="ea" min="1" value="${e.attempts}"></div></div>
   <label class="f" for="eq">الأسئلة</label><textarea id="eq" style="min-height:260px" placeholder="${esc(QHELP)}">${esc(qToText(e.questions))}</textarea><p class="xs muted" style="white-space:pre-wrap">${esc(QHELP)}</p>
   <label class="row" style="margin-top:12px;cursor:pointer"><input type="checkbox" id="epub" ${e.published?"checked":""} style="width:20px;height:20px">متاح للمتدرّبين</label>
   <div class="row" style="margin-top:16px">${e.id?`<button type="button" class="btn ghost sm" style="color:var(--bad)" data-delexam="${e.id}">حذف</button>`:""}<span class="sp"></span><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn gold">حفظ</button></div></form>`;
}

/* ---------- الطلاب ---------- */
let STU={};
function vStudents(cid){
  if(!COURSES.length) return `<div class="ph"><div><h1>الطلاب المسجّلون</h1></div></div>`+empty("users","لا دورات بعد","");
  cid=cid||COURSES[0].id; const c=COURSES.find(x=>x.id===cid);
  if(!STU[cid]){ q(sb.rpc("tr_course_students",{c:cid})).then(r=>{ STU[cid]=r; render(); }).catch(e=>toast(errMsg(e),"bad")); }
  const rows=STU[cid];
  return `<div class="ph"><div><h1>الطلاب المسجّلون</h1><p>المتدرّبون في كل دورة وتقدّمهم</p></div>${ADMIN?`<button class="btn gold" data-addst="${cid}">${ico("user")}إضافة متدرّب إلى الدورة</button>`:""}<select id="stusel" style="max-width:340px" aria-label="الدورة">${COURSES.map(x=>`<option value="${x.id}" ${x.id===cid?"selected":""}>${esc(x.title)}</option>`).join("")}</select></div>
  ${!rows?loading():rows.length?`<div class="grid g3" style="margin-bottom:14px">${[["users","المسجّلون",AR(rows.length)],["check","أكملوا الدورة",AR(rows.filter(r=>r.completed_at).length)],["chart","متوسط التقدّم",AR(Math.round(rows.reduce((a,r)=>a+(r.total?r.done/r.total*100:0),0)/rows.length))+"%"]].map(([i,t,v])=>`<div class="card pad stat"><div class="ic">${ico(i)}</div><b>${v}</b><span>${t}</span></div>`).join("")}</div>
  <div class="card pad scroll"><table><thead><tr><th>المتدرّب</th><th>الهاتف</th><th>التسجيل</th><th>التقدّم</th><th>آخر نشاط</th><th></th></tr></thead><tbody>${rows.map(r=>{ const p=r.total?Math.round(r.done/r.total*100):0; return `<tr><td><b>${esc(r.full_name)}</b><span class="xs muted" style="display:block;direction:ltr;text-align:right">${esc(r.email||"")}</span></td><td class="num" style="direction:ltr;text-align:right">${esc(r.phone||"—")}</td><td class="sm">${fmtD(r.enrolled_at)}<span class="xs muted" style="display:block">${r.source==="paid"?"مدفوع":r.source==="free"?"مجاني":r.source==="admin"?"أضافه المركز":esc(r.source||"")}</span></td><td style="min-width:140px"><div class="bar"><i style="width:${p}%"></i></div><span class="xs muted">${AR(r.done)}/${AR(r.total)} · ${AR(p)}%${r.completed_at?" · مكتمل":""}</span></td><td class="sm">${r.last_done?ago(r.last_done):"—"}</td><td>${c&&(c.instructor===ME.id||ADMIN)?`<button class="btn ghost sm" data-msgto="${r.trainee}" data-name="${esc(r.full_name)}">${ico("chat")}راسله</button>`:""}</td></tr>`; }).join("")}</tbody></table></div>`:empty("users","لا يوجد مسجّلون في هذه الدورة بعد","")}`;
}

// المدير يضيف متدرّباً له حساب إلى الدورة مباشرة
async function addStDraw(cid,k){ const L=$("#adl"); if(!L) return; L.innerHTML=loading(); let r; try{ r=await q(sb.rpc("tr_admin_find",{p_course:cid,p_q:k})); }catch(e){ if($("#adl")) $("#adl").innerHTML=`<p class="sm" style="color:var(--bad)">${esc(errMsg(e))}</p>`; return; } if(!$("#adl")||($("#adq").value.trim()!==k)) return;
  $("#adl").innerHTML=r.length?r.map(t=>`<div class="li"><div style="flex:1;min-width:0"><b class="sm">${esc(t.name||"—")}</b><span class="xs muted" style="display:block;direction:ltr;text-align:right">${esc([t.email,t.phone].filter(Boolean).join(" · "))}</span></div>${t.enrolled?`<span class="tag t-ok">مشترك</span>`:`<button type="button" class="btn sm" data-enr="${t.id}" data-c="${cid}">إضافة</button>`}</div>`).join(""):empty("users","لا يوجد متدرّب بهذا الاسم","ينشئ المتدرّب حسابه من بوابة المتدرّب أولاً، ثم تضيفه من هنا"); }
let addStT=null;
document.addEventListener("click",async e=>{ const a=e.target.closest("[data-addst]"), n=e.target.closest("[data-enr]");
  if(a){ const cid=a.dataset.addst, c=COURSES.find(x=>x.id===cid)||{}; modal(`<div class="row"><h2 style="flex:1">إضافة متدرّب إلى «${esc(c.title||"")}»</h2><button class="ib" data-close aria-label="إغلاق">${ico("x")}</button></div><input type="search" id="adq" data-c="${cid}" style="margin-top:12px" placeholder="ابحث بالاسم أو البريد أو الهاتف" aria-label="ابحث عن متدرّب"><div class="list" id="adl" style="margin-top:10px;max-height:50vh;overflow:auto"></div>`); addStDraw(cid,""); return; }
  if(n){ await busy(n,async()=>{ await q(sb.rpc("tr_admin_enroll",{p_course:n.dataset.c,p_trainee:n.dataset.enr})); n.outerHTML=`<span class="tag t-ok">مشترك</span>`; delete STU[n.dataset.c]; toast("أُضيف المتدرّب إلى الدورة ووصله إشعار","ok"); render(); }); } });
document.addEventListener("input",e=>{ if(e.target.id!=="adq") return; clearTimeout(addStT); const v=e.target.value.trim(), c=e.target.dataset.c; addStT=setTimeout(()=>addStDraw(c,v),300); });

/* ---------- الواجبات ---------- */
let SUBS=null, gradeTab="pending";
async function loadSubs(){ const ids=COURSES.map(c=>c.id); if(!ids.length){ SUBS=[]; return; } const s=await q(sb.from("tr_submissions").select("*").in("course_id",ids).order("submitted_at",{ascending:false})); const names=s.length?await q(sb.rpc("tr_trainee_names",{ids:[...new Set(s.map(x=>x.trainee))]})):[]; const its=s.length?await q(sb.from("tr_items").select("id,title").in("id",[...new Set(s.map(x=>x.item_id))])):[]; SUBS=s.map(x=>({...x,name:(names.find(n=>n.id===x.trainee)||{}).full_name||"متدرّب",item:(its.find(i=>i.id===x.item_id)||{}).title||"واجب",course:(COURSES.find(c=>c.id===x.course_id)||{}).title||""})); }
function vGrading(){
  if(!SUBS){ loadSubs().then(render).catch(e=>{ SUBS=[]; toast(errMsg(e),"bad"); render(); }); return loading(); }
  const f=SUBS.filter(s=>gradeTab==="pending"?s.grade==null:s.grade!=null);
  return `<div class="ph"><div><h1>تصحيح الواجبات</h1><p>إجابات المتدرّبين في دوراتك. يصل التقييم للمتدرّب فوراً بإشعار.</p></div></div>
  <div class="chips" style="margin-bottom:14px"><button class="chip ${gradeTab==="pending"?"on":""}" data-gt="pending">بانتظار التصحيح · ${AR(SUBS.filter(s=>s.grade==null).length)}</button><button class="chip ${gradeTab==="done"?"on":""}" data-gt="done">مُقيَّمة · ${AR(SUBS.filter(s=>s.grade!=null).length)}</button></div>
  ${f.length?`<div class="grid">${f.map(s=>`<div class="card pad"><div class="row"><b style="flex:1">${esc(s.name)}</b><span class="xs muted">${ago(s.submitted_at)}</span></div><p class="sm muted">${esc(s.course)} · ${esc(s.item)}</p><p style="margin-top:8px;white-space:pre-wrap">${esc(s.body)}</p>${s.file_path?`<button class="btn ghost sm" style="margin-top:8px" data-openfile="${esc(s.file_path)}">${ico("file")}${esc(s.file_name||"الملف المرفق")}</button>`:""}
   <form class="row gradef" data-t="${s.trainee}" data-i="${s.item_id}" style="margin-top:12px"><input type="number" step="0.5" min="0" value="${s.grade??""}" placeholder="الدرجة" style="max-width:110px" aria-label="الدرجة" required><span class="muted">من</span><input type="number" min="1" value="${+s.out_of||20}" style="max-width:90px" aria-label="من"><input type="text" value="${esc(s.feedback||"")}" placeholder="ملاحظة للمتدرّب (اختياري)" style="flex:1 1 220px" aria-label="ملاحظة"><button class="btn gold">${s.grade!=null?"تحديث":"اعتماد التقييم"}</button></form></div>`).join("")}</div>`:empty("task",gradeTab==="pending"?"لا واجبات بانتظار التصحيح":"لا واجبات مُقيَّمة بعد","")}`;
}

/* ---------- الرسائل ---------- */
let THREADS=null, thWith=null;
async function loadThreads(){ let mq=sb.from("tr_messages").select("*").order("created_at"); if(!ADMIN) mq=mq.eq("instructor",ME.id); else mq=mq.eq("instructor",ME.id); const ms=await q(mq); const ids=[...new Set(ms.map(m=>m.trainee))]; const names=ids.length?await q(sb.rpc("tr_trainee_names",{ids})):[]; THREADS={}; ms.forEach(m=>{ (THREADS[m.trainee]=THREADS[m.trainee]||{name:(names.find(n=>n.id===m.trainee)||{}).full_name||"متدرّب",ms:[]}).ms.push(m); }); }
function vMessages(){
  if(!THREADS){ loadThreads().then(render).catch(e=>{ THREADS={}; toast(errMsg(e),"bad"); render(); }); return loading(); }
  const ids=Object.keys(THREADS).sort((a,b)=>T(THREADS[b].ms.slice(-1)[0].created_at)-T(THREADS[a].ms.slice(-1)[0].created_at));
  if(!ids.length) return `<div class="ph"><div><h1>رسائل الطلاب</h1></div></div>`+empty("chat","لا رسائل بعد","تصلك هنا أسئلة المتدرّبين في دوراتك");
  if(!thWith||!THREADS[thWith]) thWith=ids[0];
  const th=THREADS[thWith];
  const unreadIds=th.ms.filter(m=>m.from_trainee&&!m.read).map(m=>m.id); if(unreadIds.length){ sb.from("tr_messages").update({read:true}).in("id",unreadIds).then(()=>{}); unreadIds.forEach(id=>{ const m=th.ms.find(x=>x.id===id); m.read=true; }); }
  return `<div class="ph"><div><h1>رسائل الطلاب</h1><p>أسئلة المتدرّبين في دوراتك</p></div><button class="btn ghost sm" data-act="reloadth">${ico("chat")}تحديث</button></div>
  <div class="card" style="display:grid;grid-template-columns:minmax(0,280px) minmax(0,1fr);overflow:hidden" id="msgg"><div style="border-inline-end:1px solid var(--line)">${ids.map(i=>{ const t=THREADS[i], m=t.ms.slice(-1)[0], un=t.ms.filter(x=>x.from_trainee&&!x.read).length; return `<button class="li" data-th="${i}" style="width:100%;border:0;background:${i===thWith?"var(--soft)":"none"};padding:12px 14px;cursor:pointer;text-align:start"><span class="av" style="width:42px;height:42px;font-size:14px;border:0">${esc(initials(t.name))}</span><div style="flex:1;min-width:0"><b class="sm">${esc(t.name)}${un?` <span class="tag t-gold">${AR(un)}</span>`:""}</b><span class="xs muted" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(m.body)}</span></div></button>`; }).join("")}</div>
   <div style="display:flex;flex-direction:column;min-height:440px"><div class="row pad" style="border-bottom:1px solid var(--line)"><b>${esc(th.name)}</b></div><div class="chat pad" id="chatbox" style="flex:1;max-height:none">${th.ms.map(m=>`<div class="msg ${m.from_trainee?"them":"me"}">${esc(m.body)}<time>${fmtT(m.created_at)} · ${fmtD(m.created_at)}</time></div>`).join("")}</div>
   <form id="replyf" class="row pad" style="border-top:1px solid var(--line)"><input type="text" id="rt" placeholder="اكتب ردّك…" style="flex:1" aria-label="ردّك"><button class="btn">${ico("send")}إرسال</button></form></div></div>`;
}

/* ---------- الإدارة: طلبات الدفع ---------- */
let ORDERS=null, ordTab="pending";
async function loadOrders(){ const o=await q(sb.from("tr_orders").select("*").order("created_at",{ascending:false}).limit(200)); const ids=[...new Set(o.map(x=>x.trainee))]; const tr=ids.length?await q(sb.from("trainees").select("id,full_name,phone,email").in("id",ids)):[]; const cs=await q(sb.from("tr_courses").select("id,title")); const pm=await q(sb.from("tr_pay_methods").select("code,label")); ORDERS=o.map(x=>({...x,tr:tr.find(t=>t.id===x.trainee)||{},titles:x.courses.map(id=>(cs.find(c=>c.id===id)||{}).title||"دورة"),mlabel:(pm.find(p=>p.code===x.method)||{}).label||x.method})); }
function vOrders(){
  if(!ADMIN) return empty("lock","للمدير فقط","");
  if(!ORDERS){ loadOrders().then(render).catch(e=>{ ORDERS=[]; toast(errMsg(e),"bad"); render(); }); return loading(); }
  const st={pending:"قيد المراجعة",approved:"مقبول",rejected:"مرفوض"}; const f=ORDERS.filter(o=>o.status===ordTab);
  return `<div class="ph"><div><h1>طلبات الدفع</h1><p>راجع الإيصال ثم اقبل الطلب لتفعيل الدورة للمتدرّب فوراً</p></div><button class="btn ghost sm" data-act="reloadord">تحديث</button></div>
  <div class="chips" style="margin-bottom:14px">${Object.entries(st).map(([k,t])=>`<button class="chip ${ordTab===k?"on":""}" data-ot="${k}">${t} · ${AR(ORDERS.filter(o=>o.status===k).length)}</button>`).join("")}</div>
  ${f.length?`<div class="grid">${f.map(o=>`<div class="card pad"><div class="row"><b class="num">${esc(o.order_no)}</b><span class="tag ${o.status==="approved"?"t-ok":o.status==="rejected"?"t-bad":"t-warn"}">${st[o.status]}</span><span class="sp"></span><b class="num" style="font-size:20px">${money(o.total)}</b></div>
   <p style="margin-top:6px"><b>${esc(o.tr.full_name||"")}</b> <span class="sm muted" style="direction:ltr;display:inline-block">${esc(o.tr.phone||"")} · ${esc(o.tr.email||"")}</span></p>
   <p class="sm">${o.titles.map(esc).join("، ")}</p><p class="sm muted">${esc(o.mlabel)} · المرجع: <b class="num" style="color:var(--ink)">${esc(o.ref)}</b> · ${fmtDT(o.created_at)}${o.coupon?` · كوبون ${esc(o.coupon)} (− ${money(o.discount)})`:""}</p>${o.admin_note?`<p class="sm">ملاحظة: ${esc(o.admin_note)}</p>`:""}
   <div class="row" style="margin-top:10px">${o.receipt_path?`<button class="btn ghost sm" data-openfile="${esc(o.receipt_path)}">${ico("eye")}عرض الإيصال</button>`:""}<span class="sp"></span>${o.status==="pending"?`<button class="btn ghost sm" style="color:var(--bad)" data-reject="${o.id}">رفض</button><button class="btn ok sm" data-approve="${o.id}">${ico("check")}قبول وتفعيل</button>`:""}</div></div>`).join("")}</div>`:empty("bag","لا طلبات هنا","")}`;
}
let PMS=null, CPS=null;
function vPayments(){
  if(!ADMIN) return empty("lock","للمدير فقط","");
  if(!PMS){ q(sb.from("tr_pay_methods").select("*").order("sort")).then(r=>{ PMS=r; render(); }).catch(e=>toast(errMsg(e),"bad")); return loading(); }
  return `<div class="ph"><div><h1>وسائل الدفع</h1><p>البيانات التي يراها المتدرّب عند الدفع: رقم الحساب أو المحفظة واسم المستفيد</p></div></div><div class="grid">${PMS.map(p=>`<form class="card pad pmf" data-code="${p.code}"><div class="row"><input type="text" value="${esc(p.label)}" style="flex:1;font-weight:700" aria-label="الاسم"><label class="row sm" style="gap:6px;cursor:pointer"><input type="checkbox" ${p.active?"checked":""} style="width:18px;height:18px">مفعّلة</label></div><label class="f">بيانات التحويل</label><textarea style="min-height:90px">${esc(p.details)}</textarea><div class="row" style="margin-top:10px"><span class="sp"></span><button class="btn">حفظ</button></div></form>`).join("")}</div>`;
}
function vCoupons(){
  if(!ADMIN) return empty("lock","للمدير فقط","");
  if(!CPS){ q(sb.from("tr_coupons").select("*").order("code")).then(r=>{ CPS=r; render(); }).catch(e=>toast(errMsg(e),"bad")); return loading(); }
  return `<div class="ph"><div><h1>الكوبونات</h1><p>أكواد خصم يكتبها المتدرّب في السلة، ويُحسب الخصم في الخادم</p></div></div>
  <form id="cpnf" class="card pad row" style="margin-bottom:14px"><input type="text" id="cpc" placeholder="الكود مثل ICMPSR10" style="flex:1 1 160px;direction:ltr" required><input type="number" id="cpp" placeholder="نسبة %" min="1" max="100" style="max-width:110px" required><input type="number" id="cpm" placeholder="حد الاستخدام (اختياري)" min="1" style="max-width:190px"><input type="date" id="cpe" style="max-width:170px" aria-label="ينتهي في"><button class="btn gold">إضافة</button></form>
  <div class="card pad scroll">${CPS.length?`<table><thead><tr><th>الكود</th><th>الخصم</th><th>الاستخدام</th><th>ينتهي</th><th>الحالة</th></tr></thead><tbody>${CPS.map(c=>`<tr><td class="num"><b>${esc(c.code)}</b></td><td>${AR(c.pct)}%</td><td>${AR(c.used)}${c.max_uses?" / "+AR(c.max_uses):""}</td><td class="sm">${c.expires_at?fmtD(c.expires_at):"—"}</td><td><button class="btn ghost sm" data-togcpn="${esc(c.code)}">${c.active?"مفعّل · إيقاف":"موقوف · تفعيل"}</button></td></tr>`).join("")}</tbody></table>`:empty("gift","لا كوبونات بعد","")}</div>`;
}

/* ---------- اعتماد الشهادات ---------- */
let CERTS=null, APPROVERS=null, certTab="pending";
async function loadCerts(){ CERTS=await q(sb.rpc("tr_pending_certs")); if(ADMIN) APPROVERS=(await q(sb.from("tr_cert_approvers").select("profile_id"))).map(x=>x.profile_id); }
function vCerts(){
  if(!CERTOK) return empty("lock","اعتماد الشهادات للمدير أو المدرّب المخوَّل","");
  if(!CERTS){ loadCerts().then(render).catch(e=>{ CERTS=[]; toast(errMsg(e),"bad"); render(); }); return loading(); }
  const st={pending:"بانتظار الاعتماد",approved:"معتمدة",rejected:"مرفوضة"}; const f=CERTS.filter(x=>x.status===certTab);
  return `<div class="ph"><div><h1>اعتماد الشهادات</h1><p>لا تصدر الشهادة تلقائياً: تظهر هنا بعد إكمال المتدرّب البرنامج كاملاً، وتصدر عند اعتمادها.</p></div><button class="btn ghost sm" data-act="reloadcert">تحديث</button></div>
  <div class="chips" style="margin-bottom:14px">${Object.entries(st).map(([k,t])=>`<button class="chip ${certTab===k?"on":""}" data-ct="${k}">${t} · ${AR(CERTS.filter(x=>x.status===k).length)}</button>`).join("")}</div>
  ${f.length?`<div class="card pad scroll"><table><thead><tr><th>المتدرّب</th><th>الدورة</th><th>رقم الشهادة</th><th>التاريخ</th><th></th></tr></thead><tbody>${f.map(x=>`<tr><td><b>${esc(x.full_name)}</b><span class="xs muted" style="display:block;direction:ltr;text-align:right">${esc(x.phone||"")}</span></td><td class="sm">${esc(x.course_title)}</td><td class="num" style="direction:ltr;text-align:right">${esc(x.cert_no)}</td><td class="sm">${fmtD(x.created)}</td><td>${x.status==="pending"?`<div class="row" style="gap:6px;justify-content:flex-end"><a class="btn ghost sm" href="#students-${x.course_id}">التقدّم</a><button class="btn ghost sm" style="color:var(--bad)" data-certrej="${esc(x.cert_no)}">رفض</button><button class="btn ok sm" data-certok="${esc(x.cert_no)}">${ico("check")}اعتماد</button></div>`:x.note?`<span class="xs muted">${esc(x.note)}</span>`:""}</td></tr>`).join("")}</tbody></table></div>`:empty("award","لا شهادات هنا","")}
  ${ADMIN?`<div class="card pad" style="margin-top:18px"><h3>المدرّبون المخوَّلون باعتماد الشهادات</h3><p class="sm muted" style="margin-top:4px">المدرّب المخوَّل يعتمد شهادات دوراته فقط. المدير يعتمد كل الشهادات.</p><div class="grid g2" style="margin-top:10px;gap:6px">${PROFS.filter(p=>p.approved&&p.role!=="admin").map(p=>`<label class="row" style="cursor:pointer"><input type="checkbox" data-appr="${p.id}" ${(APPROVERS||[]).includes(p.id)?"checked":""} style="width:20px;height:20px"><span>${esc(p.full_name||p.email)}</span></label>`).join("")||`<p class="muted sm">لا يوجد مدرّبون معتمدون بعد.</p>`}</div></div>`:""}`;
}

/* ---------- auth ---------- */
function vLogin(){
  return `<div class="auth"><div class="art"><img src="img/logo.png" alt="شعار ICMPSR"><h1>المحاضرون <span>والإدارة</span></h1><p style="color:#c9d3ea;max-width:46ch">إدارة الدورات والطلاب والواجبات في بوابة المتدرّب. ادخل بنفس حسابك في منصة المحاضر الذكية.</p></div>
   <div class="frm"><div class="card pad" style="padding:clamp(18px,3vw,30px)">${MSG?`<div class="box" style="margin-bottom:14px;border-style:solid;border-color:var(--gold);background:var(--goldbg)"><p class="sm">${MSG}</p></div>`:""}<form id="loginf"><h2>تسجيل الدخول</h2><label class="f" for="le">البريد الإلكتروني</label><input type="email" id="le" required style="direction:ltr" autocomplete="username"><label class="f" for="lp">كلمة المرور</label><input type="password" id="lp" required autocomplete="current-password"><button class="btn gold" style="width:100%;margin-top:16px">دخول</button><p class="xs muted" style="margin-top:12px;text-align:center">المتدرّبون: <a href="./" style="color:var(--blue)">بوابة المتدرّب</a></p></form></div></div></div>`;
}

/* ---------- router ---------- */
function render(){
  if(!READY){ $("#app").innerHTML=`<div style="min-height:100vh;display:grid;place-items:center">${loading("جارٍ فتح إدارة بوابة المتدرّب…")}</div>`; return; }
  if(!PRO){ $("#app").innerHTML=vLogin(); return; }
  const h=location.hash.slice(1)||"courses"; let m, body, r=h;
  if((m=h.match(/^course-([0-9a-f-]{36})$/))){ r="courses"; body=vCourse(m[1]); }
  else if((m=h.match(/^students-([0-9a-f-]{36})$/))){ r="students"; body=vStudents(m[1]); }
  else body=({courses:vCourses,students:()=>vStudents(),grading:vGrading,messages:vMessages,certs:vCerts,cme:vCmeAdmin,texts:vTexts,orders:vOrders,payments:vPayments,coupons:vCoupons,xp:vXpAdmin}[h]||vCourses)();
  const y=window.scrollY, same=render.last===h; render.last=h;
  $("#app").innerHTML=shell(r,body,!same); if(same) window.scrollTo(0,y);
  const cb=$("#chatbox"); if(cb) cb.scrollTop=cb.scrollHeight;
}
window.addEventListener("hashchange",()=>{ const h=location.hash.slice(1); if(h==="grading") SUBS=null; if(h==="messages") THREADS=null; if(h==="orders") ORDERS=null; if(h==="certs") CERTS=null; if(h==="cme"){ CMEL=null; CMER=null; } if(h==="texts") TXE=null; if(h.startsWith("students")) STU={}; render(); });

/* ---------- events ---------- */
document.addEventListener("click",async e=>{
  const t=e.target.closest("button,a,[data-close]"); if(!t) return; const d=t.dataset;
  if(d.close!==undefined){ if(t.tagName!=="A") e.preventDefault(); closeModal(); return; }
  if(d.act==="logout"){ await sb.auth.signOut(); PRO=null; ME=null; render(); return; }
  if(d.act==="more"){ modal(`<div class="row"><h2>القائمة</h2><span class="sp"></span><button class="ib" data-close aria-label="إغلاق">${ico("x")}</button></div>${nav().map(([g,items])=>`<div class="navg">${g}</div><div class="grid g2" style="gap:6px">`+items.map(([r,ic,tt])=>`<a class="nl" href="#${r}" data-close>${ico(ic)}${tt}</a>`).join("")+"</div>").join("")}<a class="nl" href="./" data-close>${ico("eye")}بوابة المتدرّب</a><button class="btn ghost" style="width:100%;margin-top:14px" data-act="logout">${ico("out")}تسجيل الخروج</button>`); return; }
  if(d.act==="newcourse"){ modal(`<h2>دورة جديدة</h2>`+courseForm(),1); return; }
  if(d.editcourse){ modal(`<h2>بيانات الدورة</h2>`+courseForm(COURSES.find(c=>c.id===d.editcourse)),1); return; }
  if(d.delcourse){ if(!confirmDel(t)) return; await busy(t,async()=>{ await q(sb.from("tr_courses").delete().eq("id",d.delcourse)); closeModal(); await loadBase(); location.hash="#courses"; toast("حُذفت الدورة","ok"); render(); }); return; }
  if(d.newch||d.editch){ const ch=d.editch?Object.values(CH).flat().find(x=>x.id===d.editch):null; modal(`<form id="chf" data-id="${ch?ch.id:""}" data-course="${ch?ch.course_id:d.newch}"><h2>${ch?"تعديل الفصل":"فصل جديد"}</h2><label class="f" for="cht">عنوان الفصل</label><input type="text" id="cht" value="${esc(ch?ch.title:"")}" required><label class="f" for="chs">الترتيب</label><input type="number" id="chs" value="${ch?ch.sort:(CH[d.newch]||[]).length}" style="max-width:120px"><div class="row" style="margin-top:16px">${ch?`<button type="button" class="btn ghost sm" style="color:var(--bad)" data-delch="${ch.id}">حذف الفصل ودروسه</button>`:""}<span class="sp"></span><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn gold">حفظ</button></div></form>`); return; }
  if(d.delch){ if(!confirmDel(t)) return; const ch=Object.values(CH).flat().find(x=>x.id===d.delch); await busy(t,async()=>{ await q(sb.from("tr_chapters").delete().eq("id",d.delch)); closeModal(); await loadCourse(ch.course_id); render(); }); return; }
  if(d.newitem||d.edititem){ await loadLessons(); const it=d.edititem?Object.values(ITEMS).flat().find(x=>x.id===d.edititem):null; modal(itemForm(it,d.newitem),1); return; }
  if(d.delitem){ if(!confirmDel(t)) return; const it=Object.values(ITEMS).flat().find(x=>x.id===d.delitem); await busy(t,async()=>{ await q(sb.from("tr_items").delete().eq("id",d.delitem)); closeModal(); await loadCourse(it.course_id); render(); toast("حُذف الدرس","ok"); }); return; }
  if(d.newexam||d.editexam){ const ex=d.editexam?Object.values(EXAMS).flat().find(x=>x.id===d.editexam):null; modal(examForm(ex,d.newexam),1); return; }
  if(d.delexam){ if(!confirmDel(t)) return; const ex=Object.values(EXAMS).flat().find(x=>x.id===d.delexam); await busy(t,async()=>{ await q(sb.from("tr_exams").delete().eq("id",d.delexam)); closeModal(); await loadCourse(ex.course_id); render(); }); return; }
  if(d.gt){ gradeTab=d.gt; render(); return; }
  if(d.ct){ certTab=d.ct; render(); return; }
  if(d.act==="reloadcert"){ CERTS=null; render(); return; }
  if(d.certok){ await busy(t,async()=>{ await q(sb.rpc("tr_review_cert",{no:d.certok,approve:true,note:null})); CERTS=null; toast("اعتُمدت الشهادة وأُبلغ المتدرّب","ok"); render(); }); return; }
  if(d.certrej){ modal(`<form id="certrejf" data-no="${esc(d.certrej)}"><h2>رفض اعتماد الشهادة</h2><label class="f" for="crn">السبب (يصل للمتدرّب)</label><input type="text" id="crn" value="لم تكتمل متطلبات البرنامج بعد." required><div class="row" style="margin-top:14px"><span class="sp"></span><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn" style="background:var(--bad)">رفض</button></div></form>`); return; }
  if(d.ot){ ordTab=d.ot; render(); return; }
  if(d.th){ thWith=d.th; render(); return; }
  if(d.act==="reloadth"){ THREADS=null; render(); return; }
  if(d.act==="reloadord"){ ORDERS=null; render(); return; }
  if(d.msgto){ modal(`<form id="dmf" data-t="${d.msgto}"><h2>رسالة إلى ${esc(d.name)}</h2><textarea id="dmt" required></textarea><div class="row" style="margin-top:12px"><span class="sp"></span><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn gold">${ico("send")}إرسال</button></div></form>`); return; }
  if(d.openfile){ await busy(t,async()=>{ const u=await signedUrl(d.openfile); if(!u) throw new Error("تعذّر فتح الملف"); window.open(u,"_blank","noopener"); }); return; }
  if(d.approve){ await busy(t,async()=>{ await q(sb.rpc("tr_review_order",{o:d.approve,approve:true,note:null})); ORDERS=null; toast("تم القبول وتفعيل الدورة للمتدرّب","ok"); render(); }); return; }
  if(d.reject){ modal(`<form id="rejf" data-id="${d.reject}"><h2>رفض الطلب</h2><label class="f" for="rjn">السبب (يصل للمتدرّب)</label><input type="text" id="rjn" value="لم نجد التحويل بهذا الرقم. راجع البيانات وأعد الإرسال." required><div class="row" style="margin-top:14px"><span class="sp"></span><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn" style="background:var(--bad)">رفض</button></div></form>`); return; }
  if(d.togcpn){ const c=CPS.find(x=>x.code===d.togcpn); await busy(t,async()=>{ await q(sb.from("tr_coupons").update({active:!c.active}).eq("code",c.code)); CPS=null; render(); }); return; }
});
function confirmDel(t){ if(t.dataset.sure) return true; t.dataset.sure="1"; t.textContent="اضغط مرة أخرى للتأكيد"; setTimeout(()=>{ if(document.body.contains(t)){ delete t.dataset.sure; } },4000); return false; }
document.addEventListener("change",e=>{
  if(e.target.dataset&&e.target.dataset.appr){ const id=e.target.dataset.appr, on=e.target.checked; (async()=>{ try{ if(on) await q(sb.from("tr_cert_approvers").insert({profile_id:id})); else await q(sb.from("tr_cert_approvers").delete().eq("profile_id",id)); APPROVERS=on?[...(APPROVERS||[]),id]:(APPROVERS||[]).filter(x=>x!==id); toast(on?"أصبح مخوَّلاً باعتماد شهادات دوراته":"أُلغي التخويل","ok"); }catch(err){ e.target.checked=!on; toast(errMsg(err),"bad"); } })(); }
  if(e.target.id==="stusel"){ location.hash="#students-"+e.target.value; }
  if(e.target.id==="ik"){ const f=$("#itemf"); const it={id:f.dataset.id||undefined,chapter_id:f.dataset.ch,kind:e.target.value,title:$("#itt").value,duration_min:+$("#idur").value||0,free_preview:$("#ifree").checked,sort:+$("#isort").value||0,starts_at:fromLocal($("#ist").value),due_at:fromLocal($("#idue").value)}; $("#modal .md").innerHTML=itemForm(it,f.dataset.ch); }
});
document.addEventListener("submit",async e=>{
  e.preventDefault(); const f=e.target, btn=f.querySelector("button:not([type=button])");
  if(f.id==="loginf"){ await busy(btn,async()=>{ await q(sb.auth.signInWithPassword({email:$("#le").value.trim(),password:$("#lp").value})); await boot(); }); return; }
  if(f.id==="coursef"){ const id=f.dataset.id; const row={title:$("#ct").value.trim(),description:$("#cd").value.trim(),category:$("#ccat").value.trim()||"عام",level:$("#clvl").value,price:+$("#cpr").value||0,old_price:$("#cold").value?+$("#cold").value:null,hours:+$("#chr").value||0,objectives:$("#cobj").value.split("\n").map(s=>s.trim()).filter(Boolean),audience:$("#caud").value.trim(),icon:(f.querySelector("[name=cic]:checked")||{}).value||"book",color:(f.querySelector("[name=ccol]:checked")||{}).value||COLORS[0],...(ADMIN?{published:$("#cpub").checked}:{}),...($("#csub")?{submitted:$("#csub").checked}:{}),...cmeRow(),instructor:ADMIN&&$("#cins")?$("#cins").value:(id?COURSES.find(c=>c.id===id).instructor:ME.id)};
    await busy(btn,async()=>{ let saved; if(id) saved=await q(sb.from("tr_courses").update(row).eq("id",id).select().single()); else { saved=await q(sb.from("tr_courses").insert(row).select().single()); await q(sb.from("tr_chapters").insert({course_id:saved.id,title:"الفصل الأول",sort:0})); } closeModal(); await loadBase(); delete ITEMS[saved.id]; location.hash="#course-"+saved.id; toast("حُفظت الدورة","ok"); render(); }); return; }
  if(f.id==="chf"){ const id=f.dataset.id, cid=f.dataset.course; const row={course_id:cid,title:$("#cht").value.trim(),sort:+$("#chs").value||0}; await busy(btn,async()=>{ if(id) await q(sb.from("tr_chapters").update(row).eq("id",id)); else await q(sb.from("tr_chapters").insert(row)); closeModal(); await loadCourse(cid); render(); }); return; }
  if(f.id==="itemf"){ const id=f.dataset.id, chId=f.dataset.ch; const ch=Object.values(CH).flat().find(x=>x.id===chId); const kind=$("#ik").value;
    let questions=[], cards=[], attachments=[];
    try{ if(kind==="quiz") questions=textToQ($("#iq").value); if(kind==="video") questions=vqEdRead(); cards=textToPairs($("#icards").value); attachments=textToPairs($("#iatt").value).map(([name,url])=>({name,url})); }catch(err){ toast(errMsg(err),"bad"); return; }
    if(kind==="quiz"&&!questions.length){ toast("أضف سؤالاً واحداً على الأقل","bad"); return; }
    const row={course_id:ch.course_id,chapter_id:chId,kind,title:$("#itt").value.trim(),duration_min:+$("#idur").value||0,free_preview:$("#ifree").checked,sort:+$("#isort").value||0,starts_at:kind==="live"?fromLocal($("#ist").value):null,due_at:kind==="assignment"?fromLocal($("#idue").value):null};
    const content={video_url:$("#ivid").value.trim()||null,meeting_url:$("#imeet").value.trim()||null,file_url:$("#ifile").value.trim()||null,lesson_id:$("#iles").value||null,body:$("#ibody").value.trim(),questions,cards,attachments};
    await busy(btn,async()=>{ let iid=id; if(id) await q(sb.from("tr_items").update(row).eq("id",id)); else { if(!row.sort) row.sort=(ITEMS[ch.course_id]||[]).filter(i=>i.chapter_id===chId).length; iid=(await q(sb.from("tr_items").insert(row).select("id").single())).id; } await q(sb.from("tr_item_content").upsert({item_id:iid,...content})); if(kind==="live") await cmeLiveSave(iid); VQE_ID=null; try{ VQP&&VQP.destroy(); }catch(_){} VQP=null; closeModal(); await loadCourse(ch.course_id); render(); toast("حُفظ الدرس","ok"); }); return; }
  if(f.id==="examf"){ const id=f.dataset.id, cid=f.dataset.course; let qs; try{ qs=textToQ($("#eq").value); }catch(err){ toast(errMsg(err),"bad"); return; } if(!qs.length){ toast("أضف سؤالاً واحداً على الأقل","bad"); return; } const row={course_id:cid,title:$("#et").value.trim(),minutes:+$("#em").value||10,pass_pct:+$("#ep").value||60,attempts:+$("#ea").value||1,questions:qs,published:$("#epub").checked}; await busy(btn,async()=>{ if(id) await q(sb.from("tr_exams").update(row).eq("id",id)); else await q(sb.from("tr_exams").insert(row)); closeModal(); await loadCourse(cid); render(); toast("حُفظ الامتحان","ok"); }); return; }
  if(f.classList.contains("gradef")){ const [g,of,fb]=[...f.querySelectorAll("input")].map(x=>x.value); await busy(btn,async()=>{ await q(sb.from("tr_submissions").update({grade:+g,out_of:+of||20,feedback:fb.trim()||null,graded_by:ME.id,graded_at:new Date().toISOString()}).eq("trainee",f.dataset.t).eq("item_id",f.dataset.i)); SUBS=null; toast("أُرسل التقييم للمتدرّب","ok"); render(); }); return; }
  if(f.id==="replyf"){ const tx=$("#rt").value.trim(); if(!tx) return; await busy(btn,async()=>{ const m=await q(sb.from("tr_messages").insert({trainee:thWith,instructor:ME.id,from_trainee:false,body:tx}).select().single()); THREADS[thWith].ms.push(m); render(); $("#rt")?.focus(); }); return; }
  if(f.id==="dmf"){ const tx=$("#dmt").value.trim(); if(!tx) return; await busy(btn,async()=>{ await q(sb.from("tr_messages").insert({trainee:f.dataset.t,instructor:ME.id,from_trainee:false,body:tx})); closeModal(); toast("أُرسلت الرسالة","ok"); THREADS=null; }); return; }
  if(f.id==="certrejf"){ await busy(btn,async()=>{ await q(sb.rpc("tr_review_cert",{no:f.dataset.no,approve:false,note:$("#crn").value.trim()})); closeModal(); CERTS=null; toast("رُفض الاعتماد وأُبلغ المتدرّب","ok"); render(); }); return; }
  if(f.id==="rejf"){ await busy(btn,async()=>{ await q(sb.rpc("tr_review_order",{o:f.dataset.id,approve:false,note:$("#rjn").value.trim()})); closeModal(); ORDERS=null; toast("رُفض الطلب وأُبلغ المتدرّب","ok"); render(); }); return; }
  if(f.classList.contains("pmf")){ const [lab,act]=f.querySelectorAll("input"); const det=f.querySelector("textarea").value.trim(); await busy(btn,async()=>{ await q(sb.from("tr_pay_methods").update({label:lab.value.trim(),active:act.checked,details:det}).eq("code",f.dataset.code)); toast("حُفظت وسيلة الدفع","ok"); }); return; }
  if(f.id==="cpnf"){ const row={code:$("#cpc").value.trim().toUpperCase(),pct:+$("#cpp").value,max_uses:$("#cpm").value?+$("#cpm").value:null,expires_at:$("#cpe").value?new Date($("#cpe").value+"T23:59:59").toISOString():null}; await busy(btn,async()=>{ await q(sb.from("tr_coupons").insert(row)); CPS=null; toast("أُضيف الكوبون","ok"); render(); }); return; }
});

async function boot(){
  try{
    const {data:{session}}=await sb.auth.getSession(); ME=session?session.user:null; PRO=null;
    if(ME){ const ok=await loadBase(); if(!ok){ PRO=null; MSG=`هذا الحساب (${esc(ME.email)}) حساب متدرّب. افتح <a href="./" style="color:var(--blue);font-weight:700">بوابة المتدرّب</a>.`; } else if(!PRO.approved){ MSG="حسابك في منصة المحاضر بانتظار موافقة الإدارة."; PRO=null; } else MSG=""; }
  }catch(err){ console.error(err); toast(errMsg(err),"bad"); }
  READY=true; render();
}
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

/* ---------- الأسئلة التفاعلية داخل الفيديو: محرّر المحاضر ---------- */
let VQE=[], VQE_ID=null, VQP=null, VQST=null;
function vqEdInit(it,x){ const id=it.id||"new"; if(VQE_ID===id) return; VQE_ID=id; VQST=null; VQE=((x&&x.questions)||[]).filter(q=>q&&q.t!=null&&Array.isArray(q.o)).map(q=>({t:+q.t||0,q:q.q||"",o:[0,1,2,3].map(i=>q.o[i]||""),a:+q.a||0,ex:q.ex||"",req:q.req!==false})); }
function vqEdHtml(it){ return `<details class="card pad vq-ed" id="vqD" style="margin-top:12px"><summary><b>${ico("exam")} أسئلة داخل الفيديو</b> <span class="tag t-blue" id="vqN">${AR(VQE.length)}</span><span class="xs muted"> — يتوقف الفيديو ويسأل المتدرّب</span></summary>
   <p class="xs muted" style="margin:8px 0">شغّل الفيديو في المعاينة، وأوقفه عند اللحظة المناسبة، ثم اضغط «أضف سؤالاً هنا». يعمل مع YouTube وروابط MP4، ولا يعمل مع روابط Google Drive.</p>
   <div id="vqWarn"></div><div class="vq-prev" id="vqPrev"><button type="button" class="btn ghost sm" data-vqe="load">${ico("video")}تحميل المعاينة</button></div>
   <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px"><button type="button" class="btn sm gold" data-vqe="add">+ أضف سؤالاً هنا <span id="vqNow">0:00</span></button><button type="button" class="btn sm ghost" data-vqe="ai">${ico("bot")}اقترح أسئلة بالذكاء الاصطناعي</button>${it.id?`<button type="button" class="btn sm ghost" data-vqe="stats">${ico("chart")}إحصاءات الإجابات</button>`:""}</div>
   <label class="row" style="margin-top:10px;gap:8px;cursor:pointer"><input type="checkbox" id="vqReq" ${VQE.every(q=>q.req!==false)?"checked":""} style="width:20px;height:20px">الأسئلة إجبارية (لا يكمل المتدرّب الفيديو ولا الدرس قبل الإجابة الصحيحة)</label>
   <div id="vqList" class="stack" style="gap:10px;margin-top:10px">${vqEdList()}</div></details>`; }
function vqEdList(){ if(!VQE.length) return `<p class="xs muted">لا أسئلة بعد.</p>`; const S=VQST||{};
  return VQE.map((q,i)=>`<div class="vq-qe" data-i="${i}"><div class="row" style="gap:8px;flex-wrap:wrap"><b class="sm">سؤال ${AR(i+1)}</b><label class="xs row" style="gap:6px">عند<input data-vqf="t" value="${vqFmt(q.t)}" dir="ltr" style="width:72px;padding:4px 6px" aria-label="الوقت دقيقة:ثانية"></label><button type="button" class="btn ghost sm" data-vqe="go" data-i="${i}">انتقل</button><span class="sp"></span>${S[i]?`<span class="tag ${S[i].p>=60?"t-ok":"t-warn"}">أجاب ${AR(S[i].n)} · صحيح من أول مرة ${AR(S[i].p)}٪</span>`:""}<button type="button" class="btn ghost sm" style="color:var(--bad)" data-vqe="del" data-i="${i}" aria-label="حذف السؤال">${ico("x")}</button></div>
   <input data-vqf="q" value="${esc(q.q)}" placeholder="نص السؤال" style="margin-top:6px">
   <div class="vq-oe">${[0,1,2,3].map(j=>`<label class="row" style="gap:6px"><input type="radio" name="vqa${i}" data-vqf="a" value="${j}" ${+q.a===j?"checked":""} style="width:auto" aria-label="الإجابة الصحيحة"><input data-vqf="o${j}" value="${esc(q.o[j]||"")}" placeholder="الخيار ${AR(j+1)}${j>1?" (اختياري)":""}"></label>`).join("")}</div>
   <input data-vqf="ex" value="${esc(q.ex||"")}" placeholder="شرح قصير يظهر بعد الإجابة (اختياري)" style="margin-top:6px"></div>`).join(""); }
function vqEdRefresh(){ const l=$("#vqList"); if(l) l.innerHTML=vqEdList(); const n=$("#vqN"); if(n) n.textContent=AR(VQE.length); }
function vqEdRead(){ VQE=VQE.filter(q=>q.q.trim()||q.o.some(Boolean)); const req=$("#vqReq")?$("#vqReq").checked:true; const bad=VQE.findIndex(q=>!q.q.trim()||q.o.filter(o=>o.trim()).length<2||!String(q.o[+q.a]||"").trim()); if(bad>=0) throw new Error(`أكمل السؤال ${AR(bad+1)} داخل الفيديو: نصّه وخياران على الأقل، والإجابة الصحيحة على خيار مكتوب`);
  return VQE.map(q=>({t:Math.round(q.t),q:q.q.trim(),o:q.o.map(o=>o.trim()),a:+q.a,ex:q.ex.trim(),req})).sort((a,b)=>a.t-b.t); }
async function vqEdLoad(){ const u=($("#ivid")||{}).value?.trim()||""; const w=$("#vqWarn"), h=$("#vqPrev"); if(!h) return; w.innerHTML=""; if(VQP){ try{ VQP.destroy(); }catch(_){} VQP=null; }
  if(!u){ w.innerHTML=`<p class="xs" style="color:var(--bad)">أضف رابط الفيديو أولاً.</p>`; return; }
  if(vqDrive(u)){ w.innerHTML=`<p class="xs" style="background:var(--goldbg);border-radius:10px;padding:8px 10px">روابط Google Drive لا تسمح بإيقاف الفيديو عند وقت محدد، فلن تظهر الأسئلة للمتدرّب. ارفع الفيديو على YouTube (غير مُدرج) أو استخدم رابط MP4، أو اكتب أوقات الأسئلة يدوياً لاستخدامها لاحقاً.</p>`; return; }
  h.innerHTML=`<div class="vq-stage" id="vqHost"></div>`; try{ VQP=await vqPlayer($("#vqHost"),u); const tick=setInterval(()=>{ const e=$("#vqNow"); if(!e||!VQP){ clearInterval(tick); return; } e.textContent=vqFmt(VQP.time()); },400); }catch(err){ w.innerHTML=`<p class="xs" style="color:var(--bad)">${esc(errMsg(err))}</p>`; } }
async function vqEdAI(btn){ const title=$("#itt").value.trim(), desc=($("#ibody")||{}).value||"", dur=Math.max(1,+$("#idur").value||0)*60||(VQP?VQP.dur():0)||600; if(!title) return toast("اكتب عنوان الدرس أولاً","bad");
  await busy(btn,async()=>{ const {data:{session}}=await sb.auth.getSession(); const n=Math.max(2,Math.min(8,Math.round(dur/240)));
    const sys="أنت مصمم تعليمي طبي وصيدلاني. اكتب أسئلة اختيار من متعدد قصيرة وواضحة بالعربية الفصحى (المصطلحات العلمية بالإنجليزية بين قوسين عند الحاجة) تُعرض أثناء مشاهدة فيديو تعليمي لقياس الفهم. أعد JSON فقط بالشكل: {\"questions\":[{\"t\":ثواني,\"q\":\"\",\"o\":[\"\",\"\",\"\",\"\"],\"a\":رقم الخيار الصحيح من 0,\"ex\":\"شرح في جملة\"}]}";
    const user=`عنوان الدرس: ${title}\nوصف الدرس: ${desc.slice(0,3000)||"(لا يوجد)"}\nمدة الفيديو بالثواني: ${Math.round(dur)}\nاكتب ${n} أسئلة موزعة على مدة الفيديو (لا تضع سؤالاً في أول 30 ثانية).`;
    const r=await fetch(SB_URL+"/functions/v1/ai",{method:"POST",headers:{"Content-Type":"application/json",apikey:SB_KEY,Authorization:"Bearer "+(session?.access_token||SB_KEY)},body:JSON.stringify({action:"chat",json:true,maxTokens:2500,temperature:0.5,messages:[{role:"system",content:sys},{role:"user",content:user}]})});
    const d=await r.json().catch(()=>({})); if(!r.ok||d.error) throw new Error(d.error||"تعذّر الاتصال بالذكاء الاصطناعي");
    let o; try{ o=JSON.parse(String(d.text||"").replace(/^```(?:json)?|```$/g,"").trim()); }catch(_){ const m=String(d.text||"").match(/\{[\s\S]*\}/); o=m?JSON.parse(m[0]):null; }
    const qs=(o&&o.questions||[]).filter(q=>q&&q.q&&Array.isArray(q.o)); if(!qs.length) throw new Error("لم يُرجع الذكاء الاصطناعي أسئلة، أعد المحاولة");
    qs.forEach(q=>VQE.push({t:Math.max(0,Math.min(dur,+q.t||0)),q:String(q.q),o:[0,1,2,3].map(i=>String(q.o[i]||"")),a:Math.max(0,Math.min(3,+q.a||0)),ex:String(q.ex||""),req:true})); VQE.sort((a,b)=>a.t-b.t); vqEdRefresh(); toast(`أُضيفت ${AR(qs.length)} أسئلة مقترحة — راجعها وعدّل أوقاتها قبل الحفظ`,"ok"); }); }
document.addEventListener("click",async e=>{ const t=e.target.closest("[data-vqe]"); if(!t) return; const a=t.dataset.vqe, i=+t.dataset.i;
  if(a==="load") return vqEdLoad();
  if(a==="add"){ VQE.push({t:VQP?VQP.time():0,q:"",o:["","","",""],a:0,ex:"",req:true}); VQE.sort((x,y)=>x.t-y.t); try{ VQP&&VQP.pause(); }catch(_){} vqEdRefresh(); return; }
  if(a==="del"){ VQE.splice(i,1); vqEdRefresh(); return; }
  if(a==="go"){ if(!VQP) await vqEdLoad(); if(VQP){ VQP.seek(VQE[i].t); } return; }
  if(a==="ai") return vqEdAI(t);
  if(a==="stats"){ const id=$("#itemf")?.dataset.id; if(!id) return; await busy(t,async()=>{ const r=await q(sb.rpc("tr_vq_stats",{item:id})); const S={}; (r||[]).forEach(s=>{ S[s.qi]={n:s.n,p:s.n?Math.round(s.first/s.n*100):0}; }); VQST=S; vqEdRefresh(); if(!(r||[]).length) toast("لم يُجب أي متدرّب بعد","ok"); }); return; }
});
document.addEventListener("input",e=>{ const f=e.target.dataset&&e.target.dataset.vqf; if(!f) return; const box=e.target.closest(".vq-qe"); if(!box) return; const qq=VQE[+box.dataset.i]; if(!qq) return;
  if(f==="t"){ const v=vqParse(e.target.value); if(v!=null) qq.t=v; } else if(f==="q") qq.q=e.target.value; else if(f==="ex") qq.ex=e.target.value; else if(f==="a") qq.a=+e.target.value; else if(/^o\d$/.test(f)) qq.o[+f[1]]=e.target.value; });
document.addEventListener("change",e=>{ if(e.target.dataset&&e.target.dataset.vqf==="a"){ const box=e.target.closest(".vq-qe"); if(box&&VQE[+box.dataset.i]) VQE[+box.dataset.i].a=+e.target.value; } });
