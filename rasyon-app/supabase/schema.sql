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

-- Aktivasyon Durumu Kontrol RPC Fonksiyonu (PRO lisans veya eski aktivasyon kodu kontrolü)
create or replace function public.check_ai_activation()
returns boolean
language plpgsql
security definer
as $$
begin
  if auth.uid() is null then
    return false;
  end if;

  -- 1) Kullanıcı PRO lisansına sahipse yapay zeka her zaman aktiftir
  if public.is_user_pro(auth.uid()) then
    return true;
  end if;

  -- 2) Eski tekil aktivasyon kodu kullanmış olan kullanıcılar
  return exists (
    select 1 from public.ai_activation_codes
    where user_id = auth.uid()
      and is_used = true
  );
end;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- ── 7. Lisans ve Abonelik Sistemi (PRO / Free Mimarisi) ─────────────────────
-- ════════════════════════════════════════════════════════════════════════════

-- Kullanıcı aktif abonelik durumu (1 kullanıcı = 1 aktif abonelik kaydı)
create table if not exists public.user_subscriptions (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  plan        text not null default 'pro', -- 'free', 'pro'
  valid_until timestamptz not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists idx_user_subscriptions_valid on public.user_subscriptions (user_id, valid_until);

alter table public.user_subscriptions enable row level security;
drop policy if exists own_subscription_select on public.user_subscriptions;
create policy own_subscription_select on public.user_subscriptions
  for select using (user_id = auth.uid());

-- Süreli lisans kodları havuzu
create table if not exists public.license_codes (
  id              uuid default gen_random_uuid() primary key,
  code            varchar(100) unique not null,
  duration_days   int not null default 30,
  plan            text not null default 'pro',
  customer_email  text,
  is_used         boolean not null default false,
  is_multi_use    boolean not null default false, -- true ise birden fazla farklı hesap kullanabilir (deneme/promosyon kodu)
  used_by         uuid references auth.users(id) on delete set null,
  activated_at    timestamptz,
  note            text,
  created_at      timestamptz not null default now()
);

-- Var olan tablolarda eksik kalmaması için geriye dönük kolon kontrolü
alter table public.license_codes 
add column if not exists is_multi_use boolean not null default false;

-- Çoklu hesap kullanımına açık kodların kullanıcı bazında takibi (Örn: 14 günlük deneme kodları)
create table if not exists public.license_code_activations (
  id              uuid default gen_random_uuid() primary key,
  code_id         uuid not null references public.license_codes(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  activated_at    timestamptz not null default now(),
  unique (code_id, user_id)
);

-- Kalıcı Deneme Kodu E-posta Takibi (Hesap silinse bile e-posta kaydı kalır, suistimali önler)
create table if not exists public.trial_used_emails (
  id              uuid default gen_random_uuid() primary key,
  code_id         uuid not null references public.license_codes(id) on delete cascade,
  email           text not null,
  user_id         uuid, -- o anki kullanıcı id'si (referans yok, silinirse de kayıt kalır)
  used_at         timestamptz not null default now(),
  unique (code_id, email)
);

create index if not exists idx_license_codes_code on public.license_codes (code);
create index if not exists idx_license_codes_used_by on public.license_codes (used_by);
create index if not exists idx_license_activations_code_user on public.license_code_activations (code_id, user_id);
create index if not exists idx_trial_used_emails_code_email on public.trial_used_emails (code_id, email);

alter table public.license_codes enable row level security;
alter table public.license_code_activations enable row level security;
alter table public.trial_used_emails enable row level security;

-- Güvenlik: Kod tablosu ve aktivasyon takibi istemciden doğrudan okunamaz/yazılamaz. Sadece RPC ve service_role erişir.
drop policy if exists no_direct_license_access on public.license_codes;
create policy no_direct_license_access on public.license_codes for all using (false);

drop policy if exists no_direct_license_activation_access on public.license_code_activations;
create policy no_direct_license_activation_access on public.license_code_activations for all using (false);

drop policy if exists no_direct_trial_email_access on public.trial_used_emails;
create policy no_direct_trial_email_access on public.trial_used_emails for all using (false);

-- PRO Kullanıcı Doğrulama Fonksiyonu (Tüm Trigger ve RLS kuralları bunu kullanır)
create or replace function public.is_user_pro(p_uid uuid default auth.uid())
returns boolean
language plpgsql
security definer
stable
as $$
declare
  v_uid uuid;
begin
  v_uid := coalesce(p_uid, auth.uid());
  if v_uid is null then
    return false;
  end if;

  return exists (
    select 1 from public.user_subscriptions
    where user_id = v_uid
      and valid_until > now()
  );
end;
$$;

-- Lisans Kodu Aktivasyon RPC Fonksiyonu (Tekil ve Çoklu/Deneme kodlarını destekler, süreleri biriktirir)
create or replace function public.activate_license_code(p_code text)
returns json
language plpgsql
security definer
as $$
declare
  v_user_id uuid;
  v_user_email text;
  v_clean_code text;
  v_license record;
  v_current_expiry timestamptz;
  v_new_expiry timestamptz;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    return json_build_object('success', false, 'message', 'Hata: Lisans aktivasyonu için önce oturum açmalısınız.');
  end if;

  -- Kullanıcının güncel e-posta adresini güvenli şekilde al
  select lower(trim(email)) into v_user_email
  from auth.users
  where id = v_user_id;

  v_user_email := coalesce(v_user_email, '');

  v_clean_code := upper(trim(p_code));

  select * into v_license
  from public.license_codes
  where upper(code) = v_clean_code
     or replace(upper(code), 'İ', 'I') = replace(replace(v_clean_code, 'i', 'I'), 'İ', 'I')
  order by (upper(code) = v_clean_code) desc
  limit 1;

  if v_license is null then
    return json_build_object('success', false, 'message', 'Geçersiz lisans kodu. Lütfen kontrol ediniz.');
  end if;

  -- 1) Çoklu kullanım (Multi-use / Deneme kodu) kontrolü
  if coalesce(v_license.is_multi_use, false) then
    -- A) Aktif kullanıcı ID bazında kontrol
    if exists (
      select 1 from public.license_code_activations a
      join public.license_codes c on c.id = a.code_id
      where a.user_id = v_user_id
        and (
          a.code_id = v_license.id 
          or replace(upper(c.code), 'İ', 'I') = replace(upper(v_license.code), 'İ', 'I')
        )
    ) then
      return json_build_object('success', false, 'message', 'Bu deneme kodunu hesabınızda daha önce kullandınız. Her hesap yalnızca 1 kez faydalanabilir.');
    end if;

    -- B) Kalıcı e-posta bazında kontrol (Hesap silinip yeniden açılsa dahi engeller)
    if v_user_email <> '' and exists (
      select 1 from public.trial_used_emails t
      join public.license_codes c on c.id = t.code_id
      where lower(t.email) = v_user_email
        and (
          t.code_id = v_license.id 
          or replace(upper(c.code), 'İ', 'I') = replace(upper(v_license.code), 'İ', 'I')
        )
    ) then
      return json_build_object('success', false, 'message', 'Bu e-posta adresi ile deneme kodu daha önce kullanılmıştır. Her e-posta adresi yalnızca 1 kez deneme kodundan faydalanabilir.');
    end if;
  else
    -- 2) Tek seferlik standart lisans kodu kontrolü
    if v_license.is_used then
      return json_build_object('success', false, 'message', 'Bu lisans kodu daha önce kullanılmıştır.');
    end if;
  end if;

  -- Mevcut aktif aboneliği kontrol et (varsa bitiş tarihinin üstüne ekle - Stacking)
  select valid_until into v_current_expiry
  from public.user_subscriptions
  where user_id = v_user_id;

  if v_current_expiry is not null and v_current_expiry > now() then
    v_new_expiry := v_current_expiry + (v_license.duration_days || ' days')::interval;
  else
    v_new_expiry := now() + (v_license.duration_days || ' days')::interval;
  end if;

  insert into public.user_subscriptions (user_id, plan, valid_until, updated_at)
  values (v_user_id, v_license.plan, v_new_expiry, now())
  on conflict (user_id) do update set
    plan = excluded.plan,
    valid_until = excluded.valid_until,
    updated_at = now();

  -- Kod kullanım kaydı
  if coalesce(v_license.is_multi_use, false) then
    -- Çoklu deneme kodlarında kullanıcı kaydı düşüyoruz
    insert into public.license_code_activations (code_id, user_id, activated_at)
    values (v_license.id, v_user_id, now())
    on conflict (code_id, user_id) do nothing;

    -- Kalıcı e-posta kaydı düşüyoruz (Hesap silinse bile kalır, suistimali engeller)
    if v_user_email <> '' then
      insert into public.trial_used_emails (code_id, email, user_id, used_at)
      values (v_license.id, v_user_email, v_user_id, now())
      on conflict (code_id, email) do nothing;
    end if;
  else
    -- Tek kullanımlık kodlarda kodu kullanılan olarak işaretliyoruz
    update public.license_codes
    set is_used = true,
        used_by = v_user_id,
        activated_at = now()
    where id = v_license.id;
  end if;

  return json_build_object(
    'success', true,
    'message', 'Tebrikler! ' || v_license.duration_days || ' Günlük ' || upper(v_license.plan) || ' Lisansınız başarıyla tanımlandı.',
    'plan', v_license.plan,
    'valid_until', v_new_expiry,
    'duration_days', v_license.duration_days
  );
end;
$$;

-- Yönetici İçin Lisans Kodu Üretim Fonksiyonu (RPC)
create or replace function public.generate_license_code(
  p_days int default 30,
  p_plan text default 'pro',
  p_note text default null
)
returns text
language plpgsql
security definer
as $$
declare
  v_code text;
begin
  v_code := 'RSY-' || upper(p_plan) || '-' || p_days || '-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
  
  insert into public.license_codes (code, duration_days, plan, note)
  values (v_code, p_days, p_plan, p_note);
  
  return v_code;
end;
$$;


-- ════════════════════════════════════════════════════════════════════════════
-- ── 8. Günlük Kota Sayaçları (daily_usage_counters) ─────────────────────────
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.daily_usage_counters (
  id                  uuid default gen_random_uuid() primary key,
  user_id             uuid not null references auth.users(id) on delete cascade,
  usage_date          date not null default current_date,
  daily_solver_count  int not null default 0,
  daily_ai_count      int not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint unique_user_daily_usage unique (user_id, usage_date)
);

create index if not exists idx_daily_usage_user_date on public.daily_usage_counters (user_id, usage_date);

alter table public.daily_usage_counters enable row level security;
drop policy if exists own_daily_usage_select on public.daily_usage_counters;
create policy own_daily_usage_select on public.daily_usage_counters 
  for select using (user_id = auth.uid());

-- Günlük Kullanım ve Hak Sorgulama RPC Fonksiyonu
create or replace function public.get_daily_usage(p_user_id uuid default auth.uid())
returns json
language plpgsql
security definer
as $$
declare
  v_uid uuid;
  v_user_email text;
  v_row record;
  v_is_pro boolean;
  v_sub record;
  v_solver_count int := 0;
  v_ai_count int := 0;
  v_has_used_trial boolean := false;
begin
  v_uid := coalesce(p_user_id, auth.uid());
  if v_uid is null then
    return json_build_object('success', false, 'message', 'Kullanıcı bulunamadı.');
  end if;

  v_is_pro := public.is_user_pro(v_uid);
  
  select * into v_sub from public.user_subscriptions where user_id = v_uid;

  select * into v_row
  from public.daily_usage_counters
  where user_id = v_uid and usage_date = current_date;

  if v_row is not null then
    v_solver_count := coalesce(v_row.daily_solver_count, 0);
    v_ai_count := coalesce(v_row.daily_ai_count, 0);
  end if;

  -- Kullanıcının güncel e-posta adresini al
  select lower(trim(email)) into v_user_email
  from auth.users
  where id = v_uid;

  v_has_used_trial := exists (
    select 1 from public.license_code_activations a
    join public.license_codes c on c.id = a.code_id
    where a.user_id = v_uid
      and replace(upper(c.code), 'İ', 'I') = 'RASYOMETRI7'
  ) or (
    coalesce(v_user_email, '') <> '' and exists (
      select 1 from public.trial_used_emails t
      join public.license_codes c on c.id = t.code_id
      where lower(t.email) = v_user_email
        and replace(upper(c.code), 'İ', 'I') = 'RASYOMETRI7'
    )
  );

  return json_build_object(
    'success', true,
    'is_pro', v_is_pro,
    'plan', coalesce(v_sub.plan, 'free'),
    'valid_until', v_sub.valid_until,
    'usage_date', current_date,
    'daily_solver_count', v_solver_count,
    'daily_ai_count', v_ai_count,
    'has_used_trial', v_has_used_trial,
    'solver_limit', case when v_is_pro then -1 else 3 end,
    'ai_limit', case when v_is_pro then 30 else 2 end,
    'can_solve', case when v_is_pro or v_solver_count < 3 then true else false end,
    'can_ask_ai', case when (v_is_pro and v_ai_count < 30) or (not v_is_pro and v_ai_count < 2) then true else false end
  );
end;
$$;

-- Sayaç Artırma RPC Fonksiyonu (Edge Function ve Backend çağrıları için)
create or replace function public.increment_daily_usage(p_user_id uuid default null, p_type text default 'solver')
returns int
language plpgsql
security definer
as $$
declare
  v_uid uuid;
  v_new_count int := 0;
begin
  v_uid := coalesce(p_user_id, auth.uid());
  if v_uid is null then
    return 0;
  end if;

  if p_type = 'solver' then
    insert into public.daily_usage_counters (user_id, usage_date, daily_solver_count, updated_at)
    values (v_uid, current_date, 1, now())
    on conflict (user_id, usage_date) do update set
      daily_solver_count = public.daily_usage_counters.daily_solver_count + 1,
      updated_at = now()
    returning daily_solver_count into v_new_count;
  elsif p_type = 'ai' then
    insert into public.daily_usage_counters (user_id, usage_date, daily_ai_count, updated_at)
    values (v_uid, current_date, 1, now())
    on conflict (user_id, usage_date) do update set
      daily_ai_count = public.daily_usage_counters.daily_ai_count + 1,
      updated_at = now()
    returning daily_ai_count into v_new_count;
  else
    raise exception 'Bilinmeyen sayaç tipi: %', p_type;
  end if;

  return v_new_count;
end;
$$;


-- ════════════════════════════════════════════════════════════════════════════
-- ── 9. Kota Tetikleyicileri (Triggers - Ücretsiz Plan Sınırları) ─────────────
-- ════════════════════════════════════════════════════════════════════════════

-- 9.1 Rasyon Kotası: Free kullanıcılar en fazla 3 aktif rasyon kaydedebilir
create or replace function public.check_ration_quota()
returns trigger
language plpgsql
security definer
as $$
declare
  v_user_id uuid;
  v_is_pro boolean;
  v_count int;
begin
  v_user_id := coalesce(new.owner_id, auth.uid());
  if v_user_id is null then
    return new;
  end if;

  -- Silinmiş kayıtlar (soft-delete / tombstone) kota hesabını etkilemez
  if new.deleted_at is not null then
    return new;
  end if;

  v_is_pro := public.is_user_pro(v_user_id);
  
  if not v_is_pro then
    select count(*) into v_count 
    from public.rations 
    where owner_id = v_user_id 
      and deleted_at is null
      and id <> new.id;

    if v_count >= 3 then
      raise exception 'Ücretsiz planda en fazla 3 rasyon kaydedebilirsiniz. Sınırsız rasyon için PRO lisansa geçiniz. (KOTA_ASILDI)';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_ration_quota on public.rations;
create trigger trg_check_ration_quota
before insert or update of deleted_at on public.rations
for each row execute function public.check_ration_quota();

-- 9.2 Çiftlik Kotası: Free kullanıcılar en fazla 1 aktif çiftlik açabilir
create or replace function public.check_farm_quota()
returns trigger
language plpgsql
security definer
as $$
declare
  v_user_id uuid;
  v_is_pro boolean;
  v_count int;
begin
  v_user_id := coalesce(new.owner_id, auth.uid());
  if v_user_id is null then
    return new;
  end if;

  -- Silinmiş kayıtlar (soft-delete / tombstone) kota hesabını etkilemez
  if new.deleted_at is not null then
    return new;
  end if;

  v_is_pro := public.is_user_pro(v_user_id);
  
  if not v_is_pro then
    select count(*) into v_count 
    from public.farms 
    where owner_id = v_user_id 
      and deleted_at is null
      and id <> new.id;

    if v_count >= 1 then
      raise exception 'Ücretsiz planda en fazla 1 çiftlik yönetebilirsiniz. Çoklu çiftlik (Danışman Modu) için PRO lisansa geçiniz. (KOTA_ASILDI)';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_farm_quota on public.farms;
create trigger trg_check_farm_quota
before insert or update of deleted_at on public.farms
for each row execute function public.check_farm_quota();

-- 9.3 Özel Yem Kotası: Free kullanıcılar en fazla 3 özel yem/premiks ekleyebilir
create or replace function public.check_feed_quota()
returns trigger
language plpgsql
security definer
as $$
declare
  v_user_id uuid;
  v_is_pro boolean;
  v_count int;
begin
  v_user_id := coalesce(new.owner_id, auth.uid());
  if v_user_id is null then
    return new;
  end if;

  -- Silinmiş kayıtlar (soft-delete / tombstone) kota hesabını etkilemez
  if new.deleted_at is not null then
    return new;
  end if;

  v_is_pro := public.is_user_pro(v_user_id);
  
  if not v_is_pro then
    select count(*) into v_count 
    from public.user_feeds 
    where owner_id = v_user_id 
      and deleted_at is null
      and id <> new.id;

    if v_count >= 3 then
      raise exception 'Ücretsiz planda en fazla 3 özel yem ekleyebilirsiniz. Sınırsız hammadde ve fabrika yemi için PRO lisansa geçiniz. (KOTA_ASILDI)';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_feed_quota on public.user_feeds;
create trigger trg_check_feed_quota
before insert or update of deleted_at on public.user_feeds
for each row execute function public.check_feed_quota();

-- 9.4 Saha Gözlem Kotası: Free kullanıcılar en fazla 1 aktif gözlem kaydı tutabilir
create or replace function public.check_observation_quota()
returns trigger
language plpgsql
security definer
as $$
declare
  v_user_id uuid;
  v_is_pro boolean;
  v_count int;
begin
  v_user_id := coalesce(new.owner_id, auth.uid());
  if v_user_id is null then
    return new;
  end if;

  -- Silinmiş kayıtlar (soft-delete / tombstone) kota hesabını etkilemez
  if new.deleted_at is not null then
    return new;
  end if;

  v_is_pro := public.is_user_pro(v_user_id);
  
  if not v_is_pro then
    select count(*) into v_count 
    from public.field_observations 
    where owner_id = v_user_id 
      and deleted_at is null
      and id <> new.id;

    if v_count >= 1 then
      raise exception 'Ücretsiz planda en fazla 1 saha gözlemi kaydedebilirsiniz. Geçmiş sürü takibi ve trend analizleri için PRO lisansa geçiniz. (KOTA_ASILDI)';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_observation_quota on public.field_observations;
create trigger trg_check_observation_quota
before insert or update of deleted_at on public.field_observations
for each row execute function public.check_observation_quota();

-- 9.5 Hayvan Profili Kotası: Free kullanıcılar en fazla 3 aktif profil kaydedebilir
create or replace function public.check_animal_profile_quota()
returns trigger
language plpgsql
security definer
as $$
declare
  v_user_id uuid;
  v_is_pro boolean;
  v_count int;
begin
  v_user_id := coalesce(new.owner_id, auth.uid());
  if v_user_id is null then
    return new;
  end if;

  -- Silinmiş kayıtlar (soft-delete / tombstone) kota hesabını etkilemez
  if new.deleted_at is not null then
    return new;
  end if;

  v_is_pro := public.is_user_pro(v_user_id);
  
  if not v_is_pro then
    select count(*) into v_count 
    from public.animal_profiles 
    where owner_id = v_user_id 
      and deleted_at is null
      and id <> new.id;

    if v_count >= 3 then
      raise exception 'Ücretsiz planda en fazla 3 hayvan profili kaydedebilirsiniz. Sınırsız profil oluşturmak için PRO lisansa geçiniz. (KOTA_ASILDI)';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_animal_profile_quota on public.animal_profiles;
create trigger trg_check_animal_profile_quota
before insert or update of deleted_at on public.animal_profiles
for each row execute function public.check_animal_profile_quota();

-- ── 9.6 Sürü Grubu Kotası Tetikleyicisi (Ücretsiz: Max 3) ───────────────────
create or replace function public.check_herd_group_quota()
returns trigger language plpgsql security definer as $$
declare
  v_user_id uuid;
  v_is_pro boolean;
  v_count int;
begin
  v_user_id := coalesce(new.owner_id, auth.uid());
  if v_user_id is null then
    return new;
  end if;

  -- Silinmiş kayıtlar (soft-delete / tombstone) kota hesabını etkilemez
  if new.deleted_at is not null then
    return new;
  end if;

  v_is_pro := public.is_user_pro(v_user_id);
  
  if not v_is_pro then
    select count(*) into v_count 
    from public.herd_groups 
    where owner_id = v_user_id 
      and deleted_at is null
      and id <> new.id;

    if v_count >= 3 then
      raise exception 'Ücretsiz planda en fazla 3 sürü grubu oluşturabilirsiniz. Sınırsız sürü grubu oluşturmak için PRO lisansa geçiniz. (KOTA_ASILDI)';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_herd_group_quota on public.herd_groups;
create trigger trg_check_herd_group_quota
before insert or update of deleted_at on public.herd_groups
for each row execute function public.check_herd_group_quota();


-- ════════════════════════════════════════════════════════════════════════════
-- ── 10. Başlangıç / Demo PRO Lisans Kodları ─────────────────────────────────
-- ════════════════════════════════════════════════════════════════════════════
insert into public.license_codes (code, duration_days, plan, is_multi_use, note) values
  ('R5F6H2', 30, 'pro', false, '30 Günlük Test & Tanıtım Lisansı (Tek Kullanımlık)'),
  ('L34AS0', 365, 'pro', false, '1 Yıllık Test & Tanıtım Lisansı (Tek Kullanımlık)'),
  ('RASYOMETRİ7', 7, 'pro', true, '7 Günlük Çoklu Hesap Deneme Kodu (Her Hesap 1 Kez Kullanabilir)')
on conflict (code) do update set
  duration_days = excluded.duration_days,
  is_multi_use = excluded.is_multi_use,
  plan = excluded.plan;



