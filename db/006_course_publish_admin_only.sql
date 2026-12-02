-- النشر والسعر والمحاضر من صلاحية المدير فقط: المحاضر يُنشئ مسودة ويقترح السعر ويرسلها للنشر
alter table public.tr_courses add column if not exists submitted boolean not null default false;
create or replace function public.tr_course_guard() returns trigger language plpgsql security invoker set search_path = public
as $$
begin
  if current_user in ('authenticated','anon') and not is_admin() then
    if tg_op = 'INSERT' then
      new.published := false; new.instructor := auth.uid();
    else
      new.published := old.published; new.instructor := old.instructor;
      if old.published then new.price := old.price; new.old_price := old.old_price; end if;
    end if;
  end if;
  if new.published then new.submitted := false; end if;
  return new;
end $$;
drop trigger if exists trg_course_guard on public.tr_courses;
create trigger trg_course_guard before insert or update on public.tr_courses for each row execute function public.tr_course_guard();
