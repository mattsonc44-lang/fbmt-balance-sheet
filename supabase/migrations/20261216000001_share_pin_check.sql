-- Step 1 of 2 (safe to apply any time; changes nothing for the running app).
--
-- Adds server-side PIN checking for customer share links, with a lockout:
-- after 5 wrong PINs a share is locked for 15 minutes, and each further wrong
-- PIN after that locks it again. A correct PIN resets the counter.
-- Called only by the customer-share Netlify function using the service role.

alter table public.balance_sheet_shares
  add column if not exists pin_failed_attempts integer not null default 0,
  add column if not exists pin_locked_until timestamptz;
alter table public.budget_shares
  add column if not exists pin_failed_attempts integer not null default 0,
  add column if not exists pin_locked_until timestamptz;
alter table public.inspection_shares
  add column if not exists pin_failed_attempts integer not null default 0,
  add column if not exists pin_locked_until timestamptz;

create or replace function public.verify_share_pin(p_table text, p_share_id text, p_pin text)
returns text
language plpgsql
security definer
set search_path = public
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
