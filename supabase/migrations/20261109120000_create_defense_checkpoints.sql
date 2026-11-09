-- 海防伴随存档：所有客户端写入经原子 RPC，不修改主存档结构。
create table public.defense_checkpoints (
  user_id uuid not null references auth.users(id) on delete cascade,
  save_id uuid not null references public.game_saves(id) on delete cascade,
  run_id uuid not null,
  run_started_at timestamptz not null,
  seq integer not null check (seq >= 0),
  schema_version integer not null default 4 check (schema_version > 0),
  act smallint not null check (act between 1 and 3),
  assault smallint not null check (assault between 0 and 20),
  total_assaults integer not null check (total_assaults between 0 and 1000),
  in_prep boolean not null default false,
  coins integer not null check (coins between 0 and 1000000000),
  core_hp double precision not null check (core_hp between 1 and 100000),
  best integer not null check (best between 0 and 1000),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 65536),
  client_updated_at timestamptz not null,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  primary key (user_id, save_id)
);
create index defense_checkpoints_save_idx on public.defense_checkpoints(save_id);
alter table public.defense_checkpoints enable row level security;
revoke all on public.defense_checkpoints from public, anon, authenticated;
grant select on public.defense_checkpoints to authenticated;
create policy defense_checkpoints_owner_select on public.defense_checkpoints
  for select to authenticated using ((select auth.uid()) = user_id);

-- 私有实现以固定权限执行，显式验证调用身份和乐园归属；锁住父行以串行化同一存档写入及软删除。
create function private.upsert_defense_checkpoint(
  p_save_id uuid, p_run_id uuid, p_run_started_at timestamptz, p_seq integer,
  p_schema_version integer, p_act smallint, p_assault smallint, p_total_assaults integer,
  p_in_prep boolean, p_coins integer, p_core_hp double precision, p_best integer,
  p_payload jsonb, p_client_updated_at timestamptz
) returns table (checkpoint public.defense_checkpoints, applied boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_old public.defense_checkpoints%rowtype;
  v_row public.defense_checkpoints%rowtype;
  v_apply boolean;
begin
  if v_user is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if p_save_id is null or p_run_id is null or p_run_started_at is null or p_seq is null
    or p_schema_version is null or p_act is null or p_assault is null or p_total_assaults is null
    or p_in_prep is null or p_coins is null or p_core_hp is null or p_best is null
    or p_payload is null or p_client_updated_at is null
    or not isfinite(p_run_started_at) or not isfinite(p_client_updated_at)
    or p_seq < 0 or p_schema_version <= 0 or p_act not between 1 and 3
    or p_assault not between 0 and 20 or p_total_assaults not between 0 and 1000
    or p_coins not between 0 and 1000000000 or p_core_hp not between 1 and 100000
    or p_best not between 0 and 1000 or jsonb_typeof(p_payload) <> 'object'
    or octet_length(p_payload::text) > 65536 then
    raise exception 'invalid checkpoint' using errcode = '22023';
  end if;
  perform 1 from public.game_saves s where s.id = p_save_id and s.user_id = v_user and s.deleted_at is null for update;
  if not found then raise exception 'active save not found' using errcode = '42501'; end if;
  select * into v_old from public.defense_checkpoints d where d.user_id = v_user and d.save_id = p_save_id for update;
  if not found then
    insert into public.defense_checkpoints(user_id, save_id, run_id, run_started_at, seq, schema_version, act, assault, total_assaults, in_prep, coins, core_hp, best, payload, client_updated_at)
    values (v_user, p_save_id, p_run_id, p_run_started_at, p_seq, p_schema_version, p_act, p_assault, p_total_assaults, p_in_prep, p_coins, p_core_hp, p_best, p_payload, p_client_updated_at)
    returning * into v_row;
    return query select v_row, true;
    return;
  end if;
  -- 同 run 必须保持开始时间不变；不同 run 用 (时间, UUID) 打破平局。
  if p_run_id = v_old.run_id and p_run_started_at is distinct from v_old.run_started_at then
    raise exception 'run_started_at is immutable within a run' using errcode = '22023';
  end if;
  v_apply := case when p_run_id = v_old.run_id then
    (p_seq, p_client_updated_at) > (v_old.seq, v_old.client_updated_at)
  else (p_run_started_at, p_run_id) > (v_old.run_started_at, v_old.run_id) end;
  if v_apply then
    update public.defense_checkpoints d set run_id=p_run_id, run_started_at=p_run_started_at,
      seq=p_seq, schema_version=p_schema_version, act=p_act, assault=p_assault,
      total_assaults=p_total_assaults, in_prep=p_in_prep, coins=p_coins, core_hp=p_core_hp,
      best=greatest(v_old.best,p_best), payload=p_payload, client_updated_at=p_client_updated_at,
      updated_at=statement_timestamp()
      where d.user_id=v_user and d.save_id=p_save_id returning * into v_row;
  elsif p_best > v_old.best then
    update public.defense_checkpoints d set best=p_best, updated_at=statement_timestamp()
      where d.user_id=v_user and d.save_id=p_save_id returning * into v_row;
  else v_row := v_old;
  end if;
  return query select v_row, coalesce(v_apply, false);
end; $$;
revoke all on function private.upsert_defense_checkpoint(uuid,uuid,timestamptz,integer,integer,smallint,smallint,integer,boolean,integer,double precision,integer,jsonb,timestamptz) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.upsert_defense_checkpoint(uuid,uuid,timestamptz,integer,integer,smallint,smallint,integer,boolean,integer,double precision,integer,jsonb,timestamptz) to authenticated;
create function public.upsert_defense_checkpoint(
  p_save_id uuid, p_run_id uuid, p_run_started_at timestamptz, p_seq integer,
  p_schema_version integer, p_act smallint, p_assault smallint, p_total_assaults integer,
  p_in_prep boolean, p_coins integer, p_core_hp double precision, p_best integer,
  p_payload jsonb, p_client_updated_at timestamptz
) returns table (checkpoint public.defense_checkpoints, applied boolean)
language sql security invoker set search_path = '' as $$
  select * from private.upsert_defense_checkpoint(p_save_id,p_run_id,p_run_started_at,p_seq,p_schema_version,p_act,p_assault,p_total_assaults,p_in_prep,p_coins,p_core_hp,p_best,p_payload,p_client_updated_at);
$$;
revoke all on function public.upsert_defense_checkpoint(uuid,uuid,timestamptz,integer,integer,smallint,smallint,integer,boolean,integer,double precision,integer,jsonb,timestamptz) from public, anon;
grant execute on function public.upsert_defense_checkpoint(uuid,uuid,timestamptz,integer,integer,smallint,smallint,integer,boolean,integer,double precision,integer,jsonb,timestamptz) to authenticated;
