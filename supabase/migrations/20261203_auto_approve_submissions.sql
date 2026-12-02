-- ============================================================
-- شادروان - migration: ثبت خودکار یادبود (بدون تأیید مدیر)
-- تغییر: تابع submit_deceased رکورد را مستقیماً با وضعیت approved ذخیره می‌کند
--        و search_path را به public, extensions تنظیم می‌کند تا pgcrypto
--        (gen_random_bytes) در محل نصب خودش در Supabase پیدا شود.
-- اطلاعات و جدول‌های موجود تغییر نمی‌کنند. اجرای مجدد این فایل بی‌خطر است
-- (CREATE OR REPLACE + GRANT تکراری).
-- ترتیب اجرا: پس از schema.sql و policies.sql (نسخه قبلی)
-- ============================================================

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

revoke all on function public.submit_deceased(jsonb) from public;
grant execute on function public.submit_deceased(jsonb) to anon, authenticated;
