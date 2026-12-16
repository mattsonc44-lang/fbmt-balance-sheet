-- Stops users from promoting themselves.
--
-- The "Users edit own profile" policy lets a signed-in user update their own
-- profiles row, and it covered every column, so a lender or credit analyst
-- could set their own role to 'admin' (or re-activate a disabled account)
-- with a single request using the public key and their own session.
--
-- This trigger leaves the policies alone and limits WHAT a non-admin may
-- change on their own row: only full_name and force_password_change (the app
-- clears that flag after a password change). Admins (is_admin()) and the
-- server (service role, used by the admin-user function) are unaffected.
-- A non-admin creating their own profile row gets safe values.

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
