-- T0 挥杆日志：每竿一条，只追加。客户端生成 id，重发使用 ON CONFLICT DO NOTHING。
create table public.fishing_casts (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  save_id uuid not null references public.game_saves (id) on delete cascade,
  cast_at timestamptz not null,
  app_version text not null,
  outcome text not null,
  zone text not null,
  species_id text,
  size_class text,
  size_cm numeric,
  unseen boolean,
  cast_power numeric not null,
  perfect_cast boolean not null,
  strike text,
  wait_sec numeric not null,
  reel_sec numeric,
  progress_end numeric,
  max_tension numeric,
  struggles integer,
  countered_ratio numeric,
  wrong_way_sec numeric,
  assist boolean not null default false,
  behavior text,
  night boolean not null,
  rain boolean not null,
  input text not null,
  schema_version integer not null default 1,
  constraint fishing_casts_app_version_check check (char_length(btrim(app_version)) between 1 and 128),
  constraint fishing_casts_outcome_check check (outcome in ('caught', 'snapped', 'missed', 'too-early', 'gave-up', 'cancelled')),
  constraint fishing_casts_zone_check check (zone in ('shallow', 'reef', 'drop', 'open')),
  constraint fishing_casts_size_class_check check (size_class in ('small', 'medium', 'large')),
  constraint fishing_casts_size_cm_check check (size_cm > 0 and size_cm < 'Infinity'::numeric),
  constraint fishing_casts_cast_power_check check (cast_power between 0 and 1),
  constraint fishing_casts_strike_check check (strike in ('perfect', 'normal')),
  constraint fishing_casts_wait_sec_check check (wait_sec >= 0 and wait_sec < 'Infinity'::numeric),
  constraint fishing_casts_reel_sec_check check (reel_sec >= 0 and reel_sec < 'Infinity'::numeric),
  constraint fishing_casts_progress_end_check check (progress_end between 0 and 1),
  constraint fishing_casts_max_tension_check check (max_tension >= 0 and max_tension < 'Infinity'::numeric),
  constraint fishing_casts_struggles_check check (struggles >= 0),
  constraint fishing_casts_countered_ratio_check check (countered_ratio between 0 and 1),
  constraint fishing_casts_wrong_way_sec_check check (wrong_way_sec >= 0 and wrong_way_sec < 'Infinity'::numeric),
  constraint fishing_casts_input_check check (input in ('keyboard', 'panel', 'gamepad')),
  constraint fishing_casts_schema_version_check check (schema_version > 0)
);

create index fishing_casts_save_cast_at_idx on public.fishing_casts (save_id, cast_at);
create index fishing_casts_species_outcome_idx on public.fishing_casts (species_id, outcome);

revoke all on table public.fishing_casts from public, anon, authenticated;
grant select, insert on table public.fishing_casts to authenticated;
alter table public.fishing_casts enable row level security;

create policy fishing_casts_owner_select
on public.fishing_casts for select to authenticated
using (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.game_saves save
    where save.id = fishing_casts.save_id
      and save.user_id = (select auth.uid())
      and save.deleted_at is null
  )
);

create policy fishing_casts_owner_insert
on public.fishing_casts for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.game_saves save
    where save.id = fishing_casts.save_id
      and save.user_id = (select auth.uid())
      and save.deleted_at is null
  )
);
