import type { VisitorInstance } from './Visitor'

/**
 * 头顶心情气泡与 HUD"游客最想要什么"横幅共用的判定层。
 *
 * 只读三个已有需求值（`happiness` / `hunger` / `energy`）和 `state`，不新增任何
 * 领域字段、不进存档——纯展示判定。设计出处见
 * `docs/planning/玩法深度与长线目标-评估方案.md` §4。
 */
export type VisitorMoodIcon = 'lost' | 'hungry' | 'tired' | 'delighted'

type MoodVisitor = Pick<VisitorInstance, 'state' | 'hunger' | 'energy' | 'happiness'>

/**
 * 进入/退出阈值故意不对称（滞后区间）：需求值在临界点附近小幅波动时，气泡不会
 * 来回闪烁——进入用更严格的值，退出用更宽松的值，只有真正脱离该状态才会消失。
 */
const HUNGRY_ENTER = 65
const HUNGRY_EXIT = 55
const TIRED_ENTER_ENERGY = 25
const TIRED_EXIT_ENERGY = 35
const DELIGHTED_ENTER_HAPPINESS = 85
const DELIGHTED_EXIT_HAPPINESS = 75

/**
 * 单个游客当前该挂哪个心情气泡，`null` 表示不挂。
 *
 * `previous` 是这个游客上一帧挂的图标（渲染层里按游客 id 记忆，不进存档）：同一个
 * 条件继续成立时用更宽松的退出阈值判断，这就是防闪烁的全部机制，不需要额外的计时
 * 防抖。优先级固定为 迷路 > 饿了 > 累了 > 很开心 > 不挂——同一时刻只显示一个，
 * 儿童向 UI 要一眼看懂，不叠加图标。
 */
export function deriveVisitorMood(
  visitor: MoodVisitor,
  previous: VisitorMoodIcon | null,
): VisitorMoodIcon | null {
  if (visitor.state === 'wandering') return 'lost'

  const hungry =
    previous === 'hungry' ? visitor.hunger > HUNGRY_EXIT : visitor.hunger > HUNGRY_ENTER
  if (hungry) return 'hungry'

  const tired =
    previous === 'tired' ? visitor.energy < TIRED_EXIT_ENERGY : visitor.energy < TIRED_ENTER_ENERGY
  if (tired) return 'tired'

  const delighted =
    previous === 'delighted'
      ? visitor.happiness > DELIGHTED_EXIT_HAPPINESS
      : visitor.happiness > DELIGHTED_ENTER_HAPPINESS
  if (delighted) return 'delighted'

  return null
}

/** HUD "今日游客最想要什么" 横幅可以提示的类别；不包含"很开心"，那是正反馈不是待办提示。 */
export type ParkNeedAlert = 'lost' | 'hungry' | 'tired'

export interface ParkMoodSummary {
  alert: ParkNeedAlert
  /** 受影响游客占当前在场游客的比例，0～1。 */
  share: number
  count: number
}

/**
 * 低于这个占比就不提示"很多游客饿了/累了"——零星几个人不构成"今天游客最想要
 * 什么"的信号，避免横幅一直挂着变成背景噪音。「迷路」不受此限：哪怕只有一个
 * 游客被困，也是路网出了问题，值得提示，见下方判断顺序。
 */
const PARK_ALERT_MIN_SHARE = 0.3

/**
 * 聚合全场游客，得到 HUD 该提示哪一类未满足需求（或者不提示）。
 *
 * 判定顺序固定为 迷路 > 饿了 > 累了，和单个游客气泡的优先级一致，玩家在气泡和
 * 横幅之间能对上同一套心智模型。这里不需要跨帧记忆前一个状态：横幅本来就是
 * 对一个时间点的快照做汇总，样本量比单个游客大，天然更平滑，不会来回闪烁。
 */
export function summarizeParkMood(
  visitors: readonly MoodVisitor[],
): ParkMoodSummary | null {
  const total = visitors.length
  if (total === 0) return null

  let lost = 0
  let hungry = 0
  let tired = 0
  for (const visitor of visitors) {
    if (visitor.state === 'wandering') lost += 1
    if (visitor.hunger > HUNGRY_ENTER) hungry += 1
    if (visitor.energy < TIRED_ENTER_ENERGY) tired += 1
  }

  if (lost > 0) return { alert: 'lost', share: lost / total, count: lost }
  if (hungry / total >= PARK_ALERT_MIN_SHARE)
    return { alert: 'hungry', share: hungry / total, count: hungry }
  if (tired / total >= PARK_ALERT_MIN_SHARE)
    return { alert: 'tired', share: tired / total, count: tired }
  return null
}
