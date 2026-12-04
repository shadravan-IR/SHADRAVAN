-- ============================================================
-- آخرت - migration نسخه ۴ (افزودنی؛ هیچ داده‌ای حذف نمی‌شود)
-- آمار عمومی، ویرایش و پنهان‌سازی یادبود توسط مدیر، شمارش موارد جدید پنل،
-- اعتبارسنجی شماره موبایل (با ارقام فارسی) در سرور، و محدودیت دسترسی.
-- اجرای مجدد بی‌خطر است. ⚠ فقط پس از تأیید مالک روی دیتابیس اجرا شود.
-- ترتیب: پس از migration نسخه ۳ (20261204_akhrat_v3.sql).
-- ============================================================

-- 1) برچسب دسته‌ها: چهار دسته‌ی فرم؛ «سایر» غیرفعال می‌شود (داده‌ها دست نمی‌خورند)
update public.app_categories set label = 'عمومی'   where key = 'general';
update public.app_categories set label = 'هنرمندان' where key = 'artists';
update public.app_categories set label = 'ورزشکاران' where key = 'athletes';
update public.app_categories set label = 'شهدا'     where key = 'martyrs';
update public.app_categories set active = false     where key = 'other';

-- 2) آمار عمومی: فقط یادبودهای تأییدشده، و شمارش بر اساس فیلد جنسیت
create or replace function public.public_stats()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'total',  count(*),
    'female', count(*) filter (where gender = 'female'),
    'male',   count(*) filter (where gender = 'male'))
  from public.deceased where status = 'approved';
$$;

-- 3) شمارنده‌های پنل مدیریت (برای نشان‌دادن موارد جدید)
create or replace function public.admin_counts()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'pending',   (select count(*) from public.deceased where status = 'pending'),
    'reports',   (select count(*) from public.reports where status = 'pending'),
    'deletions', (select count(*) from public.deletion_requests where status = 'pending'));
end $$;

-- 4) ویرایش یادبود توسط مدیر (فقط فیلدهای مجاز؛ نقش کاربر و نام پدر از این مسیر تغییر نمی‌کند)
create or replace function public.admin_update_deceased(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_slug text;
  v_first text := btrim(coalesce(p->>'first_name',''));
  v_last  text := btrim(coalesce(p->>'last_name',''));
  v_gender text := nullif(p->>'gender','');
  v_status text := nullif(p->>'status','');
  v_cat text := nullif(p->>'category','');
  v_text text := nullif(btrim(coalesce(p->>'memorial_text','')),'');
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if v_first = '' or v_last = '' or char_length(v_first) > 100 or char_length(v_last) > 100 then raise exception 'invalid_name'; end if;
  if v_gender is not null and v_gender not in ('male','female') then raise exception 'invalid_gender'; end if;
  if v_status is not null and v_status not in ('pending','approved','rejected') then raise exception 'invalid_status'; end if;
  if v_cat is not null and not exists (select 1 from public.app_categories where key = v_cat) then raise exception 'invalid_category'; end if;
  if char_length(coalesce(v_text,'')) > 2000 then raise exception 'text_too_long'; end if;
  update public.deceased set
    first_name = v_first, last_name = v_last,
    gender = coalesce(v_gender, gender),
    status = coalesce(v_status, status),
    category = coalesce(v_cat, category),
    memorial_text = case when p ? 'memorial_text' then v_text else memorial_text end
  where id = p_id returning slug into v_slug;
  if v_slug is null then raise exception 'not_found'; end if;
  perform public.log_admin('memorial_edited', v_slug, jsonb_build_object('status', v_status, 'category', v_cat));
end $$;

-- 5) پنهان‌سازی یادبود گزارش‌شده: وضعیت یادبود «رد» (غیرفعال) و گزارش «بررسی شد» می‌شود؛ قابل بازگردانی از تب یادبودها
create or replace function public.admin_hide_reported(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
declare v_dec uuid; v_slug text;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select r.deceased_id, d.slug into v_dec, v_slug
    from public.reports r join public.deceased d on d.id = r.deceased_id where r.id = p_id;
  if v_dec is null then raise exception 'not_found'; end if;
  update public.deceased set status = 'rejected' where id = v_dec;
  update public.reports set status = 'resolved', resolved_at = now() where id = p_id;
  perform public.log_admin('memorial_hidden', v_slug, jsonb_build_object('report', p_id));
end $$;

-- 6) درخواست حذف: شماره باید معتبر باشد (ارقام فارسی هم پذیرفته می‌شود)
create or replace function public.request_deletion(p_slug text, p_phone text, p_reason text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_id uuid;
  v_phone text := regexp_replace(translate(coalesce(p_phone,''),'۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩','01234567890123456789'), '[\s\-]', '', 'g');
begin
  if v_phone !~ '^09[0-9]{9}$' then raise exception 'invalid_phone'; end if;
  select id into v_id from public.deceased
   where slug = p_slug and submitter_phone = v_phone and status = 'approved';
  if v_id is not null then
    insert into public.deletion_requests (deceased_id, requester_phone, reason)
    values (v_id, v_phone, nullif(btrim(coalesce(p_reason,'')), ''));
  end if;
  return 'received';
end $$;

-- 7) محدودیت دسترسی مستقیم: کاربران عادی هیچ‌گاه نقش یا وضعیت را مستقیم تغییر نمی‌دهند
revoke update, delete on public.deceased from anon, authenticated;
revoke update on public.profiles from anon, authenticated;

-- 8) مجوزها
grant execute on function public.public_stats() to anon, authenticated;
grant execute on function public.admin_counts() to authenticated;
grant execute on function public.admin_update_deceased(uuid, jsonb) to authenticated;
grant execute on function public.admin_hide_reported(bigint) to authenticated;
grant execute on function public.request_deletion(text,text,text) to anon, authenticated;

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
  v_phone text := regexp_replace(translate(coalesce(p->>'submitter_phone',''),'۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩','01234567890123456789'), '[\s\-]', '', 'g');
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

grant execute on function public.submit_deceased(jsonb) to anon, authenticated;
