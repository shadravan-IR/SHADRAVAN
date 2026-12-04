-- ============================================================
-- آخرت - migration نسخه ۳ (فقط افزودنی؛ هیچ داده‌ای حذف نمی‌شود)
-- شامل: شماره تلفن ثبت‌کننده (خصوصی)، محل دفن (اختیاری)، دسته‌بندی‌ها،
--       سوره‌های انتخابی، گزارش تخلف، درخواست حذف، لاگ اقدامات مدیریت.
-- اجرای مجدد بی‌خطر است (IF NOT EXISTS / CREATE OR REPLACE / ON CONFLICT).
-- ⚠ این فایل فقط پس از تأیید مالک روی دیتابیس اجرا شود.
-- ترتیب: پس از schema.sql و policies.sql و migrations قبلی.
-- ============================================================

-- ---------- 1) دسته‌بندی‌ها ----------
create table if not exists public.app_categories (
  key    text primary key check (key ~ '^[a-z_]{2,30}$'),
  label  text not null check (char_length(label) between 1 and 60),
  sort   int not null default 0,
  active boolean not null default true
);

insert into public.app_categories (key, label, sort) values
  ('general',  'یادبود عمومی', 1),
  ('artists',  'یادبود هنرمندان', 2),
  ('athletes', 'یادبود ورزشکاران', 3),
  ('martyrs',  'یادبود شهدا', 4),
  ('other',    'سایر یادبودها', 5)
on conflict (key) do nothing;

alter table public.app_categories enable row level security;
drop policy if exists "categories_public_read" on public.app_categories;
create policy "categories_public_read" on public.app_categories
  for select to anon, authenticated using (true);
grant select on public.app_categories to anon, authenticated;

-- ---------- 2) ستون‌های جدید روی deceased ----------
alter table public.deceased add column if not exists submitter_phone text;   -- خصوصی: فقط مدیر
alter table public.deceased add column if not exists burial_section text;
alter table public.deceased add column if not exists burial_row text;
alter table public.deceased add column if not exists burial_grave text;
alter table public.deceased add column if not exists category text not null default 'general';
alter table public.deceased add column if not exists consent_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'deceased_phone_chk') then
    alter table public.deceased add constraint deceased_phone_chk
      check (submitter_phone is null or submitter_phone ~ '^09[0-9]{9}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'deceased_category_fk') then
    alter table public.deceased add constraint deceased_category_fk
      foreign key (category) references public.app_categories(key);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'deceased_burial_len_chk') then
    alter table public.deceased add constraint deceased_burial_len_chk
      check (coalesce(char_length(burial_section),0) <= 20
         and coalesce(char_length(burial_row),0) <= 20
         and coalesce(char_length(burial_grave),0) <= 20);
  end if;
end $$;

-- ---------- 3) نمای عمومی (شماره تلفن و نام پدر عمداً حذف شده‌اند) ----------
-- ستون‌های جدید فقط به انتهای نما اضافه شده‌اند تا وابستگی‌ها بشکنند.
create or replace view public.deceased_public as
  select d.id, d.slug, d.first_name, d.last_name, d.gender,
         d.birth_date, d.death_date, d.province_id, d.city_id,
         d.image_url, d.memorial_text, d.submitter_name, d.created_at,
         d.salavat_count, d.fatiha_count,
         p.name as province_name, c.name as city_name,
         d.category, d.burial_section, d.burial_row, d.burial_grave
  from public.deceased d
  join public.provinces p on p.id = d.province_id
  join public.cities c on c.id = d.city_id
  where d.status = 'approved';
grant select on public.deceased_public to anon, authenticated;

-- ---------- 4) جدول‌های جدید ----------
create table if not exists public.memorial_surahs (
  id          bigint generated always as identity primary key,
  deceased_id uuid not null references public.deceased(id) on delete cascade,
  surah_no    int  not null check (surah_no between 1 and 114),
  created_at  timestamptz not null default now(),
  unique (deceased_id, surah_no)
);

create table if not exists public.reports (
  id          bigint generated always as identity primary key,
  deceased_id uuid not null references public.deceased(id) on delete cascade,
  reason      text not null check (char_length(reason) between 2 and 100),
  details     text check (char_length(details) <= 1000),
  status      text not null default 'pending' check (status in ('pending','resolved','dismissed')),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists public.deletion_requests (
  id              bigint generated always as identity primary key,
  deceased_id     uuid not null references public.deceased(id) on delete cascade,
  requester_phone text not null check (requester_phone ~ '^09[0-9]{9}$'),
  reason          text check (char_length(reason) <= 1000),
  status          text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at      timestamptz not null default now(),
  resolved_at     timestamptz
);

create table if not exists public.admin_logs (
  id         bigint generated always as identity primary key,
  actor      uuid,
  action     text not null,
  target     text,
  details    jsonb,
  created_at timestamptz not null default now()
);

alter table public.memorial_surahs    enable row level security;
alter table public.reports            enable row level security;
alter table public.deletion_requests  enable row level security;
alter table public.admin_logs         enable row level security;

drop policy if exists "surahs_public_read" on public.memorial_surahs;
create policy "surahs_public_read" on public.memorial_surahs for select to anon, authenticated using (true);
grant select on public.memorial_surahs to anon, authenticated;

-- گزارش‌ها و درخواست‌های حذف و لاگ فقط از طریق RPC (بدون دسترسی مستقیم)
revoke all on public.reports, public.deletion_requests, public.admin_logs from anon, authenticated;

-- ---------- 5) لاگ اقدامات مدیریت ----------
create or replace function public.log_admin(p_action text, p_target text, p_details jsonb default null)
returns void language sql security definer set search_path = public as $$
  insert into public.admin_logs (actor, action, target, details) values (auth.uid(), p_action, p_target, p_details);
$$;

-- ---------- 6) ثبت یادبود (شماره تلفن، قوانین، دسته‌بندی، محل دفن) ----------
create or replace function public.submit_deceased(p jsonb)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  v_slug text;
  v_birth date := (p->>'birth_date')::date;
  v_death date := (p->>'death_date')::date;
  v_prov int := (p->>'province_id')::int;
  v_city int := (p->>'city_id')::int;
  v_gender text := p->>'gender';
  v_first text := btrim(coalesce(p->>'first_name',''));
  v_last text := btrim(coalesce(p->>'last_name',''));
  v_father text := btrim(coalesce(p->>'father_name',''));
  v_phone text := regexp_replace(coalesce(p->>'submitter_phone',''), '[\s\-]', '', 'g');
  v_cat text := coalesce(nullif(p->>'category',''), 'general');
  v_sec text := nullif(btrim(coalesce(p->>'burial_section','')), '');
  v_row text := nullif(btrim(coalesce(p->>'burial_row','')), '');
  v_grave text := nullif(btrim(coalesce(p->>'burial_grave','')), '');
  v_id uuid;
begin
  if coalesce(p->>'consent','') <> 'true' then raise exception 'consent_required'; end if;
  if v_first = '' or v_last = '' or v_father = '' then raise exception 'missing_required_fields'; end if;
  if v_phone !~ '^09[0-9]{9}$' then raise exception 'invalid_phone'; end if;
  if v_birth is null or v_death is null then raise exception 'dates_required'; end if;
  if v_death < v_birth then raise exception 'death_before_birth'; end if;
  if v_death > current_date then raise exception 'death_in_future'; end if;
  if v_gender not in ('male','female') then raise exception 'invalid_gender'; end if;
  if not exists (select 1 from public.cities where id = v_city and province_id = v_prov) then
    raise exception 'city_not_in_province';
  end if;
  if not exists (select 1 from public.app_categories where key = v_cat and active) then
    raise exception 'invalid_category';
  end if;
  if coalesce(char_length(v_sec),0) > 20 or coalesce(char_length(v_row),0) > 20 or coalesce(char_length(v_grave),0) > 20 then
    raise exception 'burial_too_long';
  end if;

  v_slug := nullif(lower(regexp_replace(coalesce(p->>'slug',''), '[^a-z0-9-]', '', 'g')), '');
  if v_slug is null then v_slug := encode(gen_random_bytes(5), 'hex'); end if;

  insert into public.deceased (slug, first_name, last_name, gender, father_name, birth_date, death_date,
    province_id, city_id, image_url, memorial_text, submitter_name, status,
    submitter_phone, consent_at, category, burial_section, burial_row, burial_grave)
  values (v_slug, v_first, v_last, v_gender, v_father, v_birth, v_death, v_prov, v_city,
    nullif(p->>'image_url',''), nullif(p->>'memorial_text',''), nullif(p->>'submitter_name',''), 'approved',
    v_phone, now(), v_cat, v_sec, v_row, v_grave)
  returning id into v_id;

  insert into public.memorial_activities (deceased_id, activity_key, quran_total_pages)
  select v_id, a->>'key', nullif(a->>'pages','')::int
  from jsonb_array_elements(coalesce(p->'activities','[]'::jsonb)) a
  where a->>'key' in ('quran','ayatul_kursi','surah_qadr','surah_yasin','surah_rahman','ziarat_ashura','daily_prayers');

  insert into public.prayer_counts (deceased_id, prayer)
  select v_id, pr from unnest(array['fajr','dhuhr','asr','maghrib','isha']) pr
  where exists (select 1 from public.memorial_activities m where m.deceased_id = v_id and m.activity_key = 'daily_prayers');

  return v_slug;
exception when unique_violation then
  raise exception 'slug_taken';
end $$;

-- ---------- 7) عملیات عمومی: سوره، گزارش، درخواست حذف ----------
create or replace function public.add_memorial_surah(p_slug text, p_surah int)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_surah is null or p_surah < 1 or p_surah > 114 then raise exception 'invalid_surah'; end if;
  select id into v_id from public.deceased where slug = p_slug and status = 'approved';
  if v_id is null then raise exception 'not_found'; end if;
  insert into public.memorial_surahs (deceased_id, surah_no) values (v_id, p_surah)
  on conflict (deceased_id, surah_no) do nothing;
  return true;
end $$;

create or replace function public.report_memorial(p_slug text, p_reason text, p_details text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if char_length(btrim(coalesce(p_reason,''))) < 2 then raise exception 'reason_required'; end if;
  select id into v_id from public.deceased where slug = p_slug and status = 'approved';
  if v_id is null then raise exception 'not_found'; end if;
  insert into public.reports (deceased_id, reason, details)
  values (v_id, btrim(p_reason), nullif(btrim(coalesce(p_details,'')), ''));
end $$;

-- درخواست حذف فقط «درخواست» ثبت می‌کند و هرگز مستقیم حذف نمی‌کند.
-- پاسخ همیشه یکسان است تا کسی از روی آن نتواند بفهمد شماره با یادبود مطابقت دارد یا نه.
create or replace function public.request_deletion(p_slug text, p_phone text, p_reason text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_phone text := regexp_replace(coalesce(p_phone,''), '[\s\-]', '', 'g');
begin
  select id into v_id from public.deceased
   where slug = p_slug and submitter_phone = v_phone and status = 'approved';
  if v_id is not null then
    insert into public.deletion_requests (deceased_id, requester_phone, reason)
    values (v_id, v_phone, nullif(btrim(coalesce(p_reason,'')), ''));
  end if;
  return 'received';
end $$;

-- ---------- 8) RPC مدیریت (همه با بررسی is_admin و ثبت لاگ) ----------
create or replace function public.admin_list_reports()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
    select r.id, r.reason, r.details, r.status, r.created_at, d.slug, d.first_name, d.last_name
    from public.reports r join public.deceased d on d.id = r.deceased_id) x), '[]'::jsonb);
end $$;

create or replace function public.admin_list_deletion_requests()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
    select q.id, q.requester_phone, q.reason, q.status, q.created_at, d.slug, d.first_name, d.last_name
    from public.deletion_requests q join public.deceased d on d.id = q.deceased_id) x), '[]'::jsonb);
end $$;

create or replace function public.admin_resolve_report(p_id bigint, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_status not in ('resolved','dismissed') then raise exception 'invalid_status'; end if;
  update public.reports set status = p_status, resolved_at = now() where id = p_id;
  perform public.log_admin('report_' || p_status, p_id::text, null);
end $$;

-- تأیید حذف: یادبود و همه داده‌های وابسته پاک می‌شوند و در لاگ ثبت می‌شود.
create or replace function public.admin_resolve_deletion(p_id bigint, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_dec uuid; v_slug text;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select q.deceased_id, d.slug into v_dec, v_slug
    from public.deletion_requests q join public.deceased d on d.id = q.deceased_id
   where q.id = p_id;
  if v_dec is null then raise exception 'not_found'; end if;
  if p_approve then
    perform public.log_admin('deletion_approved', v_slug, null);
    delete from public.deceased where id = v_dec;   -- cascade: درخواست‌ها و گزارش‌های وابسته
  else
    update public.deletion_requests set status = 'rejected', resolved_at = now() where id = p_id;
    perform public.log_admin('deletion_rejected', v_slug, null);
  end if;
end $$;

create or replace function public.admin_delete_deceased(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_slug text;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select slug into v_slug from public.deceased where id = p_id;
  delete from public.deceased where id = p_id;
  perform public.log_admin('memorial_deleted', v_slug, null);
end $$;

create or replace function public.admin_update_burial(p_id uuid, p_section text, p_row text, p_grave text)
returns void language plpgsql security definer set search_path = public as $$
declare v_slug text;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if coalesce(char_length(p_section),0) > 20 or coalesce(char_length(p_row),0) > 20 or coalesce(char_length(p_grave),0) > 20 then
    raise exception 'burial_too_long';
  end if;
  update public.deceased set
    burial_section = nullif(btrim(coalesce(p_section,'')),''),
    burial_row     = nullif(btrim(coalesce(p_row,'')),''),
    burial_grave   = nullif(btrim(coalesce(p_grave,'')),'')
  where id = p_id returning slug into v_slug;
  perform public.log_admin('burial_updated', v_slug, null);
end $$;

create or replace function public.admin_set_category(p_id uuid, p_category text)
returns void language plpgsql security definer set search_path = public as $$
declare v_slug text;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.app_categories where key = p_category) then raise exception 'invalid_category'; end if;
  update public.deceased set category = p_category where id = p_id returning slug into v_slug;
  perform public.log_admin('category_changed', v_slug, jsonb_build_object('category', p_category));
end $$;

create or replace function public.admin_remove_surah(p_deceased uuid, p_surah int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  delete from public.memorial_surahs where deceased_id = p_deceased and surah_no = p_surah;
  perform public.log_admin('surah_removed', p_deceased::text, jsonb_build_object('surah', p_surah));
end $$;

create or replace function public.admin_update_category(p_key text, p_label text, p_sort int, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  update public.app_categories set label = coalesce(nullif(btrim(p_label),''), label),
    sort = coalesce(p_sort, sort), active = coalesce(p_active, active)
  where key = p_key;
  perform public.log_admin('category_updated', p_key, null);
end $$;

create or replace function public.admin_list_logs(p_limit int default 200)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
    select id, action, target, details, created_at from public.admin_logs
    order by created_at desc limit greatest(1, least(p_limit, 500))) x), '[]'::jsonb);
end $$;

-- ---------- 9) مجوزها ----------
grant execute on function public.submit_deceased(jsonb) to anon, authenticated;
grant execute on function public.add_memorial_surah(text,int) to anon, authenticated;
grant execute on function public.report_memorial(text,text,text) to anon, authenticated;
grant execute on function public.request_deletion(text,text,text) to anon, authenticated;
grant execute on function public.admin_list_reports() to authenticated;
grant execute on function public.admin_list_deletion_requests() to authenticated;
grant execute on function public.admin_resolve_report(bigint,text) to authenticated;
grant execute on function public.admin_resolve_deletion(bigint,boolean) to authenticated;
grant execute on function public.admin_delete_deceased(uuid) to authenticated;
grant execute on function public.admin_update_burial(uuid,text,text,text) to authenticated;
grant execute on function public.admin_set_category(uuid,text) to authenticated;
grant execute on function public.admin_remove_surah(uuid,int) to authenticated;
grant execute on function public.admin_update_category(text,text,int,boolean) to authenticated;
grant execute on function public.admin_list_logs(int) to authenticated;
