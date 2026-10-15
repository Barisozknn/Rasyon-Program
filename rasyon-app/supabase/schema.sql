-- ════════════════════════════════════════════════════════════════════════════
-- Süt Sığırı Rasyon Programı (RasyoMetri) — Supabase Şeması
-- ════════════════════════════════════════════════════════════════════════════
-- Bu dosyanın TAMAMINI Supabase Dashboard → SQL Editor → "New query" alanına
-- yapıştırıp "Run" deyin. Tekrar çalıştırmak tamamen güvenlidir (idempotent).
--
-- Tasarım İlkeleri:
--   • Her ana tablo IndexedDB store'una karşılık gelir (Offline-First / Local-First).
--   • Ortak sütunlar: id (UUID / text), owner_id (auth.uid()), farm_id (çiftlik),
--     updated_at (LWW timestamp), deleted_at (tombstone), data (jsonb).
--   • Row-Level Security (RLS): Her kullanıcı yalnızca kendi satırlarını görür/yazar.
--   • AI Aktivasyonu: Doğrudan auth.uid() kullanıcı kimliği ile doğrulanır.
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

-- ── 5. Yapay Zeka Aktivasyon Kodları & Güvenli Doğrulama (RPC) ───────────────

create table if not exists public.ai_activation_codes (
  id            uuid default gen_random_uuid() primary key,
  code          varchar(50) unique not null,
  is_used       boolean default false not null,
  user_id       uuid references auth.users(id) on delete set null,
  device_id     text,
  activated_at  timestamptz
);

alter table public.ai_activation_codes add column if not exists device_id text;
update public.ai_activation_codes set device_id = user_id::text where device_id is null and user_id is not null;

create index if not exists idx_ai_activation_codes_user_id on public.ai_activation_codes (user_id);
create index if not exists idx_ai_activation_codes_device_id on public.ai_activation_codes (device_id);
create index if not exists idx_ai_activation_codes_code on public.ai_activation_codes (code);

alter table public.ai_activation_codes enable row level security;

-- Güvenlik: Kod tablosu istemciden (anon veya normal auth) doğrudan sorgulanamaz/okunamaz.
-- Yalnızca SECURITY DEFINER olan activate_ai_code() veya Edge Function (service_role) erişir.
drop policy if exists no_direct_access on public.ai_activation_codes;
create policy no_direct_access on public.ai_activation_codes for all using (false);

-- Aktivasyon RPC Fonksiyonu
drop function if exists public.activate_ai_code(text, text);
drop function if exists public.activate_ai_code(text);
create or replace function public.activate_ai_code(p_code text, p_device_id text default null)
returns json
language plpgsql
security definer
as $$
declare
  v_code_record record;
  v_user_id uuid;
  v_clean_code text;
begin
  -- GÜVENLİK: İstemcinin gönderdiği parametre yerine Supabase oturumundaki auth.uid() alınır
  v_user_id := auth.uid();
  
  if v_user_id is null then
    return json_build_object('success', false, 'message', 'Hata: Sadece giriş yapmış kullanıcılar aktivasyon yapabilir.');
  end if;

  v_clean_code := trim(p_code);

  -- Kodun veritabanında olup olmadığını kontrol et
  select * into v_code_record from public.ai_activation_codes where code = v_clean_code limit 1;

  if v_code_record is null then
    return json_build_object('success', false, 'message', 'Geçersiz aktivasyon kodu. Lütfen kontrol edin.');
  end if;

  -- Kod daha önce kullanılmış mı kontrol et (Daha önce kullanılmış hiçbir kod tekrar kullanılamaz)
  if v_code_record.is_used = true then
    return json_build_object('success', false, 'message', 'Bu aktivasyon kodu daha önce kullanılmış.');
  end if;

  -- Kodu kullanan kullanıcının UUID'sini ve cihaz/hesap kimliğini kaydet
  update public.ai_activation_codes
  set is_used = true,
      user_id = v_user_id,
      device_id = coalesce(p_device_id, v_user_id::text),
      activated_at = now()
  where id = v_code_record.id;

  return json_build_object('success', true, 'message', 'Yapay zeka asistanı başarıyla aktif edildi!');
end;
$$;

-- Aktivasyon Durumu Kontrol RPC Fonksiyonu (Giriş yapan kullanıcının veritabanında aktif kodu var mı?)
create or replace function public.check_ai_activation()
returns boolean
language plpgsql
security definer
as $$
begin
  if auth.uid() is null then
    return false;
  end if;

  return exists (
    select 1 from public.ai_activation_codes
    where user_id = auth.uid()
      and is_used = true
  );
end;
$$;

-- ── 6. Başlangıç / Test Aktivasyon Kodları (İsteğe bağlı) ────────────────────
******


