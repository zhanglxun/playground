create schema if not exists private;
revoke all on schema private from public;

-- The allow-list makes the initial administrator deterministic regardless of
-- whether the account existed before this migration was applied.
create table public.admin_bootstrap_emails (
  email text primary key
);

insert into public.admin_bootstrap_emails (email)
values ('zhanglxun@qq.com')
on conflict (email) do nothing;

alter table public.admin_bootstrap_emails enable row level security;
revoke all on table public.admin_bootstrap_emails from anon, authenticated;

create table public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin')),
  created_at timestamptz not null default now()
);

alter table public.user_roles enable row level security;
revoke all on table public.user_roles from anon, authenticated;
grant select on table public.user_roles to authenticated;

create policy user_roles_self_select
on public.user_roles
for select
to authenticated
using ((select auth.uid()) = user_id);

-- This function is deliberately private and evaluates the calling JWT's uid.
-- It is used by the overview view, never by browser-controlled role data.
create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated;

insert into public.user_roles (user_id, role)
select auth_user.id, 'admin'
from auth.users auth_user
join public.admin_bootstrap_emails bootstrap_email
  on lower(auth_user.email) = lower(bootstrap_email.email)
on conflict (user_id) do update set role = excluded.role;

create function private.grant_bootstrap_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.admin_bootstrap_emails
    where email = lower(new.email)
  ) then
    insert into public.user_roles (user_id, role)
    values (new.id, 'admin')
    on conflict (user_id) do update set role = excluded.role;
  end if;
  return new;
end;
$$;

revoke all on function private.grant_bootstrap_admin() from public;

create trigger on_auth_user_created_grant_admin
after insert on auth.users
for each row execute function private.grant_bootstrap_admin();

-- This is the only cross-account surface available to an administrator. It
-- intentionally omits game_saves.payload, so no UI mistake can expose a full
-- park save. The predicate is inside the view because its owner bypasses the
-- base-table RLS policies.
create view public.game_saves_admin_overview as
select
  game_save.id,
  game_save.user_id,
  auth_user.email,
  game_save.theme_id,
  game_save.slot_name,
  game_save.save_version,
  game_save.revision,
  game_save.saved_at,
  game_save.deleted_at,
  game_save.created_at,
  game_save.updated_at
from public.game_saves game_save
join auth.users auth_user on auth_user.id = game_save.user_id
where (select private.is_admin());

revoke all on table public.game_saves_admin_overview from anon, authenticated;
grant select on table public.game_saves_admin_overview to authenticated;
