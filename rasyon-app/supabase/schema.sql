-- ════════════════════════════════════════════════════════════════════════════
-- Süt Sığırı Rasyon Programı (RasyoMetri) — Supabase Şeması (Tamamen Ücretsiz Sürüm)
-- ════════════════════════════════════════════════════════════════════════════
-- Bu dosyanın TAMAMINI Supabase Dashboard → SQL Editor → "New query" alanına
-- yapıştırıp "Run" deyin. Tekrar çalıştırmak tamamen güvenlidir (idempotent).
--
-- Tasarım İlkeleri:
--   • Her ana tablo IndexedDB store'una karşılık gelir (Offline-First / Local-First).
--   • Ortak sütunlar: id (UUID / text), owner_id (auth.uid()), farm_id (çiftlik),
--     updated_at (LWW timestamp), deleted_at (tombstone), data (jsonb).
--   • Row-Level Security (RLS): Her kullanıcı yalnızca kendi satırlarını görür/yazar.
--   • Uygulama tamamen ücretsiz ve sınırsızdır; yalnızca AI Asistan için
--     kullanıcı başına günlük 20 soru limiti uygulanır.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 0. Gerekli Uzantılar ─────────────────────────────────────────────────────
create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";

-- ── 1. Veri Tabloları (Offline Senkron Store'ları) ───────────────────────────

create table if not exists public.farms (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  data        jsonb not null default '{}'::jsonb
);

create table if not exists public.animal_profiles (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  farm_id     uuid,
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  data        jsonb not null default '{}'::jsonb
);

create table if not exists public.rations (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  farm_id     uuid,
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  data        jsonb not null default '{}'::jsonb
);

create table if not exists public.herd_groups (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  farm_id     uuid,
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  data        jsonb not null default '{}'::jsonb
);

create table if not exists public.feed_price_history (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  farm_id     uuid,
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  data        jsonb not null default '{}'::jsonb
);

create table if not exists public.field_observations (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  farm_id     uuid,
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  data        jsonb not null default '{}'::jsonb
);

create table if not exists public.ai_chats (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  farm_id     uuid,
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  data        jsonb not null default '{}'::jsonb
);

-- Kullanıcı yemleri (danışman-global; farm_id NULL = tüm çiftlikler)
create table if not exists public.user_feeds (
  id          text primary key,
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  farm_id     uuid,
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  data        jsonb not null default '{}'::jsonb
);

-- Kullanıcı ayarları (her kullanıcının tam olarak 1 ayar satırı olur)
create table if not exists public.user_settings (
  id          uuid primary key default auth.uid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  data        jsonb not null default '{}'::jsonb
);

-- ── 2. Senkronizasyon Sorguları İçin İndeksler ──────────────────────────────

create index if not exists idx_farms_owner_upd              on public.farms (owner_id, updated_at);
create index if not exists idx_animal_profiles_owner_upd    on public.animal_profiles (owner_id, updated_at);
create index if not exists idx_rations_owner_upd            on public.rations (owner_id, updated_at);
create index if not exists idx_herd_groups_owner_upd        on public.herd_groups (owner_id, updated_at);
create index if not exists idx_feed_price_history_owner_upd on public.feed_price_history (owner_id, updated_at);
create index if not exists idx_field_observations_owner_upd on public.field_observations (owner_id, updated_at);
create index if not exists idx_user_feeds_owner_upd         on public.user_feeds (owner_id, updated_at);
create index if not exists idx_ai_chats_owner_upd           on public.ai_chats (owner_id, updated_at);
create index if not exists idx_user_settings_owner_upd      on public.user_settings (owner_id, updated_at);

-- ── 3. Row-Level Security (RLS): Kullanıcı Veri İzolasyonu ──────────────────

do $$
declare t text;
begin
  foreach t in array array[
    'farms','animal_profiles','rations','herd_groups',
    'feed_price_history','field_observations','user_feeds','ai_chats','user_settings'
  ]
  loop
    execute format('alter table public.%I enable row level security;', t);
    execute format('drop policy if exists own_rows_select on public.%I;', t);
    execute format('drop policy if exists own_rows_insert on public.%I;', t);
    execute format('drop policy if exists own_rows_update on public.%I;', t);
    execute format('drop policy if exists own_rows_delete on public.%I;', t);
    execute format('create policy own_rows_select on public.%I for select using (owner_id = auth.uid());', t);
    execute format('create policy own_rows_insert on public.%I for insert with check (owner_id = auth.uid());', t);
    execute format('create policy own_rows_update on public.%I for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());', t);
    execute format('create policy own_rows_delete on public.%I for delete using (owner_id = auth.uid());', t);
  end loop;
end $$;

-- ── 4. Kullanıcı Kendi Hesabını Silme Fonksiyonu (RPC) ───────────────────────

create or replace function public.delete_user()
returns void
language plpgsql
security definer
as $$
begin
  delete from auth.users where id = auth.uid();
end;
$$;

-- ── 5. Eski Lisans / Aktivasyon / Kota Yapılarının Temizliği ─────────────────

drop trigger if exists trg_check_ration_quota on public.rations;
drop trigger if exists trg_check_farm_quota on public.farms;
drop trigger if exists trg_check_feed_quota on public.user_feeds;
drop trigger if exists trg_check_observation_quota on public.field_observations;
drop trigger if exists trg_check_animal_profile_quota on public.animal_profiles;
drop trigger if exists trg_check_herd_group_quota on public.herd_groups;

drop function if exists public.check_ration_quota();
drop function if exists public.check_farm_quota();
drop function if exists public.check_feed_quota();
drop function if exists public.check_observation_quota();
drop function if exists public.check_animal_profile_quota();
drop function if exists public.check_herd_group_quota();
drop function if exists public.activate_ai_code(text, text);
drop function if exists public.activate_ai_code(text);
drop function if exists public.check_ai_activation();
drop function if exists public.activate_license_code(text);
drop function if exists public.generate_license_code(int, text, text);
drop function if exists public.is_user_pro(uuid);
drop function if exists public.is_user_pro();

drop table if exists public.license_code_activations cascade;
drop table if exists public.trial_used_emails cascade;
drop table if exists public.license_codes cascade;
drop table if exists public.user_subscriptions cascade;
drop table if exists public.ai_activation_codes cascade;

-- ── 6. AI Asistan Günlük Soru Kotası (Kullanıcı Başına 20 Soru / Gün) ────────

create table if not exists public.daily_usage_counters (
  id              uuid default gen_random_uuid() primary key,
  user_id         uuid not null references auth.users(id) on delete cascade,
  usage_date      date not null default current_date,
  daily_ai_count  int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint unique_user_daily_usage unique (user_id, usage_date)
);

-- Eski solver sayacı sütunu varsa kaldır
alter table public.daily_usage_counters drop column if exists daily_solver_count;

create index if not exists idx_daily_usage_user_date on public.daily_usage_counters (user_id, usage_date);

alter table public.daily_usage_counters enable row level security;
drop policy if exists own_daily_usage_select on public.daily_usage_counters;
create policy own_daily_usage_select on public.daily_usage_counters
  for select using (user_id = auth.uid());

-- Günlük AI Kullanım ve Kalan Hak Sorgulama RPC Fonksiyonu (Limit: 20 soru/gün)
create or replace function public.get_daily_usage(p_user_id uuid default auth.uid())
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_ai_count int := 0;
  v_ai_limit constant int := 20;
begin
  -- İstemci çağrılarında daima oturum sahibi auth.uid() kullanılır;
  -- Edge Function (service_role) çağrılarında p_user_id kullanılır.
  v_uid := coalesce(auth.uid(), p_user_id);
  if v_uid is null then
    return json_build_object('success', false, 'message', 'Kullanıcı bulunamadı.');
  end if;

  select coalesce(daily_ai_count, 0) into v_ai_count
  from public.daily_usage_counters
  where user_id = v_uid and usage_date = current_date;

  v_ai_count := coalesce(v_ai_count, 0);

  return json_build_object(
    'success', true,
    'usage_date', current_date,
    'daily_ai_count', v_ai_count,
    'ai_limit', v_ai_limit,
    'remaining', greatest(0, v_ai_limit - v_ai_count),
    'can_ask_ai', v_ai_count < v_ai_limit
  );
end;
$$;

revoke all on function public.get_daily_usage(uuid) from public, anon;
grant execute on function public.get_daily_usage(uuid) to authenticated, service_role;

-- Günlük AI Sayacı Artırma RPC Fonksiyonu (Yalnızca Edge Function / service_role erişebilir)
create or replace function public.increment_daily_usage(p_user_id uuid default null, p_type text default 'ai')
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_new_count int := 0;
begin
  v_uid := coalesce(p_user_id, auth.uid());
  if v_uid is null then
    return 0;
  end if;

  if p_type <> 'ai' then
    raise exception 'Desteklenmeyen sayaç tipi: %', p_type;
  end if;

  insert into public.daily_usage_counters (user_id, usage_date, daily_ai_count, updated_at)
  values (v_uid, current_date, 1, now())
  on conflict (user_id, usage_date) do update set
    daily_ai_count = public.daily_usage_counters.daily_ai_count + 1,
    updated_at = now()
  returning daily_ai_count into v_new_count;

  return v_new_count;
end;
$$;

revoke all on function public.increment_daily_usage(uuid, text) from public, anon, authenticated;
grant execute on function public.increment_daily_usage(uuid, text) to service_role;
