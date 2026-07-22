# 云存档同步与多乐园设计（Supabase）

> 状态：方案已确认，阶段 A～E 改造执行中
>
> 评审日期：2026-07-22
>
> 文档边界：本文记录产品语义、同步协议、安全边界和验收门槛；实际进度以关联实施计划为准
>
> 关联代码：`src/save/`、`src/profile/`、`src/app/App.tsx`、`src/game/Game.ts`、`src/ui/ThemeSelectionScreen.tsx`

## 1. 结论摘要

初稿方向“本地优先 + Supabase + 冲突不静默覆盖”是正确的，但不能直接进入实施。以下问题若不先收敛，最容易造成真实的数据丢失或跨账号数据串用：

1. **“自动存档”与“存档槽位”概念混淆**：当前 `Game` 会持续保存正在游玩的槽位，因此正确产品模型是“一个槽位代表一个乐园，每个乐园都自动保存”，而不是额外展示一个名为 `autosave` 的乐园。
2. **时间戳不足以承担并发控制**：`savedAt` 是客户端时间，`updated_at` 只说明服务器最后写入时间；两者都不能证明一次上传基于哪个云端版本。
3. **普通 upsert 会覆盖并发进度**：同步写入必须携带 `base_revision`，只允许更新仍处于该 revision 的云端行；失败后进入冲突流程。
4. **删除不是普通 CRUD**：离线设备可能把已删除乐园重新上传，必须用可同步的墓碑记录（tombstone），不能立刻硬删除所有痕迹。
5. **本地数据缺少账号命名空间**：用户 A 登出后用户 B 登录，不能默认看到或上传 A 的缓存；游客存档导入账号也必须显式确认。
6. **持久化层不应等待 UI 决策**：Repository 只负责存取；同步编排、冲突状态和玩家选择应由独立 `SaveSyncService` 管理。
7. **10 秒改 30 秒没有证据**：本地保存频率与云端同步频率是两件事。在性能数据证明有必要前，保留现有 10 秒本地回滚窗口。
8. **玩家护照不能直接“最后写入者胜”**：当前数组字段都是单调累积数据，应做集合并集；`lastPlayedThemeId` 才按较新的客户端记录选择。

因此，本方案建议**有条件通过**：先接受本文修订后的协议和门槛，再拆分实施计划；不建议按初稿中的 `SyncingGameSaveRepository + 时间戳比较 + 普通 upsert` 直接开发。

## 2. 背景与已核实基线

- `GameSave` 当前版本为 V5，存档通过 `migrateGameSave()` 迁移和校验。
- `IndexedDbGameSaveRepository` 使用 IndexedDB 数据库 `sydney-junior-park-manager`、object store `game-saves`，按字符串 `slotId` 存取。
- 当前主题槽位固定为 `park:{themeId}:autosave`；悉尼还兼容旧键 `autosave`。
- `Game.fixedUpdate()` 每 10 秒调用一次 `saveGame()`；`persistCurrentGame()` 保存传入 `Game` 的当前 `saveSlotId`。
- `App` 负责组装 `IndexedDbGameSaveRepository` 并传给 `Game`；`Game` 不应自行决定云同步实现。
- 首页当前每主题只读取一个存档，退出按钮直接卸载游戏，尚无“先完成本地保存再退出”的等待流程。
- `PlayerProfile` V1 存在 `localStorage`，其中 `unlockedThemeIds`、`badges`、`passportStamps` 都是可做集合并集的累积字段。
- 项目当前无 Supabase SDK、环境变量、后端目录或远端项目配置。

## 3. 目标、非目标与不变量

### 3.1 目标

- 未登录时支持本地多乐园，离线始终可玩。
- 登录后在多设备之间同步乐园与玩家护照。
- 并发修改、删除、旧客户端和网络失败时，不静默丢失有效进度。
- 云功能未配置或不可用时，不破坏本地存档能力。

### 3.2 非目标

- 多人共同经营、公开分享存档。
- 任意历史版本浏览和长期回滚。
- 实时同步游戏画面或每次本地保存都上传云端。
- OAuth、后台管理面板、复杂持久化任务队列。
- 自动合并两份 `GameSave` 的设施、道路、游客等领域对象。

### 3.3 必须始终成立的不变量

1. **本地保存成功不依赖网络、登录态或云端成功。**
2. **一个乐园只有一个稳定 UUID；改名不改变身份。**
3. **乐园的 `themeId` 创建后不可改变。**
4. **任何云端覆盖都必须基于已知 revision；未知基线不得静默覆盖。**
5. **较新客户端可以迁移旧存档；旧客户端不得覆盖无法理解的新版本存档。**
6. **登录账号之间的本地列表默认隔离；游客数据只在确认后导入账号。**
7. **玩家解决冲突前，至少保留两份候选 payload；选择动作失败不得丢掉任一候选。**

## 4. 产品模型：多乐园，而不是“多个手动存档”

### 4.1 乐园槽位

每条 `SaveSlot` 表示一个独立乐园：

```ts
interface SaveSlotIdentity {
  id: string // UUID，在本地创建并在云端沿用
  themeId: string
  name: string
}
```

- 进入任一乐园后，本地自动保存始终写回该乐园的 UUID。
- “保存”按钮表示立即保存当前乐园，不创建新槽位。
- “新建乐园”才创建新 UUID 和初始存档。
- 所有乐园均支持改名、删除；UI 不展示技术名称 `autosave`。
- 现有 `park:{themeId}:autosave` 在 IndexedDB 升级时迁移为该主题的“默认乐园”，分配 UUID，并记录一次性迁移标记；不得删除旧记录后才写入新记录。

### 4.2 首页交互

```text
悉尼主题
├─ 我的第一个乐园      🪙 12,400  2026-07-20
├─ 悉尼海港扩建版      🪙  3,200  2026-07-18
└─ ＋ 新建乐园
```

- 点击乐园：先从本地立即读取并展示摘要；若已登录，完成同步预检后再启动游戏。网络不可用时明确降级为本地版本并允许进入。
- 云端出现仅云端乐园：先进入本地列表，下载完成后才允许游玩。
- 重建乐园：是危险操作，应创建一份新的初始 payload 并推进 revision；确认文案需说明旧进度会被覆盖。
- 删除乐园：先二次确认，再写本地墓碑；云端失败时显示“待同步删除”，不能显示为删除已完全完成。
- 退出园区：先等待一次本地保存完成，再卸载 `Game`；云端上传可以后台继续，不阻塞返回首页。

## 5. 本地数据模型与账号隔离

IndexedDB 升级后至少包含：

```ts
interface LocalSaveRecord {
  ownerScope: string // guest:{installationId} | user:{userId}
  id: string
  themeId: string
  name: string
  payload: unknown | null
  payloadHash: string | null
  savedAt: string | null
  deletedAt: string | null
  dirty: boolean
  baseCloudRevision: number | null
  baseCloudHash: string | null
  lastSyncErrorCode: string | null
}
```

建议使用复合主键 `[ownerScope, id]`，并为 `[ownerScope, themeId]` 建索引。同步元数据与 payload 可以同表原子更新，避免“存档写成功但同步元数据写失败”造成伪冲突；若仍拆 store，则相关更新必须在同一个 IndexedDB transaction 内完成。

账号边界：

- 未登录时只显示 `guest:{installationId}`。
- 登录后只显示 `user:{userId}`，不会自动显示其他账号缓存。
- 首次登录若发现游客乐园，弹出“导入本机游客乐园”选择；默认不导入。
- 导入采用复制：始终生成新的账号内 UUID 后写入当前账号 scope，游客原件保留，直到玩家明确清理。这样同一游客乐园先后导入不同账号时不会争用同一个云端主键。
- 登出只切换 scope，不清空数据；另提供“清除此账号在本机的数据”操作。
- 该隔离只防止应用层误串号，不等同于抵御能读取浏览器存储的本机攻击者；敏感终端仍需浏览器/系统账号隔离。

## 6. 云端数据模型

以下 SQL 是设计约束示例，正式实施时必须通过 migration 生成、在真实 Supabase 项目验证，并以当时官方文档为准。

```sql
create table public.game_saves (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  theme_id text not null check (length(theme_id) between 1 and 64),
  slot_name text not null check (length(slot_name) between 1 and 80),
  payload jsonb,
  payload_hash text,
  save_version integer,
  summary jsonb,
  revision bigint not null default 1 check (revision > 0),
  saved_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint game_saves_payload_state_check check (
    (deleted_at is null and payload is not null and payload_hash is not null and save_version is not null)
    or
    (deleted_at is not null and payload is null)
  )
);

create index game_saves_user_theme_idx
  on public.game_saves (user_id, theme_id, updated_at desc);

create table public.player_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  profile_version integer not null,
  revision bigint not null default 1 check (revision > 0),
  client_saved_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

设计说明：

- UUID 由客户端生成，离线创建后无需换 ID；`slot_name` 只用于展示。
- `summary` 只服务列表页，避免拉取完整 payload；payload 仍是恢复游戏的唯一事实来源。
- `saved_at` / `client_saved_at` 只用于展示和辅助判断，不能作为并发控制条件。
- `updated_at` 必须由数据库触发器维护，不能信任客户端传值。
- 更新触发器必须把 `revision` 设置为 `old.revision + 1`，不能接受客户端自行指定的新 revision。
- 更新触发器必须拒绝修改 `id`、`user_id` 和 `theme_id`，落实乐园身份与主题不可变约束。
- 删除写墓碑：`deleted_at` 非空并清空 payload。V1 不做自动硬删除；后续若加清理任务，保留期必须覆盖受支持设备的最长离线时间。
- 列表查询只选择身份、名称、summary、版本、revision、时间和删除状态，不使用 `select('*')`。
- V1 客户端 payload 体积预算为 1,000,000 字节；超限必须在本地保存成功后给出明确云同步错误。每账号槽位上限在真实使用数据形成后再收敛，不能以静默删档代替配额提示。

## 7. RLS、授权与认证

### 7.1 数据访问

- `public.game_saves` 和 `public.player_profiles` 必须启用 RLS。
- V1 只给 `authenticated` 角色显式授予需要的 `select, insert, update`；不给 `anon` 表权限，也不给客户端 `delete` 权限。用户删除通过 UPDATE 写墓碑，未来硬清理由受控的服务端任务执行。
- SELECT、INSERT、UPDATE 分开写 policy；全部带 `to authenticated` 和 `(select auth.uid()) = user_id` 所有权判断。
- UPDATE 同时包含 `using` 与 `with check`；并保留 SELECT policy，否则 RLS 下更新可能匹配不到行。
- 前端只使用 Supabase URL + publishable key，严禁 service role/secret key。
- RLS 是行隔离，GRANT 是对象访问，两者都要配置并分别验证。

### 7.2 Magic Link

- 使用 `signInWithOtp({ email, options: { emailRedirectTo } })`。
- 本地、预览、生产 URL 都必须加入 Supabase Auth 允许的 Redirect URLs；回跳路径固定，例如 `/auth/callback`。
- UI 文案避免泄露邮箱是否已注册；发送按钮有冷却时间，错误可重试但不循环发送。
- 监听认证状态变化只负责切换账号 scope 和触发同步，不在回调中直接覆盖当前游戏。
- 多标签页收到相同 auth 事件时，同一乐园只能有一个同步写入者。

## 8. 同步协议

### 8.1 两种版本

- `save_version`：payload schema 版本，决定客户端能否解析和迁移。
- `revision`：云端该乐园的并发版本，每次写入加 1，决定本次更新是否仍基于同一云端状态。

两者不可混用。

### 8.2 内容哈希

对规范化序列化后的 payload 计算 `payloadHash`：

- 判断规范化后的完整 payload 是否真实变化，避免只因 JSON 键顺序或云端元数据变化产生无意义冲突。
- 校验上传/下载内容与元数据一致。
- 哈希不是安全签名，不替代 RLS 和输入校验。

实现计划必须明确规范化算法；在算法稳定前不得用普通 `JSON.stringify()` 的偶然键顺序作为跨版本协议。

### 8.3 上传：比较并交换（CAS）

1. 本地保存先成功落盘，并把记录标记为 `dirty`。
2. 若云端不存在该 UUID，尝试 INSERT revision 1。
3. 若本地 `baseCloudRevision = N`，执行带条件的 UPDATE：`id = ? and revision = N`。
4. 数据库触发器生成 revision `N + 1`、服务器 `updated_at`，客户端读取返回行。
5. 恰好更新 1 行才算成功；本地原子写入新 revision/hash 并清除 `dirty`。
6. 更新 0 行时重新拉取云端元数据；不得直接 upsert 覆盖，进入 §8.5 决策。

首个 INSERT 可以用原子 `insert ... on conflict` 处理竞争，但冲突后的 UPDATE 仍必须走 CAS，不能用无条件 upsert。

### 8.4 下载

1. 先拉列表元数据，不下载所有 payload。
2. 仅云端 revision/hash 与本地基线不同，且确实需要展示或进入时，才下载 payload。
3. 下载后先校验结构、主题、hash 和兼容性，再写入本地临时记录。
4. 校验全部通过后，单事务替换正式本地记录。

### 8.5 冲突判定矩阵

| 本地状态 | 云端相对基线 | 动作 |
|---|---|---|
| 无本地记录 | 有有效云端记录 | 下载并建立本地基线 |
| 有 dirty 本地 | 云端 revision 未变 | CAS 上传 |
| 本地未变 | 云端 revision 已变 | 校验后下载覆盖本地 |
| 本地与云端 hash 相同 | revision 不同 | 接受云端 revision，清除伪冲突 |
| 本地 dirty | 云端 revision 已变且 hash 不同 | 真冲突，等待玩家选择 |
| 本地有效记录 | 云端为更新后的墓碑 | 本地未变则删除；本地已变则按“删除 vs 保留”冲突处理 |
| 本地墓碑 | 云端 revision 未变 | CAS 上传墓碑 |
| 本地墓碑 | 云端已被其他设备修改 | “删除 vs 保留”冲突 |
| 云端 `save_version` 高于客户端支持版本 | 任意 | 禁止覆盖，提示升级客户端 |

### 8.6 冲突解决

冲突 UI 显示：设备来源、保存时间、游戏时长、金币、设施数、存档版本；时间必须标明“仅供参考”。动作包括：

- 使用本机版本：基于最新云端 revision 做一次 CAS 覆盖。
- 使用云端版本：校验后覆盖本地。
- 保留两份：复制本机候选为新 UUID/名称，再接受云端原 UUID。**这是默认推荐动作。**
- 暂不处理：保留冲突状态，允许返回列表，但不应继续在同一冲突槽位上产生更多覆盖写入。

玩家确认前，两份候选都必须可恢复。即使产品不提供长期历史版本，也应把被替换候选放入本地短期恢复区，至少保留到下一次成功同步；实现计划再确定容量和清理策略。

### 8.7 同步时机与单写者

- 启动/恢复登录：同步列表元数据。
- 进入乐园前：同步该乐园；若离线则直接使用本地。
- 游戏中：本地仍每 10 秒保存；云端按 2～3 分钟节流上传 dirty 记录。
- 点击保存：立即本地保存，并请求一次云同步；云失败不影响“本地已保存”结果。
- 退出园区：等待本地保存，随后请求云同步。
- `pagehide` / `visibilitychange`：只做 best-effort 调度，不把 `beforeunload` 异步请求当作可靠保障。
- 同一浏览器同一账号同一乐园只允许一个活动写入者；优先使用 Web Locks，缺失时用 `BroadcastChannel` 心跳降级。第二个标签页应拒绝进入或只读，而不是并行保存。

失败后不做高频重试；下一次上述同步时机再尝试，并使用指数退避和随机抖动限制连续请求。V1 不要求持久化通用任务队列，但 `dirty`、墓碑、revision 和错误码必须持久化，否则刷新页面后无法恢复同步意图。

## 9. 玩家护照同步

玩家护照与乐园存档使用相同 revision/CAS 原则，但冲突策略不同：

- `unlockedThemeIds`、`badges`、`passportStamps`：集合并集后排序/去重。
- `lastPlayedThemeId`：选择 `client_saved_at` 较新的候选；相同时间时使用确定性规则。
- 合并结果经过 `validatePlayerProfile()` 后，再基于最新 revision 上传。
- 未来若出现可撤销字段，不得沿用集合并集，需为该字段单独定义协议。
- 云端 payload 必须有 `profile_version`；新版本客户端迁移后再写回，旧版本客户端不得降级覆盖。

## 10. 客户端职责拆分

```text
React UI / App orchestration
├─ AuthSessionController       登录、scope 切换、游客导入
├─ SaveSyncService             同步状态机、CAS、冲突编排、节流
├─ SaveSlotService             新建、改名、删除、重建、列表摘要
├─ LocalGameSaveRepository     IndexedDB，本地事实来源
├─ CloudGameSaveGateway        Supabase Data API，只做远端 I/O
└─ PlayerProfileSyncService    护照合并与同步
```

- `GameSaveRepository` 保持纯本地核心接口；不要让 `save()` 等待网络或 UI 冲突选择。
- 列表、改名、墓碑、同步元数据不应硬塞进现有三方法接口，可新增明确的 `LocalSaveSlotRepository`。
- `CloudGameSaveGateway` 不是 `GameSaveRepository` 的等价替代，因为它暴露 revision、条件更新、列表元数据和墓碑语义。
- `Game` 继续通过构造参数接收当前乐园的本地 repository/slot ID；Supabase 组装与同步触发留在 `App`/service 层。
- UI 统一展示 `local-only / synced / syncing / pending-delete / conflict / error / incompatible` 状态。

## 11. 迁移与兼容策略

迁移分两层，顺序不能颠倒：

1. **本地容器迁移**：IndexedDB schema 升级、旧字符串槽位转 UUID、账号 scope 和同步元数据初始化。先复制并验证，再删除旧键；迁移可重复执行且不会产生重复乐园。
2. **payload 迁移**：下载或本地读取后调用既有 `migrateGameSave()`，再做主题级 `migrateSaveForTheme()`。

兼容规则：

- 旧 payload → 当前客户端：迁移、验证、生成新 hash；是否上传由同步状态决定。
- 当前 payload → 当前客户端：验证后使用。
- 新于当前客户端的 payload：保留原始数据，禁止载入和覆盖，提示升级。
- 迁移或验证失败：标记 `incompatible/error`，保留原始记录并提供诊断信息，不创建“空白乐园”覆盖它。
- `save_version` 必须与 payload 内 `version` 一致；不一致视为损坏或协议错误。

## 12. 错误、状态与可观测性

### 12.1 玩家可见语义

- “已保存到本机”与“已同步到云端”分开显示，不能用一个“保存成功”混淆两者。
- 网络/限流/会话过期：保留 dirty 状态，给非阻断提示。
- 权限/RLS/协议/校验错误：标为不可自动重试，记录稳定错误码并提示重新登录或升级。
- 删除失败：显示“待同步删除”，不能让已删除乐园悄悄重新出现。

### 12.2 最小诊断字段

日志不得包含完整 payload、邮箱或 token。至少记录：操作类型、slot UUID 后 6 位、owner scope 类型、base/current revision、payload size、耗时、结果码和冲突原因。开发环境应提供同步状态调试面板或结构化日志。

## 13. 分阶段交付建议

产品上可以把“云同步 + 多乐园”作为一个版本目标，但工程上不得一次性替换：

1. **阶段 A——本地多乐园与安全迁移**：UUID、列表、当前槽位自动保存、改名/重建/删除、退出前本地保存；完全不接云。
2. **阶段 B——Supabase 基础设施与认证**：migration、触发器、GRANT、RLS、Magic Link、账号 scope；先用独立测试数据验证。
3. **阶段 C——单向云备份试运行**：列表、上传、下载、版本拒绝和状态展示；默认不做无条件覆盖。
4. **阶段 D——双向同步**：CAS、墓碑、冲突矩阵、保留两份、短期恢复区、多标签单写者。
5. **阶段 E——玩家护照同步与完整 E2E**：集合合并、跨设备、离线恢复、安全回归。

每阶段保持本地模式可运行，并用功能开关控制云入口。阶段验收通过后再进入下一阶段。

## 14. 验收清单

### 14.1 本地与迁移

- [ ] 未配置 Supabase 时，本地多乐园完整可用且应用不报错。
- [ ] 同一主题可创建至少 3 个乐园，各自自动保存且互不覆盖。
- [ ] 现有主题 autosave 安全迁移成“默认乐园”，重复启动不重复迁移。
- [ ] 点击退出后最后一次本地保存完成；强制刷新最多损失当前约定的 10 秒进度窗口。
- [ ] 改名不改变 UUID；重建与删除都有明确确认和可测试结果。

### 14.2 同步与冲突

- [ ] A 设备上传后，B 设备能在列表看到摘要并按需下载完整 payload。
- [ ] 双端基于同一 revision 修改时，只有一个 CAS 更新成功，另一个进入冲突，不发生静默覆盖。
- [ ] 冲突选择本机、云端、保留两份三条路径均不会丢失未选择前的候选。
- [ ] 离线删除后恢复联网能同步墓碑；旧离线设备不会让乐园静默复活。
- [ ] 内容相同但 revision 不同不会产生无意义冲突。
- [ ] 云端版本高于客户端时，旧客户端拒绝覆盖并提示升级。
- [ ] 页面刷新、网络抖动、限流后 dirty/墓碑状态仍在，下次时机可继续同步。
- [ ] 两个标签页不能同时写同一账号的同一乐园。

### 14.3 账号与安全

- [ ] A 登出、B 登录后，B 默认看不到也不会上传 A 的本地缓存。
- [ ] 游客乐园只有在明确确认后才导入当前账号。
- [ ] `anon` 无法访问两张业务表；已认证用户无法 SELECT/INSERT/UPDATE 他人的行，且客户端角色对业务表没有 DELETE 权限。
- [ ] UPDATE 不能把 `user_id` 改成他人；RLS 和 GRANT 均有真实匿名/双用户验证。
- [ ] 前端产物和源码中不存在 service role/secret key。
- [ ] Magic Link 在本地、预览、生产允许的回跳 URL 上均可完成会话建立。

### 14.4 护照、容量与回归

- [ ] 双端护照的解锁、徽章、印章做并集且不回退，最后游玩主题选择稳定。
- [ ] 超过 payload/槽位预算时，本地仍保存成功，云同步给出清晰错误。
- [ ] `format:check`、`typecheck`、`lint`、单元/集成测试、build 全部通过。
- [ ] Playwright 使用单 worker 验证未登录、本地多乐园、登录、跨上下文同步、冲突与退出保存。
- [ ] 至少在真实浏览器手工验证一次 Magic Link 和断网恢复，不只依赖 mock 测试。

## 15. 进入实施计划前必须确认的决策

以下五项确认后即可写下一步改造计划：

1. 接受“**一个乐园一个 UUID，每个乐园都自动保存**”，取消 UI 中特殊 `autosave` 槽位。
2. 本地自动保存暂时维持 **10 秒**；云同步独立节流为 2～3 分钟，后续用性能数据再决定是否调整。
3. 接受基于 **revision + payload hash + CAS** 的同步协议，不用客户端时间戳判定并发。
4. 接受**墓碑删除、账号 scope 隔离、游客导入确认、多标签单写者**作为 V1 数据安全门槛。
5. 接受工程分 A～E 阶段落地，整体功能验收完成后再默认开启云同步入口。

## 16. 参考依据

- [Supabase JavaScript `signInWithOtp`](https://supabase.com/docs/reference/javascript/auth-signinwithotp)：Magic Link 支持 `emailRedirectTo`。
- [Supabase Auth Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)：回跳 URL 必须列入允许列表。
- [Supabase Securing your API](https://supabase.com/docs/guides/api/securing-your-api)：GRANT 与 RLS 是两层独立控制，应遵循最小权限。
- [Supabase Securing your data](https://supabase.com/docs/guides/database/secure-data)：前端可使用 publishable key，service role/secret key 不能暴露。
- [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)：policy 应指定 `to authenticated`；UPDATE 同时使用 `using` 与 `with check`，并需要 SELECT policy。
- [PostgreSQL `INSERT ... ON CONFLICT`](https://www.postgresql.org/docs/current/sql-insert.html#SQL-ON-CONFLICT)：首次插入采用原子冲突处理，避免“先查后写”竞态。
