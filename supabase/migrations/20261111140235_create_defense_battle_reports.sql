-- 海防战报（1.18.3 战报 v1）：每次进攻一行，只追加。客户端按 id 去重插入；不改任何现有表。
create table public.defense_battle_reports (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  save_id uuid not null references public.game_saves (id) on delete cascade,
  run_id uuid not null,
  report_index smallint not null,
  reported_at timestamptz not null,
  created_at timestamptz not null default now(),
  schema_version integer not null default 1,
  revision text not null,
  player text not null,
  resumed boolean not null default false,
  test_tools text[] not null default '{}',
  act smallint not null,
  assault smallint not null,
  total_assaults integer not null,
  climax boolean not null,
  decisive boolean not null,
  tactics text[] not null,
  reason text,
  prongs smallint not null,
  intel smallint not null,
  outcome text not null,
  started_at_sec numeric not null,
  duration_sec numeric not null,
  core_before numeric not null,
  core_after numeric not null,
  core_max numeric not null,
  coins_before integer not null,
  coins_after integer not null,
  hull_before numeric not null,
  hull_after numeric not null,
  enemies_sent integer not null,
  enemies_killed integer not null,
  hq_damage numeric not null,
  towers_lost integer not null,
  detail jsonb not null,
  constraint defense_battle_reports_index_check check (report_index between 0 and 500),
  constraint defense_battle_reports_schema_check check (schema_version > 0),
  constraint defense_battle_reports_revision_check check (char_length(btrim(revision)) between 1 and 64),
  constraint defense_battle_reports_player_check check (player in ('human')),
  constraint defense_battle_reports_test_tools_check check (cardinality(test_tools) <= 8),
  constraint defense_battle_reports_act_check check (act between 1 and 3),
  constraint defense_battle_reports_assault_check check (assault between 0 and 20),
  constraint defense_battle_reports_total_check check (total_assaults between 0 and 1000),
  constraint defense_battle_reports_tactics_check check (cardinality(tactics) between 1 and 8),
  constraint defense_battle_reports_reason_check check (reason is null or char_length(reason) between 1 and 32),
  constraint defense_battle_reports_prongs_check check (prongs between 0 and 4),
  constraint defense_battle_reports_intel_check check (intel between 0 and 3),
  constraint defense_battle_reports_outcome_check check (outcome in ('cleared', 'lost', 'victory', 'abandoned')),
  constraint defense_battle_reports_started_check check (started_at_sec >= 0 and started_at_sec < 'Infinity'::numeric),
  constraint defense_battle_reports_duration_check check (duration_sec > 0 and duration_sec < 7200),
  constraint defense_battle_reports_core_check check (
    core_before between 0 and 100000 and core_after between 0 and 100000 and core_max between 1 and 100000
  ),
  constraint defense_battle_reports_coins_check check (
    coins_before between 0 and 1000000000 and coins_after between 0 and 1000000000
  ),
  constraint defense_battle_reports_hull_check check (
    hull_before between 0 and 100000 and hull_after between 0 and 100000
  ),
  constraint defense_battle_reports_counts_check check (
    enemies_sent >= 0 and enemies_killed >= 0 and hq_damage >= 0 and towers_lost >= 0
  ),
  constraint defense_battle_reports_detail_check check (
    jsonb_typeof(detail) = 'object' and octet_length(detail::text) <= 32768
  )
);
create unique index defense_battle_reports_run_index_idx
  on public.defense_battle_reports (user_id, run_id, report_index);
create index defense_battle_reports_save_time_idx
  on public.defense_battle_reports (save_id, reported_at);
create index defense_battle_reports_revision_idx
  on public.defense_battle_reports (revision, act, assault);

revoke all on table public.defense_battle_reports from public, anon, authenticated;
grant select, insert on table public.defense_battle_reports to authenticated;
alter table public.defense_battle_reports enable row level security;

create policy defense_battle_reports_owner_select
on public.defense_battle_reports for select to authenticated
using (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.game_saves save
    where save.id = defense_battle_reports.save_id
      and save.user_id = (select auth.uid())
      and save.deleted_at is null
  )
);
create policy defense_battle_reports_owner_insert
on public.defense_battle_reports for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.game_saves save
    where save.id = defense_battle_reports.save_id
      and save.user_id = (select auth.uid())
      and save.deleted_at is null
  )
);
