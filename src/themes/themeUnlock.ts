/**
 * 主题解锁条件。
 *
 * ## 这个模块存在的理由
 *
 * 主题选择页长期有一处**文案在撒谎**：两张未解锁占位卡上写着「收集 30,000 金币后开放」
 * 「完成 3 个主题任务后开放」，而 `App` 里把所有 `availability: 'playable'` 的主题
 * 无条件全部解锁，根本没有任何判定支撑这两句话。
 *
 * 所以这里的关键设计不是"多了几种条件"，而是：**卡片上那句话由条件推导出来，不再手写**
 * （{@link describeThemeUnlock}）。条件和文案是同一份数据的两种呈现，改了条件文案自动跟着变，
 * 手写文案与实际判定漂移这件事从结构上不可能再发生。
 *
 * ## 判定用什么数据
 *
 * 只用**存档摘要**（`SaveSlot.summary.coins`）和玩家档案里已有的护照印章，**不读存档正文**。
 * 这是刻意的：选择页为了不在每次刷新时把所有档案正文都读一遍，已经走的是摘要快路径
 * （见 `docs/test/save-sync-diagnosis-2026-09-05.md` 的 D5）。解锁判定不该把那条路再堵回去。
 *
 * ## 现有六个主题为什么都是 `always`
 *
 * 2026-09-05 拍板：解锁系统只管**新主题**。六个已上线主题保持全开，不去锁老玩家已经在玩的
 * 乐园；冰川极光、红岩峡谷这类还没做的主题才真正带条件，等它们 `availability` 转成
 * `playable` 时条件自然生效。
 */

/** 金币门槛按**单座乐园**算，不是所有档案求和——新档开局就送 500 金币，求和可以靠反复建新档刷出来。 */
export type ThemeUnlockCondition =
  | { kind: 'always' }
  | { kind: 'coins-in-one-park'; amount: number }
  | { kind: 'themes-visited'; count: number }

/** 判定所需的全部输入。故意只有两项——都能从选择页已经加载的数据里免费算出来。 */
export interface ThemeUnlockStats {
  /** 所有档案里最高的一座乐园的金币数。 */
  bestParkCoins: number
  /** 玩家经营过的不同主题数（护照印章）。 */
  themesVisited: number
}

export interface ThemeUnlockProgress {
  unlocked: boolean
  /** 当前进度值与目标值；`always` 条件两者都是 0，调用方应先看 `unlocked`。 */
  current: number
  target: number
}

const numberFormat = new Intl.NumberFormat('zh-CN')

/**
 * 条件的人话说明——**未解锁卡片的副标题就是它**。
 *
 * 不要在 UI 里另写一句，那正是这个模块要根除的问题。
 */
export function describeThemeUnlock(condition: ThemeUnlockCondition): string {
  switch (condition.kind) {
    case 'always':
      return '已开放'
    case 'coins-in-one-park':
      // 侧栏卡片的副标题一行显示、超出省略号，所以这句必须短。
      return `一座乐园攒到 ${numberFormat.format(condition.amount)} 金币后开放`
    case 'themes-visited':
      return `经营过 ${condition.count} 个主题后开放`
  }
}

export function evaluateThemeUnlock(
  condition: ThemeUnlockCondition,
  stats: ThemeUnlockStats,
): ThemeUnlockProgress {
  switch (condition.kind) {
    case 'always':
      return { unlocked: true, current: 0, target: 0 }
    case 'coins-in-one-park':
      return {
        unlocked: stats.bestParkCoins >= condition.amount,
        current: stats.bestParkCoins,
        target: condition.amount,
      }
    case 'themes-visited':
      return {
        unlocked: stats.themesVisited >= condition.count,
        current: stats.themesVisited,
        target: condition.count,
      }
  }
}

/** 进度短标，例如 `12,400 / 30,000`。`always` 条件没有进度可言，返回 `null`。 */
export function formatThemeUnlockProgress(
  condition: ThemeUnlockCondition,
  stats: ThemeUnlockStats,
): string | null {
  if (condition.kind === 'always') return null
  const { current, target } = evaluateThemeUnlock(condition, stats)
  return `${numberFormat.format(Math.min(current, target))} / ${numberFormat.format(target)}`
}
