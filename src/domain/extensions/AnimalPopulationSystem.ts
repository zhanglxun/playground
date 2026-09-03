import type { AnimalPopulationExtension } from './ThemeExtensionTypes'
import type { CharmSource } from '../world/CharmField'
import type { GridCoordinate } from '../world/MapGrid'

/** 仅存种群数量与种子；个体位置在读档后由种子重新派生，不进存档。 */
export interface AnimalPopulationSaveState {
  id: string
  count: number
  seed: number
}

interface PopulationState {
  extension: AnimalPopulationExtension
  count: number
  seed: number
  growthElapsedSeconds: number
}

/** 数量成长的默认间隔（游戏内秒）；后续批次可通过配置化的栖息地条件覆盖。 */
const DEFAULT_GROWTH_INTERVAL_SECONDS = 240

export interface AnimalPopulationSystemOptions {
  growthIntervalSeconds?: number
}

/**
 * 通用动物群运行时：消费 ThemePack.extensions 中的 animal-population 条目，实现
 * 数量成长与栖息地内确定性游走。任何主题只要声明该扩展即可获得能力；本类不包含
 * 任何主题名称判断，`extensions` 为空数组时完全不激活（populations 为空 Map）。
 */
export class AnimalPopulationSystem {
  private readonly populations = new Map<string, PopulationState>()
  private readonly growthIntervalSeconds: number

  constructor(
    extensions: readonly AnimalPopulationExtension[],
    options: AnimalPopulationSystemOptions = {},
  ) {
    this.growthIntervalSeconds = options.growthIntervalSeconds ?? DEFAULT_GROWTH_INTERVAL_SECONDS
    for (const extension of extensions) {
      this.populations.set(extension.id, {
        extension,
        count: extension.initialCount,
        seed: hashSeed(extension.id),
        growthElapsedSeconds: 0,
      })
    }
  }

  get isActive(): boolean {
    return this.populations.size > 0
  }

  /**
   * 按固定游戏时间推进种群成长，封顶于 maximumCount。
   * growthConditionMultiplier 是可选的外部条件加成（如栖息地清洁度/魅力），
   * 默认 1；具体阈值留给后续接线批次配置，本批次不写死。
   */
  update(
    deltaSeconds: number,
    growthConditionMultiplier = 1,
    activeExtensionIds?: ReadonlySet<string>,
  ): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
      throw new RangeError('deltaSeconds 必须是非负有限数')
    }
    const multiplier = Number.isFinite(growthConditionMultiplier)
      ? Math.max(0, growthConditionMultiplier)
      : 0
    for (const state of this.populations.values()) {
      if (activeExtensionIds && !activeExtensionIds.has(state.extension.id)) {
        state.growthElapsedSeconds = 0
        continue
      }
      if (state.count >= state.extension.maximumCount) {
        state.growthElapsedSeconds = 0
        continue
      }
      state.growthElapsedSeconds += deltaSeconds * multiplier
      while (
        state.growthElapsedSeconds >= this.growthIntervalSeconds &&
        state.count < state.extension.maximumCount
      ) {
        state.growthElapsedSeconds -= this.growthIntervalSeconds
        state.count += 1
      }
    }
  }

  getCount(extensionId: string): number {
    return this.populations.get(extensionId)?.count ?? 0
  }

  getExtensionIds(): string[] {
    return [...this.populations.keys()]
  }

  /**
   * 每只个体在栖息地半径内的位置：`(seed, individualIndex, elapsedGameSeconds)` 的确定性
   * 纯函数，不依赖调用频率，读档后无需重放历史即可按同一 `elapsedGameSeconds` 还原同一
   * 批位置。
   *
   * ⚠ **不要再把时间量化。** 原来这里有一句
   * `Math.floor(t / 0.2) * 0.2`，注释说是为了"与真实帧率无关"——但纯函数本来就与帧率
   * 无关，量化一分钱不买，只把 60fps 的画面砍成每秒 5 个采样：所有动物都在**一跳一跳
   * 地瞬移**。2026-09-03 管理员反馈"海鸟飞行笨重卡顿、不是流畅的线性飞行"，根因就是
   * 这一行。确定性由"同 `elapsedGameSeconds` 必得同结果"保证，与量化无关。
   */
  getIndividualPositions(
    extensionId: string,
    habitatAnchor: GridCoordinate,
    elapsedGameSeconds: number,
    movementRadiusOverride?: number,
  ): GridCoordinate[] {
    const state = this.populations.get(extensionId)
    if (!state) return []
    const time = Math.max(0, elapsedGameSeconds)
    const positions: GridCoordinate[] = []
    for (let index = 0; index < state.count; index += 1) {
      positions.push(
        wanderPosition(
          state.seed,
          index,
          state.count,
          time,
          habitatAnchor,
          Math.min(
            state.extension.movementRadius,
            movementRadiusOverride ?? state.extension.movementRadius,
          ),
        ),
      )
    }
    return positions
  }

  /** 把种群吸引力接入 CharmField：栖息地锚点为中心，movementRadius 为半径的一个魅力源。 */
  getCharmSources(habitatAnchors: Readonly<Record<string, GridCoordinate>>): CharmSource[] {
    const sources: CharmSource[] = []
    for (const state of this.populations.values()) {
      const anchor = habitatAnchors[state.extension.habitatElementId]
      if (!anchor) continue
      const growthRatio = state.count / state.extension.maximumCount
      sources.push({
        gridPosition: anchor,
        charm: state.extension.visitorAppeal * growthRatio,
        charmRadius: state.extension.movementRadius,
      })
    }
    return sources
  }

  getSnapshot(): AnimalPopulationSaveState[] {
    return [...this.populations.values()].map((state) => ({
      id: state.extension.id,
      count: state.count,
      seed: state.seed,
    }))
  }

  restore(snapshot: readonly AnimalPopulationSaveState[]): void {
    for (const entry of snapshot) {
      const state = this.populations.get(entry.id)
      if (!state) continue
      state.count = Math.min(
        state.extension.maximumCount,
        Math.max(state.extension.initialCount, Math.floor(entry.count)),
      )
      state.seed = entry.seed
      state.growthElapsedSeconds = 0
    }
  }
}

/** FNV-1a 字符串哈希：把扩展 id 映射为稳定的 32 位种子，避免依赖 Math.random。 */
function hashSeed(id: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** mulberry32 确定性伪随机数发生器：同种子同调用顺序必得同输出序列。 */
function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * 一只个体在栖息地内的位置。
 *
 * **不是绕锚点转圈。** 第一版是 `angle = phase + t * angularSpeed` 加一个"呼吸"的半径，
 * 也就是每只个体各转各的同心圆——半径不同、相位不同，但转向和角速度都在
 * `0.15–0.25` 这个窄带里，于是整群读成**一个一起转的转盘**。2026-09-03 管理员对海鸟、
 * 鱼群、寄居蟹提的是同一件事："不是单个单个地动，是整体一起在旋转。"
 *
 * 现在每只个体是：
 *
 * 1. 一个**固定的"家"**：家的方位按序号在圆周上**均分**（不是随机取角），所以两只海鸟
 *    必然一左一右分居灯塔两侧。随机取角在个体多时看不出差别，个体只有两只时会有相当
 *    比例的时间重叠在一起——这正是"只留两只"之后才暴露出来的问题；
 * 2. 家附近的一条**李萨如曲线**：x 与 y 各用一个独立频率的正弦，频率比是无理数附近的
 *    随机值，所以轨迹**不闭合**、不重复、看不出圆；
 * 3. 一层 2.3 倍频的小谐波，把曲线从"平滑的 8 字"变成有快有慢的游荡。
 *
 * ⚠ **半径上界是算出来的，不是夹出来的**：`homeRadius ≤ 0.45R`，两个方向的振幅各
 * `≤ 0.28R × 1.3`（含谐波），最坏叠加 `0.45 + 0.28 × 1.3 × √2 ≈ 0.965R < R`。改这几个
 * 常数前先重算这道不等式——`AnimalPopulationSystem.test.ts` 有一条断言守着它。
 */
function wanderPosition(
  seed: number,
  individualIndex: number,
  populationCount: number,
  time: number,
  anchor: GridCoordinate,
  movementRadius: number,
): GridCoordinate {
  // 个体参数只由种子与序号决定，与时间无关；位置因此是 (seed, index, time) 的纯函数，
  // 不需要保存游走历史。
  const individualRandom = mulberry32((seed + individualIndex * 7919) >>> 0)
  // 均分圆周 + 一点抖动：均分保证个体散得开，抖动避免密集种群排成规整的花瓣
  const homeAngle =
    (individualIndex / Math.max(1, populationCount)) * Math.PI * 2 + individualRandom() * 0.7
  const homeRadius = movementRadius * (0.25 + individualRandom() * 0.2)
  const amplitude = movementRadius * (0.16 + individualRandom() * 0.12)
  // 两个方向的频率各自取值，比值几乎不可能是简单整数比——轨迹于是不闭合
  const frequencyX = 0.2 + individualRandom() * 0.16
  const frequencyY = 0.2 + individualRandom() * 0.16
  const phaseX = individualRandom() * Math.PI * 2
  const phaseY = individualRandom() * Math.PI * 2

  const drift = (frequency: number, phase: number) =>
    Math.sin(time * frequency + phase) + 0.3 * Math.sin(time * frequency * 2.3 + phase * 1.7)

  return {
    x: anchor.x + Math.cos(homeAngle) * homeRadius + drift(frequencyX, phaseX) * amplitude,
    y: anchor.y + Math.sin(homeAngle) * homeRadius + drift(frequencyY, phaseY) * amplitude,
  }
}
