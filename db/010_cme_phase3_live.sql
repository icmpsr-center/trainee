-- ===== CME المرحلة الثالثة: الجلسات المباشرة في الدورات المعتمدة (الحضور الصافي + أسئلة التحقق + مهلة التقييم) =====
create table if not exists public.tr_live_cfg(item_id uuid primary key references public.tr_items(id) on delete cascade,
  net_min int, att_pct int not null default 80, checks int not null default 3, window_h int not null default 72);
create table if not exists public.tr_live_att(item_id uuid not null references public.tr_items(id) on delete cascade, trainee uuid not null references public.trainees(id) on delete cascade,
  secs int not null default 0, last_beat timestamptz, primary key (item_id, trainee));
create table if not exists public.tr_live_checks(id bigserial primary key, item_id uuid not null references public.tr_items(id) on delete cascade,
  q text not null, options jsonb not null default '["أنا حاضر وأتابع"]', due_at timestamptz not null, auto boolean not null default false, created_by uuid, created_at timestamptz not null default now());
create table if not exists public.tr_live_resp(check_id bigint not null references public.tr_live_checks(id) on delete cascade, trainee uuid not null references public.trainees(id) on delete cascade,
  answer int, at timestamptz not null default now(), primary key (check_id, trainee));
alter table public.tr_live_cfg enable row level security; alter table public.tr_live_att enable row level security; alter table public.tr_live_checks enable row level security; alter table public.tr_live_resp enable row level security;
drop policy if exists lc_read on public.tr_live_cfg; create policy lc_read on public.tr_live_cfg for select to authenticated using (true);
drop policy if exists lc_write on public.tr_live_cfg; create policy lc_write on public.tr_live_cfg for all to authenticated
  using (exists(select 1 from tr_items i where i.id = item_id and tr_can_manage(i.course_id))) with check (exists(select 1 from tr_items i where i.id = item_id and tr_can_manage(i.course_id)));
drop policy if exists la_read on public.tr_live_att; create policy la_read on public.tr_live_att for select to authenticated using (trainee = (select auth.uid()) or exists(select 1 from tr_items i where i.id = item_id and tr_can_manage(i.course_id)));
drop policy if exists lk_read on public.tr_live_checks; create policy lk_read on public.tr_live_checks for select to authenticated using (exists(select 1 from tr_items i where i.id = item_id and tr_can_manage(i.course_id)));
drop policy if exists lr_read on public.tr_live_resp; create policy lr_read on public.tr_live_resp for select to authenticated using (trainee = (select auth.uid()) or exists(select 1 from tr_live_checks k join tr_items i on i.id = k.item_id where k.id = check_id and tr_can_manage(i.course_id)));

-- الجلسة المباشرة في دورة معتمدة لا يُكملها المتدرّب بنفسه؛ يُكملها النظام بعد استيفاء الحضور
drop policy if exists "progress insert" on public.tr_progress;
create policy "progress insert" on public.tr_progress for insert to authenticated with check ((trainee = (select auth.uid())) and tr_is_enrolled(course_id)
  and exists(select 1 from tr_items i join tr_courses c on c.id = i.course_id where i.id = tr_progress.item_id and i.course_id = tr_progress.course_id and i.kind <> 'lecture'
    and not (i.kind = 'live' and c.cme_on and tr_cme_global())));

create or replace function public.tr_live_cme(p_item uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select tr_cme_global() and exists(select 1 from tr_items i join tr_courses c on c.id = i.course_id where i.id = p_item and i.kind = 'live' and c.cme_on) $$;

-- تقييم حضور متدرّب: الدقائق الصافية ونسبة الحضور وأسئلة التحقق؛ وبعد انتهاء الجلسة يُسجَّل الدرس مكتملاً عند الاستيفاء
create or replace function public.tr_live_eval(u uuid, p_item uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare i tr_items; c tr_live_cfg; a tr_live_att; st timestamptz; en timestamptz; net int; need int; due int; ans int; ok boolean; done boolean;
begin
  select * into i from tr_items where id = p_item; if not found or i.starts_at is null then return null; end if;
  select * into c from tr_live_cfg where item_id = p_item; select * into a from tr_live_att where item_id = p_item and trainee = u;
  st := i.starts_at; en := i.starts_at + make_interval(mins => greatest(1, coalesce(i.duration_min, 60)));
  net := greatest(1, coalesce(c.net_min, i.duration_min, 60)); need := round(coalesce(c.att_pct, 80) / 100.0 * net * 60);
  select count(*) into due from tr_live_checks k where k.item_id = p_item and k.due_at <= least(now(), en);
  select count(*) into ans from tr_live_resp r join tr_live_checks k on k.id = r.check_id where k.item_id = p_item and r.trainee = u;
  ok := coalesce(a.secs, 0) >= need and ans >= due;
  done := exists(select 1 from tr_progress where trainee = u and item_id = p_item);
  if ok and now() > en and not done and exists(select 1 from tr_enrollments where trainee = u and course_id = i.course_id) then
    insert into tr_progress(trainee, item_id, course_id) values (u, p_item, i.course_id) on conflict do nothing; done := true;
  end if;
  return jsonb_build_object('start', st, 'end', en, 'net_min', net, 'pct', coalesce(c.att_pct, 80), 'secs', coalesce(a.secs, 0), 'need', need,
    'checks_due', due, 'answered', ans, 'ok', ok, 'done', done, 'ended', now() > en, 'window_h', coalesce(c.window_h, 72), 'deadline', en + make_interval(hours => coalesce(c.window_h, 72)));
end $$;
revoke all on function public.tr_live_eval(uuid,uuid) from public, anon, authenticated;

-- نبض الحضور من صفحة الجلسة (كل 30 ثانية): يُحتسب الوقت داخل زمن الجلسة فقط، وبحد 45 ثانية لكل نبضة
create or replace function public.tr_live_beat(p_item uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare u uuid := auth.uid(); i tr_items; c tr_live_cfg; a tr_live_att; st timestamptz; en timestamptz; add int; k int;
begin
  select * into i from tr_items where id = p_item;
  if u is null or not found or not tr_live_cme(p_item) or not exists(select 1 from tr_enrollments where trainee = u and course_id = i.course_id) then raise exception 'غير متاح'; end if;
  st := i.starts_at; en := i.starts_at + make_interval(mins => greatest(1, coalesce(i.duration_min, 60)));
  insert into tr_live_att(item_id, trainee) values (p_item, u) on conflict do nothing;
  select * into a from tr_live_att where item_id = p_item and trainee = u for update;
  if now() between st and en then
    add := case when a.last_beat is null then 0 else least(45, greatest(0, extract(epoch from now() - greatest(a.last_beat, st))::int)) end;
    update tr_live_att set secs = secs + add, last_beat = now() where item_id = p_item and trainee = u;
    -- أسئلة التحقق العشوائية تُجدول تلقائياً مرة واحدة عند أول حضور
    select * into c from tr_live_cfg where item_id = p_item;
    if not exists(select 1 from tr_live_checks where item_id = p_item and auto) then
      for k in 1 .. greatest(0, coalesce(c.checks, 3)) loop
        insert into tr_live_checks(item_id, q, due_at, auto) values (p_item, 'سؤال تحقق: هل ما زلت تتابع الجلسة؟',
          st + make_interval(secs => (extract(epoch from en - st) * (0.12 + random() * 0.76))::int), true);
      end loop;
    end if;
  elsif now() < st then update tr_live_att set last_beat = null where item_id = p_item and trainee = u;
  end if;
  return public.tr_live_eval(u, p_item);
end $$;
create or replace function public.tr_live_status(p_item uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
begin if auth.uid() is null or not tr_live_cme(p_item) then return null; end if; return public.tr_live_eval(auth.uid(), p_item); end $$;
-- السؤال المستحق الآن (مهلة الإجابة 3 دقائق) دون الإجابة الصحيحة
create or replace function public.tr_live_pending(p_item uuid) returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'q', k.q, 'options', k.options, 'until', k.due_at + interval '3 minutes') order by k.due_at), '[]'::jsonb)
  from tr_live_checks k where k.item_id = p_item and k.due_at <= now() and k.due_at > now() - interval '3 minutes'
    and auth.uid() is not null and not exists(select 1 from tr_live_resp r where r.check_id = k.id and r.trainee = auth.uid()) $$;
create or replace function public.tr_live_answer(p_check bigint, p_answer int) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare k tr_live_checks; i tr_items;
begin
  select * into k from tr_live_checks where id = p_check; if not found then raise exception 'السؤال غير موجود'; end if;
  select * into i from tr_items where id = k.item_id;
  if not exists(select 1 from tr_enrollments where trainee = auth.uid() and course_id = i.course_id) then raise exception 'غير مسجّل'; end if;
  if now() < k.due_at or now() > k.due_at + interval '3 minutes 20 seconds' then raise exception 'انتهت مهلة الإجابة عن هذا السؤال'; end if;
  insert into tr_live_resp(check_id, trainee, answer) values (p_check, auth.uid(), p_answer) on conflict do nothing;
  return public.tr_live_eval(auth.uid(), k.item_id);
end $$;
-- للمحاضر: إطلاق سؤال الآن، ولوحة الحضور
create or replace function public.tr_live_push(p_item uuid, p_q text, p_options jsonb) returns bigint language plpgsql security definer set search_path to 'public' as $$
declare id bigint;
begin
  if not exists(select 1 from tr_items i where i.id = p_item and tr_can_manage(i.course_id)) then raise exception 'للمحاضر أو المدير فقط'; end if;
  insert into tr_live_checks(item_id, q, options, due_at, auto, created_by) values (p_item, coalesce(nullif(btrim(p_q),''),'سؤال تحقق'),
    case when jsonb_typeof(p_options) = 'array' and jsonb_array_length(p_options) > 0 then p_options else '["أنا حاضر وأتابع"]'::jsonb end, now(), false, auth.uid()) returning tr_live_checks.id into id;
  return id;
end $$;
create or replace function public.tr_live_board(p_item uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare i tr_items;
begin
  select * into i from tr_items where id = p_item; if not found or not tr_can_manage(i.course_id) then raise exception 'للمحاضر أو المدير فقط'; end if;
  return jsonb_build_object('checks', (select count(*) from tr_live_checks where item_id = p_item and due_at <= now()),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('name', t.full_name, 'ev', public.tr_live_eval(e.trainee, p_item)) order by t.full_name)
      from tr_enrollments e join trainees t on t.id = e.trainee where e.course_id = i.course_id), '[]'::jsonb));
end $$;
revoke all on function public.tr_live_beat(uuid), public.tr_live_status(uuid), public.tr_live_pending(uuid), public.tr_live_answer(bigint,int), public.tr_live_push(uuid,text,jsonb), public.tr_live_board(uuid) from public, anon;
grant execute on function public.tr_live_beat(uuid), public.tr_live_status(uuid), public.tr_live_pending(uuid), public.tr_live_answer(bigint,int), public.tr_live_push(uuid,text,jsonb), public.tr_live_board(uuid), public.tr_live_cme(uuid) to authenticated;

-- مهلة التقييم بعد البث: الاختبار البعدي والاستبيان يُغلقان بعد انتهاء المهلة من آخر جلسة مباشرة في الدورة
create or replace function public.tr_cme_deadline(c uuid) returns timestamptz language sql stable security definer set search_path to 'public' as $$
  select max(i.starts_at + make_interval(mins => greatest(1, coalesce(i.duration_min, 60))) + make_interval(hours => coalesce(lc.window_h, 72)))
  from tr_items i left join tr_live_cfg lc on lc.item_id = i.id where i.course_id = c and i.kind = 'live' and i.starts_at is not null $$;
create or replace function public.tr_cme_exam_guard() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare c uuid; s jsonb; dl timestamptz;
begin
  select course_id into c from tr_exams where id = new.exam_id;
  s := public.tr_cme_eval(new.trainee, c);
  if s is not null and (not (s->>'ack')::boolean or not (s->'content'->>'ok')::boolean) then
    raise exception 'الاختبار البعدي يُفتح بعد إقرار بيان الاستقلالية وإتمام كل دروس الدورة';
  end if;
  if s is not null then dl := public.tr_cme_deadline(c); if dl is not null and now() > dl then raise exception 'انتهت مهلة التقييم بعد الجلسة المباشرة'; end if; end if;
  return new;
end $$;
create or replace function public.tr_cme_survey_submit(c uuid, a jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare s jsonb := public.tr_cme_eval(auth.uid(), c); dl timestamptz := public.tr_cme_deadline(c);
begin
  if s is null then raise exception 'الدورة غير معتمدة'; end if;
  if not (s->'exam'->>'ok')::boolean then raise exception 'يُفتح الاستبيان بعد اجتياز الاختبار البعدي'; end if;
  if dl is not null and now() > dl then raise exception 'انتهت مهلة التقييم بعد الجلسة المباشرة'; end if;
  if jsonb_typeof(a) <> 'object' then raise exception 'إجابات غير صالحة'; end if;
  insert into tr_cme_survey(trainee, course_id, answers) values (auth.uid(), c, a) on conflict (trainee, course_id) do nothing;
  perform public.tr_cme_check(auth.uid(), c);
  return public.tr_cme_eval(auth.uid(), c);
end $$;
create or replace function public.tr_cme_status(c uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare s jsonb;
begin if auth.uid() is null then return null; end if; s := public.tr_cme_eval(auth.uid(), c); if s is null then return null; end if;
  return s || jsonb_build_object('deadline', public.tr_cme_deadline(c)); end $$;
