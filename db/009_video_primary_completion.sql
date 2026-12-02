create or replace function public.tr_lp_eval(p_uid uuid, p_lesson uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare rq jsonb := public.tr_lesson_req(p_lesson); p record; nm text; best numeric; miss jsonb := '[]'; done boolean; it record; cm boolean := public.tr_lesson_cme(p_uid, p_lesson); l lessons;
begin
  if rq is null then return null; end if;
  insert into tr_lesson_progress(trainee, lesson_id) values (p_uid, p_lesson) on conflict do nothing;
  select * into p from tr_lesson_progress where trainee = p_uid and lesson_id = p_lesson;
  -- اشتراط المركز: مشاهدة الفيديو كاملاً (100٪ من مدته الفعلية) في كل الدورات، بسماحية ثانيتين لنهاية الملف
  if (rq->>'video_s')::int > 0 then
    select * into l from lessons where id = p_lesson;
    -- الفيديو هو الأساس، والعرض التفاعلي بالشرائح إضافي غير مُلزِم عند وجود فيديو
    -- المعتمدة: مدة الملف الفعلية من المشغّل المحكوم؛ الاعتيادية: مدة المحاضرة كاملة من بياناتها
    rq := rq || jsonb_build_object('slides', 0, 'video_s', greatest(30, greatest(case when cm then coalesce(p.video_len,0) else 0 end,
      round((case when cm then 0.9 else 1 end)*coalesce(nullif(l.settings->'timeline'->>'total','')::numeric, nullif(l.duration_min,0)*60, 60))::int) - 2), 'video_pct', 100);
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
