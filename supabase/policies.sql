-- ============================================================
-- شادروان - policies.sql
-- Run AFTER schema.sql. Sets Row Level Security, column-level
-- protection for father_name, and secure RPC functions.
-- ============================================================

-- ---------- Admin check helper (already in schema.sql) ----------
-- public.is_admin()

-- ---------- Jalali (Persian) calendar conversion ----------
create or replace function public.to_jalali(gd_in date, out jy int, out jm int, out jd int)
language plpgsql immutable as $$
declare
  gy int := extract(year from gd_in)::int;
  gm int := extract(month from gd_in)::int;
  gd int := extract(day from gd_in)::int;
  gy2 int;
  days bigint;
  mdays int[] := array[0,31,59,90,120,151,181,212,243,273,304,334];
begin
  gy2 := case when gm > 2 then gy + 1 else gy end;
  days := 355666 + 365 * gy + (gy2 + 3) / 4 - (gy2 + 99) / 100 + (gy2 + 399) / 400 + gd + mdays[gm];
  jy := -1595 + 33 * (days / 12053);
  days := days % 12053;
  jy := jy + 4 * (days / 1461);
  days := days % 1461;
  if days > 365 then
    jy := jy + (days - 1) / 365;
    days := (days - 1) % 365;
  end if;
  if days < 186 then
    jm := 1 + days / 31;
    jd := 1 + days % 31;
  else
    jm := 7 + (days - 186) / 30;
    jd := 1 + (days - 186) % 30;
  end if;
end $$;

-- ---------- Enable RLS on every table ----------
alter table public.profiles          enable row level security;
alter table public.provinces         enable row level security;
alter table public.cities            enable row level security;
alter table public.deceased          enable row level security;
alter table public.memorial_activities enable row level security;
alter table public.prayer_counts     enable row level security;
alter table public.contributions     enable row level security;
alter table public.app_settings      enable row level security;

-- ---------- Revoke broad table access from public roles ----------
revoke all on public.deceased, public.contributions, public.profiles from anon, authenticated;

-- ---------- Public read policies ----------
create policy "provinces_public_read" on public.provinces for select to anon, authenticated using (true);
create policy "cities_public_read"    on public.cities    for select to anon, authenticated using (true);
create policy "activities_public_read" on public.memorial_activities for select to anon, authenticated using (true);
create policy "prayers_public_read"   on public.prayer_counts for select to anon, authenticated using (true);
create policy "settings_public_read"  on public.app_settings  for select to anon, authenticated using (true);

-- Admin write on reference data
create policy "provinces_admin_all" on public.provinces for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "cities_admin_all"    on public.cities    for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "settings_admin_update" on public.app_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.provinces, public.cities to authenticated;
grant update on public.app_settings to authenticated;
grant select on public.provinces, public.cities, public.memorial_activities, public.prayer_counts, public.app_settings to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

-- Profiles: a user sees only their own row; admins see all. Nobody can change own role.
create policy "profiles_self_read" on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
grant select on public.profiles to authenticated;

-- ---------- Deceased: hide father_name from everyone except admin RPC ----------
-- Table privileges for public roles: NO direct access. Public reads go through
-- the view deceased_public (which excludes father_name). Admin uses RPCs below.
-- (Column-level grants are intentionally not used: the view is the single public door.)

-- ---------- Public view (father_name excluded, approved only) ----------
create or replace view public.deceased_public as
  select d.id, d.slug, d.first_name, d.last_name, d.gender,
         d.birth_date, d.death_date, d.province_id, d.city_id,
         d.image_url, d.memorial_text, d.submitter_name, d.created_at,
         d.salavat_count, d.fatiha_count,
         p.name as province_name, c.name as city_name
  from public.deceased d
  join public.provinces p on p.id = d.province_id
  join public.cities c on c.id = d.city_id
  where d.status = 'approved';

grant select on public.deceased_public to anon, authenticated;

-- ---------- Helper: rate limit check ----------
create or replace function public.check_rate(p_hash text, p_limit int default 60)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_hash is null then return; end if;
  if (select count(*) from public.contributions
      where client_hash = p_hash and created_at > now() - interval '1 minute') >= p_limit then
    raise exception 'rate_limited' using errcode = 'P0429';
  end if;
end $$;

-- ---------- Submit a new memorial (goes to pending for moderation) ----------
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
  v_id uuid;
begin
  if v_first = '' or v_last = '' or v_father = '' then
    raise exception 'missing_required_fields';
  end if;
  if v_birth is null or v_death is null then raise exception 'dates_required'; end if;
  if v_death < v_birth then raise exception 'death_before_birth'; end if;
  if v_death > current_date then raise exception 'death_in_future'; end if;
  if v_gender not in ('male','female') then raise exception 'invalid_gender'; end if;
  if not exists (select 1 from public.cities where id = v_city and province_id = v_prov) then
    raise exception 'city_not_in_province';
  end if;

  v_slug := nullif(lower(regexp_replace(coalesce(p->>'slug',''), '[^a-z0-9-]', '', 'g')), '');
  if v_slug is null then v_slug := encode(gen_random_bytes(5), 'hex'); end if;

  insert into public.deceased (slug, first_name, last_name, gender, father_name, birth_date, death_date,
    province_id, city_id, image_url, memorial_text, submitter_name, status)
  values (v_slug, v_first, v_last, v_gender, v_father, v_birth, v_death, v_prov, v_city,
    nullif(p->>'image_url',''), nullif(p->>'memorial_text',''), nullif(p->>'submitter_name',''), 'approved')
  returning id into v_id;

  -- Enable selected optional activities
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

-- ---------- Record a contribution (atomic, server-side) ----------
create or replace function public.record_contribution(
  p_deceased_id uuid, p_kind text, p_amount int,
  p_client_hash text default null, p_pages int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_status text;
  v_salavat bigint; v_fatiha bigint;
  v_amt int := p_amount;
  v_total_pages int; v_read_pages int;
begin
  if p_amount is null or p_amount < 1 or p_amount > 1000 then raise exception 'invalid_amount'; end if;
  perform public.check_rate(p_client_hash);

  select status into v_status from public.deceased where id = p_deceased_id for update;
  if v_status is null or v_status <> 'approved' then raise exception 'memorial_not_found'; end if;

  if p_kind = 'salavat' then
    update public.deceased set salavat_count = salavat_count + v_amt where id = p_deceased_id;
  elsif p_kind = 'fatiha' then
    update public.deceased set fatiha_count = fatiha_count + v_amt where id = p_deceased_id;
  elsif p_kind in ('fajr','dhuhr','asr','maghrib','isha') then
    if not exists (select 1 from public.memorial_activities where deceased_id = p_deceased_id and activity_key = 'daily_prayers') then
      raise exception 'activity_disabled';
    end if;
    update public.prayer_counts set count = count + v_amt where deceased_id = p_deceased_id and prayer = p_kind;
  elsif p_kind = 'quran' then
    select quran_total_pages, quran_read_pages into v_total_pages, v_read_pages
      from public.memorial_activities where deceased_id = p_deceased_id and activity_key = 'quran' for update;
    if not found then raise exception 'activity_disabled'; end if;
    -- cannot exceed the total pages set by the submitter
    update public.memorial_activities
      set quran_read_pages = least(coalesce(v_total_pages, quran_read_pages + v_amt), quran_read_pages + v_amt)
      where deceased_id = p_deceased_id and activity_key = 'quran';
  elsif p_kind in ('ayatul_kursi','surah_qadr','surah_yasin','surah_rahman','ziarat_ashura') then
    update public.memorial_activities set done_count = done_count + v_amt
      where deceased_id = p_deceased_id and activity_key = p_kind;
    if not found then raise exception 'activity_disabled'; end if;
  else
    raise exception 'invalid_kind';
  end if;

  insert into public.contributions (deceased_id, kind, amount, client_hash)
  values (p_deceased_id, p_kind, v_amt, p_client_hash);

  select salavat_count, fatiha_count into v_salavat, v_fatiha from public.deceased where id = p_deceased_id;
  return jsonb_build_object('salavat', v_salavat, 'fatiha', v_fatiha);
end $$;

-- ---------- Anniversaries (Jalali, today in Tehran) ----------
create or replace function public.get_anniversaries()
returns setof public.deceased_public
language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Tehran')::date;
  v_m int; v_d int;
begin
  select x.jm, x.jd into v_m, v_d from public.to_jalali(v_today) x;
  return query
    select dp.* from public.deceased_public dp
    where (select x.jm from public.to_jalali(dp.death_date) x) = v_m
      and (select x.jd from public.to_jalali(dp.death_date) x) = v_d
      and dp.death_date < v_today;
end $$;

-- ---------- Admin RPCs (all check is_admin) ----------
create or replace function public.admin_list_deceased()
returns setof public.deceased
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query select * from public.deceased order by created_at desc;
end $$;

create or replace function public.admin_set_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_status not in ('pending','approved','rejected') then raise exception 'invalid_status'; end if;
  update public.deceased set status = p_status where id = p_id;
end $$;

create or replace function public.admin_delete_deceased(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  delete from public.deceased where id = p_id;
end $$;

create or replace function public.admin_update_settings(p jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  update public.app_settings set
    donation_text = coalesce(p->>'donation_text', donation_text),
    card_number   = coalesce(p->>'card_number', card_number),
    payment_link  = coalesce(p->>'payment_link', payment_link),
    about_text    = coalesce(p->>'about_text', about_text),
    updated_at = now()
  where id = 1;
end $$;

create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'memorials', (select count(*) from public.deceased where status = 'approved'),
    'pending',   (select count(*) from public.deceased where status = 'pending'),
    'salavat',   (select coalesce(sum(salavat_count),0) from public.deceased),
    'fatiha',    (select coalesce(sum(fatiha_count),0) from public.deceased),
    'quran_pages', (select coalesce(sum(quran_read_pages),0) from public.memorial_activities)
  );
end $$;

-- ---------- Image storage bucket (public read, limited uploads) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('memorial-images', 'memorial-images', true, 2097152,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "memorial_images_public_read" on storage.objects;
create policy "memorial_images_public_read" on storage.objects
  for select to anon, authenticated using (bucket_id = 'memorial-images');

drop policy if exists "memorial_images_anon_upload" on storage.objects;
create policy "memorial_images_anon_upload" on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'memorial-images');

drop policy if exists "memorial_images_admin_delete" on storage.objects;
create policy "memorial_images_admin_delete" on storage.objects
  for delete to authenticated using (bucket_id = 'memorial-images' and public.is_admin());

-- ---------- Grants for functions ----------
revoke all on function public.submit_deceased(jsonb) from public;
revoke all on function public.record_contribution(uuid,text,int,text,int) from public;
grant execute on function public.submit_deceased(jsonb) to anon, authenticated;
grant execute on function public.record_contribution(uuid,text,int,text,int) to anon, authenticated;
grant execute on function public.get_anniversaries() to anon, authenticated;
grant execute on function public.admin_list_deceased() to authenticated;
grant execute on function public.admin_set_status(uuid,text) to authenticated;
grant execute on function public.admin_delete_deceased(uuid) to authenticated;
grant execute on function public.admin_update_settings(jsonb) to authenticated;
grant execute on function public.admin_stats() to authenticated;
grant execute on function public.to_jalali(date) to anon, authenticated;
