-- Replace the security-definer view with an invoker view over a narrowly
-- scoped private function. This lets an admin read only archive metadata,
-- without granting access to game_saves.payload or auth.users.
drop view public.game_saves_admin_overview;

create function private.admin_game_saves_overview()
returns table (
  id uuid,
  user_id uuid,
  theme_id text,
  slot_name text,
  save_version integer,
  revision bigint,
  saved_at timestamptz,
  deleted_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    game_save.id,
    game_save.user_id,
    game_save.theme_id,
    game_save.slot_name,
    game_save.save_version,
    game_save.revision,
    game_save.saved_at,
    game_save.deleted_at
  from public.game_saves game_save
  where (select private.is_admin());
$$;

revoke all on function private.admin_game_saves_overview() from public;
grant usage on schema private to authenticated;
grant execute on function private.admin_game_saves_overview() to authenticated;

create view public.game_saves_admin_overview
with (security_invoker = true)
as
select * from private.admin_game_saves_overview();

revoke all on table public.game_saves_admin_overview from anon, authenticated;
grant select on table public.game_saves_admin_overview to authenticated;
