-- الأسئلة التفاعلية داخل الفيديو: إجابات المتدربين، ومنح النقاط بعد التحقق في الخادم، وإحصاءات للمحاضر
create table if not exists public.tr_vq_answers (
  trainee uuid not null references public.trainees(id) on delete cascade,
  item_id uuid not null references public.tr_items(id) on delete cascade,
  qi int not null,
  choice int not null,
  correct boolean not null,
  tries int not null default 1,
  first_correct boolean not null,
  at timestamptz not null default now(),
  primary key (trainee, item_id, qi)
);
alter table public.tr_vq_answers enable row level security;
drop policy if exists "vq own read" on public.tr_vq_answers;
create policy "vq own read" on public.tr_vq_answers for select using (trainee = auth.uid());
revoke insert, update, delete on public.tr_vq_answers from anon, authenticated;

create or replace function public.tr_vq_answer(item uuid, qi int, choice int)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare c uuid; qs jsonb; q jsonb; ok boolean; prev record; pts int := 0; cfg jsonb;
begin
  if auth.uid() is null or not exists(select 1 from trainees where id = auth.uid()) then raise exception 'سجّل الدخول أولاً'; end if;
  select course_id into c from tr_items where id = item and kind = 'video';
  if c is null then raise exception 'الدرس غير موجود'; end if;
  if not tr_is_enrolled(c) then raise exception 'سجّل في الدورة أولاً'; end if;
  select questions into qs from tr_item_content where item_id = item;
  q := coalesce(qs, '[]'::jsonb) -> qi;
  if q is null or jsonb_typeof(q) <> 'object' or q->>'t' is null then raise exception 'السؤال غير موجود'; end if;
  ok := (q->>'a')::int = choice;
  select * into prev from tr_vq_answers a where a.trainee = auth.uid() and a.item_id = item and a.qi = tr_vq_answer.qi;
  if prev is null then
    insert into tr_vq_answers(trainee, item_id, qi, choice, correct, first_correct) values (auth.uid(), item, tr_vq_answer.qi, tr_vq_answer.choice, ok, ok);
    if ok then
      select value into cfg from tr_xp_cfg where id = 1;
      if coalesce((cfg->>'vq_on')::boolean, true) then pts := tr_award_k(auth.uid(), 'vq', c, 10); end if;
    end if;
  else
    update tr_vq_answers a set choice = tr_vq_answer.choice, correct = ok or a.correct, tries = a.tries + 1, at = now() where a.trainee = auth.uid() and a.item_id = item and a.qi = tr_vq_answer.qi;
  end if;
  return jsonb_build_object('correct', ok, 'pts', coalesce(pts, 0));
end $$;
revoke all on function public.tr_vq_answer(uuid, int, int) from public, anon;
grant execute on function public.tr_vq_answer(uuid, int, int) to authenticated;

create or replace function public.tr_vq_stats(item uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare c uuid;
begin
  select course_id into c from tr_items where id = item;
  if c is null or not tr_can_manage(c) then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('qi', qi, 'n', n, 'first', f, 'ok', o) order by qi) from (
    select a.qi, count(*) n, count(*) filter (where a.first_correct) f, count(*) filter (where a.correct) o from tr_vq_answers a where a.item_id = item group by a.qi) s), '[]'::jsonb);
end $$;
revoke all on function public.tr_vq_stats(uuid) from public, anon;
grant execute on function public.tr_vq_stats(uuid) to authenticated;
