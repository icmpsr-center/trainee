-- لوحة المحاضر: قراءة طلاب الدورة وأسمائهم لمحاضر الدورة والمدير فقط، وقراءة ملفات حلول الواجبات
create or replace function public.tr_course_students(c uuid)
returns table(trainee uuid, full_name text, phone text, email text, city text, enrolled_at timestamptz, source text, done int, total int, completed_at timestamptz, last_done timestamptz)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not tr_can_manage(c) then raise exception 'غير مسموح'; end if;
  return query
  select t.id, t.full_name, t.phone, t.email, t.city, e.enrolled_at, e.source,
    (select count(*)::int from tr_progress p where p.trainee = t.id and p.course_id = c),
    (select count(*)::int from tr_items i where i.course_id = c),
    e.completed_at,
    (select max(p.done_at) from tr_progress p where p.trainee = t.id and p.course_id = c)
  from tr_enrollments e join trainees t on t.id = e.trainee
  where e.course_id = c order by e.enrolled_at desc;
end $$;

create or replace function public.tr_trainee_names(ids uuid[])
returns table(id uuid, full_name text, phone text)
language sql stable security definer set search_path = public
as $$ select t.id, t.full_name, t.phone from trainees t
      where t.id = any(ids) and (is_admin()
        or exists(select 1 from tr_enrollments e join tr_courses c on c.id = e.course_id where e.trainee = t.id and c.instructor = auth.uid())
        or exists(select 1 from tr_messages m where m.trainee = t.id and m.instructor = auth.uid())) $$;

revoke execute on function public.tr_course_students(uuid) from public, anon;
grant execute on function public.tr_course_students(uuid) to authenticated;
revoke execute on function public.tr_trainee_names(uuid[]) from public, anon;
grant execute on function public.tr_trainee_names(uuid[]) to authenticated;

create policy "tr files instructor read" on storage.objects for select to authenticated
  using (bucket_id = 'tr-private' and exists(select 1 from public.tr_submissions s where s.file_path = storage.objects.name and public.tr_can_manage(s.course_id)));

-- إشعار المتدرّب عند تقييم واجبه أو رد المدرب على رسالته
create or replace function public.tr_after_grade() returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.grade is not null and old.grade is distinct from new.grade then
    perform tr_notify(new.trainee, 'تم تقييم واجبك', 'حصلت على ' || new.grade || ' من ' || new.out_of || coalesce(' — ' || new.feedback, ''), '#tasks');
  end if;
  return null;
end $$;
create trigger trg_after_grade after update on public.tr_submissions for each row execute function public.tr_after_grade();

create or replace function public.tr_after_message() returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if not new.from_trainee then
    perform tr_notify(new.trainee, 'رسالة جديدة من المدرب', left(new.body, 140), '#messages');
  end if;
  return null;
end $$;
create trigger trg_after_message after insert on public.tr_messages for each row execute function public.tr_after_message();
revoke execute on function public.tr_after_grade() from public, anon, authenticated;
revoke execute on function public.tr_after_message() from public, anon, authenticated;
