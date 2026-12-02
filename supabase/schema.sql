-- ============================================================
-- شادروان - schema.sql
-- Run once in Supabase SQL Editor (fresh project).
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- Profiles (linked to Supabase Auth; role = admin) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'user' check (role in ('user','admin')),
  created_at timestamptz not null default now()
);

-- ---------- Provinces & cities ----------
create table if not exists public.provinces (
  id serial primary key,
  name text not null unique
);

create table if not exists public.cities (
  id serial primary key,
  province_id int not null references public.provinces(id) on delete cascade,
  name text not null,
  unique (province_id, name)
);

-- ---------- Deceased (memorials) ----------
create table if not exists public.deceased (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  first_name text not null check (char_length(first_name) between 1 and 100),
  last_name text not null check (char_length(last_name) between 1 and 100),
  gender text not null check (gender in ('male','female')),
  father_name text not null,              -- ADMIN ONLY (see policies.sql + views)
  birth_date date not null,               -- stored as Gregorian; shown as Jalali in UI
  death_date date not null,
  province_id int not null references public.provinces(id),
  city_id int not null references public.cities(id),
  image_url text,
  memorial_text text,
  submitter_name text,
  status text not null default 'approved' check (status in ('pending','approved','rejected')),
  salavat_count bigint not null default 0,
  fatiha_count bigint not null default 0,
  created_at timestamptz not null default now(),
  constraint death_after_birth check (death_date >= birth_date)
);

create index if not exists deceased_name_idx on public.deceased (first_name, last_name);
create index if not exists deceased_death_idx on public.deceased (extract(month from death_date), extract(day from death_date));
create index if not exists deceased_status_idx on public.deceased (status);

-- ---------- Optional worship activities enabled per memorial ----------
-- Salavat and Fatiha are always on and live in deceased counters.
create table if not exists public.memorial_activities (
  id uuid primary key default gen_random_uuid(),
  deceased_id uuid not null references public.deceased(id) on delete cascade,
  activity_key text not null check (activity_key in
    ('quran','ayatul_kursi','surah_qadr','surah_yasin','surah_rahman','ziarat_ashura','daily_prayers')),
  quran_total_pages int,                  -- only for 'quran'
  quran_read_pages int not null default 0,
  done_count bigint not null default 0,   -- how many times a non-quran activity was recorded
  unique (deceased_id, activity_key)
);

-- ---------- Daily prayers counters (per prayer) ----------
create table if not exists public.prayer_counts (
  deceased_id uuid not null references public.deceased(id) on delete cascade,
  prayer text not null check (prayer in ('fajr','dhuhr','asr','maghrib','isha')),
  count bigint not null default 0,
  primary key (deceased_id, prayer)
);

-- ---------- Contributions (log, rate-limit source) ----------
create table if not exists public.contributions (
  id bigint generated always as identity primary key,
  deceased_id uuid not null references public.deceased(id) on delete cascade,
  kind text not null check (kind in ('salavat','fatiha','quran','ayatul_kursi','surah_qadr','surah_yasin','surah_rahman','ziarat_ashura','fajr','dhuhr','asr','maghrib','isha')),
  amount int not null check (amount between 1 and 1000),
  client_hash text,                       -- hashed IP/fingerprint, never raw
  created_at timestamptz not null default now()
);

create index if not exists contributions_rate_idx on public.contributions (client_hash, created_at desc);

-- ---------- Donation settings (single row) ----------
create table if not exists public.app_settings (
  id int primary key default 1 check (id = 1),
  donation_text text,
  card_number text,
  payment_link text,
  about_text text,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (1) on conflict do nothing;

-- ---------- Helper: is current user admin? ----------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- ---------- Auto-create profile on signup ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name) values (new.id, new.raw_user_meta_data->>'name');
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
