-- إصلاح: نقاط المتدرّب لم تكن تُحتسب لأن حارس الجدول كان يمنع دوال النظام أيضاً
create or replace function public.tr_trainee_guard() returns trigger language plpgsql security invoker set search_path = public
as $$
begin
  if current_user in ('authenticated','anon') and not is_admin() then
    new.xp := old.xp; new.points := old.points; new.active := old.active; new.email := old.email; new.id := old.id;
  end if;
  return new;
end $$;
