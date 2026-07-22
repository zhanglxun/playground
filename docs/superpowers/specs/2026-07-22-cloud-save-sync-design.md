# 存档云同步与多存档设计（Supabase）

- 状态：已批准，待写实施计划
- 背景问题：存档目前保存在浏览器本地 IndexedDB，跨设备（如公司电脑与家里电脑）不同步；且每个主题只能有一个自动存档，无法并行经营多个园区
- 交付形式：本文档面向 Codex 实现（该环境已具备 Supabase 接入与插件），此处只定设计与验收标准，不产出实现代码
- 关联代码：`src/save/`（存档层）、`src/profile/`（玩家护照层）、`src/app/App.tsx`（应用入口）、`src/game/Game.ts`（自动存档触发）、`src/ui/ThemeSelectionScreen.tsx`（首页场景选择）

## 1. 背景与现状（已核实）

- 存档（`GameSave`，[src/save/GameSave.ts:27](../../../src/save/GameSave.ts)）通过 `IndexedDbGameSaveRepository`（[src/save/GameSaveRepository.ts:44](../../../src/save/GameSaveRepository.ts)）存入浏览器 IndexedDB，数据库名 `sydney-junior-park-manager`，对象仓库 `game-saves`，按 `slotId` 存取。
- 槽位命名当前固定为每主题一个：`park:{themeId}:autosave`（[src/save/ThemeSaveManager.ts:7](../../../src/save/ThemeSaveManager.ts)），游戏运行时的所有保存都覆盖写入这同一个槽位，没有创建/切换多个存档的机制。
- `Game.ts` 中自动存档每 10 秒触发一次（`autosaveElapsed >= 10`，[src/game/Game.ts:725](../../../src/game/Game.ts)），调用 `persistCurrentGame()`（[src/game/Game.ts:504](../../../src/game/Game.ts)）写入 `saveRepository`。
- 玩家护照 `PlayerProfile`（已解锁主题、徽章、护照印章，[src/profile/PlayerProfile.ts](../../../src/profile/PlayerProfile.ts)）存在浏览器 `localStorage`（[src/profile/PlayerProfileRepository.ts:31](../../../src/profile/PlayerProfileRepository.ts)），同样是设备本地、不同步。
- 存档带版本号迁移机制（当前 `CURRENT_GAME_SAVE_VERSION = 5`，`migrateGameSave` 逐版本升级，[src/save/GameSaveMigration.ts](../../../src/save/GameSaveMigration.ts)），云同步方案必须复用而非绕过这套迁移逻辑。
- 首页 [ThemeSelectionScreen.tsx](../../../src/ui/ThemeSelectionScreen.tsx) 当前每个主题卡片只显示一个存档状态（`ThemeSaveStatus { save, error }`），操作是"继续乐园 / 新建乐园 / 重建乐园"，没有存档列表概念。
- 项目当前无任何后端依赖（纯前端 Vite + React + Three.js），也无 `.env` 或 Supabase 客户端代码。

## 2. 范围边界（Out of scope）

- 不做多人协作或"分享存档给他人"的能力。
- 不做存档历史版本回滚，只保留每个存档槽位的最新一份；发生冲突时保留双方各一份供玩家选择（见 §6），选择后另一份即被丢弃，不做归档。
- 不做离线队列的复杂重试/断点续传机制，用简单的"失败即跳过、等待下一次同步时机"兜底，不额外引入队列持久化。
- 不做 OAuth（GitHub/Google）登录，只做邮箱 Magic Link。
- 不做后台管理面板/多用户运营功能。

## 3. 已确定的关键决策

1. **登录方式**：Supabase 邮箱 Magic Link（一次性登录链接，无密码）。
2. **功能范围**：云同步与多存档一起做，不分阶段。
3. **存储架构**：本地优先（local-first）——IndexedDB 继续承接高频本地写入，Supabase 只在关键时机同步，不是每次本地写入都触云端。
4. **本地自动存档间隔**：从 10 秒调整为 **30 秒**（可接受的最大回滚窗口从 10 秒放宽到 30 秒，换取更少的序列化与 I/O 开销）。
5. **冲突处理**：不做"时间戳新者胜"的静默覆盖，检测到本地与云端互相比对方新时，弹窗让玩家对比关键指标后选择使用哪一份。

## 4. 数据模型（Supabase / Postgres）

```sql
create table public.saves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  theme_id text not null,
  slot_id text not null,           -- 'autosave' 或用户自定义槽位标识，如 'harbor-expansion'
  slot_name text not null,         -- 玩家可见的显示名，如 "悉尼海港扩建版"
  payload jsonb not null,          -- 完整 GameSave 结构（含 version 字段）
  save_version int not null,       -- 冗余 payload.version，便于不解析 jsonb 直接查询/迁移
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, theme_id, slot_id)
);

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,          -- 完整 PlayerProfile 结构
  updated_at timestamptz not null default now()
);

alter table public.saves enable row level security;
alter table public.profiles enable row level security;

create policy "saves_owner_all" on public.saves
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "profiles_owner_all" on public.profiles
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

要点：
- `payload` 直接存整份 `GameSave`/`PlayerProfile` JSON，不拆字段，避免云端 schema 与本地 TS 类型双重维护。
- `save_version` 冗余存储，供后续做"云端存档版本低于客户端支持版本"时的迁移判断，无需每次拉取全量 payload 再解析。
- `unique(user_id, theme_id, slot_id)` 是多存档的核心约束：同一用户同一主题下，`slot_id` 唯一标识一个存档槽位。
- 自动存档固定使用 `slot_id = 'autosave'`；手动新建的存档使用玩家输入生成的 slug（如时间戳或随机短 id），`slot_name` 单独存展示名，允许改名而不影响 `slot_id`。

## 5. 认证流程

- 首页新增"登录同步"入口（非强制）：未登录时游戏完全可玩，只是不同步；点击后弹出邮箱输入框，调用 Supabase `signInWithOtp({ email })` 发送 Magic Link。
- 玩家在任意设备打开邮件中的链接 → 回跳到本应用 → Supabase SDK 自动完成会话建立 → 触发一次"云端拉取"（见 §6）。
- 登录状态用 Supabase 客户端本地持久化 session 即可，不需要额外自建 token 存储。
- 登出：清除 Supabase session，本地 IndexedDB/localStorage 数据保留不动（登出不等于清空本地进度）。

## 6. 同步架构与时机

```
┌─────────────┐   每 30 秒写入   ┌──────────────┐
│  Game.ts    │ ───────────────▶│ IndexedDB     │  本地实时层，离线可玩
└─────────────┘                  └──────────────┘
       │
       │ 关键时机同步（见下）
       ▼
┌───────────────────┐
│ Supabase           │
│  - auth (magic link)
│  - table: saves     │  每存档一行，slot_id 支持多存档
│  - table: profiles  │  已解锁主题/徽章，替代 localStorage
└───────────────────┘
```

**触发云端同步的时机**（仅在已登录状态下生效）：
1. 进入某个存档槽位时（先尝试拉取云端最新版本，见下方冲突判断）
2. 退出园区回到首页时
3. 玩家点击手动保存按钮时（[Hud.tsx](../../../src/ui/Hud.tsx) 的 `onSave`）
4. 游玩过程中每 2～3 分钟一次后台上传
5. 页面 `beforeunload` 前尽力而为（best-effort，不保证送达，不阻塞卸载）

**未登录状态**：完全跳过云端逻辑，行为与现状一致（仅 IndexedDB）。

**同步元数据**：仅比较 `local.updatedAt` 与 `cloud.updatedAt` 的大小不足以判断是否冲突——本地在上次同步后又正常保存一次，`local.updatedAt` 自然会比 `cloud.updatedAt` 新，但这不是冲突。因此每个本地存档槽位除 `GameSave` 本体外，需额外记录一个同步元数据 `lastSyncedCloudUpdatedAt`（即"最近一次成功同步时，云端 `updated_at` 的值"，与 `GameSave.savedAt` 分开存储，不进入 `GameSave` schema 本身，避免污染存档结构和版本迁移）。

**进入存档时的拉取与比较逻辑**：
1. 读取本地 IndexedDB 中该 `slot_id` 的 `GameSave.savedAt` 与 `lastSyncedCloudUpdatedAt`。
2. 拉取云端该 `(theme_id, slot_id)` 行的 `updated_at`。
3. 三种情况：
   - 仅本地有 / 仅云端有 → 直接使用有的那份，另一侧无需确认，静默补齐（写入缺失的一侧），并写入 `lastSyncedCloudUpdatedAt`。
   - 云端 `updated_at` 等于本地记录的 `lastSyncedCloudUpdatedAt`（即云端自上次同步后未被其他设备更新过）→ 本地是唯一的更新来源，静默上传本地，无需确认。
   - 云端 `updated_at` **不等于**本地记录的 `lastSyncedCloudUpdatedAt`（即云端自上次同步后被其他设备更新过）：
     - 若本地 `GameSave.savedAt` 自上次同步后也发生了变化（即本地也有新进度）→ **真正冲突**，触发冲突弹窗（见下）。
     - 若本地自上次同步后没有新进度 → 云端是唯一的更新来源，静默拉取云端覆盖本地，并更新 `lastSyncedCloudUpdatedAt`。

**冲突弹窗**：展示双方关键指标对比后由玩家选择：

```
检测到两份不同步的进度，请选择保留哪一份：

┌─────────────────┬─────────────────┐
│ 本地（这台设备）    │ 云端（上次同步）   │
├─────────────────┼─────────────────┤
│ 保存时间：07-22 14:30 │ 保存时间：07-21 20:10 │
│ 金币：12,400        │ 金币：9,800         │
│ 设施数：18          │ 设施数：15          │
│ 游戏时长：3h20m     │ 游戏时长：2h50m     │
└─────────────────┴─────────────────┘
  [使用本地进度]        [使用云端进度]
```
选择后，被舍弃的一侧直接被覆盖（不保留副本），符合 §2 "不做历史版本回滚"的范围边界。

## 7. 多存档 UX

首页每个主题卡片从"单一存档状态"改为"存档列表"：

```
🗼 悉尼主题
  ├─ 📁 我的第一个乐园        🪙 12,400  上次游玩 2026-07-20
  ├─ 📁 悉尼海港扩建版        🪙 3,200   上次游玩 2026-07-18
  ├─ 📁 autosave（自动存档）  🪙 8,900   上次游玩 2026-07-22
  └─ ➕ 新建乐园
```

- 点击某个存档条目 → 加载该 `slot_id` 进入游戏。
- "新建乐园" → 要求输入 `slot_name`（或提供默认名如"新乐园 N"），生成新的 `slot_id`，创建空白存档。
- 每个非 `autosave` 槽位支持**改名**（只改 `slot_name`，`slot_id` 不变）与**删除**（本地 + 云端一并删除）。
- `autosave` 槽位不可删除/改名，语义与现有"重建乐园"一致（[ThemeSelectionScreen.tsx:79-106](../../../src/ui/ThemeSelectionScreen.tsx)的"继续/重建"逻辑保留，套用到 `autosave` 槽位上）。
- 未登录时，多存档功能本地同样可用（`GameSaveRepository` 本身按 `slotId` 存取，不依赖登录），只是不会跨设备。

## 8. 客户端改动面

原则：不推翻现有抽象，新增实现类，改动集中在组装层。

- **`SupabaseGameSaveRepository implements GameSaveRepository`**：新文件 `src/save/SupabaseGameSaveRepository.ts`，实现 `save/load/delete(slotId)`（接口定义见 [GameSaveRepository.ts:4-8](../../../src/save/GameSaveRepository.ts)），内部把 `slotId` 拆成 `theme_id + slot_id` 查询 `saves` 表。
- **`SyncingGameSaveRepository implements GameSaveRepository`**：新文件，组合 `IndexedDbGameSaveRepository` + `SupabaseGameSaveRepository`，内部实现 §6 的拉取/比较/冲突判断逻辑；未登录时退化为纯本地行为。冲突时通过回调/事件把双方摘要交给 UI 层弹窗，等待玩家选择后再继续。§6 提到的 `lastSyncedCloudUpdatedAt` 同步元数据由该仓库自行维护，存放在 IndexedDB 内一个独立的 `sync-metadata` objectStore（key 为 `slotId`），不侵入 `game-saves` objectStore 或 `GameSave` 类型本身。
- **`SupabasePlayerProfileRepository implements PlayerProfileRepository`**：新文件 `src/profile/SupabasePlayerProfileRepository.ts`，接口见 [PlayerProfileRepository.ts:7-10](../../../src/profile/PlayerProfileRepository.ts)。同样用一个组合仓库包住 `LocalStoragePlayerProfileRepository`。
- **`ThemeSaveManager.ts`**：`getThemeAutosaveSlot` 之外新增支持任意 `slotId` 的构造函数（如 `getThemeSlotId(themeId, slotId)`），以及**列出某主题下所有存档槽位**的能力——这需要仓库接口新增一个 `list(themeId): Promise<SaveSlotSummary[]>` 方法（`GameSaveRepository` 接口需要扩展这一个方法，IndexedDB 实现用 cursor 遍历 objectStore，Supabase 实现用 `select * where theme_id = ?`）。
- **`Game.ts`**：`autosaveElapsed >= 10` 改为 `>= 30`（[Game.ts:726](../../../src/game/Game.ts)）；构造函数继续接受注入的 `saveRepository`，改为默认注入 `SyncingGameSaveRepository` 而非裸的 `IndexedDbGameSaveRepository`（[Game.ts:108](../../../src/game/Game.ts)）。
- **`App.tsx`**：
  - 新增登录状态与邮箱输入 UI（Magic Link 触发/回跳处理）。
  - `saveStatuses: Record<themeId, ThemeSaveStatus>` 改为 `Record<themeId, SaveSlotSummary[]>`，`ThemeSelectionScreen` 需要相应改造 props 与渲染（[ThemeSelectionScreen.tsx:10-19](../../../src/ui/ThemeSelectionScreen.tsx)）。
  - 新增新建/改名/删除存档槽位的处理函数，接入 `SyncingGameSaveRepository`。
  - 新增冲突弹窗组件，订阅 `SyncingGameSaveRepository` 抛出的冲突事件。
- **配置**：新增 `.env` 支持 `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`（前端可暴露的 publishable key，不是 service role key），未配置时（如本地未接入）整个 Supabase 相关逻辑应静默禁用、回退纯本地模式，不能导致应用崩溃。

## 9. 存档迁移兼容性

- 云端 `saves.payload` 存的是完整 `GameSave`，本身带 `version` 字段。拉取后必须经过现有 `migrateGameSave`（[GameSaveMigration.ts](../../../src/save/GameSaveMigration.ts)）流程再进入游戏，与本地 IndexedDB 读取路径完全一致，不允许绕过。
- `SupabaseGameSaveRepository.load()` 的实现应直接复用 `migrateGameSave`，保持与 `IndexedDbGameSaveRepository.load()`（[GameSaveRepository.ts:63-69](../../../src/save/GameSaveRepository.ts)）同样的行为约定。

## 10. 错误处理与降级

- Supabase 请求失败（网络错误、未认证、限流等）：不阻塞游戏本身的保存/加载流程，本地 IndexedDB 读写永远优先成功；云端同步失败只记录一次性提示（如"云同步失败，下次会重试"），不重试风暴、不弹窗打断玩家。
- 未配置 Supabase 环境变量：整个云同步/登录入口在 UI 上不显示，等同于功能开关关闭。
- Magic Link 邮件未收到/链接过期：走 Supabase 标准报错回传，前端展示"链接已过期，请重新发送"，不做自定义重试算法。

## 11. 验收标准

- [ ] 未登录时，游戏行为与当前版本完全一致（本地 IndexedDB 存取、单主题多存档可用）。
- [ ] 登录后，在设备 A 创建/修改存档，设备 B 登录同一账号后能看到并加载到该存档（允许有限的同步延迟，不要求实时）。
- [ ] 同一主题下可以创建至少 2 个手动存档槽位 + 1 个自动存档槽位，三者互不覆盖，首页可分别加载。
- [ ] 存档槽位支持改名与删除，删除后本地与云端都不再出现该槽位。
- [ ] 人为制造"双端都比对方新"的场景时，能正确弹出冲突对比框，且选择任一侧后不会导致数据损坏或应用崩溃。
- [ ] 断网状态下打开应用仍可正常游玩、本地存档正常读写，恢复联网后能自动补齐同步（无需手动触发）。
- [ ] 旧版本（云端未接入前）产生的本地存档，登录后能被正确迁移识别并可选择上传到云端，不因新增字段报错。

## 12. 交给 Codex 的实现建议顺序

1. Supabase 项目建表（§4）+ RLS 策略，确认策略生效（无法越权读取他人存档）。
2. `SupabaseGameSaveRepository` / `SupabasePlayerProfileRepository`（先不接同步逻辑，只保证基本 CRUD 正确，可复用现有 repository 的单元测试模式，如 [GameSaveRepository.test.ts](../../../src/save/GameSaveRepository.test.ts)）。
3. `GameSaveRepository` 接口新增 `list(themeId)` 方法，两个实现（IndexedDB + Supabase）都补上。
4. `SyncingGameSaveRepository`（本地优先 + 关键时机同步 + 冲突检测，先不做 UI，先用回调/Promise 暴露冲突信息）。
5. Magic Link 登录 UI + Supabase Auth 接入。
6. 首页多存档列表 UI + 新建/改名/删除交互。
7. 冲突对比弹窗 UI，接入 `SyncingGameSaveRepository` 的冲突回调。
8. `Game.ts` 自动存档间隔 10→30 秒调整，`saveRepository` 默认实现切换。
9. 端到端验证 §11 全部验收项。
