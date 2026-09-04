-- Preserve the replaced cloud payload before a game-save update. The live
-- table remains the only sync target; this table is a bounded recovery trail.
create table public.game_save_revisions (
  id bigint generated always as identity primary key,
  save_id uuid not null references public.game_saves (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  revision bigint not null check (revision > 0),
  slot_name text not null,
  payload jsonb,
  payload_hash text,
  save_version integer,
  summary jsonb,
  saved_at timestamptz,
  deleted_at timestamptz,
  captured_at timestamptz not null default statement_timestamp(),
  unique (save_id, revision)
);

create index game_save_revisions_save_captured_idx
  on public.game_save_revisions (save_id, captured_at desc, id desc);

alter table public.game_save_revisions enable row level security;
revoke all on table public.game_save_revisions from anon, authenticated;
grant select on table public.game_save_revisions to authenticated;

create policy game_save_revisions_owner_select
on public.game_save_revisions
for select
to authenticated
using ((select auth.uid()) = user_id);

-- Only this trigger can write the history. It captures the *old* value, so a
-- browser request can never overwrite a live payload without first retaining
-- a recoverable copy. Keep the newest 30 content-bearing revisions per save.
create function private.archive_game_save_revision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.game_save_revisions (
    save_id,
    user_id,
    revision,
    slot_name,
    payload,
    payload_hash,
    save_version,
    summary,
    saved_at,
    deleted_at
  )
  values (
    old.id,
    old.user_id,
    old.revision,
    old.slot_name,
    old.payload,
    old.payload_hash,
    old.save_version,
    old.summary,
    old.saved_at,
    old.deleted_at
  )
  on conflict (save_id, revision) do nothing;

  delete from public.game_save_revisions revision_to_prune
  where revision_to_prune.save_id = old.id
    and revision_to_prune.id in (
      select id
      from public.game_save_revisions
      where save_id = old.id
      order by captured_at desc, id desc
      offset 30
    );

  return new;
end;
$$;

revoke all on function private.archive_game_save_revision() from public;

create trigger archive_game_save_revision_trigger
after update on public.game_saves
for each row
when (
  old.payload is distinct from new.payload
  or old.deleted_at is distinct from new.deleted_at
)
execute function private.archive_game_save_revision();
