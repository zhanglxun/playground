-- A deliberately small public projection of auth.users. It is maintained by a
-- private trigger so the browser never needs direct access to auth.users.
create table public.account_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text,
  created_at timestamptz not null
);

alter table public.account_profiles enable row level security;
revoke all on table public.account_profiles from anon, authenticated;
grant select on table public.account_profiles to authenticated;

create policy account_profiles_admin_select
on public.account_profiles
for select
to authenticated
using ((select private.is_admin()));

create function private.sync_account_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.account_profiles (id, email, display_name, created_at)
  values (
    new.id,
    lower(new.email),
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    new.created_at
  )
  on conflict (id) do update
  set
    email = excluded.email,
    display_name = excluded.display_name;
  return new;
end;
$$;

revoke all on function private.sync_account_profile() from public;

create trigger on_auth_user_sync_account_profile
after insert or update of email, raw_user_meta_data on auth.users
for each row execute function private.sync_account_profile();

insert into public.account_profiles (id, email, display_name, created_at)
select
  auth_user.id,
  lower(auth_user.email),
  nullif(trim(auth_user.raw_user_meta_data ->> 'display_name'), ''),
  auth_user.created_at
from auth.users auth_user
on conflict (id) do update
set
  email = excluded.email,
  display_name = excluded.display_name;
