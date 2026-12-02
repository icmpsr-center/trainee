const ico=(n,c="")=>`<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${P[n]||P.info}</svg>`;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const AR=n=>Number(n||0).toLocaleString("ar-EG");
const money=n=>"$"+(Math.round((+n||0)*100)/100).toLocaleString("en-US");
const DAY=864e5, HOUR=36e5, NOW=()=>Date.now();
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
