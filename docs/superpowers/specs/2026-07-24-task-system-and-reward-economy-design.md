# 任务系统与奖励经济 · 设计文档

> 状态：已评审方向，待分期实施
> 日期：2026-07-24
> 关联：[天气魔法+快乐星经济](./2026-07-23-weather-magic-and-happy-star-economy-design.md) · [设施与主题内容扩充-规划方案](../../design/specs/设施与主题内容扩充-规划方案.md) · [儿童向UI组件规范](../../design/specs/儿童向UI组件规范.md)

---

## 1. 背景与目标

现状：
- `TutorialMissionSystem`（[TutorialMissionSystem.ts](../../../src/domain/missions/TutorialMissionSystem.ts)）其实是一个**通用的指标驱动任务引擎**（目标 = `metric + target`），但只被当作**线性新手教程**使用，教程一过即无任务。
- 快乐星只在教程期一次性发放，天气魔法（已上线）缺乏可持续的星星产出。
- 快乐星存在**双计数器**：`ProgressionSystem.happyStars` 与 `TutorialMissionSystem.happyStars` 平行累加（天气魔法最终审查已记录此隐患）。

目标：把任务引擎从「线性教程」升级为**支持多分类、可重复、可扩展的任务系统**，并配一套**统一奖励机制**，让任务成为快乐星与金币的**可持续产出**来源，形成「产出→消耗（天气魔法/解锁）」的健康循环，同时为中后期提供收集与长期目标。

设计原则：
1. **演进而非重写**——保留已验证的指标驱动内核，加维度、不推倒。
2. **数据驱动可扩展**——后续新增建筑/游乐设施/装饰/主题区应**自动进入任务与成就**，无需逐一改任务清单（见 §4）。
3. **儿童友好**——少量核心资源、失败可恢复、即时正反馈、可视进度。
4. **跨主题复用**——通用任务内核自带，主题签名任务随主题包。

---

## 2. 核心架构：泛化为 `TaskSystem`

把 `TutorialMissionSystem` 泛化为 `TaskSystem`，保留 `metric + target` 内核，扩展任务模型：

```ts
type TaskCategory = 'tutorial' | 'daily' | 'achievement' | 'collection'

interface TaskReward {
  happyStars?: number
  coins?: number
  unlockFacilityIds?: readonly string[]
  unlockDecorationIds?: readonly string[]   // 新增：解锁装饰
  badgeId?: string                          // 新增：徽章/收集册（Phase 4）
}

interface TaskObjective {
  id: string
  label: string
  metric: MissionMetric
  target: number
  progress?: 'fraction' | 'level'
}

interface TaskDefinition {
  id: string
  category: TaskCategory        // 新增
  title: string
  rewardLabel: string
  reward: TaskReward
  objectives: readonly TaskObjective[]
  repeatable?: 'daily'          // 新增：每日刷新
  requires?: { happyStars?: number; parkLevel?: number }  // 新增：解锁门槛（成就/收集阶梯）
  tier?: number                 // 新增：成就分档（同组递进）
}
```

- **一次性任务**（tutorial/achievement/collection）：沿用 `completed` 集合。
- **每日任务**（`repeatable:'daily'`）：游戏日边界（`floor(elapsedGameSeconds / dayLengthSeconds)` 变化）→ 重置当日完成状态并重新生成当日任务（见 §3.2）。
- **向后兼容**：旧存档任务无 `category` 时缺省 `tutorial`；现有悉尼/广州/巴黎教程数据迁移为 `category:'tutorial'`，其余字段不变。

### 2.1 星星来源统一（顺带修双计数器）

`ProgressionSystem` 成为快乐星**唯一权威**：累计获得 `happyStars`、`spentHappyStars`、可用余额都在此。新增：

```ts
ProgressionSystem.grantReward(reward: TaskReward): void  // 统一发奖入口（星/币/解锁/徽章）
```

`TaskSystem` **不再持有自己的 happyStars 计数器**；任务完成时由 `Game` 调用 `progressionSystem.grantReward(task.reward)`。教程「累计 N 颗快乐星星」这类以 happyStars 为达成指标的任务，改为由 `Game` 用 `progressionSystem.getSnapshot().happyStars`（累计值，单调）同步进 `MISSION_METRICS.happyStars`。双计数器消除。

---

## 3. 四个任务分类（内容做丰富、多元）

### 3.1 🎓 教程引导（tutorial，保留）
线性、一次性；现有新手引导迁入。奖励：金币 + 少量星 + 首批设施解锁。UI 仍走现有顶部任务卡（渐进呈现）。

### 3.2 📅 每日任务（daily）——用「模板池 + 每日抽取」做丰富
不写死具体任务，而是维护一个**参数化模板池**；每个游戏日用**日索引作种子**确定性抽取 K 个（默认 3 个），参数从**当前主题可用目录**绑定（这样新增设施/装饰自动进入池子，见 §4）。模板池（首发，逐步扩充）：

| 模板 | 目标指标 | 示例 |
|---|---|---|
| 接待客流 | 当日新增游客数 | 今日接待 20 位游客 |
| 建造设施 | 当日建造设施数 | 今日建造 3 个设施 |
| 建造装饰 | 当日建造装饰数 | 今日摆放 5 个装饰 |
| 游乐乘坐 | 当日游乐设施乘坐次数（聚合） | 今日完成 15 次游乐乘坐 |
| 保持清洁 | 清洁度阈值维持 | 让清洁度保持在 85% 以上 |
| 经营收入 | 当日收入金币 | 今日赚取 500 金币 |
| 施法体验 | 当日施法/事件次数 | 今日施展一次天气魔法 |
| 指定设施 | 当日建造/使用某随机可用设施 | 今日建造 1 座{随机可用设施} |

奖励：⭐×1 + 少量金币；完成全部当日任务给一个小额「全清奖励」（⭐）。

### 3.3 🏆 成就/里程碑（achievement）——分组、分档、聚合驱动
一次性、可分档（`tier`），全部建立在**聚合指标**上（§4），随内容自动可达：

- **客流**：累计游客 100/500/2000；同时在园 10/30/60。
- **建造**：建造设施总数 5/15/30；装饰总数 10/50；道路长度 20/80。
- **运营**：累计金币收入 1k/10k/50k；完成维修 5/20/50。
- **体验**：首次下雨/下雪/彩虹；首次施展天气魔法；体验随机事件 3/10 次。
- **多样性**：建造过全部设施类型；摆放过全部装饰类型（随新增内容动态扩容目标，见 §4）。
- **收集**：建成 1/3/全部 主题区（与 §3.4 联动）。

奖励：⭐（按 tier 递增 1→3）+ 徽章（Phase 4）。

### 3.4 🧩 主题区收集（collection）——每主题区一条，签名内容驱动
以 `zoneFormed:{zonePackId}`（指标已存在）触发。每个主题区一条收集任务；集齐一城全部签名区给「大奖」。奖励：⭐ + 解锁该区**签名装饰** + 徽章。新增主题区→自动新增一条收集任务（§4）。

---

## 4. 扩展性设计（后续会新增大量建筑/设施——必须自动纳入）

核心：**任务不绑定具体 id，尽量绑定「聚合指标」与「运行时目录」**，让新内容零改动接入。

1. **聚合/汇总指标**（新增，与现有具体指标并行记录）：
   - `facility:built:any`、`facility:used:any`、`decoration:built:any`
   - 按设施品类：`facility:built:category:{ride|shop|public}`、`facility:used:category:ride`
   - `economy:coins-earned`（累计收入）、`road:length`、`visitor:cumulative`、`visitor:concurrent-peak`
   - 天气体验：`weather:experienced:{rain|snow|rainbow}`、`weather:magic-cast`
   新设施/装饰在建造/使用时**自动累加**对应聚合指标——成就与每日「聚合类」任务无需改动即可纳入。

2. **每日模板参数化**：「指定设施」类模板运行时从 `theme` 的**当前可用设施/装饰目录**抽取参数；新增内容自动进入候选池。

3. **多样性成就动态目标**：「建造过全部设施类型」的 `target` = 运行时主题目录条数；新增设施→目标自动+1（存档记录已达成集合，去重）。

4. **主题区收集自动生成**：遍历 `theme` 的 `zonePacks` 生成收集任务；新增 zonePack 自动新增任务。

5. **数据组织**：通用任务（内核自带，跨主题复用）+ 主题签名任务/收集（随主题包），沿用现有「每主题一个任务数据文件」的模式扩展；聚合指标记录集中在 `Game` 的既有埋点处扩展，不散落。

---

## 5. 奖励机制细节

- **统一入口** `ProgressionSystem.grantReward(reward)`：加 `happyStars`（累计，单调）、加 `coins`（经济系统）、`unlockFacilityIds`/`unlockDecorationIds`（单调解锁）、记录 `badgeId`。
- **发奖去重**：一次性任务用任务 id 去重；每日任务按「日索引+任务 id」去重，防止同日重复领。
- **数值基调（保守初值，后续调）**：每日单条 ⭐×1 + 20~50 金币；每日全清 +⭐×1；成就 ⭐×1~3（按 tier）；主题区收集 ⭐×2~3 + 装饰解锁。金币保持小额，避免中后期通胀；⭐ 是天气魔法与解锁阶梯的主驱动。
- **徽章/收集册**（Phase 4）：`ProgressionSnapshot.badgeIds: string[]`（新增，可选，向后兼容）；纯展示收集，无数值。

---

## 6. 任务面板 UI

- HUD 增加 **📋 任务** 入口（顶部栏或侧边），打开**任务板**弹层，分区/分页签：**每日 / 成就 / 收集**（教程仍走现有顶部任务卡，避免打断新手节奏）。
- 每条任务：标题 + 进度条（`fraction`/`level`）+ 奖励芯片（⭐×N / 🪙×N / 🔓设施·装饰 / 🎖️徽章）。
- **每日区**：显示「距刷新还有 ~X」（下一个游戏日）+ 全清奖励进度。
- **成就区**：按组折叠，分档进度；已达成置勾。
- **收集区**：主题区卡片，成区高亮 + 集齐进度。
- **收集册**（Phase 4）：徽章墙子视图。
- 遵循[儿童向UI组件规范](../../design/specs/儿童向UI组件规范.md)：大图标、进度可视、正反馈动画。

---

## 7. 存档与迁移

- `TaskDefinition.category` 等新字段为**加字段**；旧存档缺省 `tutorial`，指标与完成集合结构不变。
- 每日任务状态入存档：`{ dayIndex, generatedTaskIds, completedTodayIds }`；读档若 `dayIndex` 已过则重新生成当日任务。
- `ProgressionSnapshot` 新增可选 `badgeIds`（Phase 4），缺失默认 `[]`。
- 聚合指标随 `metrics` map 一并存档；旧存档缺失的聚合指标从 0 起算（不追溯历史，可接受）。

---

## 8. 分期（每期一份独立 plan，逐期实施+审查）

- **Phase 1 · 引擎基础**：`TutorialMissionSystem`→`TaskSystem`（加 `category`/`repeatable`/`requires`/`tier`）；`ProgressionSystem.grantReward` + 星星来源统一（消除双计数器，教程「累计 N」改读 Progression）；新增**聚合/汇总指标**埋点（§4.1）。现有教程迁为 `category:'tutorial'`，UI 不变，存档兼容。**交付即无回归、内核就绪。**
- **Phase 2 · 每日任务 + 任务板 UI**：模板池 + 每日确定性生成 + 游戏日重置 + 全清奖励；任务板弹层（每日区可用，成就/收集占位）。⭐+金币奖励打通。
- **Phase 3 · 成就/里程碑**：分组分档聚合成就 + 多样性动态目标 + 成就区 UI；`badgeId` 发放（最小徽章标记）。
- **Phase 4 · 主题区收集 + 收集册**：每 zonePack 收集任务 + 装饰解锁奖励 + 徽章/收集册 UI 层。

> Phase 1 是纯内核演进（可独立合并）；Phase 2 让星星可持续产出、天气魔法有得花；Phase 3/4 增强中后期收集深度。

---

## 9. 测试要点

- `TaskSystem`：分类过滤；每日重置（日索引变化重新生成、旧完成清空）；`requires` 门槛；`tier` 递进；一次性去重与每日去重。
- `ProgressionSystem.grantReward`：星/币/解锁/徽章正确累加；累计星单调；解锁单调。
- 聚合指标：新增设施/装饰自动累加 `:any`/`:category`；多样性成就目标随目录动态。
- 星星来源统一：教程「累计 N」读 Progression 累计值；无双计数器漂移。
- 存档迁移：旧存档（无 category / 无每日状态 / 无 badgeIds）平滑读入。
- UI：任务板分区渲染、进度条、奖励芯片、每日刷新倒计时。

---

## 10. 待实现时确定（非阻塞）

1. 每日任务条数 K（初定 3）与全清奖励值。
2. 各成就 tier 阈值与星数（§3.3 给保守初值，按体验调）。
3. 任务板入口位置（顶部栏 📋 vs 侧边），Phase 2 定。
4. 每日模板抽取的随机源（用日索引 + 主题 id 做确定性种子，保证同日同园稳定）。
