-- طلبات تطوير منصة المحاضر (2 ديسمبر 2026):
-- (1) عرض المحاضرات في البوابة مربوط بمفتاح «ربط بوابة المتدرّب» tr_link_on()
-- (2) لا تُكشف الإجابات الصحيحة ولا تعليلها بعد الامتحان
-- (3) درس المحاضرة لا يكتمل بالامتحان وحده (دوال الإكمال تُضاف من منصة المحاضر)
-- (4) الشهادة لا تصدر تلقائياً: تصدر بعد إكمال البرنامج كاملاً وباعتماد المدير أو مدرّب مخوَّل

create or replace function public.tr_lecture(item uuid) returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare i tr_items; lid uuid; r jsonb;
begin
  if not tr_link_on() then raise exception 'عرض المحاضرات في البوابة متوقف حالياً من إدارة المنصة'; end if;
  select * into i from tr_items where id = item and kind = 'lecture';
  if not found then raise exception 'الدرس غير موجود'; end if;
  if not (i.free_preview or tr_is_enrolled(i.course_id) or tr_can_manage(i.course_id)) then raise exception 'سجّل في الدورة أولاً'; end if;
  select lesson_id into lid from tr_item_content where item_id = item;
  if lid is null then return null; end if;
  select jsonb_build_object('id', l.id, 'title', l.title, 'subject', l.subject, 'level', l.level, 'duration_min', l.duration_min,
     'field', coalesce(l.settings->>'field','med'), 'notation', l.settings->>'notation',
     'video_url', l.video_url, 'video_en', nullif(l.settings->>'video_en',''),
     'cpage', case when coalesce((l.settings->'course'->>'on')::boolean,false) then l.settings->'course' else null end,
     'exam', (select jsonb_build_object('title', e.title, 'title_en', e.settings->'title_en', 'questions',
        coalesce((select jsonb_agg(jsonb_build_object('q', x.q->'q', 'q_en', x.q->'q_en', 'options', x.q->'options', 'options_en', x.q->'options_en') order by x.ord)
          from jsonb_array_elements(e.questions) with ordinality as x(q, ord) where coalesce(x.q->>'t','mcq') <> 'essay' and x.q ? 'answer'), '[]'::jsonb))
        from exams e where e.id::text = l.settings->>'exam' and e.owner = l.owner))
  into r from lessons l where l.id = lid;
  return r;
end $$;

-- النتيجة فقط: لا إجابات صحيحة ولا تعليل، ولا إكمال للدرس من الامتحان وحده
create or replace function public.tr_lecture_submit(item uuid, answers jsonb) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare i tr_items; lid uuid; qs jsonb; s int := 0; t int; k int; pct int;
begin
  if not tr_link_on() then raise exception 'عرض المحاضرات في البوابة متوقف حالياً من إدارة المنصة'; end if;
  select * into i from tr_items where id = item and kind = 'lecture';
  if not found or not tr_is_enrolled(i.course_id) then raise exception 'سجّل في الدورة أولاً'; end if;
  select lesson_id into lid from tr_item_content where item_id = item;
  select coalesce(jsonb_agg(x.q order by x.ord), '[]'::jsonb) into qs
    from lessons l join exams e on e.id::text = l.settings->>'exam' and e.owner = l.owner,
         jsonb_array_elements(e.questions) with ordinality as x(q, ord)
    where l.id = lid and coalesce(x.q->>'t','mcq') <> 'essay' and x.q ? 'answer';
  t := jsonb_array_length(qs);
  if t = 0 then raise exception 'لا يوجد اختبار لهذه المحاضرة'; end if;
  for k in 0 .. t - 1 loop
    if (answers->>k) is not null and (answers->>k)::int = (qs->k->>'answer')::int then s := s + 1; end if;
  end loop;
  pct := s * 100 / t;
  insert into tr_quiz_results(trainee, item_id, course_id, score, total) values (auth.uid(), item, i.course_id, s, t);
  return jsonb_build_object('score', s, 'total', t, 'pct', pct, 'pass', 75);
end $$;

-- الامتحان الشامل كذلك: النتيجة فقط
create or replace function public.tr_submit_exam(e uuid, answers jsonb) returns jsonb language plpgsql security definer set search_path = public
as $$
declare r tr_exams; s int := 0; t int; i int; used int;
begin
  select * into r from tr_exams where id = e and published;
  if not found or not tr_is_enrolled(r.course_id) then raise exception 'سجّل في الدورة أولاً'; end if;
  select count(*) into used from tr_exam_attempts where exam_id = e and trainee = auth.uid();
  if used >= r.attempts then raise exception 'انتهت المحاولات المتاحة'; end if;
  t := jsonb_array_length(r.questions);
  for i in 0 .. t - 1 loop
    if (answers->>i) is not null and (answers->>i)::int = (r.questions->i->>'answer')::int then s := s + 1; end if;
  end loop;
  insert into tr_exam_attempts(trainee, exam_id, answers, score, total) values (auth.uid(), e, answers, s, t);
  perform tr_award(auth.uid(), case when t > 0 and s * 100 / t >= r.pass_pct then 150 else 30 end);
  perform tr_notify(auth.uid(), case when t > 0 and s * 100 / t >= r.pass_pct then 'نجحت في الامتحان' else 'نتيجة الامتحان' end,
    'حصلت على ' || s || ' من ' || t || ' في «' || r.title || '».', '#results');
  return jsonb_build_object('score', s, 'total', t, 'pass', r.pass_pct);
end $$;

-- المتدرّب لا يُكمل درس المحاضرة بنفسه؛ يُكمَل من دوال منصة المحاضر
drop policy if exists "progress insert" on public.tr_progress;
create policy "progress insert" on public.tr_progress for insert to authenticated with check (
  trainee = (select auth.uid()) and tr_is_enrolled(course_id)
  and exists(select 1 from tr_items i where i.id = item_id and i.course_id = tr_progress.course_id and i.kind <> 'lecture'));

-- ============ اعتماد الشهادات ============
alter table public.tr_certificates add column if not exists status text not null default 'approved' check (status in ('pending','approved','rejected'));
alter table public.tr_certificates add column if not exists approved_by uuid;
alter table public.tr_certificates add column if not exists approved_at timestamptz;
alter table public.tr_certificates add column if not exists note text;
alter table public.tr_certificates alter column status set default 'pending';

-- المدرّبون المخوَّلون باعتماد الشهادات (يحددهم المدير)
create table if not exists public.tr_cert_approvers (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  added_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.tr_cert_approvers enable row level security;
create policy "approvers read" on public.tr_cert_approvers for select to authenticated using (is_admin() or profile_id = (select auth.uid()));
create policy "approvers admin" on public.tr_cert_approvers for all to authenticated using (is_admin()) with check (is_admin());

create or replace function public.tr_can_certify(c uuid) returns boolean language sql stable security definer set search_path = public
as $$ select is_admin() or (exists(select 1 from tr_cert_approvers where profile_id = auth.uid())
                              and exists(select 1 from tr_courses where id = c and instructor = auth.uid())) $$;

-- عند إكمال البرنامج كاملاً: طلب شهادة بانتظار الاعتماد (لا شهادة تلقائية)
create or replace function public.tr_after_progress() returns trigger language plpgsql security definer set search_path = public
as $$
declare k text; total int; done int; no text;
begin
  select kind into k from tr_items where id = new.item_id;
  perform tr_award(new.trainee, case k when 'quiz' then 40 when 'assignment' then 50 when 'live' then 40 when 'lecture' then 60 else 20 end);
  update tr_enrollments set last_item = new.item_id where trainee = new.trainee and course_id = new.course_id;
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

create or replace function public.tr_review_cert(no text, approve boolean, note text default null) returns void language plpgsql security definer set search_path = public
as $$
declare r tr_certificates;
begin
  select * into r from tr_certificates where cert_no = no for update;
  if not found then raise exception 'الشهادة غير موجودة'; end if;
  if not tr_can_certify(r.course_id) then raise exception 'اعتماد الشهادات للمدير أو المدرّب المخوَّل فقط'; end if;
  if r.status <> 'pending' then raise exception 'تمت مراجعة هذه الشهادة'; end if;
  update tr_certificates set status = case when approve then 'approved' else 'rejected' end, approved_by = auth.uid(), approved_at = now(),
    issued_at = case when approve then now() else issued_at end, note = tr_review_cert.note where cert_no = no;
  if approve then
    perform tr_notify(r.trainee, 'صدرت شهادتك', 'اعتُمدت شهادتك برقم ' || no || '. تجدها في «شهاداتي».', '#certs');
    perform tr_award(r.trainee, 200);
  else
    perform tr_notify(r.trainee, 'الشهادة لم تُعتمد', coalesce(note, 'راجع متطلبات الدورة مع المدرب.'), '#certs');
  end if;
end $$;

create or replace function public.tr_pending_certs() returns table(cert_no text, trainee uuid, full_name text, phone text, course_id uuid, course_title text, created timestamptz, status text, note text)
language sql stable security definer set search_path = public
as $$ select x.cert_no, x.trainee, t.full_name, t.phone, x.course_id, c.title, x.issued_at, x.status, x.note
      from tr_certificates x join trainees t on t.id = x.trainee join tr_courses c on c.id = x.course_id
      where tr_can_certify(x.course_id) order by (x.status = 'pending') desc, x.issued_at desc limit 300 $$;

create or replace function public.tr_verify_cert(no text) returns table(trainee_name text, course_title text, issued_at timestamptz, grade int)
language sql stable security definer set search_path = public
as $$ select t.full_name, c.title, x.issued_at, x.grade from tr_certificates x join trainees t on t.id = x.trainee join tr_courses c on c.id = x.course_id
      where x.cert_no = upper(trim(no)) and not x.revoked and x.status = 'approved' $$;

revoke execute on function public.tr_review_cert(text, boolean, text) from public, anon;
grant execute on function public.tr_review_cert(text, boolean, text) to authenticated;
revoke execute on function public.tr_pending_certs() from public, anon;
grant execute on function public.tr_pending_certs() to authenticated;
revoke execute on function public.tr_can_certify(uuid) from public, anon;
grant execute on function public.tr_can_certify(uuid) to authenticated;
