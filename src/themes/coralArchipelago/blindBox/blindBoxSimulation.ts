import { BLIND_BOX_TUNING, drawBox, type BlindBoxTuning, type BoxLuck } from './blindBoxRules'
import { CargoStock } from './freighter'
import { BOX_TOYS as TOYS } from './toyCatalog'

/**
 * S0 开箱数值模拟（规划 1.15.0 §7 S0、§12.1）：一个「看见箱子就开」的孩子，要开几只箱子、
 * 多少分钟才能集齐 46 件玩具。用的就是游戏里的抽取规则（`drawBox`）和货轮的掉箱限流
 * （`CargoStock`），改了 `BLIND_BOX_TUNING` 直接重跑。
 *
 * 时间口径：从货轮第一次出现算起；每开一只要 `handlingSeconds`（靠过去 + 钩箱 + 拉箱 + 仪式），
 * 之后还有 `openCooldown`。不算开船去找货轮、去别处钓鱼的时间——是「最快」的估计。
 */
export interface CollectionRun {
  /** 开了几只箱子（含空箱）。 */
  boxes: number
  empties: number
  /** 第几只箱子时集齐了全部 46 件。 */
  minutes: number
  /** 中途货轮来回了几趟（卸完货离开又回来）。 */
  restocks: number
}

export function simulateCollection(
  random: () => number,
  options: { tuning?: BlindBoxTuning; handlingSeconds?: number; maxMinutes?: number } = {},
): CollectionRun {
  const tuning = options.tuning ?? BLIND_BOX_TUNING
  const handling = options.handlingSeconds ?? 15
  const maxSeconds = (options.maxMinutes ?? 100_000) * 60
  const cargo = new CargoStock(random, tuning)
  cargo.arrive()
  const owned = new Set<string>()
  const luck: BoxLuck = { emptyStreak: 0 }
  const toyIds = new Set(TOYS.map((toy) => toy.id))
  let got = 0,
    boxes = 0,
    empties = 0,
    restocks = 0,
    cooldown = 0,
    busy = 0,
    seconds = 0
  const dt = 0.5
  while (got < toyIds.size && seconds < maxSeconds) {
    const before = cargo.phase
    cargo.update(dt, busy > 0)
    if (before === 'away' && cargo.phase === 'arriving') restocks++
    seconds += dt
    cooldown -= dt
    busy -= dt
    const box = cargo.available[0]
    if (busy > 0 || cooldown > 0 || !box) continue
    cargo.hook(box.id)
    cargo.consume(box.id)
    const draw = drawBox(random, luck, owned, tuning)
    boxes++
    const id = draw.kind === 'toy' ? draw.toy.id : draw.egg.id
    if (draw.kind === 'empty') empties++
    else if (!owned.has(id)) got++
    owned.add(id)
    cooldown = tuning.openCooldown
    busy = handling
  }
  return { boxes, empties, minutes: seconds / 60, restocks }
}

/** 只看抽取（箱子无限、不计时间）：集齐要开几只。 */
export function boxesToCollect(random: () => number, tuning: BlindBoxTuning = BLIND_BOX_TUNING) {
  const owned = new Set<string>()
  const luck: BoxLuck = { emptyStreak: 0 }
  const total = TOYS.length
  let got = 0,
    boxes = 0
  while (got < total && boxes < 100_000) {
    const draw = drawBox(random, luck, owned, tuning)
    boxes++
    if (draw.kind === 'toy' && !owned.has(draw.toy.id)) got++
    owned.add(draw.kind === 'toy' ? draw.toy.id : draw.egg.id)
  }
  return boxes
}

/** 一组模拟结果的分位数（`p` ∈ [0, 1]）。 */
export function quantile(values: readonly number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))]!
}
