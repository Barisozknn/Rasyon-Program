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
--   • Uygulama tamamen ücretsizdir; yalnızca AI Asistan için kullanıcı başına
--     günlük 10 soru limiti uygulanır.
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
set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    raise exception 'Hesap silmek için oturum açmanız gerekir.';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_user() from public, anon;
grant execute on function public.delete_user() to authenticated;

-- ── 5. AI Asistan Günlük Soru Kotası (Kullanıcı Başına 10 Soru / Gün) ────────

create table if not exists public.daily_usage_counters (
  id              uuid default gen_random_uuid() primary key,
  user_id         uuid not null references auth.users(id) on delete cascade,
  usage_date      date not null default current_date,
  daily_ai_count  int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint unique_user_daily_usage unique (user_id, usage_date)
);

create index if not exists idx_daily_usage_user_date on public.daily_usage_counters (user_id, usage_date);

alter table public.daily_usage_counters enable row level security;
drop policy if exists own_daily_usage_select on public.daily_usage_counters;
create policy own_daily_usage_select on public.daily_usage_counters
  for select using (user_id = auth.uid());

-- Günlük AI Kullanım ve Kalan Hak Sorgulama RPC Fonksiyonu (Limit: 10 soru/gün)
create or replace function public.get_daily_usage(p_user_id uuid default auth.uid())
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_ai_count int := 0;
  v_ai_limit constant int := 10;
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

-- Atomik Günlük AI Kota Tüketimi (Yarış Koşulunu / Race Condition Engeller)
-- Yalnızca Edge Function (service_role) erişebilir; tek SQL ifadesinde kontrol + artış yapar.
create or replace function public.consume_daily_ai_quota(
  p_user_id uuid,
  p_limit int default 10
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_count int;
  v_current int := 0;
begin
  if p_user_id is null then
    return json_build_object(
      'allowed', false,
      'daily_ai_count', 0,
      'ai_limit', p_limit,
      'remaining', 0
    );
  end if;

  insert into public.daily_usage_counters (user_id, usage_date, daily_ai_count, updated_at)
  values (p_user_id, current_date, 1, now())
  on conflict (user_id, usage_date) do update set
    daily_ai_count = public.daily_usage_counters.daily_ai_count + 1,
    updated_at = now()
  where public.daily_usage_counters.daily_ai_count < p_limit
  returning daily_ai_count into v_new_count;

  if v_new_count is not null then
    return json_build_object(
      'allowed', true,
      'daily_ai_count', v_new_count,
      'ai_limit', p_limit,
      'remaining', greatest(0, p_limit - v_new_count)
    );
  end if;

  select coalesce(daily_ai_count, p_limit) into v_current
  from public.daily_usage_counters
  where user_id = p_user_id and usage_date = current_date;

  return json_build_object(
    'allowed', false,
    'daily_ai_count', coalesce(v_current, p_limit),
    'ai_limit', p_limit,
    'remaining', 0
  );
end;
$$;

revoke all on function public.consume_daily_ai_quota(uuid, int) from public, anon, authenticated;
grant execute on function public.consume_daily_ai_quota(uuid, int) to service_role;

-- Hatalı AI isteğinde (upstream 5xx/timeout) düşülen 1 günlük AI kotasını güvenli geri alım (Yalnızca service_role)
create or replace function public.refund_daily_ai_quota(p_user_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_count int := 0;
  v_limit constant int := 10;
begin
  if p_user_id is null then
    return json_build_object('success', false, 'daily_ai_count', 0, 'remaining', v_limit);
  end if;

  update public.daily_usage_counters
  set
    daily_ai_count = greatest(0, daily_ai_count - 1),
    updated_at = now()
  where user_id = p_user_id and usage_date = current_date
  returning daily_ai_count into v_new_count;

  v_new_count := coalesce(v_new_count, 0);

  return json_build_object(
    'success', true,
    'daily_ai_count', v_new_count,
    'ai_limit', v_limit,
    'remaining', greatest(0, v_limit - v_new_count)
  );
end;
$$;

revoke all on function public.refund_daily_ai_quota(uuid) from public, anon, authenticated;
grant execute on function public.refund_daily_ai_quota(uuid) to service_role;

-- ── 6. Eski Tombstone (Soft-Delete) & Sayaç Bakım Fonksiyonu ─────────────────
-- 90 günden eski silinmiş (deleted_at) kayıtları ve eski günlük AI sayaçlarını temizler.
create or replace function public.prune_old_tombstones(p_days int default 90)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cutoff timestamptz := now() - make_interval(days => greatest(7, p_days));
  v_deleted int := 0;
  v_rows int := 0;
  t text;
begin
  foreach t in array array[
    'farms','animal_profiles','rations','herd_groups',
    'feed_price_history','field_observations','user_feeds','ai_chats','user_settings'
  ]
  loop
    execute format('delete from public.%I where deleted_at is not null and deleted_at < $1;', t)
      using v_cutoff;
    get diagnostics v_rows = row_count;
    v_deleted := v_deleted + v_rows;
  end loop;

  delete from public.daily_usage_counters
  where usage_date < (current_date - greatest(7, p_days));
  get diagnostics v_rows = row_count;

  return json_build_object(
    'pruned_tombstones', v_deleted,
    'pruned_usage_rows', v_rows,
    'cutoff', v_cutoff
  );
end;
$$;

revoke all on function public.prune_old_tombstones(int) from public, anon, authenticated;
grant execute on function public.prune_old_tombstones(int) to service_role;
