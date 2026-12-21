-- ============================================================
-- FBMT Agricultural Balance Sheet — Supabase database schema
--
-- This is the schema of the production database as of 2026-12-16
-- (project ekxjvniuiiqyplpfdnyj), read from the live database: tables,
-- constraints, indexes, row-level-security policies, functions and triggers.
-- Use it to set up a new project (Supabase → SQL Editor → run this file),
-- then apply anything newer in supabase/migrations/.
--
-- Access model
--   * Every table has row-level security (RLS) on.
--   * Signed-in users ("authenticated") see only their own rows; admins and
--     credit analysts (via ca_access) get the extra access spelled out below.
--   * The public "anon" key has NO policies, so it can read or write nothing.
--     Customers using share links go through the customer-share Netlify
--     function, which uses the service role and checks the PIN with
--     verify_share_pin().
--   * A trigger on profiles (guard_profile_changes) stops non-admins from
--     changing their own role, active status or features.
--   * Netlify functions that need to act across users (admin-user, ca-save,
--     notify-submission, renewal-reminder, customer-share) use the service
--     role key, which bypasses RLS. Never put that key in the browser.
-- ============================================================


-- ── Helper functions ─────────────────────────────────────────

-- True when the signed-in user's profile has role 'admin'.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    (select role = 'admin' from public.profiles where id = auth.uid()),
    false
  );
$$;


-- ── profiles: one row per user (auth.users) ──────────────────

create table if not exists public.profiles (
  id                    uuid primary key references auth.users(id) on delete cascade,
  full_name             text,
  role                  text default 'lender' check (role in ('admin', 'lender', 'ca')),
  created_at            timestamptz default now(),
  email                 text,
  bank_name             text default 'First Bank of Montana',
  is_active             boolean default true,
  force_password_change boolean default true,
  features              jsonb default '{}'::jsonb
);

-- Creates a 'lender' profile for every new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
as $$
begin
  insert into profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.email),
    'lender'
  )
  on conflict (id) do nothing;
  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- Non-admins may change only their own name and password-change flag;
-- role, is_active, features, email and bank need an admin.
create or replace function public.guard_profile_changes()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Only requests made with the public key / a user session run as these
  -- roles. The service role, the signup trigger and the SQL editor don't.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.role      := 'lender';
    new.is_active := true;
    new.features  := '{}'::jsonb;
    new.bank_name := 'First Bank of Montana';
    return new;
  end if;

  if new.id         is distinct from old.id
  or new.role       is distinct from old.role
  or new.is_active  is distinct from old.is_active
  or new.features   is distinct from old.features
  or new.email      is distinct from old.email
  or new.bank_name  is distinct from old.bank_name
  or new.created_at is distinct from old.created_at then
    raise exception 'Only an admin can change role, active status, features, email or bank'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_profile_changes on public.profiles;
create trigger guard_profile_changes
  before insert or update on public.profiles
  for each row execute function public.guard_profile_changes();


-- ── balance_sheets: the lenders' saved balance sheets ────────

create table if not exists public.balance_sheets (
  id           uuid primary key default gen_random_uuid(),
  client_name  text not null,
  as_of_date   date not null,
  data         jsonb not null,
  saved_at     timestamptz default now(),
  created_at   timestamptz default now(),
  user_id      uuid references auth.users(id),
  unique (client_name, as_of_date)
);
create index if not exists idx_balance_sheets_client on public.balance_sheets (client_name);
create index if not exists idx_balance_sheets_date   on public.balance_sheets (as_of_date desc);
create index if not exists idx_balance_sheets_user   on public.balance_sheets (user_id);


-- ── ca_access: which lenders' books a credit analyst may work in ──

create table if not exists public.ca_access (
  id              uuid primary key default gen_random_uuid(),
  ca_user_id      uuid not null references auth.users(id) on delete cascade,
  lender_user_id  uuid not null references auth.users(id) on delete cascade,
  granted_by      uuid references auth.users(id),
  granted_at      timestamptz not null default now(),
  unique (ca_user_id, lender_user_id)
);
create index if not exists ca_access_ca_idx     on public.ca_access (ca_user_id);
create index if not exists ca_access_lender_idx on public.ca_access (lender_user_id);


-- ── ca_shares: a lender sharing a sheet with a credit analyst ──

create table if not exists public.ca_shares (
  id               uuid primary key default gen_random_uuid(),
  lender_user_id   uuid references auth.users(id),
  lender_name      text,
  ca_user_id       uuid references auth.users(id),
  client_name      text,
  sheet_key        text,
  shared_at        timestamptz default now(),
  dismissed_by_ca  boolean default false,
  sheet_data       jsonb,
  lender_email     text
);
create index if not exists idx_ca_shares_ca_user on public.ca_shares (ca_user_id, dismissed_by_ca, shared_at desc);
create index if not exists idx_ca_shares_lender  on public.ca_shares (lender_user_id, shared_at desc);


-- ── ca_edits: credit-analyst edits / change log on a ca_share ──

create table if not exists public.ca_edits (
  id            uuid primary key default gen_random_uuid(),
  share_id      uuid references public.ca_shares(id),
  ca_user_id    uuid references auth.users(id),
  ca_name       text,
  client_name   text,
  sheet_key     text,
  edited_data   jsonb,
  submitted_at  timestamptz default now(),
  status        text default 'pending'
);
create index if not exists idx_ca_edits_ca     on public.ca_edits (ca_user_id, status);
create index if not exists idx_ca_edits_share  on public.ca_edits (share_id);
create index if not exists idx_ca_edits_status on public.ca_edits (status, submitted_at desc);


-- ── Customer share links ─────────────────────────────────────
-- A lender creates a share (link + 6-digit PIN) for a customer to fill in.
-- Customers never touch these tables directly; see customer-share.js.

create table if not exists public.balance_sheet_shares (
  id                   bigserial primary key,
  share_id             text not null unique,
  pin                  text not null,
  client_name          text,
  as_of_date           text,
  user_id              uuid references auth.users(id),
  original_data        jsonb,
  customer_draft       jsonb,
  status               text default 'pending'
                         check (status in ('pending', 'submitted', 'reviewed', 'saved', 'dismissed')),
  submitted_at         timestamptz,
  expires_at           timestamptz not null,
  created_at           timestamptz default now(),
  lender_email         text,
  pin_failed_attempts  integer not null default 0,
  pin_locked_until     timestamptz
);
create index if not exists balance_sheet_shares_share_id_idx on public.balance_sheet_shares (share_id);
create index if not exists idx_bs_shares_user                on public.balance_sheet_shares (user_id);

create table if not exists public.budget_shares (
  id                   bigserial primary key,
  share_id             text not null unique,
  pin                  text not null,
  client_name          text,
  as_of_date           text,
  user_id              uuid references auth.users(id),
  original_data        jsonb,
  customer_draft       jsonb,
  status               text default 'pending'
                         check (status in ('pending', 'submitted', 'reviewed', 'saved', 'dismissed')),
  submitted_at         timestamptz,
  expires_at           timestamptz not null,
  created_at           timestamptz default now(),
  lender_email         text,
  pin_failed_attempts  integer not null default 0,
  pin_locked_until     timestamptz
);
create index if not exists budget_shares_share_id_idx on public.budget_shares (share_id);
create index if not exists idx_bud_shares_user        on public.budget_shares (user_id);

create table if not exists public.inspection_shares (
  id                   uuid primary key default gen_random_uuid(),
  share_id             text not null unique,
  pin                  text not null,
  client_name          text not null,
  as_of_date           date not null,
  insp_data            jsonb not null,
  response             jsonb,
  responded_at         timestamptz,
  created_at           timestamptz default now(),
  expires_at           timestamptz default (now() + interval '30 days'),
  lender_email         text,
  user_id              uuid references auth.users(id),
  pin_failed_attempts  integer not null default 0,
  pin_locked_until     timestamptz
);
create index if not exists idx_insp_shares_user  on public.inspection_shares (user_id);
create index if not exists idx_shares_share_id   on public.inspection_shares (share_id);

-- Checks a share's PIN in one locked step. 5 wrong PINs lock the share for
-- 15 minutes; each further wrong PIN after that locks it again; a correct
-- PIN resets the counter. Returns 'ok' | 'bad' | 'locked' | 'notfound'.
-- Callable only by the service role (the customer-share function).
create or replace function public.verify_share_pin(p_table text, p_share_id text, p_pin text)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r record;
  n integer;
begin
  if p_table not in ('balance_sheet_shares', 'budget_shares', 'inspection_shares') then
    raise exception 'invalid share table';
  end if;

  -- Lock the row so simultaneous guesses are counted one at a time.
  execute format(
    'select pin, pin_failed_attempts, pin_locked_until from public.%I where share_id = $1 limit 1 for update',
    p_table) into r using p_share_id;
  -- EXECUTE doesn't set FOUND; use the row count instead.
  get diagnostics n = row_count;
  if n = 0 then
    return 'notfound';
  end if;

  if r.pin_locked_until is not null and r.pin_locked_until > now() then
    return 'locked';
  end if;

  if coalesce(trim(p_pin), '') <> '' and trim(r.pin) = trim(p_pin) then
    if r.pin_failed_attempts <> 0 or r.pin_locked_until is not null then
      execute format(
        'update public.%I set pin_failed_attempts = 0, pin_locked_until = null where share_id = $1',
        p_table) using p_share_id;
    end if;
    return 'ok';
  end if;

  execute format(
    'update public.%I
        set pin_failed_attempts = pin_failed_attempts + 1,
            pin_locked_until = case when pin_failed_attempts + 1 >= 5
                                    then now() + interval ''15 minutes'' else null end
      where share_id = $1',
    p_table) using p_share_id;
  return 'bad';
end;
$$;

revoke all on function public.verify_share_pin(text, text, text) from public, anon, authenticated;
grant execute on function public.verify_share_pin(text, text, text) to service_role;

-- Share tables are closed to the public key entirely.
revoke all on public.balance_sheet_shares from anon;
revoke all on public.budget_shares        from anon;
revoke all on public.inspection_shares    from anon;


-- ── Lender working data ──────────────────────────────────────

create table if not exists public.client_notes (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null references auth.users(id) on delete cascade,
  client_name               text not null,
  notes                     text not null default '',
  updated_at                timestamptz not null default now(),
  renewal_date              date,
  customer_email            text,
  renewal_reminder_sent_at  timestamptz,
  base_acres                jsonb not null default '[]'::jsonb,
  unique (user_id, client_name)
);
create index if not exists idx_client_notes_lookup  on public.client_notes (user_id, client_name);
create index if not exists idx_client_notes_renewal on public.client_notes (renewal_date) where renewal_date is not null;

create table if not exists public.client_interactions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  client_name  text not null,
  occurred_at  date not null default current_date,
  type         text not null default 'call' check (type in ('call', 'meeting', 'email', 'note', 'other')),
  summary      text not null default '',
  attendees    text not null default '',
  created_at   timestamptz not null default now()
);
create index if not exists idx_client_interactions_lookup on public.client_interactions (user_id, client_name, occurred_at desc);

create table if not exists public.credit_memos (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users(id) on delete cascade,
  client_name          text not null,
  based_on_as_of_date  date,
  content              text not null,
  edited               boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index if not exists idx_credit_memos_lookup on public.credit_memos (user_id, client_name, created_at desc);


-- ── app_settings: shared lists (commodity prices, expense list) ──

create table if not exists public.app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz default now(),
  updated_by  uuid references auth.users(id)
);


-- ============================================================
-- Row-level security
-- (Policies are listed exactly as they exist in production; some overlap.)
-- ============================================================

alter table public.profiles             enable row level security;
alter table public.balance_sheets       enable row level security;
alter table public.ca_access            enable row level security;
alter table public.ca_shares            enable row level security;
alter table public.ca_edits             enable row level security;
alter table public.balance_sheet_shares enable row level security;
alter table public.budget_shares        enable row level security;
alter table public.inspection_shares    enable row level security;
alter table public.client_notes         enable row level security;
alter table public.client_interactions  enable row level security;
alter table public.credit_memos         enable row level security;
alter table public.app_settings         enable row level security;

-- profiles
create policy "authenticated reads all profiles" on public.profiles for select to authenticated using (true);
create policy "Users read own profile"           on public.profiles for select to authenticated using (id = auth.uid());
create policy "users read own profile"           on public.profiles for select to authenticated using (id = auth.uid());
create policy "admin reads all profiles"         on public.profiles for select to authenticated using (is_admin());
create policy "profiles_insert"                  on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "admin inserts any profile"        on public.profiles for insert to authenticated with check (is_admin());
create policy "Users edit own profile"           on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "admin updates any profile"        on public.profiles for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin deletes any profile"        on public.profiles for delete to authenticated using (is_admin());

-- balance_sheets
create policy "Users see own sheets" on public.balance_sheets for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "admin reads any balance_sheet"   on public.balance_sheets for select to authenticated using (is_admin());
create policy "admin updates any balance_sheet" on public.balance_sheets for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin deletes any balance_sheet" on public.balance_sheets for delete to authenticated using (is_admin());
create policy "ca reads lender sheets via ca_access" on public.balance_sheets for select to authenticated
  using (exists (select 1 from ca_access a where a.ca_user_id = auth.uid() and a.lender_user_id = balance_sheets.user_id));
create policy "ca writes lender sheets via ca_access" on public.balance_sheets for insert to authenticated
  with check (exists (select 1 from ca_access a where a.ca_user_id = auth.uid() and a.lender_user_id = balance_sheets.user_id));
create policy "ca updates lender sheets via ca_access" on public.balance_sheets for update to authenticated
  using (exists (select 1 from ca_access a where a.ca_user_id = auth.uid() and a.lender_user_id = balance_sheets.user_id))
  with check (exists (select 1 from ca_access a where a.ca_user_id = auth.uid() and a.lender_user_id = balance_sheets.user_id));
create policy "ca deletes lender sheets via ca_access" on public.balance_sheets for delete to authenticated
  using (exists (select 1 from ca_access a where a.ca_user_id = auth.uid() and a.lender_user_id = balance_sheets.user_id));

-- ca_access
create policy "admin manages ca_access" on public.ca_access for all to authenticated using (is_admin()) with check (is_admin());
create policy "ca reads own ca_access"  on public.ca_access for select to authenticated using (ca_user_id = auth.uid());

-- ca_shares
create policy "lender manages own ca_shares" on public.ca_shares for all to authenticated
  using (lender_user_id = auth.uid()) with check (lender_user_id = auth.uid());
create policy "lenders update own shares" on public.ca_shares for update to public
  using (lender_user_id = auth.uid()) with check (lender_user_id = auth.uid());
create policy "ca_shares_lender_insert" on public.ca_shares for insert to authenticated with check (auth.uid() = lender_user_id);
create policy "ca_shares_read" on public.ca_shares for select to authenticated
  using (auth.uid() = lender_user_id or auth.uid() = ca_user_id);
create policy "ca reads own ca_shares"     on public.ca_shares for select to authenticated using (ca_user_id = auth.uid());
create policy "ca dismisses own ca_shares" on public.ca_shares for update to authenticated
  using (ca_user_id = auth.uid()) with check (ca_user_id = auth.uid());
create policy "ca_shares_ca_update" on public.ca_shares for update to authenticated using (auth.uid() = ca_user_id);

-- ca_edits
create policy "ca writes own ca_edits" on public.ca_edits for all to authenticated
  using (ca_user_id = auth.uid()) with check (ca_user_id = auth.uid());
create policy "ca_edits_ca_insert" on public.ca_edits for insert to authenticated with check (auth.uid() = ca_user_id);
create policy "ca_edits_read" on public.ca_edits for select to authenticated
  using (auth.uid() = ca_user_id or share_id in (select ca_shares.id from ca_shares where ca_shares.lender_user_id = auth.uid()));
create policy "lender reviews ca_edits on own shares" on public.ca_edits for all to authenticated
  using (share_id in (select ca_shares.id from ca_shares where ca_shares.lender_user_id = auth.uid()))
  with check (share_id in (select ca_shares.id from ca_shares where ca_shares.lender_user_id = auth.uid()));
create policy "ca_edits_lender_update" on public.ca_edits for update to authenticated
  using (share_id in (select ca_shares.id from ca_shares where ca_shares.lender_user_id = auth.uid()));
create policy "lenders insert change_log on own shares" on public.ca_edits for insert to public
  with check (status = 'change_log' and exists (select 1 from ca_shares where ca_shares.id = ca_edits.share_id and ca_shares.lender_user_id = auth.uid()));
create policy "ca reads change_log on own shares" on public.ca_edits for select to public
  using (status = 'change_log' and exists (select 1 from ca_shares where ca_shares.id = ca_edits.share_id and ca_shares.ca_user_id = auth.uid()));

-- customer share tables: lenders manage their own; no public access
create policy "Lenders manage own shares" on public.balance_sheet_shares for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Lenders manage own budget shares" on public.budget_shares for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Lenders manage own insp shares" on public.inspection_shares for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- lender working data
create policy "owner manages own client_notes" on public.client_notes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner manages own client_interactions" on public.client_interactions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner manages own credit_memos" on public.credit_memos for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- app_settings: everyone signed in reads; admins write
create policy "all signed-in users read settings" on public.app_settings for select to authenticated using (true);
create policy "admins insert settings" on public.app_settings for insert to authenticated
  with check (exists (select 1 from profiles where profiles.id = auth.uid() and profiles.role = 'admin'));
create policy "admins update settings" on public.app_settings for update to authenticated
  using (exists (select 1 from profiles where profiles.id = auth.uid() and profiles.role = 'admin'))
  with check (exists (select 1 from profiles where profiles.id = auth.uid() and profiles.role = 'admin'));
create policy "admins delete settings" on public.app_settings for delete to authenticated
  using (exists (select 1 from profiles where profiles.id = auth.uid() and profiles.role = 'admin'));

-- ── History and deleted-row copies (see README: Backups and restoring data) ──
-- Keep earlier versions of balance sheets, and a copy of anything deleted.
--
-- Supabase's daily backups (Pro plan, last 7 days) can only roll the WHOLE
-- database back, for everyone, with downtime. They can't bring back one
-- sheet. On 2026-12-16 a Save bug deleted three just-imported sheets; with
-- these tables any single sheet can be put back on its own.
--
--   balance_sheet_history  the version of a sheet as it was BEFORE a change
--                          (at most one per sheet every 10 minutes, so the
--                          app's autosave doesn't write a copy every few
--                          seconds) and before a delete (always).
--   deleted_rows           a full copy of any row deleted from the other
--                          lender tables.
--
-- Both are closed to the app (RLS on, no policies, no grants to anon or
-- authenticated); they're read and restored with SQL by the database owner.

create table if not exists public.balance_sheet_history (
  id          bigserial primary key,
  sheet_id    uuid        not null,
  user_id     uuid,
  client_name text,
  as_of_date  date,
  data        jsonb,
  saved_at    timestamptz,
  op          text        not null check (op in ('update', 'delete')),
  changed_at  timestamptz not null default now(),
  changed_by  uuid
);
create index if not exists balance_sheet_history_sheet_idx  on public.balance_sheet_history (sheet_id, changed_at desc);
create index if not exists balance_sheet_history_client_idx on public.balance_sheet_history (user_id, client_name, changed_at desc);

create table if not exists public.deleted_rows (
  id          bigserial primary key,
  table_name  text        not null,
  row_data    jsonb       not null,
  deleted_at  timestamptz not null default now(),
  deleted_by  uuid
);
create index if not exists deleted_rows_table_idx on public.deleted_rows (table_name, deleted_at desc);

alter table public.balance_sheet_history enable row level security;
alter table public.deleted_rows          enable row level security;
revoke all on public.balance_sheet_history from anon, authenticated;
revoke all on public.deleted_rows          from anon, authenticated;
revoke all on sequence public.balance_sheet_history_id_seq from anon, authenticated;
revoke all on sequence public.deleted_rows_id_seq          from anon, authenticated;

create or replace function public.snapshot_balance_sheet()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if tg_op = 'DELETE' then
    insert into balance_sheet_history (sheet_id, user_id, client_name, as_of_date, data, saved_at, op, changed_by)
    values (old.id, old.user_id, old.client_name, old.as_of_date, old.data, old.saved_at, 'delete', auth.uid());
    return old;
  end if;

  -- UPDATE: nothing to keep if the content didn't change.
  if new.data is not distinct from old.data
     and new.client_name is not distinct from old.client_name
     and new.as_of_date  is not distinct from old.as_of_date then
    return new;
  end if;

  -- One copy per sheet per 10 minutes: during a burst of autosaves this keeps
  -- the version from before the burst, which is the one worth going back to.
  if exists (
    select 1 from balance_sheet_history h
    where h.sheet_id = old.id and h.op = 'update' and h.changed_at > now() - interval '10 minutes'
  ) then
    return new;
  end if;

  insert into balance_sheet_history (sheet_id, user_id, client_name, as_of_date, data, saved_at, op, changed_by)
  values (old.id, old.user_id, old.client_name, old.as_of_date, old.data, old.saved_at, 'update', auth.uid());
  return new;
end;
$$;

drop trigger if exists snapshot_balance_sheet on public.balance_sheets;
create trigger snapshot_balance_sheet
  before update or delete on public.balance_sheets
  for each row execute function public.snapshot_balance_sheet();

create or replace function public.keep_deleted_row()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  insert into deleted_rows (table_name, row_data, deleted_by)
  values (tg_table_name, to_jsonb(old), auth.uid());
  return old;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'credit_memos', 'client_notes', 'client_interactions',
    'balance_sheet_shares', 'budget_shares', 'inspection_shares',
    'ca_shares', 'ca_edits', 'ca_access'
  ] loop
    execute format('drop trigger if exists keep_deleted_row on public.%I', t);
    execute format('create trigger keep_deleted_row before delete on public.%I for each row execute function public.keep_deleted_row()', t);
  end loop;
end $$;

revoke all on function public.snapshot_balance_sheet() from public, anon, authenticated;
revoke all on function public.keep_deleted_row()       from public, anon, authenticated;
