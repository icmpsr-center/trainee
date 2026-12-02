-- ===== نظام ساعات التعليم الطبي المستمر (CME) — المرحلة الأولى: الدورات المسجّلة =====
-- ملف الممارس الصحي
alter table public.trainees add column if not exists cme_name_ar text, add column if not exists cme_name_en text,
  add column if not exists license_no text, add column if not exists prof_cat text, add column if not exists specialty text;

-- إعدادات الدورة المعتمدة (بيد المدير فقط)
alter table public.tr_courses add column if not exists cme_on boolean not null default false,
  add column if not exists cme_hours numeric(5,2), add column if not exists cme_body text, add column if not exists cme_ref text,
  add column if not exists cme_pass int not null default 75, add column if not exists cme_funding text not null default 'self',
  add column if not exists cme_grant text, add column if not exists cme_exam uuid, add column if not exists cme_from date, add column if not exists cme_until date;
create or replace function public.tr_course_guard() returns trigger language plpgsql security invoker set search_path = public
as $$
begin
  if current_user in ('authenticated','anon') and not is_admin() then
    if tg_op = 'INSERT' then
      new.published := false; new.instructor := auth.uid(); new.cme_on := false;
    else
      new.published := old.published; new.instructor := old.instructor;
      if old.published then new.price := old.price; new.old_price := old.old_price; end if;
      new.cme_on := old.cme_on; new.cme_hours := old.cme_hours; new.cme_body := old.cme_body; new.cme_ref := old.cme_ref; new.cme_pass := old.cme_pass;
      new.cme_funding := old.cme_funding; new.cme_grant := old.cme_grant; new.cme_exam := old.cme_exam; new.cme_from := old.cme_from; new.cme_until := old.cme_until;
    end if;
  end if;
  if new.published then new.submitted := false; end if;
  if new.cme_on and new.cme_from is null then new.cme_from := current_date; end if;
  if new.cme_on and new.cme_until is null then new.cme_until := coalesce(new.cme_from, current_date) + interval '2 years'; end if;
  new.cme_pass := least(100, greatest(50, coalesce(new.cme_pass, 75)));
  return new;
end $$;

-- إقرار تضارب المصالح لكل محاضر في كل دورة
create table if not exists public.tr_coi(
  course_id uuid not null references public.tr_courses(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  has_rel boolean not null default false, details text, signed_at timestamptz not null default now(),
  primary key (course_id, profile_id));
alter table public.tr_coi enable row level security;
drop policy if exists coi_read on public.tr_coi; create policy coi_read on public.tr_coi for select to authenticated using (true);
drop policy if exists coi_write on public.tr_coi; create policy coi_write on public.tr_coi for all to authenticated
  using (is_admin() or profile_id = (select auth.uid())) with check (is_admin() or (profile_id = (select auth.uid()) and exists(select 1 from tr_courses c where c.id = course_id and c.instructor = (select auth.uid()))));

-- البوابة الأولى: إقرار المتدرّب ببيان الاستقلالية
create table if not exists public.tr_cme_ack(trainee uuid not null references public.trainees(id) on delete cascade, course_id uuid not null references public.tr_courses(id) on delete cascade, acked_at timestamptz not null default now(), primary key (trainee, course_id));
-- البوابة الرابعة: استبيان تقييم الجودة
create table if not exists public.tr_cme_survey(trainee uuid not null references public.trainees(id) on delete cascade, course_id uuid not null references public.tr_courses(id) on delete cascade, answers jsonb not null, created_at timestamptz not null default now(), primary key (trainee, course_id));
-- محفظة الساعات
create table if not exists public.tr_cme_credits(id bigserial primary key, trainee uuid not null references public.trainees(id) on delete cascade, course_id uuid references public.tr_courses(id) on delete set null,
  cert_no text unique, course_title text, hours numeric(5,2) not null, body text, ref text, kind text not null default 'course', earned_at timestamptz not null default now());
alter table public.tr_cme_ack enable row level security; alter table public.tr_cme_survey enable row level security; alter table public.tr_cme_credits enable row level security;
drop policy if exists cme_ack_read on public.tr_cme_ack; create policy cme_ack_read on public.tr_cme_ack for select to authenticated using (trainee = (select auth.uid()) or is_admin());
drop policy if exists cme_sv_read on public.tr_cme_survey; create policy cme_sv_read on public.tr_cme_survey for select to authenticated using (trainee = (select auth.uid()) or is_admin() or exists(select 1 from tr_courses c where c.id = course_id and c.instructor = (select auth.uid())));
drop policy if exists cme_cr_read on public.tr_cme_credits; create policy cme_cr_read on public.tr_cme_credits for select to authenticated using (trainee = (select auth.uid()) or is_admin());

-- بيانات الشهادة المعتمدة تُحفظ لحظة الإصدار
alter table public.tr_certificates add column if not exists cme jsonb;

-- اقتراح الساعات: مجموع دقائق المحتوى (الدروس والمحاضرات، دون الجلسات المباشرة غير المسجّلة) ← ساعة لكل 60 دقيقة، بالربع ساعة، 0.25–30
create or replace function public.tr_cme_suggest(c uuid) returns jsonb language sql stable security definer set search_path to 'public' as $$
  with m as (select coalesce(sum(coalesce(nullif(i.duration_min,0), l.duration_min, 0)),0) mins
    from tr_items i left join tr_item_content ic on ic.item_id = i.id left join lessons l on l.id = ic.lesson_id
    where i.course_id = c and i.kind in ('video','lecture','file','cards','live'))
  select jsonb_build_object('minutes', mins, 'hours', least(30, greatest(0.25, floor(mins / 15.0) * 0.25))) from m $$;

-- حالة البوابات الأربع لمتدرّب في دورة معتمدة
create or replace function public.tr_cme_eval(u uuid, c uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r tr_courses; t trainees; total int; done int; best numeric; prof boolean; ack timestamptz; sv timestamptz; ce tr_certificates;
begin
  select * into r from tr_courses where id = c; if not found or not r.cme_on then return null; end if;
  select * into t from trainees where id = u;
  prof := coalesce(btrim(t.cme_name_ar),'') <> '' and coalesce(btrim(t.cme_name_en),'') <> '' and coalesce(btrim(t.license_no),'') <> '' and coalesce(t.prof_cat,'') <> '' and coalesce(btrim(t.specialty),'') <> '';
  select acked_at into ack from tr_cme_ack where trainee = u and course_id = c;
  select count(*) into total from tr_items where course_id = c;
  select count(*) into done from tr_progress p join tr_items i on i.id = p.item_id where p.trainee = u and p.course_id = c;
  select max(case when a.total > 0 then a.score * 100.0 / a.total end) into best from tr_exam_attempts a join tr_exams e on e.id = a.exam_id
    where a.trainee = u and e.course_id = c and e.published and (r.cme_exam is null or e.id = r.cme_exam);
  select created_at into sv from tr_cme_survey where trainee = u and course_id = c;
  select * into ce from tr_certificates where trainee = u and course_id = c order by issued_at desc limit 1;
  return jsonb_build_object('profile', prof, 'ack', ack is not null, 'content', jsonb_build_object('done', done, 'total', total, 'ok', total > 0 and done >= total),
    'exam', jsonb_build_object('best', round(coalesce(best,0)), 'pass', r.cme_pass, 'ok', coalesce(best,0) >= r.cme_pass, 'has', exists(select 1 from tr_exams e where e.course_id = c and e.published)),
    'survey', sv is not null, 'cert', case when ce.cert_no is null then null else jsonb_build_object('no', ce.cert_no, 'status', ce.status) end,
    'hours', r.cme_hours, 'body', r.cme_body, 'ref', r.cme_ref, 'until', r.cme_until, 'expired', r.cme_until is not null and r.cme_until < current_date);
end $$;
revoke all on function public.tr_cme_eval(uuid,uuid) from public, anon, authenticated;

-- إصدار طلب الشهادة بعد اكتمال البوابات الأربع (بانتظار اعتماد المدير أو المدرب المخوّل)
create or replace function public.tr_cme_check(u uuid, c uuid) returns void language plpgsql security definer set search_path to 'public' as $$
declare s jsonb := public.tr_cme_eval(u, c); r tr_courses; t trainees; no text;
begin
  if s is null or not (s->>'profile')::boolean or not (s->>'ack')::boolean or not (s->'content'->>'ok')::boolean or not (s->'exam'->>'ok')::boolean or not (s->>'survey')::boolean then return; end if;
  if exists(select 1 from tr_certificates where trainee = u and course_id = c and status <> 'rejected') then return; end if;
  select * into r from tr_courses where id = c; select * into t from trainees where id = u;
  no := 'CME-' || to_char(now(),'YYYY') || '-' || lpad((floor(random()*900000)+100000)::int::text, 6, '0');
  insert into tr_certificates(cert_no, trainee, course_id, status, grade, cme) values (no, u, c, 'pending', (s->'exam'->>'best')::int,
    jsonb_build_object('hours', r.cme_hours, 'body', r.cme_body, 'ref', r.cme_ref, 'name_ar', t.cme_name_ar, 'name_en', t.cme_name_en, 'license', t.license_no, 'cat', t.prof_cat, 'specialty', t.specialty, 'done', to_char(now(),'YYYY-MM-DD')));
  update tr_enrollments set completed_at = coalesce(completed_at, now()) where trainee = u and course_id = c;
  perform tr_notify(u, 'اكتملت متطلبات الساعات المعتمدة', 'أتممت البوابات الأربع. شهادة CME بانتظار اعتماد إدارة المركز، وتُضاف الساعات إلى محفظتك فور اعتمادها.', '#certs');
end $$;
revoke all on function public.tr_cme_check(uuid,uuid) from public, anon, authenticated;

-- إكمال الدروس: الدورات المعتمدة لا تُصدر شهادتها إلا عبر البوابات الأربع
create or replace function public.tr_after_progress() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare k text; total int; done int; no text; cm boolean;
begin
  select kind into k from tr_items where id = new.item_id;
  perform tr_award(new.trainee, case k when 'quiz' then 40 when 'assignment' then 50 when 'live' then 40 when 'lecture' then 60 else 20 end);
  update tr_enrollments set last_item = new.item_id where trainee = new.trainee and course_id = new.course_id;
  select cme_on into cm from tr_courses where id = new.course_id;
  if coalesce(cm,false) then perform tr_cme_check(new.trainee, new.course_id); return null; end if;
  select count(*) into total from tr_items where course_id = new.course_id;
  select count(*) into done from tr_progress where trainee = new.trainee and course_id = new.course_id;
  if done >= total and not exists(select 1 from tr_certificates where trainee = new.trainee and course_id = new.course_id) then
    no := 'ICM-' || to_char(now(),'YYYY') || '-' || lpad((floor(random()*900000)+100000)::int::text, 6, '0');
    insert into tr_certificates(cert_no, trainee, course_id, status) values (no, new.trainee, new.course_id, 'pending');
    update tr_enrollments set completed_at = now() where trainee = new.trainee and course_id = new.course_id;
    perform tr_notify(new.trainee, 'أكملت البرنامج', 'أكملت كل متطلبات الدورة. شهادتك بانتظار اعتماد إدارة المركز، وسيصلك إشعار عند صدورها.', '#certs');
  end if;
  return null;
end $$;

-- الاختبار البعدي في الدورة المعتمدة: بعد الإقرار وإتمام المحتوى فقط
create or replace function public.tr_cme_exam_guard() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare c uuid; s jsonb;
begin
  select course_id into c from tr_exams where id = new.exam_id;
  s := public.tr_cme_eval(new.trainee, c);
  if s is not null and (not (s->>'ack')::boolean or not (s->'content'->>'ok')::boolean) then
    raise exception 'الاختبار البعدي يُفتح بعد إقرار بيان الاستقلالية وإتمام كل دروس الدورة';
  end if;
  return new;
end $$;
drop trigger if exists trg_cme_exam_guard on public.tr_exam_attempts;
create trigger trg_cme_exam_guard before insert on public.tr_exam_attempts for each row execute function public.tr_cme_exam_guard();
create or replace function public.tr_cme_after_exam() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin perform public.tr_cme_check(new.trainee, (select course_id from tr_exams where id = new.exam_id)); return null; end $$;
drop trigger if exists trg_cme_after_exam on public.tr_exam_attempts;
create trigger trg_cme_after_exam after insert on public.tr_exam_attempts for each row execute function public.tr_cme_after_exam();

-- عند اعتماد شهادة CME تُضاف الساعات للمحفظة، وعند إلغائها تُحذف
create or replace function public.tr_cme_after_cert() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.cme is null then return null; end if;
  if new.status = 'approved' and not coalesce(new.revoked,false) then
    insert into tr_cme_credits(trainee, course_id, cert_no, course_title, hours, body, ref, earned_at)
      values (new.trainee, new.course_id, new.cert_no, (select title from tr_courses where id = new.course_id), coalesce((new.cme->>'hours')::numeric,0), new.cme->>'body', new.cme->>'ref', coalesce(new.approved_at, now()))
      on conflict (cert_no) do nothing;
    perform tr_notify(new.trainee, 'أُضيفت ساعات معتمدة إلى محفظتك', 'اعتُمدت شهادة CME وأُضيفت ' || coalesce(new.cme->>'hours','0') || ' ساعة إلى محفظة ساعاتك.', '#wallet');
  else
    delete from tr_cme_credits where cert_no = new.cert_no;
  end if;
  return null;
end $$;
drop trigger if exists trg_cme_after_cert on public.tr_certificates;
create trigger trg_cme_after_cert after update of status, revoked on public.tr_certificates for each row execute function public.tr_cme_after_cert();

-- واجهات المتدرّب
create or replace function public.tr_cme_status(c uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
begin if auth.uid() is null then return null; end if; return public.tr_cme_eval(auth.uid(), c); end $$;
create or replace function public.tr_cme_ack_course(c uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
begin
  if not tr_is_enrolled(c) then raise exception 'سجّل في الدورة أولاً'; end if;
  if not exists(select 1 from tr_courses where id = c and cme_on) then raise exception 'الدورة غير معتمدة'; end if;
  insert into tr_cme_ack(trainee, course_id) values (auth.uid(), c) on conflict do nothing;
  return public.tr_cme_eval(auth.uid(), c);
end $$;
create or replace function public.tr_cme_survey_submit(c uuid, a jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare s jsonb := public.tr_cme_eval(auth.uid(), c);
begin
  if s is null then raise exception 'الدورة غير معتمدة'; end if;
  if not (s->'exam'->>'ok')::boolean then raise exception 'يُفتح الاستبيان بعد اجتياز الاختبار البعدي'; end if;
  if jsonb_typeof(a) <> 'object' then raise exception 'إجابات غير صالحة'; end if;
  insert into tr_cme_survey(trainee, course_id, answers) values (auth.uid(), c, a) on conflict (trainee, course_id) do nothing;
  perform public.tr_cme_check(auth.uid(), c);
  return public.tr_cme_eval(auth.uid(), c);
end $$;
-- بيان الاستقلالية: إقرارات المحاضرين وحالة التمويل
create or replace function public.tr_cme_disclosure(c uuid) returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('funding', r.cme_funding, 'grant', r.cme_grant, 'body', r.cme_body, 'ref', r.cme_ref, 'hours', r.cme_hours, 'pass', r.cme_pass, 'until', r.cme_until,
    'coi', coalesce((select jsonb_agg(jsonb_build_object('name', p.full_name, 'has', d.has_rel, 'details', d.details, 'at', d.signed_at)) from tr_coi d join profiles p on p.id = d.profile_id where d.course_id = c), '[]'::jsonb))
  from tr_courses r where r.id = c and r.cme_on $$;
-- للمدير: الاعتمادات التي تنتهي خلال 60 يوماً أو انتهت
create or replace function public.tr_cme_expiring() returns table(id uuid, title text, cme_until date, days int) language sql stable security definer set search_path to 'public' as $$
  select id, title, cme_until, (cme_until - current_date)::int from tr_courses where is_admin() and cme_on and cme_until is not null and cme_until <= current_date + 60 order by cme_until $$;
revoke all on function public.tr_cme_status(uuid), public.tr_cme_ack_course(uuid), public.tr_cme_survey_submit(uuid,jsonb), public.tr_cme_expiring(), public.tr_cme_suggest(uuid) from public, anon;
grant execute on function public.tr_cme_status(uuid), public.tr_cme_ack_course(uuid), public.tr_cme_survey_submit(uuid,jsonb), public.tr_cme_expiring(), public.tr_cme_suggest(uuid), public.tr_cme_disclosure(uuid) to authenticated;
grant execute on function public.tr_cme_disclosure(uuid) to anon;

-- التحقق العام: شهادة البرنامج تحمل بيانات CME إن وُجدت
create or replace function public.cert_verify(p_no text) returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(
   (select jsonb_build_object('kind','lesson','no', a.cert_no, 'name', a.name, 'pct', a.pct, 'date', to_char(a.created_at,'YYYY-MM-DD'), 'lesson', l.title,
      'course', coalesce(nullif(l.settings->'presenter'->>'course',''), nullif(l.subject,''), l.title),
      'course_en', l.settings->'course'->'en'->>'title',
      'lecturer', coalesce(nullif(l.settings->'video'->>'name',''), p.full_name, ''),
      'revoked', a.cert_revoked,
      'tpl', (select value from app_settings where key='cert_template'))
    from exam_attempts a join lessons l on l.id = a.lesson_id left join profiles p on p.id = l.owner
    where a.cert_no = upper(btrim(p_no)) limit 1),
   (select jsonb_build_object('kind', case when x.cme is not null then 'cme' else 'program' end, 'no', x.cert_no,
      'name', coalesce(nullif(x.cme->>'name_ar',''), t.full_name), 'name_en', x.cme->>'name_en', 'pct', x.grade, 'date', coalesce(x.cme->>'done', to_char(coalesce(x.approved_at, x.issued_at),'YYYY-MM-DD')),
      'course', c.title, 'lecturer', coalesce(ip.full_name,''), 'revoked', coalesce(x.revoked,false),
      'cme', x.cme,
      'tpl', case when sg.by = 'trainer'
        then coalesce(tp.value,'{}'::jsonb) || jsonb_build_object('signer', jsonb_build_object('ar_n',sg.j->>'ar_n','ar_t',sg.j->>'ar_t','en_n',sg.j->>'en_n','en_t',sg.j->>'en_t'),
             'sig', case when coalesce(sg.j->>'sig_url','') <> '' then coalesce(tp.value->'sig','{}'::jsonb) || jsonb_build_object('url', sg.j->>'sig_url', 'on', true) else jsonb_build_object('on', false) end)
        else tp.value end)
    from tr_certificates x join trainees t on t.id = x.trainee join tr_courses c on c.id = x.course_id
    left join profiles ip on ip.id = c.instructor
    left join app_settings tp on tp.key = 'cert_template'
    left join lateral (select public.tr_cert_sign(x.cert_no) j, public.tr_cert_sign(x.cert_no)->>'by' by) sg on true
    where x.cert_no = upper(btrim(p_no)) and x.status = 'approved' limit 1)) $$;
grant execute on function public.cert_verify(text) to anon, authenticated;
