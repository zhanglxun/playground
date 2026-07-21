# 天气系统设计（昼夜 / 天气 / 季节 / 风）

- 状态：已批准，待写实施计划
- 关联里程碑：`docs/planning/悉尼小小乐园经理-实施规划与任务拆解.md` M4 "实现昼夜、天气、灯光、音效和动画反馈"（本 spec 覆盖除"音效"外的全部内容，音效延后到独立阶段）
- 关联主题：悉尼（`src/themes/sydney`）、广州（`src/themes/guangzhou`）、巴黎（`src/themes/paris`）三主题同步支持
- 参考实现：`demo/demo.html` 的 `updateEnvironment()`（L309-318）、路灯自发光（L250-252）、烟花粒子系统（L254-259），均未迁移进 `src/`

## 1. 背景与现状

现状（已核实）：

- `src/` 中不存在任何昼夜/天气渲染逻辑。`WorldEnvironmentDefinition`（`src/themes/types.ts:20-26`）只提供一次性写入的静态 `backgroundColor`/`fogNear`/`fogFar`，`SceneManager`（`src/rendering/SceneManager.ts:19-26`）用它设置一次 `scene.background`/`scene.fog` 后不再更新。
- `GameClock`（`src/game/GameClock.ts`）只维护 `elapsedGameSeconds` 累计值，没有"一天中第几小时"的概念。
- 已存在的 `rain-shower` 事件（`src/domain/events/ParkEvent.ts:1`，各主题定义于 `src/themes/{sydney,guangzhou,paris}/xxxEvents.ts`）纯粹是玩法数值（`walkingSpeedMultiplier`），由 `ParkEventSystem`（`src/systems/events/ParkEventSystem.ts`）驱动，与渲染完全无关。
- 项目完全没有音频系统。
- 三个主题各自的 `createXWorld.ts` 独立实现地形/地标/水面等静态场景内容，符合 `WorldFactory`/`WorldRuntime` 契约（`root`/`update`/`dispose`）。

本 spec 设计一套独立于现有 `ParkEventSystem` 的天气系统，覆盖昼夜循环、天气状态（晴/多云/雨/雾）、风力、彩虹、季节色彩分级，以及配套的渲染表现（天空/雾/光照/降水粒子/路灯/风摆/彩虹/烟花）。**本阶段只做视觉与氛围表现，不改变任何玩法数值**（不影响游客生成率、行走速度、视野判定等）；音效系统作为后续独立阶段处理；不引入雪/风暴/沙尘等极端天气。

## 2. 范围边界（Out of scope）

- 音效（雨声/风声/雷声等）——留待独立阶段，届时需要先搭建最小音频引擎。
- 极端天气（雪、雷暴闪电、沙尘暴）——本阶段不做，`season` 的 winter 只做色彩分级，不生成雪花粒子。
- 天气对玩法数值的影响（游客生成率、视野、行走速度等）——本阶段不做任何耦合；现有 `rain-shower` 玩法事件与本系统的视觉雨天彼此独立、互不驱动，两者可能同时发生也可能不同时发生，属于已知的、有意为之的解耦（见 §7 风险与权衡）。
- HUD 天气图标/UI 提示——本阶段不加，需要时再补。
- M4 清单中"降低动态效果、静音和非纯颜色状态提示"任务——本系统需要为其预留可关闭动态效果的开关点（见 §6.6），但具体的无障碍开关 UI 由该任务自行实现。

## 3. 领域模型（`src/domain/weather/` + `src/systems/weather/`，不依赖 Three.js）

### 3.1 时间与昼夜

- 新增一个游戏内"一天时长"常量（如 1 倍速下现实 10 分钟 = 1 个游戏日），由 `WeatherSystem` 内部持有，不修改 `GameClock` 本身的职责（`GameClock` 继续只管累计秒数与速度）。
- 由 `elapsedGameSeconds % dayLengthSeconds / dayLengthSeconds` 推导 `timeOfDayFraction ∈ [0,1)`，再换算为 0~24 小时表示，供渲染层展示/调试用。
- 昼夜亮度用连续函数 `daylight = clamp01(sin((hour - 5) / 14 * π))`（参考 demo 的写法），而不是离散的"白天/黑夜"两态开关，保证光照/天空色过渡自然。

### 3.2 天气状态机

```ts
type BaseWeather = 'sunny' | 'cloudy' | 'rain' | 'fog'
type WindLevel = 'calm' | 'breezy' | 'gusty'
type Season = 'spring' | 'summer' | 'autumn' | 'winter'

interface WeatherState {
  baseWeather: BaseWeather
  previousWeather: BaseWeather        // 用于渲染层做过渡插值
  transitionProgress: number          // 0~1，0 表示刚切换，1 表示过渡完成
  windLevel: WindLevel
  season: Season
  rainbowActive: boolean
  rainbowRemainingSeconds: number
}
```

- **`baseWeather`**：互斥的四态。进入某天气时按 `[minDurationSeconds, maxDurationSeconds]` 抽取停留时长，到期后按当前主题 `weatherWeights` 加权随机选择下一个天气，用 8~15 秒的 `transitionProgress` 做渐变，而非瞬切。
- **`windLevel`**：独立轴，可与任意 `baseWeather` 共存（如"大风+晴""大风+雨"），自己的计时器/权重表（可选，主题不提供则用全局默认权重）。
- **`rainbowActive`**：非独立天气，是"从 `rain` 转出到 `sunny`/`cloudy`"这个具体转换事件触发的瞬态效果，按固定概率触发，且只在 `daylight` 高于阈值（如 0.3）时允许触发（夜里雨停不出彩虹），持续固定时长（如 40 秒）后自动结束。
- **`season`**：按游戏内天数推进（如每 7 个游戏日切换一次），四季循环，纯时间驱动、无随机性，与 M5 "同一版本新档必须生成相同基础布局"的确定性原则保持一致。只做色彩分级（植被/地面色调微调），不引入雪粒子等几何/粒子层面的变化。

### 3.3 确定性与存档

- `WeatherSystem` 的运行方式参考现有 `ParkEventSystem`：内部维护定时器、当前状态、下次切换倒计时，每帧 `update(dtGameSeconds)` 推进，而不是从时间戳反推（避免需要可倒推的纯函数随机数生成器，降低实现复杂度）。
- 新增最小可序列化状态 `WeatherSaveState`，随存档一起持久化：

  ```ts
  interface WeatherSaveState {
    baseWeather: BaseWeather
    stateElapsedSeconds: number
    nextTransitionInSeconds: number
    windLevel: WindLevel
    seasonIndex: number       // 0=spring..3=winter
    seasonElapsedDays: number
  }
  ```

- 存档 schema 做**加法式**扩展（不提升存档主版本号，缺省字段容忍旧存档）：旧存档没有该字段时，`WeatherSystem` 用默认值（`sunny` / `calm` / `spring` / 计时器归零）初始化，不做迁移脚本，行为等价于"从新的一天开始"。

## 4. 主题调色板契约（`ThemePack` 新增字段）

在 `src/themes/types.ts` 的 `ThemePack`（当前定义于 194-209 行附近）新增 `weatherPalette: WeatherPalette` 字段：

```ts
interface WeatherPalette {
  sky: Record<BaseWeather, { day: ColorLike; night: ColorLike }>
  fog: Record<BaseWeather, { near: number; far: number; color: ColorLike }>
  sunIntensity: Record<BaseWeather, number>        // 正午太阳光强度基准值
  weatherWeights: Record<BaseWeather, number>      // 该主题各天气出现权重
  windWeights?: Record<WindLevel, number>          // 缺省用全局默认权重
  seasonTint?: Record<Season, { groundTint: ColorLike; foliageTint: ColorLike }>
}
```

- 原有 `WorldEnvironmentDefinition.backgroundColor/fogNear/fogFar` 字段**保留**，作为"天气系统关闭/未初始化时"的静态兜底值，不删除、不废弃。
- 三主题按各自氛围设定权重：巴黎调高 `rain` 权重体现"浪漫多雨"；悉尼/广州维持晴天为主，广州可结合珠江雾景略调高 `fog` 权重。
- 主题包本身**不需要写任何渲染代码**——只提供数据，渲染逻辑全部在通用层，符合"三主题同步支持"的要求且避免三份重复实现。
- `WorldFactory`/`createXWorld.ts` 不感知天气逻辑，继续只负责地标/道路/水面等静态内容的一次性构建。

## 5. 渲染层：`EnvironmentRenderer`（`src/rendering/environment/`）

由 `SceneManager` 在场景初始化时挂载一次（读取当前主题的 `weatherPalette`），每帧根据 `WeatherSystem` 通过既有"领域状态 → Zustand 只读投影"管线传入的 `WeatherState` 做插值。拆分为职责单一、可独立测试/替换的子模块：

1. **`SkyFogController`**：先按 `daylight` 在该天气的 day/night 两色间插值，再按 `transitionProgress` 在 `previousWeather` 与 `baseWeather` 的插值结果之间二次插值，写入 `scene.background`；`scene.fog` 改用 `THREE.FogExp2`（比现有 `THREE.Fog` 更适合表现雨/雾天的层次感）。`renderer.toneMappingExposure` 随 `daylight` 走（夜晚压暗，复刻 demo 手法）。
2. **`SunMoonLightController`**：一个 `DirectionalLight` 昼夜共用（夜间降强度、色温偏冷）+ 一个 `HemisphereLight` 兜底环境光，强度 = `daylight × 当前天气 sunIntensity 基准值`。
3. **`StreetlightGlowController`**：复用/迁移 demo 的路灯 mesh 结构（灯杆+灯泡+`PointLight`），`daylight` 低于阈值时按插值（不是硬开关）点亮 `PointLight.intensity` 与灯泡材质 `emissiveIntensity`。
4. **`PrecipitationParticles`**：雨用 `InstancedMesh` 短线段雨滴 + 对象池（复用 demo 粒子回收思路，避免每帧创建销毁）；雾用 `FogExp2` 浓度提升 + 可选低透明度飘浮雾片。水平漂移速度受 `windLevel` 调制。
5. **`WindSwayController`**：对现有树木/花草/旗帜类 mesh 施加统一的顶点级摆动（简单逐帧旋转微扰即可，不需要新增复杂 shader），摆动幅度由 `windLevel` 决定。
6. **`RainbowEffect`**：`rainbowActive` 时生成一个淡入淡出的半透明彩虹弧形 mesh（固定朝向"背对太阳"方向），复用同一个 mesh 实例，不常驻不重复创建。
7. **`FireworksBurst`**：复用 demo 的粒子回收逻辑，作为通用能力挂在本层，触发时机先简单定为"每个游戏日晚间固定一次"，不做复杂事件联动（YAGNI，未来若要接入"公园关闭前"等主题事件，再扩展触发点）。

### 5.1 性能预算

- 所有粒子系统必须使用对象池 + `InstancedMesh`，禁止逐帧 `new THREE.Mesh`。
- 单主题雨滴实例上限建议 ≤ 300（具体数值实现时用 Chrome Performance 面板结合现有"80 游客同屏 60 FPS"验收基准调优，不在 spec 阶段锁死精确值）。
- 验收时必须确认加入天气系统后，现有性能验收线（80 游客同屏 60 FPS，M4 清单中"验证 80 名游客下的性能"一项）不被拖累。

### 5.2 可关闭动态效果的预留接口

- `EnvironmentRenderer` 对外暴露一个 `setReducedMotion(enabled: boolean)` 方法（本阶段先做为空实现或最简单的"降低粒子数量/关闭风摆"处理），供未来"降低动态效果"无障碍任务直接调用，避免届时再重构接口。

## 6. 集成点

- `SceneManager` 构造时挂载一次 `EnvironmentRenderer`，传入当前主题的 `weatherPalette`；`EnvironmentRenderer` 不直接依赖 `src/systems/`，只消费 Zustand store 里的只读 `WeatherState` 投影，与项目现有"`rendering` 根据领域状态创建/更新视觉对象"的架构原则一致。
- `Game`/`GameLoop` 每个逻辑 tick 调用 `WeatherSystem.update(dtGameSeconds)`，产出的 `WeatherState` 通过既有的领域状态投影管线下发，不新增例外数据通路。
- `domain/` 与 `systems/` 侧的 `WeatherSystem` 保持不依赖 React/Three.js，遵循 M5-05 已建立的架构边界测试约束。

## 7. 风险与权衡

- **视觉天气与玩法 `rain-shower` 事件解耦**：可能出现"画面阳光明媚，但玩法上正在触发降雨玩法事件（游客变慢）"这种观感不一致的情况。这是本阶段的有意选择（独立时间线架构，避免过早耦合、降低实现复杂度），后续如需要"下雨事件时画面必须真的下雨"，可以在不改动本 spec 架构的前提下，让 `ParkEventSystem` 在 `rain-shower` 触发时向 `WeatherSystem` 发一个"强制切到 rain"的请求信号来补齐，属于向前兼容的扩展点，不需要现在实现。
- **`FogExp2` 替换现有 `THREE.Fog`**：属于对现有 `SceneManager` 初始化逻辑的小范围改动，需要确认三个主题现有的 `fogNear`/`fogFar` 手感在切换雾模式后不出现观感突变（实现阶段用真实浏览器对比验证）。
- **烟花触发策略"每晚固定一次"是本阶段的简化**：如果实际观感上过于频繁或突兀，实现阶段可以调整触发概率/条件，不影响整体架构。

## 8. 测试与验收

- 单元测试覆盖 `WeatherSystem` 状态机：天气切换的权重随机分布（用固定种子测试可重复性）、`rainbowActive` 触发条件（仅雨→晴/多云且白天）、季节按天数推进的确定性、`WeatherSaveState` 序列化/反序列化往返一致性、旧存档缺省字段回填。
- 真实浏览器验收：三个主题分别观察一次完整昼夜循环（可用调试面板临时加速）、至少各触发一次 sunny/cloudy/rain/fog 四种天气、一次彩虹、一次风力变化、一次烟花，确认无 Three.js 报错、无控制台异常。
- 性能验收：加入天气系统前后对比 80 游客同屏场景的 FPS，确认仍达标（现有 M4 清单验收线）。
- 存档验收：旧存档（无 `WeatherSaveState` 字段）读入后正常回退到默认晴天状态，不报错、不崩溃。
