-- ===== الدورة الشاملة متعددة المحاضرات: رابط عام بكود + مراجع وروابط + توليد المحاضرات =====
alter table public.tr_courses add column if not exists pub_on boolean not null default false, add column if not exists pub_code text;

-- كود الدورة العام يفتح محاضراتها أيضاً
create or replace function public.lesson_code_ok(p_lesson uuid, p_code text) returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.tr_lesson_ok(p_lesson)
      or not exists(select 1 from public.lesson_access where lesson_id = p_lesson)
      or exists(select 1 from public.lesson_access where lesson_id = p_lesson and upper(code) = upper(trim(coalesce(p_code,''))))
      or exists(select 1 from public.tr_item_content ic join public.tr_items i on i.id = ic.item_id join public.tr_courses c on c.id = i.course_id
        where ic.lesson_id = p_lesson and c.pub_on and c.published and coalesce(c.pub_code,'') <> '' and upper(c.pub_code) = upper(trim(coalesce(p_code,''))))
$$;

-- تفعيل الرابط العام: يُنشر معه كل محاضرات الدورة
create or replace function public.course_pub_set(p_course uuid, p_on boolean, p_code text) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare c tr_courses;
begin
  select * into c from tr_courses where id = p_course and (is_admin() or instructor = auth.uid()); if not found then raise exception 'الدورة غير موجودة في حسابك'; end if;
  update tr_courses set pub_on = p_on, pub_code = nullif(upper(regexp_replace(coalesce(p_code,''),'[^A-Za-z0-9]','','g')),'') where id = p_course;
  if p_on then update lessons set is_public = true where id in (select ic.lesson_id from tr_item_content ic join tr_items i on i.id = ic.item_id where i.course_id = p_course and ic.lesson_id is not null); end if;
  return jsonb_build_object('on', p_on, 'code', (select pub_code from tr_courses where id = p_course), 'published', c.published);
end $$;

-- صفحة الدورة العامة (بدون حساب): الهيكل والمحتوى دون روابط الجلسات أو إجابات الاختبارات
create or replace function public.course_public(p_course uuid, p_code text) returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare c tr_courses;
begin
  select * into c from tr_courses where id = p_course and pub_on and published; if not found then return null; end if;
  if coalesce(c.pub_code,'') <> '' and upper(c.pub_code) <> upper(trim(coalesce(p_code,''))) then
    return jsonb_build_object('title', c.title, 'needs_code', true);
  end if;
  return jsonb_build_object('title', c.title, 'description', c.description, 'objectives', c.objectives, 'hours', c.hours, 'category', c.category, 'level', c.level,
    'trainer', (select full_name from profiles where id = c.instructor),
    'cme', case when c.cme_on and tr_cme_global() then jsonb_build_object('hours', c.cme_hours, 'body', c.cme_body, 'ref', c.cme_ref) end,
    'days', coalesce((select jsonb_agg(jsonb_build_object('title', ch.title, 'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'title', i.title, 'dur', i.duration_min, 'at', i.starts_at,
        'lesson', ic.lesson_id, 'video', case when i.kind = 'video' then ic.video_url end, 'file', ic.file_url, 'body', case when i.kind in ('video','file','link','lecture') then ic.body end, 'links', ic.attachments) order by i.sort, i.created_at)
      from tr_items i left join tr_item_content ic on ic.item_id = i.id where i.chapter_id = ch.id and i.kind in ('lecture','video','file','link','live')), '[]'::jsonb)) order by ch.sort) from tr_chapters ch where ch.course_id = c.id), '[]'::jsonb));
end $$;
grant execute on function public.course_public(uuid,text) to anon, authenticated;
revoke all on function public.course_pub_set(uuid,boolean,text) from public, anon; grant execute on function public.course_pub_set(uuid,boolean,text) to authenticated;

-- اختبار نهائي للدورة من «منشئ الاختبارات» (الاعتيادية والمعتمدة)
create or replace function public.course_set_exam(p_course uuid, p_exam uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare c tr_courses; x exams; qs jsonb; eid uuid;
begin
  select * into c from tr_courses where id = p_course and (is_admin() or instructor = auth.uid()); if not found then raise exception 'الدورة غير موجودة في حسابك'; end if;
  select * into x from exams where id = p_exam and (owner = auth.uid() or is_admin()); if not found then raise exception 'الاختبار غير موجود في حسابك'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('q', q->>'q', 'options', q->'options', 'answer', (q->>'answer')::int)), '[]'::jsonb) into qs
    from jsonb_array_elements(x.questions) q where coalesce(q->>'t','mcq') = 'mcq' and jsonb_typeof(q->'options') = 'array' and (q->>'answer') ~ '^\d+$';
  if jsonb_array_length(qs) < 3 then raise exception 'الاختبار يحتاج 3 أسئلة اختيار من متعدد على الأقل (الأسئلة التحريرية لا تُنقل)'; end if;
  select id into eid from tr_exams where course_id = c.id and id = coalesce(c.cme_exam, id) order by created_at desc limit 1;
  if eid is null then
    insert into tr_exams(course_id, title, minutes, pass_pct, attempts, questions, published) values (c.id, 'الاختبار النهائي: ' || x.title, greatest(10, jsonb_array_length(qs)), coalesce(c.cme_pass, 75), 3, qs, true) returning id into eid;
  else update tr_exams set title = 'الاختبار النهائي: ' || x.title, questions = qs, minutes = greatest(10, jsonb_array_length(qs)), published = true where id = eid; end if;
  if c.cme_on then update tr_courses set cme_exam = eid where id = c.id; end if;
  return jsonb_build_object('id', eid, 'title', 'الاختبار النهائي: ' || x.title, 'n', jsonb_array_length(qs));
end $$;
revoke all on function public.course_set_exam(uuid,uuid) from public, anon; grant execute on function public.course_set_exam(uuid,uuid) to authenticated;
-- كل محاضرة يولّدها خط الإنتاج لدورة شاملة تُضاف إلى يومها في الدورة فور اكتمالها
create table if not exists public.tr_job_links(job_id uuid not null, lesson_id uuid not null, item_id uuid, primary key (job_id, lesson_id));
alter table public.tr_job_links enable row level security;
create or replace function public.tr_link_job_lessons() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare cid uuid := nullif(new.cfg->>'tr_course','')::uuid; arr jsonb := coalesce(new.state->'lessons','[]'::jsonb); n int; k int; lid uuid; d int; ch uuid; it uuid; ttl text; mins int := coalesce((new.cfg->>'minutes')::int, 8);
begin
  if cid is null then return new; end if;
  n := jsonb_array_length(arr);
  -- المحاضرة تُعدّ مكتملة عند الانتقال إلى المحاضرة التالية أو انتهاء المهمة
  for k in 0 .. n - 1 loop
    lid := (arr->>k)::uuid;
    if k = n - 1 and new.status <> 'done' then exit; end if;
    if exists(select 1 from tr_job_links where job_id = new.id and lesson_id = lid) then continue; end if;
    d := coalesce((new.cfg->>'day')::int, k);
    select id into ch from tr_chapters where course_id = cid order by sort, title offset d limit 1;
    if ch is null then insert into tr_chapters(course_id, title, sort) values (cid, 'اليوم ' || (d + 1), d) returning id into ch; end if;
    select title into ttl from lessons where id = lid;
    insert into tr_items(course_id, chapter_id, kind, title, duration_min, sort) values (cid, ch, 'lecture', regexp_replace(coalesce(ttl,'محاضرة'), '^.+? — \d+: ', ''), mins,
      (select coalesce(max(sort),-1)+1 from tr_items where chapter_id = ch)) returning id into it;
    insert into tr_item_content(item_id, lesson_id) values (it, lid) on conflict (item_id) do update set lesson_id = excluded.lesson_id;
    insert into tr_job_links(job_id, lesson_id, item_id) values (new.id, lid, it);
    if exists(select 1 from tr_courses where id = cid and pub_on) then update lessons set is_public = true where id = lid; end if;
  end loop;
  return new;
end $$;
drop trigger if exists trg_link_job_lessons on public.alexa_jobs;
create trigger trg_link_job_lessons after update of state, status on public.alexa_jobs for each row execute function public.tr_link_job_lessons();
