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

/** 游走采样的固定时间步：位置按量化后的时间代入参数方程求值，与真实帧率无关。 */
const WANDER_STEP_SECONDS = 0.2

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
   * 每只个体在栖息地半径内的位置：quantizedTime 量化到固定步长后代入
   * (seed, individualIndex, time) 的确定性参数方程，纯函数、不依赖调用频率，
   * 读档后无需重放历史即可按同一 elapsedGameSeconds 还原同一批位置。
   */
  getIndividualPositions(
    extensionId: string,
    habitatAnchor: GridCoordinate,
    elapsedGameSeconds: number,
    movementRadiusOverride?: number,
  ): GridCoordinate[] {
    const state = this.populations.get(extensionId)
    if (!state) return []
    const quantizedTime =
      Math.floor(Math.max(0, elapsedGameSeconds) / WANDER_STEP_SECONDS) * WANDER_STEP_SECONDS
    const positions: GridCoordinate[] = []
    for (let index = 0; index < state.count; index += 1) {
      positions.push(
        wanderPosition(
          state.seed,
          index,
          quantizedTime,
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

function wanderPosition(
  seed: number,
  individualIndex: number,
  quantizedTime: number,
  anchor: GridCoordinate,
  movementRadius: number,
): GridCoordinate {
  // 每只个体的相位/角速度只由种子与序号决定，与时间无关；因此位置是
  // (seed, individualIndex, quantizedTime) 的纯函数，不需要保存游走历史。
  const individualRandom = mulberry32((seed + individualIndex * 7919) >>> 0)
  const phase = individualRandom() * Math.PI * 2
  const angularSpeed = 0.15 + individualRandom() * 0.1
  const radiusPhase = individualRandom() * Math.PI * 2
  const radiusSpeed = 0.05 + individualRandom() * 0.05

  const angle = phase + quantizedTime * angularSpeed
  const radiusFraction =
    0.35 + 0.55 * (0.5 + 0.5 * Math.sin(quantizedTime * radiusSpeed + radiusPhase))
  const distance = movementRadius * radiusFraction

  return {
    x: anchor.x + Math.cos(angle) * distance,
    y: anchor.y + Math.sin(angle) * distance,
  }
}
