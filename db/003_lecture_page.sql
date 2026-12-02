-- صفحة المحاضرة داخل البوابة: قراءة محتوى المحاضرة (صفحة الحقيبة + الفيديو + الاختبار) للمسجّل في الدورة فقط
-- قراءة فقط من جداول منصة المحاضر (lessons, exams). لا تعديل عليها.
create or replace function public.tr_lecture(item uuid) returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare i tr_items; lid uuid; r jsonb;
begin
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

create or replace function public.tr_lecture_submit(item uuid, answers jsonb) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare i tr_items; lid uuid; qs jsonb; s int := 0; t int; k int; pct int; rev jsonb;
begin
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
  if pct >= 75 then
    insert into tr_progress(trainee, item_id, course_id) values (auth.uid(), item, i.course_id) on conflict do nothing;
  end if;
  select jsonb_agg(jsonb_build_object('answer', q->'answer', 'why', q->'explanation', 'why_en', q->'explanation_en') order by n) into rev
    from jsonb_array_elements(qs) with ordinality z(q, n);
  return jsonb_build_object('score', s, 'total', t, 'pct', pct, 'pass', 75, 'review', rev);
end $$;

revoke execute on function public.tr_lecture(uuid) from public, anon;
grant execute on function public.tr_lecture(uuid) to authenticated;
revoke execute on function public.tr_lecture_submit(uuid, jsonb) from public, anon;
grant execute on function public.tr_lecture_submit(uuid, jsonb) to authenticated;
