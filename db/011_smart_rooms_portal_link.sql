-- ===== توحيد القاعات الذكية مع بوابة المتدرّب: الجلسة تُنشأ من القاعات الذكية وتظهر في دورة البوابة (اعتيادية أو معتمدة CME) =====
create table if not exists public.tr_live_link(session_id uuid primary key references public.live_sessions(id) on delete cascade, item_id uuid not null references public.tr_items(id) on delete cascade, course_id uuid not null references public.tr_courses(id) on delete cascade);
alter table public.tr_live_link enable row level security;
drop policy if exists tll_read on public.tr_live_link; create policy tll_read on public.tr_live_link for select to authenticated using (true);

-- دورات البوابة التي يستطيع المحاضر ربط جلساته بها
create or replace function public.live_portal_courses() returns table(id uuid, title text, cme_on boolean, published boolean) language sql stable security definer set search_path to 'public' as $$
  select c.id, c.title, c.cme_on and tr_cme_global(), c.published from tr_courses c where is_admin() or c.instructor = auth.uid() order by c.created_at desc $$;
create or replace function public.live_cme_allowed() returns boolean language sql stable security definer set search_path to 'public' as $$
  select tr_cme_global() and (is_admin() or exists(select 1 from tr_cme_lecturers where profile_id = auth.uid())) $$;

create or replace function public.live_link_portal(p_session uuid, p_course uuid, p_new_title text, p_cme jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare s live_sessions; c tr_courses; ch uuid; it uuid; cme boolean := coalesce((p_cme->>'on')::boolean, false); ok boolean := public.live_cme_allowed(); url text;
begin
  select * into s from live_sessions where id = p_session;
  if not found or (s.owner <> auth.uid() and not is_admin()) then raise exception 'الجلسة غير موجودة'; end if;
  if cme and not ok then raise exception 'المسار المعتمد CME غير مفعّل لحسابك. يفعّله مدير المنصة.'; end if;
  if p_course is not null then
    select * into c from tr_courses where id = p_course and (is_admin() or instructor = auth.uid()); if not found then raise exception 'الدورة غير موجودة في حسابك'; end if;
  elsif coalesce(btrim(p_new_title),'') <> '' then
    insert into tr_courses(title, instructor, created_by, published, submitted, category, level, price)
      values (btrim(p_new_title), s.owner, auth.uid(), is_admin(), not is_admin(), 'جلسات مباشرة', 'متوسط', 0) returning * into c;
  else return null; end if;
  if cme then
    update tr_courses set cme_on = true,
      cme_hours = coalesce(nullif(p_cme->>'hours','')::numeric, cme_hours), cme_body = coalesce(nullif(p_cme->>'body',''), cme_body), cme_ref = coalesce(nullif(p_cme->>'ref',''), cme_ref)
      where id = c.id;
  end if;
  select id into ch from tr_chapters where course_id = c.id order by sort limit 1;
  if ch is null then insert into tr_chapters(course_id, title, sort) values (c.id, 'الجلسات المباشرة', 0) returning id into ch; end if;
  select item_id into it from tr_live_link where session_id = s.id;
  if it is null then
    insert into tr_items(course_id, chapter_id, kind, title, starts_at, duration_min, sort) values (c.id, ch, 'live', s.title, s.start_at, s.duration_min,
      (select coalesce(max(sort),0)+1 from tr_items where chapter_id = ch)) returning id into it;
    insert into tr_live_link(session_id, item_id, course_id) values (s.id, it, c.id);
  else update tr_items set title = s.title, starts_at = s.start_at, duration_min = s.duration_min where id = it; end if;
  select join_url into url from live_secrets where session_id = s.id;
  insert into tr_item_content(item_id, meeting_url, body) values (it, url, s.description) on conflict (item_id) do update set meeting_url = excluded.meeting_url;
  if cme then
    insert into tr_live_cfg(item_id, net_min, att_pct, checks, window_h) values (it, nullif(p_cme->>'net','')::int, coalesce(nullif(p_cme->>'pct','')::int, 80), coalesce(nullif(p_cme->>'checks','')::int, 3), coalesce(nullif(p_cme->>'window','')::int, 72))
      on conflict (item_id) do update set net_min = excluded.net_min, att_pct = excluded.att_pct, checks = excluded.checks, window_h = excluded.window_h;
  end if;
  update live_sessions set settings = coalesce(settings,'{}'::jsonb) || jsonb_build_object('tr_course', c.id, 'tr_item', it, 'cme', cme) where id = s.id;
  return jsonb_build_object('course_id', c.id, 'item_id', it, 'cme', cme, 'published', (select published from tr_courses where id = c.id));
end $$;
revoke all on function public.live_portal_courses(), public.live_cme_allowed(), public.live_link_portal(uuid,uuid,text,jsonb) from public, anon;
grant execute on function public.live_portal_courses(), public.live_cme_allowed(), public.live_link_portal(uuid,uuid,text,jsonb) to authenticated;

-- أي تعديل على الجلسة في القاعات الذكية ينعكس على درسها في البوابة؛ الإلغاء أو الحذف يحذف الدرس
create or replace function public.live_sync_item() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare it uuid;
begin
  if tg_op = 'DELETE' then select item_id into it from tr_live_link where session_id = old.id; if it is not null then delete from tr_items where id = it; end if; return old; end if;
  select item_id into it from tr_live_link where session_id = new.id; if it is null then return new; end if;
  if new.status = 'cancelled' then delete from tr_items where id = it; return new; end if;
  update tr_items set title = new.title, starts_at = new.start_at, duration_min = new.duration_min where id = it;
  if new.recording_url is not null then update tr_item_content set video_url = new.recording_url where item_id = it; end if;
  return new;
end $$;
drop trigger if exists trg_live_sync_item on public.live_sessions;
create trigger trg_live_sync_item after update of title, start_at, duration_min, status, recording_url on public.live_sessions for each row execute function public.live_sync_item();
drop trigger if exists trg_live_sync_item_del on public.live_sessions;
create trigger trg_live_sync_item_del before delete on public.live_sessions for each row execute function public.live_sync_item();
