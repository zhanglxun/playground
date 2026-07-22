create table public.game_saves (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  theme_id text not null,
  slot_name text not null,
  payload jsonb,
  payload_hash text,
  save_version integer,
  summary jsonb,
  revision bigint not null default 1,
  saved_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint game_saves_theme_id_check
    check (char_length(btrim(theme_id)) between 1 and 64),
  constraint game_saves_slot_name_check
    check (char_length(btrim(slot_name)) between 1 and 80),
  constraint game_saves_revision_check check (revision > 0),
  constraint game_saves_payload_hash_check
    check (payload_hash is null or payload_hash ~ '^[0-9a-f]{64}$'),
  constraint game_saves_summary_check
    check (summary is null or jsonb_typeof(summary) = 'object'),
  constraint game_saves_payload_state_check check (
    (
      deleted_at is null
      and payload is not null
      and jsonb_typeof(payload) = 'object'
      and payload_hash is not null
      and save_version is not null
      and save_version > 0
      and payload ->> 'version' = save_version::text
    )
    or
    (
      deleted_at is not null
      and payload is null
      and payload_hash is null
      and save_version is null
    )
  )
);

create index game_saves_user_theme_updated_idx
  on public.game_saves (user_id, theme_id, updated_at desc);

create table public.player_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  payload jsonb not null,
  profile_version integer not null,
  revision bigint not null default 1,
  client_saved_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint player_profiles_payload_check check (
    jsonb_typeof(payload) = 'object'
    and profile_version > 0
    and payload ->> 'version' = profile_version::text
  ),
  constraint player_profiles_revision_check check (revision > 0)
);

create function public.prepare_game_save_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.revision := 1;
    new.created_at := statement_timestamp();
  else
    if new.id is distinct from old.id
      or new.user_id is distinct from old.user_id
      or new.theme_id is distinct from old.theme_id then
      raise exception 'game save identity fields are immutable'
        using errcode = '22023';
    end if;
    new.revision := old.revision + 1;
    new.created_at := old.created_at;
  end if;
  new.updated_at := statement_timestamp();
  return new;
end;
$$;

create trigger prepare_game_save_write_trigger
before insert or update on public.game_saves
for each row execute function public.prepare_game_save_write();

create function public.prepare_player_profile_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.revision := 1;
    new.created_at := statement_timestamp();
  else
    if new.user_id is distinct from old.user_id then
      raise exception 'player profile identity is immutable'
        using errcode = '22023';
    end if;
    new.revision := old.revision + 1;
    new.created_at := old.created_at;
  end if;
  new.updated_at := statement_timestamp();
  return new;
end;
$$;

create trigger prepare_player_profile_write_trigger
before insert or update on public.player_profiles
for each row execute function public.prepare_player_profile_write();

revoke all on table public.game_saves from anon;
revoke all on table public.player_profiles from anon;
revoke all on table public.game_saves from authenticated;
revoke all on table public.player_profiles from authenticated;
grant select, insert, update on table public.game_saves to authenticated;
grant select, insert, update on table public.player_profiles to authenticated;

revoke execute on function public.prepare_game_save_write() from public, anon, authenticated;
revoke execute on function public.prepare_player_profile_write() from public, anon, authenticated;

alter table public.game_saves enable row level security;
alter table public.player_profiles enable row level security;

create policy game_saves_owner_select
on public.game_saves
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy game_saves_owner_insert
on public.game_saves
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy game_saves_owner_update
on public.game_saves
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy player_profiles_owner_select
on public.player_profiles
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy player_profiles_owner_insert
on public.player_profiles
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy player_profiles_owner_update
on public.player_profiles
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
