-- 图鉴（卡牌类收集内容）：每个乐园一本，按条目单独存，不进 game_saves.payload。
-- 首版只有珊瑚群岛的钓鱼图鉴（collection_id = 'fish'，entry_id = 鱼种 id）。
-- 每钓一条鱼只改一行；多台设备之间按条目合并（见 merge_collection_entries），
-- 没有整份冲突。game_saves 的结构、save_version 都不动。
create table public.collection_entries (
  user_id uuid not null references auth.users (id) on delete cascade,
  save_id uuid not null references public.game_saves (id) on delete cascade,
  collection_id text not null,
  entry_id text not null,
  catch_count integer not null,
  best_size_cm numeric(7, 1) not null,
  first_caught_at timestamptz not null,
  last_caught_at timestamptz not null,
  schema_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, save_id, collection_id, entry_id),
  constraint collection_entries_collection_id_check
    check (collection_id ~ '^[a-z][a-z0-9-]{0,31}$'),
  constraint collection_entries_entry_id_check
    check (entry_id ~ '^[a-z][a-z0-9-]{0,63}$'),
  constraint collection_entries_catch_count_check check (catch_count between 1 and 1000000),
  constraint collection_entries_best_size_check check (best_size_cm > 0 and best_size_cm < 100000),
  constraint collection_entries_caught_order_check check (first_caught_at <= last_caught_at),
  constraint collection_entries_schema_version_check check (schema_version > 0)
);

create index collection_entries_save_idx
  on public.collection_entries (save_id, collection_id);

revoke all on table public.collection_entries from anon;
revoke all on table public.collection_entries from authenticated;
grant select, insert, update, delete on table public.collection_entries to authenticated;

alter table public.collection_entries enable row level security;

-- 只能读写自己的条目，而且条目只能挂在自己名下、没删除的乐园上。
create policy collection_entries_owner_select
on public.collection_entries
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy collection_entries_owner_insert
on public.collection_entries
for insert
to authenticated
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1
    from public.game_saves save
    where save.id = save_id
      and save.user_id = (select auth.uid())
      and save.deleted_at is null
  )
);

create policy collection_entries_owner_update
on public.collection_entries
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy collection_entries_owner_delete
on public.collection_entries
for delete
to authenticated
using ((select auth.uid()) = user_id);

create function public.prepare_collection_entry_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := statement_timestamp();
  else
    if new.user_id is distinct from old.user_id
      or new.save_id is distinct from old.save_id
      or new.collection_id is distinct from old.collection_id
      or new.entry_id is distinct from old.entry_id then
      raise exception 'collection entry identity fields are immutable'
        using errcode = '22023';
    end if;
    new.created_at := old.created_at;
  end if;
  new.updated_at := statement_timestamp();
  return new;
end;
$$;

revoke execute on function public.prepare_collection_entry_write() from public, anon, authenticated;

create trigger prepare_collection_entry_write_trigger
before insert or update on public.collection_entries
for each row execute function public.prepare_collection_entry_write();

-- 按条目合并：次数和最大尺寸取较大（不相加，同一条鱼在两台设备上不会算两次），
-- 首次钓获取较早、最近钓获取较晚。客户端一次传一批：
--   [{"save_id": "...", "collection_id": "fish", "entry_id": "manta",
--     "catch_count": 3, "best_size_cm": 312.5,
--     "first_caught_at": "...", "last_caught_at": "..."}]
-- security invoker：照常走上面的 RLS，只能写自己的、没删除的乐园。
-- 返回合并后的这些行，客户端用它回写本机。
create function public.merge_collection_entries(entries jsonb)
returns setof public.collection_entries
language sql
security invoker
set search_path = ''
as $$
  insert into public.collection_entries as current (
    user_id,
    save_id,
    collection_id,
    entry_id,
    catch_count,
    best_size_cm,
    first_caught_at,
    last_caught_at
  )
  select
    (select auth.uid()),
    (entry ->> 'save_id')::uuid,
    entry ->> 'collection_id',
    entry ->> 'entry_id',
    (entry ->> 'catch_count')::integer,
    (entry ->> 'best_size_cm')::numeric,
    (entry ->> 'first_caught_at')::timestamptz,
    (entry ->> 'last_caught_at')::timestamptz
  from jsonb_array_elements(entries) as entry
  on conflict (user_id, save_id, collection_id, entry_id) do update set
    catch_count = greatest(current.catch_count, excluded.catch_count),
    best_size_cm = greatest(current.best_size_cm, excluded.best_size_cm),
    first_caught_at = least(current.first_caught_at, excluded.first_caught_at),
    last_caught_at = greatest(current.last_caught_at, excluded.last_caught_at)
  returning *;
$$;

revoke execute on function public.merge_collection_entries(jsonb) from public, anon;
grant execute on function public.merge_collection_entries(jsonb) to authenticated;

-- 删乐园是软删除（game_saves.deleted_at），外键级联不会触发：
-- 乐园被标记删除的那一刻，把它的图鉴一起删掉。
create function private.delete_collection_entries_of_deleted_save()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.collection_entries entry
  where entry.save_id = new.id
    and entry.user_id = new.user_id;
  return new;
end;
$$;

revoke all on function private.delete_collection_entries_of_deleted_save() from public;

create trigger delete_collection_entries_of_deleted_save_trigger
after update of deleted_at on public.game_saves
for each row
when (old.deleted_at is null and new.deleted_at is not null)
execute function private.delete_collection_entries_of_deleted_save();
