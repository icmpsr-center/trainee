-- 014: التحفيز والنقاط قابلة للتحكم من الإدارة، وفصل نقاط الدورات المعتمدة (CME)، وسجل نقاط لمتصدري الأسبوع والدورة
create table if not exists public.tr_xp_cfg(id int primary key default 1 check (id = 1), value jsonb not null default '{}'::jsonb, updated_at timestamptz default now());
insert into public.tr_xp_cfg(id, value) values (1, '{}'::jsonb) on conflict do nothing;
alter table public.tr_xp_cfg enable row level security;
drop policy if exists "xpcfg read" on public.tr_xp_cfg; create policy "xpcfg read" on public.tr_xp_cfg for select to authenticated using (true);
drop policy if exists "xpcfg admin" on public.tr_xp_cfg; create policy "xpcfg admin" on public.tr_xp_cfg for all to authenticated using (is_admin()) with check (is_admin());
grant select, insert, update on public.tr_xp_cfg to authenticated;

alter table public.trainees add column if not exists cme_xp int not null default 0;

create table if not exists public.tr_xp_log(id bigserial primary key, trainee uuid not null references public.trainees(id) on delete cascade, kind text not null, course_id uuid, n int not null, cme boolean not null default false, at timestamptz not null default now());
create index if not exists tr_xp_log_t on public.tr_xp_log(trainee, at); create index if not exists tr_xp_log_c on public.tr_xp_log(course_id, at);
alter table public.tr_xp_log enable row level security;
drop policy if exists "xplog own" on public.tr_xp_log; create policy "xplog own" on public.tr_xp_log for select to authenticated using (trainee = (select auth.uid()) or is_admin());
grant select on public.tr_xp_log to authenticated;

-- منح النقاط حسب نوع النشاط وإعداد الإدارة: الدورات المعتمدة نقاطها منفصلة (افتراضياً) أو مستثناة أو مع العامة
create or replace function public.tr_award_k(t uuid, k text, c uuid, def int) returns int language plpgsql security definer set search_path = public
as $$
declare cfg jsonb; n int; is_cme boolean := false; mode text;
begin
  select value into cfg from tr_xp_cfg where id = 1; cfg := coalesce(cfg, '{}'::jsonb);
  insert into tr_activity(trainee, day, n) values (t, current_date, 1) on conflict (trainee, day) do update set n = tr_activity.n + 1;
  if coalesce((cfg->>'on')::boolean, true) = false then return 0; end if;
  n := coalesce((cfg->'pts'->>k)::int, def); if n is null or n <= 0 then return 0; end if;
  if c is not null then begin select coalesce(cme_on, false) and tr_cme_global() into is_cme from tr_courses where id = c; exception when others then is_cme := false; end; end if;
  is_cme := coalesce(is_cme, false); mode := coalesce(cfg->>'cme', 'separate');
  if is_cme and mode = 'exclude' then return 0; end if;
  if is_cme and mode = 'separate' then update trainees set cme_xp = cme_xp + n where id = t;
  else update trainees set xp = xp + n, points = points + n where id = t; end if;
  insert into tr_xp_log(trainee, kind, course_id, n, cme) values (t, k, c, n, is_cme and mode = 'separate');
  return n;
end $$;
revoke execute on function public.tr_award_k(uuid,text,uuid,int) from public, anon, authenticated;

create or replace function public.tr_award(t uuid, n int) returns void language plpgsql security definer set search_path = public
as $$ begin perform tr_award_k(t, 'other', null, n); end $$;
revoke execute on function public.tr_award(uuid,int) from public, anon, authenticated;

-- تحويل نقاط كل نشاط إلى المفتاح القابل للتعديل (دون تغيير بقية منطق الدوال)
do $$
declare f record; src text;
begin
  for f in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('tr_after_progress','tr_after_post','tr_enroll_free','tr_review_order','tr_review_cert','tr_submit_exam') loop
    src := pg_get_functiondef(f.oid);
    src := replace(src, 'perform tr_award(new.trainee, case k when ''quiz'' then 40 when ''assignment'' then 50 when ''live'' then 40 when ''lecture'' then 60 else 20 end);',
      'perform tr_award_k(new.trainee, case k when ''quiz'' then ''quiz'' when ''assignment'' then ''assignment'' when ''live'' then ''live'' when ''lecture'' then ''lecture'' else ''lesson'' end, new.course_id, case k when ''quiz'' then 40 when ''assignment'' then 50 when ''live'' then 40 when ''lecture'' then 60 else 20 end);');
    src := replace(src, 'perform tr_award(new.author, 10);', 'perform tr_award_k(new.author, ''post'', null, 10);');
    src := replace(src, 'perform tr_award(auth.uid(), 10);', 'perform tr_award_k(auth.uid(), ''enroll_free'', c, 10);');
    src := replace(src, 'perform tr_award(r.trainee, 30);', 'perform tr_award_k(r.trainee, ''enroll'', null, 30);');
    src := replace(src, 'perform tr_award(r.trainee, 200);', 'perform tr_award_k(r.trainee, ''cert'', r.course_id, 200);');
    src := replace(src, 'perform tr_award(auth.uid(), case when t > 0 and s * 100 / t >= r.pass_pct then 150 else 30 end);',
      'perform tr_award_k(auth.uid(), case when t > 0 and s * 100 / t >= r.pass_pct then ''exam_pass'' else ''exam_try'' end, r.course_id, case when t > 0 and s * 100 / t >= r.pass_pct then 150 else 30 end);');
    execute src;
  end loop;
end $$;

-- المتصدرون: الكل، والأسبوع، والدورة، والدورات المعتمدة (الاسم مختصر حفاظاً على الخصوصية)
create or replace function public.tr_leaderboard2(scope text default 'all', c uuid default null) returns table(full_name text, xp int, me boolean)
language sql stable security definer set search_path = public
as $$
  with s as (
    select t.id, case scope
      when 'week' then coalesce((select sum(l.n) from tr_xp_log l where l.trainee = t.id and not l.cme and l.at > now() - interval '7 days'), 0)
      when 'course' then coalesce((select sum(l.n) from tr_xp_log l where l.trainee = t.id and l.course_id = c), 0)
      when 'cme' then t.cme_xp
      else t.xp end::int as v, t.full_name from trainees t where t.active)
  select split_part(s.full_name,' ',1) || ' ' || left(split_part(s.full_name,' ',2),1) || '.', s.v, s.id = auth.uid() from s where s.v > 0 order by s.v desc limit 20
$$;
revoke all on function public.tr_leaderboard2(text,uuid) from public, anon; grant execute on function public.tr_leaderboard2(text,uuid) to authenticated;
