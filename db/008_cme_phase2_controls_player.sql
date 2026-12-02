alter table public.tr_lesson_progress add column if not exists video_len int;
-- ===== CME المرحلة الثانية: تحكم المدير (عام + لكل محاضر) والمشغّل المحكوم بنسبة 90٪ =====
create or replace function public.tr_cme_global() returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce((select (value->>'on')::boolean from app_settings where key = 'cme_system'), true) $$;
grant execute on function public.tr_cme_global() to anon, authenticated;

create table if not exists public.tr_cme_lecturers(profile_id uuid primary key references public.profiles(id) on delete cascade, added_by uuid, created_at timestamptz not null default now());
alter table public.tr_cme_lecturers enable row level security;
drop policy if exists cmel_admin on public.tr_cme_lecturers; create policy cmel_admin on public.tr_cme_lecturers for all to authenticated using (is_admin()) with check (is_admin());
drop policy if exists cmel_read on public.tr_cme_lecturers; create policy cmel_read on public.tr_cme_lecturers for select to authenticated using (profile_id = (select auth.uid()));

-- المحاضر المخوّل (والنظام مفعّل) يختار مسار دوراته ويضبط إعدادات اعتمادها؛ غيره لا يغيّرها
create or replace function public.tr_course_guard() returns trigger language plpgsql security invoker set search_path = public
as $$
declare ok boolean;
begin
  if current_user in ('authenticated','anon') and not is_admin() then
    ok := tr_cme_global() and exists(select 1 from tr_cme_lecturers where profile_id = auth.uid());
    if tg_op = 'INSERT' then
      new.published := false; new.instructor := auth.uid();
      if not ok then new.cme_on := false; end if;
    else
      new.published := old.published; new.instructor := old.instructor;
      if old.published then new.price := old.price; new.old_price := old.old_price; end if;
      if not ok then
        new.cme_on := old.cme_on; new.cme_hours := old.cme_hours; new.cme_body := old.cme_body; new.cme_ref := old.cme_ref; new.cme_pass := old.cme_pass;
        new.cme_funding := old.cme_funding; new.cme_grant := old.cme_grant; new.cme_exam := old.cme_exam; new.cme_from := old.cme_from; new.cme_until := old.cme_until;
      end if;
    end if;
  end if;
  if new.published then new.submitted := false; end if;
  if new.cme_on and new.cme_from is null then new.cme_from := current_date; end if;
  if new.cme_on and new.cme_until is null then new.cme_until := coalesce(new.cme_from, current_date) + interval '2 years'; end if;
  new.cme_pass := least(100, greatest(50, coalesce(new.cme_pass, 75)));
  return new;
end $$;

-- إيقاف النظام عامّاً يجعل كل الدورات بالمسار الاعتيادي
create or replace function public.tr_cme_eval(u uuid, c uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r tr_courses; t trainees; total int; done int; best numeric; prof boolean; ack timestamptz; sv timestamptz; ce tr_certificates;
begin
  if not tr_cme_global() then return null; end if;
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
create or replace function public.tr_after_progress() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare k text; total int; done int; no text; cm boolean;
begin
  select kind into k from tr_items where id = new.item_id;
  perform tr_award(new.trainee, case k when 'quiz' then 40 when 'assignment' then 50 when 'live' then 40 when 'lecture' then 60 else 20 end);
  update tr_enrollments set last_item = new.item_id where trainee = new.trainee and course_id = new.course_id;
  select cme_on and tr_cme_global() into cm from tr_courses where id = new.course_id;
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

-- هل المحاضرة جزء من دورة معتمدة مسجّل فيها المتدرّب؟ (مشغّل محكوم + 90٪)
create or replace function public.tr_lesson_cme(p_uid uuid, p_lesson uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select tr_cme_global() and exists(select 1 from tr_item_content ic join tr_items i on i.id = ic.item_id join tr_courses c on c.id = i.course_id
    join tr_enrollments e on e.course_id = c.id and e.trainee = p_uid where ic.lesson_id = p_lesson and c.cme_on) $$;
revoke all on function public.tr_lesson_cme(uuid,uuid) from public, anon, authenticated;

create or replace function public.tr_lp_eval(p_uid uuid, p_lesson uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare rq jsonb := public.tr_lesson_req(p_lesson); p record; nm text; best numeric; miss jsonb := '[]'; done boolean; it record; cm boolean := public.tr_lesson_cme(p_uid, p_lesson); l lessons;
begin
  if rq is null then return null; end if;
  insert into tr_lesson_progress(trainee, lesson_id) values (p_uid, p_lesson) on conflict do nothing;
  select * into p from tr_lesson_progress where trainee = p_uid and lesson_id = p_lesson;
  -- اشتراط المركز: مشاهدة الفيديو كاملاً (100٪ من مدته الفعلية) في كل الدورات، بسماحية ثانيتين لنهاية الملف
  if (rq->>'video_s')::int > 0 then
    select * into l from lessons where id = p_lesson;
    rq := rq || jsonb_build_object('video_s', greatest(30, greatest(coalesce(p.video_len,0), round(0.9*coalesce(nullif(l.settings->'timeline'->>'total','')::numeric, nullif(l.duration_min,0)*60, 60))::int) - 2), 'video_pct', 100);
  end if;
  rq := rq || jsonb_build_object('cme', cm);
  select full_name into nm from trainees where id = p_uid;
  select max(a.pct) into best from exam_attempts a where a.lesson_id = p_lesson and not a.voided
    and (a.grading->>'trainee' = p_uid::text or (a.grading->>'trainee' is null and a.session_id is null and nm is not null and a.name = btrim(nm)))
    and not (coalesce(a.suspicion->>'level','') = 'high' and coalesce((a.suspicion->>'released')::boolean,false) = false);
  if (rq->>'slides')::int > 0 and p.slides_max < (rq->>'slides')::int then miss := miss || jsonb_build_object('k','slides','have',p.slides_max,'need',(rq->>'slides')::int); end if;
  if (rq->>'video_s')::int > 0 and p.video_secs < (rq->>'video_s')::int then miss := miss || jsonb_build_object('k','video','have',p.video_secs,'need',(rq->>'video_s')::int); end if;
  if (rq->>'drills')::int > 0 and p.drills < (rq->>'drills')::int then miss := miss || jsonb_build_object('k','drills','have',p.drills,'need',(rq->>'drills')::int); end if;
  if (rq->>'vq')::int > 0 and p.vq_n < (rq->>'vq')::int then miss := miss || jsonb_build_object('k','vq','have',p.vq_n,'need',(rq->>'vq')::int); end if;
  if (rq->>'exam')::boolean and coalesce(best,0) < 75 then miss := miss || jsonb_build_object('k','exam','have',coalesce(best,0),'need',75); end if;
  done := jsonb_array_length(miss) = 0;
  if done and p.completed_at is null then
    update tr_lesson_progress set completed_at = now() where trainee = p_uid and lesson_id = p_lesson;
    for it in select i.id, i.course_id from tr_item_content ic join tr_items i on i.id = ic.item_id
      where ic.lesson_id = p_lesson and i.kind = 'lecture' and exists(select 1 from tr_enrollments e where e.course_id = i.course_id and e.trainee = p_uid) loop
      insert into tr_progress(trainee, item_id, course_id) values (p_uid, it.id, it.course_id) on conflict do nothing;
    end loop;
  end if;
  return jsonb_build_object('req', rq, 'have', jsonb_build_object('slides', p.slides_max, 'video_s', p.video_secs, 'drills', p.drills, 'vq', p.vq_n, 'exam', best),
    'missing', miss, 'done', done or p.completed_at is not null, 'completed_at', coalesce(p.completed_at, case when done then now() end), 'cme', cm);
end $$;
revoke all on function public.tr_lp_eval(uuid,uuid) from public, anon, authenticated;

alter table public.tr_lesson_progress add column if not exists video_len int;
drop function if exists public.tr_lp_report(uuid,int,int,int,int);
create or replace function public.tr_lp_report(p_lesson uuid, p_slide int default 0, p_add_secs int default 0, p_drills int default 0, p_vq int default 0, p_dur int default null) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare uid uuid := auth.uid(); p record; addv int;
begin
  if uid is null or not exists(select 1 from trainees where id = uid) or not public.tr_lesson_ok(p_lesson) then return null; end if;
  insert into tr_lesson_progress(trainee, lesson_id) values (uid, p_lesson) on conflict do nothing;
  select * into p from tr_lesson_progress where trainee = uid and lesson_id = p_lesson for update;
  addv := greatest(0, least(coalesce(p_add_secs,0), ceil(extract(epoch from now() - p.updated_at))::int + 5, 120));
  update tr_lesson_progress set
    slides_max = greatest(slides_max, least(coalesce(p_slide,0), 1000)),
    video_secs = video_secs + addv,
    drills = greatest(drills, least(coalesce(p_drills,0), 500)),
    vq_n = greatest(vq_n, least(coalesce(p_vq,0), 100)),
    video_len = case when p_dur between 10 and 36000 then greatest(coalesce(video_len,0), p_dur) else video_len end,
    updated_at = now()
  where trainee = uid and lesson_id = p_lesson;
  return public.tr_lp_eval(uid, p_lesson);
end $$;
revoke all on function public.tr_lp_report(uuid,int,int,int,int,int) from public, anon; grant execute on function public.tr_lp_report(uuid,int,int,int,int,int) to authenticated;
