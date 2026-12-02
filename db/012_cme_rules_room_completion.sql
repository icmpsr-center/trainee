-- ===== معايير الاعتماد قابلة للتخفيف من المدير + إكمال الاعتماد من القاعات الذكية =====
-- القيم الافتراضية هي الأشد؛ المدير يخففها من «الساعات المعتمدة CME ← معايير الاعتماد»
create or replace function public.tr_cme_rules() returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('video_pct',100,'reg_video_pct',100,'no_seek',true,'active_only',true,'checks','all','req_profile',true,'req_ack',true,'req_survey',true)
    || coalesce((select value from app_settings where key = 'cme_rules'), '{}'::jsonb) $$;
grant execute on function public.tr_cme_rules() to anon, authenticated;

create or replace function public.tr_lp_eval(p_uid uuid, p_lesson uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare rq jsonb := public.tr_lesson_req(p_lesson); p record; nm text; best numeric; miss jsonb := '[]'; done boolean; it record; cm boolean := public.tr_lesson_cme(p_uid, p_lesson); l lessons; R jsonb := public.tr_cme_rules(); pc numeric;
begin
  if rq is null then return null; end if;
  insert into tr_lesson_progress(trainee, lesson_id) values (p_uid, p_lesson) on conflict do nothing;
  select * into p from tr_lesson_progress where trainee = p_uid and lesson_id = p_lesson;
  if (rq->>'video_s')::int > 0 then
    select * into l from lessons where id = p_lesson;
    pc := least(100, greatest(50, coalesce((R->>(case when cm then 'video_pct' else 'reg_video_pct' end))::numeric, 100))) / 100.0;
    rq := rq || jsonb_build_object('slides', 0, 'video_s', greatest(30, round(pc * greatest(case when cm then coalesce(p.video_len,0) else 0 end,
      round((case when cm then 0.9 else 1 end)*coalesce(nullif(l.settings->'timeline'->>'total','')::numeric, nullif(l.duration_min,0)*60, 60))))::int - case when pc >= 1 then 2 else 0 end), 'video_pct', round(pc*100));
  end if;
  rq := rq || jsonb_build_object('cme', cm, 'no_seek', cm and coalesce((R->>'no_seek')::boolean, true), 'active_only', coalesce((R->>'active_only')::boolean, true));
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

-- أسئلة التحقق في الجلسات: كلها / أغلبها (80٪) / غير مشروطة
create or replace function public.tr_live_eval(u uuid, p_item uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare i tr_items; c tr_live_cfg; a tr_live_att; st timestamptz; en timestamptz; net int; need int; due int; ans int; ok boolean; done boolean; ck text := coalesce(public.tr_cme_rules()->>'checks','all'); needq int;
begin
  select * into i from tr_items where id = p_item; if not found or i.starts_at is null then return null; end if;
  select * into c from tr_live_cfg where item_id = p_item; select * into a from tr_live_att where item_id = p_item and trainee = u;
  st := i.starts_at; en := i.starts_at + make_interval(mins => greatest(1, coalesce(i.duration_min, 60)));
  net := greatest(1, coalesce(c.net_min, i.duration_min, 60)); need := round(coalesce(c.att_pct, 80) / 100.0 * net * 60);
  select count(*) into due from tr_live_checks k where k.item_id = p_item and k.due_at <= least(now(), en);
  select count(*) into ans from tr_live_resp r join tr_live_checks k on k.id = r.check_id where k.item_id = p_item and r.trainee = u;
  needq := case ck when 'none' then 0 when 'most' then ceil(due * 0.8)::int else due end;
  ok := coalesce(a.secs, 0) >= need and ans >= needq;
  done := exists(select 1 from tr_progress where trainee = u and item_id = p_item);
  if ok and now() > en and not done and exists(select 1 from tr_enrollments where trainee = u and course_id = i.course_id) then
    insert into tr_progress(trainee, item_id, course_id) values (u, p_item, i.course_id) on conflict do nothing; done := true;
  end if;
  return jsonb_build_object('start', st, 'end', en, 'net_min', net, 'pct', coalesce(c.att_pct, 80), 'secs', coalesce(a.secs, 0), 'need', need,
    'checks_due', due, 'checks_need', needq, 'answered', ans, 'ok', ok, 'done', done, 'ended', now() > en, 'window_h', coalesce(c.window_h, 72), 'deadline', en + make_interval(hours => coalesce(c.window_h, 72)));
end $$;
revoke all on function public.tr_live_eval(uuid,uuid) from public, anon, authenticated;

-- البوابات: ملف الممارس والإقرار والاستبيان يمكن جعلها غير إلزامية
create or replace function public.tr_cme_eval(u uuid, c uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r tr_courses; t trainees; total int; done int; best numeric; prof boolean; ack timestamptz; sv timestamptz; ce tr_certificates; rl jsonb := public.tr_cme_rules();
begin
  if not tr_cme_global() then return null; end if;
  select * into r from tr_courses where id = c; if not found or not r.cme_on then return null; end if;
  select * into t from trainees where id = u;
  prof := not coalesce((rl->>'req_profile')::boolean, true) or (coalesce(btrim(t.cme_name_ar),'') <> '' and coalesce(btrim(t.cme_name_en),'') <> '' and coalesce(btrim(t.license_no),'') <> '' and coalesce(t.prof_cat,'') <> '' and coalesce(btrim(t.specialty),'') <> '');
  select acked_at into ack from tr_cme_ack where trainee = u and course_id = c;
  select count(*) into total from tr_items where course_id = c;
  select count(*) into done from tr_progress p join tr_items i on i.id = p.item_id where p.trainee = u and p.course_id = c;
  select max(case when a.total > 0 then a.score * 100.0 / a.total end) into best from tr_exam_attempts a join tr_exams e on e.id = a.exam_id
    where a.trainee = u and e.course_id = c and e.published and (r.cme_exam is null or e.id = r.cme_exam);
  select created_at into sv from tr_cme_survey where trainee = u and course_id = c;
  select * into ce from tr_certificates where trainee = u and course_id = c order by issued_at desc limit 1;
  return jsonb_build_object('profile', prof, 'ack', ack is not null or not coalesce((rl->>'req_ack')::boolean, true), 'content', jsonb_build_object('done', done, 'total', total, 'ok', total > 0 and done >= total),
    'exam', jsonb_build_object('best', round(coalesce(best,0)), 'pass', r.cme_pass, 'ok', coalesce(best,0) >= r.cme_pass, 'has', exists(select 1 from tr_exams e where e.course_id = c and e.published)),
    'survey', sv is not null or not coalesce((rl->>'req_survey')::boolean, true), 'cert', case when ce.cert_no is null then null else jsonb_build_object('no', ce.cert_no, 'status', ce.status) end,
    'hours', r.cme_hours, 'body', r.cme_body, 'ref', r.cme_ref, 'until', r.cme_until, 'expired', r.cme_until is not null and r.cme_until < current_date,
    'rules', jsonb_build_object('req_profile', rl->'req_profile', 'req_ack', rl->'req_ack', 'req_survey', rl->'req_survey'));
end $$;

-- القاعات الذكية: حالة إكمال الاعتماد، واعتماد اختبار من «منشئ الاختبارات» اختباراً بعدياً
create or replace function public.live_cme_state(p_course uuid) returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('title', c.title, 'published', c.published, 'pass', c.cme_pass,
    'exam', (select jsonb_build_object('id', e.id, 'title', e.title, 'n', jsonb_array_length(e.questions)) from tr_exams e where e.course_id = c.id and e.published and (c.cme_exam is null or e.id = c.cme_exam) order by e.created_at desc limit 1),
    'coi', (select jsonb_build_object('has', d.has_rel, 'details', d.details, 'at', d.signed_at) from tr_coi d where d.course_id = c.id and d.profile_id = c.instructor))
  from tr_courses c where c.id = p_course and (is_admin() or c.instructor = auth.uid()) $$;
create or replace function public.live_set_posttest(p_course uuid, p_exam uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare c tr_courses; x exams; qs jsonb; eid uuid;
begin
  select * into c from tr_courses where id = p_course and (is_admin() or instructor = auth.uid()); if not found then raise exception 'الدورة غير موجودة في حسابك'; end if;
  select * into x from exams where id = p_exam and (owner = auth.uid() or is_admin()); if not found then raise exception 'الاختبار غير موجود في حسابك'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('q', q->>'q', 'options', q->'options', 'answer', (q->>'answer')::int)), '[]'::jsonb) into qs
    from jsonb_array_elements(x.questions) q where coalesce(q->>'t','mcq') = 'mcq' and jsonb_typeof(q->'options') = 'array' and (q->>'answer') ~ '^\d+$';
  if jsonb_array_length(qs) < 3 then raise exception 'الاختبار البعدي يحتاج 3 أسئلة اختيار من متعدد على الأقل (الأسئلة التحريرية لا تُنقل)'; end if;
  select id into eid from tr_exams where id = c.cme_exam;
  if eid is null then
    insert into tr_exams(course_id, title, minutes, pass_pct, attempts, questions, published) values (c.id, 'الاختبار البعدي: ' || x.title, greatest(10, jsonb_array_length(qs)), c.cme_pass, 3, qs, true) returning id into eid;
  else update tr_exams set title = 'الاختبار البعدي: ' || x.title, questions = qs, minutes = greatest(10, jsonb_array_length(qs)), pass_pct = c.cme_pass, published = true where id = eid; end if;
  update tr_courses set cme_exam = eid where id = c.id;
  return public.live_cme_state(c.id);
end $$;
revoke all on function public.live_cme_state(uuid), public.live_set_posttest(uuid,uuid) from public, anon;
grant execute on function public.live_cme_state(uuid), public.live_set_posttest(uuid,uuid) to authenticated;
