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
