-- بوابة المتدرّب · ICMPSR — مخطط قاعدة البيانات (المرحلة الأولى)
-- كل الجداول جديدة وتبدأ بـ tr_ (عدا trainees). لا يُعدَّل أي جدول من جداول منصة المحاضر.
-- التعديل الوحيد خارجها: دالة handle_new_user تحوّل تسجيل المتدرّب إلى جدول trainees بدل profiles.

-- ============ المتدرّبون ============
create table public.trainees (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  phone text default '',
  parent_phone text default '',
  city text default '',
  job text default '',
  bio text default '',
  xp int not null default 0,
  points int not null default 0,
  active boolean not null default true,
  prefs jsonb not null default '{"email":1,"wa":1,"remind":1}',
  created_at timestamptz not null default now()
);
alter table public.trainees enable row level security;

create or replace function public.tr_is_trainee() returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from trainees where id = auth.uid() and active) $$;

-- المتدرّب يعدّل بياناته فقط؛ النقاط والحالة لا يغيّرها إلا النظام أو المدير
create or replace function public.tr_trainee_guard() returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is not null and not is_admin() then
    new.xp := old.xp; new.points := old.points; new.active := old.active; new.email := old.email; new.id := old.id;
  end if;
  return new;
end $$;
create trigger trg_trainee_guard before update on public.trainees for each row execute function public.tr_trainee_guard();

create policy "trainee self read" on public.trainees for select to authenticated using (id = (select auth.uid()) or is_admin());
create policy "trainee self update" on public.trainees for update to authenticated using (id = (select auth.uid()) or is_admin());
create policy "admin delete trainee" on public.trainees for delete to authenticated using (is_admin());

-- تسجيل المتدرّب: إذا جاء الحساب بـ kind = trainee يُنشأ في trainees ولا يدخل قائمة المحاضرين
create or replace function public.handle_new_user()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare first boolean;
begin
  if coalesce(new.raw_user_meta_data->>'kind','') = 'trainee' then
    insert into public.trainees(id, email, full_name, phone)
    values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name',''), coalesce(new.raw_user_meta_data->>'phone',''));
    return new;
  end if;
  select not exists(select 1 from public.profiles) into first;
  insert into public.profiles(id, email, full_name, role, approved)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''), case when first then 'admin' else 'trainer' end, first);
  return new;
end; $function$;

-- ============ الدورات ============
create table public.tr_courses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text default '',
  category text default 'عام',
  level text default 'مبتدئ' check (level in ('مبتدئ','متوسط','متقدم')),
  instructor uuid references public.profiles(id) on delete set null,
  price numeric(10,2) not null default 0 check (price >= 0),
  old_price numeric(10,2),
  hours numeric(6,1) default 0,
  icon text default 'book',
  color text default 'linear-gradient(135deg,#0b2a5b,#2f6db5)',
  objectives jsonb not null default '[]',
  audience text default '',
  published boolean not null default false,
  sort int not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create table public.tr_chapters (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.tr_courses(id) on delete cascade,
  title text not null,
  sort int not null default 0
);
-- المخطط (عام لمن يتصفح الدورة): العناوين والأنواع فقط
create table public.tr_items (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.tr_courses(id) on delete cascade,
  chapter_id uuid not null references public.tr_chapters(id) on delete cascade,
  kind text not null check (kind in ('video','file','quiz','live','assignment','cards','lecture')),
  title text not null,
  sort int not null default 0,
  duration_min int default 0,
  free_preview boolean not null default false,
  due_at timestamptz,
  starts_at timestamptz,
  created_at timestamptz not null default now()
);
-- المحتوى (للمسجّلين فقط): رابط الفيديو، الأسئلة، نص الواجب، ربط محاضرة من منصة المحاضر
create table public.tr_item_content (
  item_id uuid primary key references public.tr_items(id) on delete cascade,
  video_url text,
  file_url text,
  lesson_id uuid,
  body text default '',
  questions jsonb not null default '[]',
  cards jsonb not null default '[]',
  attachments jsonb not null default '[]',
  meeting_url text
);
alter table public.tr_courses enable row level security;
alter table public.tr_chapters enable row level security;
alter table public.tr_items enable row level security;
alter table public.tr_item_content enable row level security;

create or replace function public.tr_can_manage(c uuid) returns boolean language sql stable security definer set search_path = public
as $$ select is_admin() or exists(select 1 from tr_courses where id = c and instructor = auth.uid()) $$;

create table public.tr_enrollments (
  trainee uuid not null references public.trainees(id) on delete cascade,
  course_id uuid not null references public.tr_courses(id) on delete cascade,
  enrolled_at timestamptz not null default now(),
  last_item uuid,
  completed_at timestamptz,
  source text default 'free',
  primary key (trainee, course_id)
);
alter table public.tr_enrollments enable row level security;

create or replace function public.tr_is_enrolled(c uuid) returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from tr_enrollments where course_id = c and trainee = auth.uid()) $$;

create policy "courses read" on public.tr_courses for select to anon, authenticated using (published or tr_can_manage(id));
create policy "courses admin insert" on public.tr_courses for insert to authenticated with check (is_admin() or instructor = (select auth.uid()));
create policy "courses manage update" on public.tr_courses for update to authenticated using (tr_can_manage(id));
create policy "courses admin delete" on public.tr_courses for delete to authenticated using (is_admin());

create policy "chapters read" on public.tr_chapters for select to anon, authenticated using (exists(select 1 from tr_courses c where c.id = course_id and (c.published or tr_can_manage(c.id))));
create policy "chapters manage" on public.tr_chapters for all to authenticated using (tr_can_manage(course_id)) with check (tr_can_manage(course_id));
create policy "items read" on public.tr_items for select to anon, authenticated using (exists(select 1 from tr_courses c where c.id = course_id and (c.published or tr_can_manage(c.id))));
create policy "items manage" on public.tr_items for all to authenticated using (tr_can_manage(course_id)) with check (tr_can_manage(course_id));
create policy "content read" on public.tr_item_content for select to authenticated using (exists(select 1 from tr_items i where i.id = item_id and (tr_can_manage(i.course_id) or tr_is_enrolled(i.course_id) or i.free_preview)));
create policy "content read preview" on public.tr_item_content for select to anon using (exists(select 1 from tr_items i where i.id = item_id and i.free_preview));
create policy "content manage" on public.tr_item_content for all to authenticated using (exists(select 1 from tr_items i where i.id = item_id and tr_can_manage(i.course_id))) with check (exists(select 1 from tr_items i where i.id = item_id and tr_can_manage(i.course_id)));

create policy "enroll read" on public.tr_enrollments for select to authenticated using (trainee = (select auth.uid()) or tr_can_manage(course_id));
create policy "enroll admin" on public.tr_enrollments for all to authenticated using (is_admin()) with check (is_admin());

-- ============ التقدّم والملاحظات ============
create table public.tr_progress (
  trainee uuid not null references public.trainees(id) on delete cascade,
  item_id uuid not null references public.tr_items(id) on delete cascade,
  course_id uuid not null references public.tr_courses(id) on delete cascade,
  done_at timestamptz not null default now(),
  primary key (trainee, item_id)
);
create table public.tr_notes (
  trainee uuid not null references public.trainees(id) on delete cascade,
  item_id uuid not null references public.tr_items(id) on delete cascade,
  body text not null default '',
  bookmarked boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (trainee, item_id)
);
create table public.tr_wishlist (
  trainee uuid not null references public.trainees(id) on delete cascade,
  course_id uuid not null references public.tr_courses(id) on delete cascade,
  primary key (trainee, course_id)
);
create table public.tr_activity (
  trainee uuid not null references public.trainees(id) on delete cascade,
  day date not null default current_date,
  n int not null default 1,
  primary key (trainee, day)
);
alter table public.tr_progress enable row level security;
alter table public.tr_notes enable row level security;
alter table public.tr_wishlist enable row level security;
alter table public.tr_activity enable row level security;

create policy "progress read" on public.tr_progress for select to authenticated using (trainee = (select auth.uid()) or tr_can_manage(course_id));
create policy "progress insert" on public.tr_progress for insert to authenticated with check (trainee = (select auth.uid()) and tr_is_enrolled(course_id) and exists(select 1 from tr_items i where i.id = item_id and i.course_id = tr_progress.course_id));
create policy "notes own" on public.tr_notes for all to authenticated using (trainee = (select auth.uid())) with check (trainee = (select auth.uid()));
create policy "wish own" on public.tr_wishlist for all to authenticated using (trainee = (select auth.uid())) with check (trainee = (select auth.uid()));
create policy "activity own" on public.tr_activity for select to authenticated using (trainee = (select auth.uid()) or is_admin());

-- ============ الإشعارات ============
create table public.tr_notifications (
  id bigint generated always as identity primary key,
  trainee uuid not null references public.trainees(id) on delete cascade,
  title text not null,
  body text default '',
  link text default '#notifs',
  read boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.tr_notifications enable row level security;
create policy "notif own read" on public.tr_notifications for select to authenticated using (trainee = (select auth.uid()) or is_admin());
create policy "notif own update" on public.tr_notifications for update to authenticated using (trainee = (select auth.uid()));
create policy "notif admin insert" on public.tr_notifications for insert to authenticated with check (is_admin());

create or replace function public.tr_notify(t uuid, ti text, bo text, li text) returns void language sql security definer set search_path = public
as $$ insert into tr_notifications(trainee, title, body, link) values (t, ti, bo, coalesce(li,'#notifs')) $$;
revoke execute on function public.tr_notify(uuid,text,text,text) from public, anon, authenticated;

-- النقاط: تُضاف من النظام فقط
create or replace function public.tr_award(t uuid, n int) returns void language plpgsql security definer set search_path = public
as $$
begin
  update trainees set xp = xp + n, points = points + n where id = t;
  insert into tr_activity(trainee, day, n) values (t, current_date, 1)
  on conflict (trainee, day) do update set n = tr_activity.n + 1;
end $$;
revoke execute on function public.tr_award(uuid,int) from public, anon, authenticated;

-- ============ التقييمات ============
create table public.tr_quiz_results (
  id bigint generated always as identity primary key,
  trainee uuid not null references public.trainees(id) on delete cascade,
  item_id uuid not null references public.tr_items(id) on delete cascade,
  course_id uuid not null references public.tr_courses(id) on delete cascade,
  score int not null, total int not null,
  created_at timestamptz not null default now()
);
create table public.tr_exams (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.tr_courses(id) on delete cascade,
  title text not null,
  minutes int not null default 10,
  pass_pct int not null default 60,
  attempts int not null default 2,
  questions jsonb not null default '[]',
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.tr_exam_attempts (
  id bigint generated always as identity primary key,
  trainee uuid not null references public.trainees(id) on delete cascade,
  exam_id uuid not null references public.tr_exams(id) on delete cascade,
  answers jsonb not null default '[]',
  score int not null, total int not null,
  created_at timestamptz not null default now()
);
create table public.tr_submissions (
  trainee uuid not null references public.trainees(id) on delete cascade,
  item_id uuid not null references public.tr_items(id) on delete cascade,
  course_id uuid not null references public.tr_courses(id) on delete cascade,
  body text default '',
  file_path text,
  file_name text,
  submitted_at timestamptz not null default now(),
  grade numeric(6,2), out_of numeric(6,2) default 20,
  feedback text, graded_by uuid, graded_at timestamptz,
  primary key (trainee, item_id)
);
create table public.tr_certificates (
  cert_no text primary key,
  trainee uuid not null references public.trainees(id) on delete cascade,
  course_id uuid not null references public.tr_courses(id) on delete cascade,
  grade int default 100,
  issued_at timestamptz not null default now(),
  revoked boolean not null default false,
  unique (trainee, course_id)
);
alter table public.tr_quiz_results enable row level security;
alter table public.tr_exams enable row level security;
alter table public.tr_exam_attempts enable row level security;
alter table public.tr_submissions enable row level security;
alter table public.tr_certificates enable row level security;

create policy "quiz read" on public.tr_quiz_results for select to authenticated using (trainee = (select auth.uid()) or tr_can_manage(course_id));
create policy "quiz insert" on public.tr_quiz_results for insert to authenticated with check (trainee = (select auth.uid()) and tr_is_enrolled(course_id));
-- الامتحانات: الأسئلة مع الإجابات لا يقرؤها المتدرّب؛ يأخذ الورقة من tr_exam_paper ويُصحَّح في tr_submit_exam
create policy "exams manage" on public.tr_exams for all to authenticated using (tr_can_manage(course_id)) with check (tr_can_manage(course_id));
create policy "attempts read" on public.tr_exam_attempts for select to authenticated using (trainee = (select auth.uid()) or exists(select 1 from tr_exams e where e.id = exam_id and tr_can_manage(e.course_id)));
create policy "subs read" on public.tr_submissions for select to authenticated using (trainee = (select auth.uid()) or tr_can_manage(course_id));
create policy "subs insert" on public.tr_submissions for insert to authenticated with check (trainee = (select auth.uid()) and tr_is_enrolled(course_id) and grade is null);
create policy "subs grade" on public.tr_submissions for update to authenticated using (tr_can_manage(course_id));
create policy "certs read" on public.tr_certificates for select to authenticated using (trainee = (select auth.uid()) or tr_can_manage(course_id));
create policy "certs admin" on public.tr_certificates for update to authenticated using (is_admin());

-- ============ الدفع ============
create table public.tr_pay_methods (
  code text primary key,
  label text not null,
  details text not null default '',
  active boolean not null default true,
  sort int not null default 0
);
insert into public.tr_pay_methods(code, label, details, sort) values
 ('kuraimi','بنك الكريمي','يضيف مدير المنصة رقم حساب المركز في الكريمي واسم المستفيد.',1),
 ('jaib','محفظة جيب','يضيف مدير المنصة رقم محفظة جيب الخاصة بالمركز.',2),
 ('instapay','InstaPay','يضيف مدير المنصة عنوان InstaPay أو رقم الهاتف المرتبط بحساب المركز.',3);
create table public.tr_coupons (
  code text primary key,
  pct numeric(5,2) not null check (pct > 0 and pct <= 100),
  active boolean not null default true,
  max_uses int,
  used int not null default 0,
  expires_at timestamptz
);
create sequence public.tr_order_seq start 10001;
create table public.tr_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text unique not null default ('ORD-' || nextval('public.tr_order_seq')),
  trainee uuid not null references public.trainees(id) on delete cascade,
  courses uuid[] not null,
  subtotal numeric(10,2) not null default 0,
  discount numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  coupon text,
  method text not null references public.tr_pay_methods(code),
  ref text not null,
  receipt_path text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note text,
  reviewed_by uuid, reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.tr_pay_methods enable row level security;
alter table public.tr_coupons enable row level security;
alter table public.tr_orders enable row level security;
create policy "pay read" on public.tr_pay_methods for select to authenticated using (active or is_admin());
create policy "pay admin" on public.tr_pay_methods for all to authenticated using (is_admin()) with check (is_admin());
create policy "coupons admin" on public.tr_coupons for all to authenticated using (is_admin()) with check (is_admin());
create policy "orders read" on public.tr_orders for select to authenticated using (trainee = (select auth.uid()) or is_admin());
create policy "orders insert" on public.tr_orders for insert to authenticated with check (trainee = (select auth.uid()) and status = 'pending');

-- المبالغ تُحسب في الخادم من أسعار الدورات والكوبون، لا من المتصفح
create or replace function public.tr_order_price() returns trigger language plpgsql security definer set search_path = public
as $$
declare p numeric; c record;
begin
  select coalesce(sum(price),0) into new.subtotal from tr_courses where id = any(new.courses) and published;
  if new.subtotal <= 0 then raise exception 'لا توجد دورات مدفوعة في الطلب'; end if;
  new.discount := 0;
  if new.coupon is not null and new.coupon <> '' then
    select * into c from tr_coupons where code = upper(new.coupon) and active and (expires_at is null or expires_at > now()) and (max_uses is null or used < max_uses);
    if found then new.coupon := c.code; new.discount := round(new.subtotal * c.pct / 100, 2); else new.coupon := null; end if;
  end if;
  new.total := new.subtotal - new.discount;
  new.status := 'pending'; new.reviewed_by := null; new.reviewed_at := null; new.admin_note := null;
  return new;
end $$;
create trigger trg_order_price before insert on public.tr_orders for each row execute function public.tr_order_price();

create or replace function public.tr_check_coupon(code text) returns numeric language sql stable security definer set search_path = public
as $$ select pct from tr_coupons where tr_coupons.code = upper($1) and active and (expires_at is null or expires_at > now()) and (max_uses is null or used < max_uses) $$;

-- موافقة المدير على الدفع: تُفعَّل الدورات ويُبلَّغ المتدرّب
create or replace function public.tr_review_order(o uuid, approve boolean, note text default null) returns void language plpgsql security definer set search_path = public
as $$
declare r tr_orders; cid uuid;
begin
  if not is_admin() then raise exception 'للمدير فقط'; end if;
  select * into r from tr_orders where id = o for update;
  if not found or r.status <> 'pending' then raise exception 'الطلب غير موجود أو تمت مراجعته'; end if;
  update tr_orders set status = case when approve then 'approved' else 'rejected' end, admin_note = note, reviewed_by = auth.uid(), reviewed_at = now() where id = o;
  if approve then
    foreach cid in array r.courses loop
      insert into tr_enrollments(trainee, course_id, source) values (r.trainee, cid, 'paid') on conflict do nothing;
      delete from tr_wishlist where trainee = r.trainee and course_id = cid;
    end loop;
    if r.coupon is not null then update tr_coupons set used = used + 1 where code = r.coupon; end if;
    perform tr_notify(r.trainee, 'تم تفعيل دوراتك', 'تمت الموافقة على الطلب ' || r.order_no || ' وتفعيل الدورات في حسابك.', '#my');
    perform tr_award(r.trainee, 30);
  else
    perform tr_notify(r.trainee, 'لم تُقبل عملية الدفع', 'الطلب ' || r.order_no || ': ' || coalesce(note, 'راجع بيانات التحويل وأعد الإرسال.'), '#orders');
  end if;
end $$;

-- التسجيل المجاني
create or replace function public.tr_enroll_free(c uuid) returns void language plpgsql security definer set search_path = public
as $$
begin
  if not tr_is_trainee() then raise exception 'سجّل الدخول بحساب متدرّب'; end if;
  if not exists(select 1 from tr_courses where id = c and published and price = 0) then raise exception 'هذه الدورة ليست مجانية'; end if;
  insert into tr_enrollments(trainee, course_id, source) values (auth.uid(), c, 'free') on conflict do nothing;
  delete from tr_wishlist where trainee = auth.uid() and course_id = c;
  perform tr_award(auth.uid(), 10);
end $$;

-- ============ نقاط تلقائية وإصدار الشهادة ============
create or replace function public.tr_after_progress() returns trigger language plpgsql security definer set search_path = public
as $$
declare k text; total int; done int; no text;
begin
  select kind into k from tr_items where id = new.item_id;
  perform tr_award(new.trainee, case k when 'quiz' then 40 when 'assignment' then 50 when 'live' then 40 else 20 end);
  update tr_enrollments set last_item = new.item_id where trainee = new.trainee and course_id = new.course_id;
  select count(*) into total from tr_items where course_id = new.course_id;
  select count(*) into done from tr_progress where trainee = new.trainee and course_id = new.course_id;
  if done >= total and not exists(select 1 from tr_certificates where trainee = new.trainee and course_id = new.course_id) then
    no := 'ICM-' || to_char(now(),'YYYY') || '-' || lpad((floor(random()*900000)+100000)::int::text, 6, '0');
    insert into tr_certificates(cert_no, trainee, course_id) values (no, new.trainee, new.course_id);
    update tr_enrollments set completed_at = now() where trainee = new.trainee and course_id = new.course_id;
    perform tr_notify(new.trainee, 'تم إصدار شهادتك', 'مبروك! صدرت شهادتك برقم ' || no || '.', '#certs');
    perform tr_award(new.trainee, 200);
  end if;
  return null;
end $$;
create trigger trg_after_progress after insert on public.tr_progress for each row execute function public.tr_after_progress();

-- ورقة الامتحان بدون الإجابات الصحيحة
create or replace function public.tr_exam_paper(e uuid) returns jsonb language plpgsql stable security definer set search_path = public
as $$
declare r tr_exams;
begin
  select * into r from tr_exams where id = e and published;
  if not found or not (tr_is_enrolled(r.course_id) or tr_can_manage(r.course_id)) then raise exception 'سجّل في الدورة أولاً'; end if;
  return jsonb_build_object('id', r.id, 'title', r.title, 'minutes', r.minutes, 'pass', r.pass_pct,
    'questions', (select coalesce(jsonb_agg(jsonb_build_object('q', q->'q', 'options', q->'options') order by n), '[]') from jsonb_array_elements(r.questions) with ordinality t(q, n)));
end $$;

create or replace function public.tr_submit_exam(e uuid, answers jsonb) returns jsonb language plpgsql security definer set search_path = public
as $$
declare r tr_exams; s int := 0; t int; i int; used int;
begin
  select * into r from tr_exams where id = e and published;
  if not found or not tr_is_enrolled(r.course_id) then raise exception 'سجّل في الدورة أولاً'; end if;
  select count(*) into used from tr_exam_attempts where exam_id = e and trainee = auth.uid();
  if used >= r.attempts then raise exception 'انتهت المحاولات المتاحة'; end if;
  t := jsonb_array_length(r.questions);
  for i in 0 .. t - 1 loop
    if (answers->>i) is not null and (answers->>i)::int = (r.questions->i->>'answer')::int then s := s + 1; end if;
  end loop;
  insert into tr_exam_attempts(trainee, exam_id, answers, score, total) values (auth.uid(), e, answers, s, t);
  perform tr_award(auth.uid(), case when t > 0 and s * 100 / t >= r.pass_pct then 150 else 30 end);
  perform tr_notify(auth.uid(), case when t > 0 and s * 100 / t >= r.pass_pct then 'نجحت في الامتحان' else 'نتيجة الامتحان' end,
    'حصلت على ' || s || ' من ' || t || ' في «' || r.title || '».', '#results');
  return jsonb_build_object('score', s, 'total', t, 'pass', r.pass_pct,
    'review', (select jsonb_agg(jsonb_build_object('answer', q->'answer', 'why', q->'why') order by n) from jsonb_array_elements(r.questions) with ordinality x(q, n)));
end $$;

create or replace function public.tr_exam_list() returns table(id uuid, course_id uuid, title text, minutes int, pass_pct int, attempts int, qcount int)
language sql stable security definer set search_path = public
as $$ select e.id, e.course_id, e.title, e.minutes, e.pass_pct, e.attempts, jsonb_array_length(e.questions)
      from tr_exams e join tr_courses c on c.id = e.course_id where e.published and c.published $$;

-- التحقق العام من الشهادة (اسم المتدرّب والدورة والتاريخ فقط)
create or replace function public.tr_verify_cert(no text) returns table(trainee_name text, course_title text, issued_at timestamptz, grade int)
language sql stable security definer set search_path = public
as $$ select t.full_name, c.title, x.issued_at, x.grade from tr_certificates x join trainees t on t.id = x.trainee join tr_courses c on c.id = x.course_id
      where x.cert_no = upper(trim(no)) and not x.revoked $$;

-- ============ التواصل ============
create table public.tr_messages (
  id bigint generated always as identity primary key,
  trainee uuid not null references public.trainees(id) on delete cascade,
  instructor uuid not null references public.profiles(id) on delete cascade,
  from_trainee boolean not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.tr_posts (
  id bigint generated always as identity primary key,
  course_id uuid not null references public.tr_courses(id) on delete cascade,
  author uuid not null default auth.uid(),
  author_name text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create table public.tr_comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.tr_posts(id) on delete cascade,
  author uuid not null default auth.uid(),
  author_name text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create table public.tr_likes (
  post_id bigint not null references public.tr_posts(id) on delete cascade,
  author uuid not null default auth.uid(),
  primary key (post_id, author)
);
create table public.tr_reviews (
  trainee uuid not null references public.trainees(id) on delete cascade,
  course_id uuid not null references public.tr_courses(id) on delete cascade,
  author_name text not null,
  stars int not null check (stars between 1 and 5),
  body text not null default '',
  created_at timestamptz not null default now(),
  primary key (trainee, course_id)
);
alter table public.tr_messages enable row level security;
alter table public.tr_posts enable row level security;
alter table public.tr_comments enable row level security;
alter table public.tr_likes enable row level security;
alter table public.tr_reviews enable row level security;

create policy "msg read" on public.tr_messages for select to authenticated using (trainee = (select auth.uid()) or instructor = (select auth.uid()) or is_admin());
create policy "msg trainee send" on public.tr_messages for insert to authenticated with check (
  (from_trainee and trainee = (select auth.uid()) and exists(select 1 from tr_enrollments e join tr_courses c on c.id = e.course_id where e.trainee = (select auth.uid()) and c.instructor = tr_messages.instructor))
  or (not from_trainee and (instructor = (select auth.uid()) or is_admin())));
create policy "msg mark read" on public.tr_messages for update to authenticated using (trainee = (select auth.uid()) or instructor = (select auth.uid()));

create policy "posts read" on public.tr_posts for select to authenticated using (tr_is_enrolled(course_id) or tr_can_manage(course_id));
create policy "posts insert" on public.tr_posts for insert to authenticated with check (author = (select auth.uid()) and (tr_is_enrolled(course_id) or tr_can_manage(course_id)));
create policy "posts delete" on public.tr_posts for delete to authenticated using (author = (select auth.uid()) or tr_can_manage(course_id));
create policy "comments read" on public.tr_comments for select to authenticated using (exists(select 1 from tr_posts p where p.id = post_id and (tr_is_enrolled(p.course_id) or tr_can_manage(p.course_id))));
create policy "comments insert" on public.tr_comments for insert to authenticated with check (author = (select auth.uid()) and exists(select 1 from tr_posts p where p.id = post_id and (tr_is_enrolled(p.course_id) or tr_can_manage(p.course_id))));
create policy "likes read" on public.tr_likes for select to authenticated using (exists(select 1 from tr_posts p where p.id = post_id and (tr_is_enrolled(p.course_id) or tr_can_manage(p.course_id))));
create policy "likes own" on public.tr_likes for all to authenticated using (author = (select auth.uid())) with check (author = (select auth.uid()));
create policy "reviews read" on public.tr_reviews for select to anon, authenticated using (true);
create policy "reviews own" on public.tr_reviews for insert to authenticated with check (trainee = (select auth.uid()) and tr_is_enrolled(course_id));
create policy "reviews update own" on public.tr_reviews for update to authenticated using (trainee = (select auth.uid()));

-- نقاط المشاركة في المجتمع
create or replace function public.tr_after_post() returns trigger language plpgsql security definer set search_path = public
as $$ begin if exists(select 1 from trainees where id = new.author) then perform tr_award(new.author, 10); end if; return null; end $$;
create trigger trg_after_post after insert on public.tr_posts for each row execute function public.tr_after_post();

-- اسم المدرّب وملفه للمتدرّبين (من منصة المحاضر، قراءة فقط)
create or replace function public.tr_instructors() returns table(id uuid, full_name text, title text, bio text, photo_url text)
language sql stable security definer set search_path = public
as $$ select p.id, p.full_name, coalesce(tp.data->>'title', tp.data->>'job_title', ''), coalesce(tp.data->>'bio', tp.data->>'summary', ''), tp.photo_url
      from profiles p left join trainer_profiles tp on tp.owner = p.id
      where p.id in (select instructor from tr_courses where published and instructor is not null) $$;

-- ============ المكافآت ============
create table public.tr_rewards (
  id text primary key, title text not null, cost int not null, coupon text, active boolean not null default true
);
insert into public.tr_rewards values ('r1','كوبون خصم 10% على دورة',300,null,true),('r2','جلسة استشارة بحثية 30 دقيقة',900,null,true),('r3','شهادة ورقية مختومة',1200,null,true);
create table public.tr_redemptions (
  trainee uuid not null references public.trainees(id) on delete cascade,
  reward_id text not null references public.tr_rewards(id),
  code text, created_at timestamptz not null default now(),
  primary key (trainee, reward_id)
);
alter table public.tr_rewards enable row level security;
alter table public.tr_redemptions enable row level security;
create policy "rewards read" on public.tr_rewards for select to authenticated using (active or is_admin());
create policy "rewards admin" on public.tr_rewards for all to authenticated using (is_admin()) with check (is_admin());
create policy "redemptions own" on public.tr_redemptions for select to authenticated using (trainee = (select auth.uid()) or is_admin());

create or replace function public.tr_redeem(r text) returns text language plpgsql security definer set search_path = public
as $$
declare w tr_rewards; code text;
begin
  select * into w from tr_rewards where id = r and active;
  if not found then raise exception 'المكافأة غير متاحة'; end if;
  update trainees set points = points - w.cost where id = auth.uid() and points >= w.cost;
  if not found then raise exception 'نقاطك لا تكفي'; end if;
  if r = 'r1' then
    code := 'XP' || upper(substr(md5(random()::text), 1, 6));
    insert into tr_coupons(code, pct, max_uses) values (code, 10, 1);
  end if;
  insert into tr_redemptions(trainee, reward_id, code) values (auth.uid(), r, code);
  return code;
end $$;

create or replace function public.tr_leaderboard() returns table(full_name text, xp int, me boolean)
language sql stable security definer set search_path = public
as $$ select split_part(full_name,' ',1) || ' ' || left(split_part(full_name,' ',2),1) || '.', xp, id = auth.uid()
      from trainees where active order by xp desc limit 20 $$;

-- ============ الملفات (إيصالات الدفع وحلول الواجبات) ============
insert into storage.buckets(id, name, public, file_size_limit) values ('tr-private','tr-private', false, 8388608)
on conflict (id) do nothing;
create policy "tr files own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'tr-private' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "tr files own read" on storage.objects for select to authenticated
  using (bucket_id = 'tr-private' and ((storage.foldername(name))[1] = (select auth.uid())::text or is_admin()));

-- ============ صلاحيات الدوال ============
revoke execute on function public.tr_review_order(uuid,boolean,text) from public, anon;
grant execute on function public.tr_review_order(uuid,boolean,text) to authenticated;
revoke execute on function public.tr_enroll_free(uuid) from public, anon;
grant execute on function public.tr_enroll_free(uuid) to authenticated;
revoke execute on function public.tr_submit_exam(uuid,jsonb) from public, anon;
grant execute on function public.tr_submit_exam(uuid,jsonb) to authenticated;
revoke execute on function public.tr_exam_paper(uuid) from public, anon;
grant execute on function public.tr_exam_paper(uuid) to authenticated;
revoke execute on function public.tr_redeem(text) from public, anon;
grant execute on function public.tr_redeem(text) to authenticated;
revoke execute on function public.tr_after_progress() from public, anon, authenticated;
revoke execute on function public.tr_after_post() from public, anon, authenticated;
revoke execute on function public.tr_order_price() from public, anon, authenticated;
revoke execute on function public.tr_trainee_guard() from public, anon, authenticated;

create index on public.tr_items(course_id, sort);
create index on public.tr_progress(trainee, course_id);
create index on public.tr_notifications(trainee, created_at desc);
create index on public.tr_messages(trainee, instructor, created_at);
create index on public.tr_orders(status, created_at desc);
