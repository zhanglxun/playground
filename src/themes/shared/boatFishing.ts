import type * as THREE from 'three'
import type { BoatPose } from './boatNavigation'

/**
 * 小艇钓鱼的接线约定：`Game` 只认这一份，不认主题。
 *
 * 规则（鱼种、钓点、手感参数、状态机）全部在拥有它的主题目录里——钓鱼是珊瑚群岛的
 * 专属玩法（规划 D15），其他地图不开。主题的世界把会话挂到 `root.userData` 上，
 * `Game` 用真实时间推进它（不随游戏倍速变快，暂停时停），并把快照交给界面。
 */

export interface FishingInput {
  /** F 是否按住（收线）。 */
  action: boolean
  /** 这一帧刚按下 F（抛竿、提竿、再钓一次）。 */
  actionPressed: boolean
  /** 这一帧刚按下 Q（放弃）。 */
  cancelPressed: boolean
  /** A/← 按住为 -1，D/→ 按住为 1（画面左右）：鱼冲的时候往反方向拉竿。 */
  steer?: -1 | 0 | 1
  /** 这一帧的「按下」来自哪里（键盘 F 还是面板按钮）；只给挥杆日志用，不影响规则。 */
  device?: FishingInputDevice
  /**
   * 这一帧刚按下「开箱」（空格、手柄 Y、面板上的「开箱」按钮，规划 1.15.0）：只开箱、不抛竿。
   * 正在等鱼时按它，先把鱼线收回来再开箱。
   */
  openPressed?: boolean
}

export type FishingInputDevice = 'keyboard' | 'panel' | 'gamepad'

/** 画面「右」在水平面上的世界方向：鱼往左/右冲由它换算成浮标的实际偏移。 */
export interface FishingView {
  rightX: number
  rightZ: number
}

export const CATCH_PRESENTATION = { leap: 0.7, protected: 1.2, duration: 5.2 } as const

export type FishingRarity = 'common' | 'uncommon' | 'rare'

/**
 * 一种鱼长什么样：水里游的模型、钓鱼人手里举的、卡片和图鉴上的图标都读这一份。
 *
 * - `shape`：普通鱼（纺锤身 + 分叉尾）、魟（菱形大翼，蝠鲼）、盘（圆盘身、高背鳍高臀鳍，翻车鲀）。
 * - `proportions`：[体长, 体高, 体宽] 相对普通鱼的倍数——拉长是沙丁鱼，压高是镰鱼。
 * - `pattern`：花纹沿体长方向排，`patternCount` 道；`accent` 是花纹色。
 */
export interface FishLook {
  shape:
    | 'fish'
    | 'ray'
    | 'disc'
    | 'lantern'
    | 'salmon'
    | 'shark'
    | 'tuna'
    | 'octopus'
    | 'cod'
    | 'bluefin'
    | 'yellowfin'
    | 'blue-shark'
    | 'lamprey'
    | 'garden-eel'
    | 'seahorse'
    | 'sea-slug'
    | 'cuttlefish'
    | 'blue-octopus'
    | 'monkfish'
    | 'fangtooth'
    | 'swallower'
    // 水母（规划 1.14.0）：伞 + 触手，竖直漂着，不是侧面游的鱼。
    | 'jellyfish'
    // 钓上来的怪东西（规划 1.13.0 T6）：不是鱼，硬邦邦的不扑腾。
    | OddityShape
  proportions: readonly [number, number, number]
  color: string
  accent: string
  /** 尾鳍颜色（蓝倒吊的黄尾）；没写就和身体同色。 */
  tail?: string
  /** 竖带（小丑鱼、狮子鱼、镰鱼）、斑点（刺鲀、鬼头刀）、深色的背（沙丁鱼、雀鲷）。 */
  pattern: 'none' | 'bands' | 'spots' | 'back'
  patternCount?: number
  /** 背鳍拖一根长丝（镰鱼）、扇形长鳍条（狮子鱼）。 */
  fins?: 'filament' | 'fan'
  /** 钓上来会鼓成圆球（刺鲀）。 */
  inflates?: boolean
  /**
   * 身子的解剖表名（`fishBodies.ts` 的 `BODY_OVERRIDES`，规划 1.14.0 B1a）：只对普通鱼形（`fish`）
   * 生效；部分特殊生物也用它选择专用形体，举鱼和图鉴共用。不写就是共用的那条鱼。
   */
  body?: string
}

/**
 * 小收藏的样子（内容扩充 3）：贝壳、海玻璃、海星……同一种样子可以有不同颜色（模型按 `FishLook`
 * 的颜色上顶点色，比如绿海玻璃和蓝海玻璃）。
 */
export type KeepsakeShape =
  'cowrie' | 'scallop' | 'sea-glass' | 'starfish' | 'urchin' | 'conch' | 'nautilus' | 'coin'
export const KEEPSAKE_SHAPES: readonly KeepsakeShape[] = [
  'cowrie',
  'scallop',
  'sea-glass',
  'starfish',
  'urchin',
  'conch',
  'nautilus',
  'coin',
]
export type OddityShape = 'bottle' | 'boot' | 'chest' | KeepsakeShape
export const ODDITY_SHAPES: readonly OddityShape[] = ['bottle', 'boot', 'chest', ...KEEPSAKE_SHAPES]
export const isKeepsakeShape = (shape: string): shape is KeepsakeShape =>
  (KEEPSAKE_SHAPES as readonly string[]).includes(shape)
export const isOddityShape = (shape: string): shape is OddityShape =>
  (ODDITY_SHAPES as readonly string[]).includes(shape)

/**
 * 发现物记进哪本收集（规划 1.14.0）：宝物是 `treasures`，海图碎片和到过的钓场是 `charts`。
 * 按 id 的前缀分，所以放在主题无关的共用处，`App` 不用认识珊瑚群岛。
 */
export function discoveryCollection(id: string): 'treasures' | 'charts' {
  return id.startsWith('chart-') || id.startsWith('ground-') ? 'charts' : 'treasures'
}

/**
 * 漂流瓶里的小地图（规划 1.14.0 N2）：群岛的岛按画面方向摆好（已经按镜头投影，右是右、
 * 上是上），目标岛上一个闪烁的点，小艇一个点。卡片直接画，不用读字。
 */
export interface FishingChart {
  islands: readonly { x: number; y: number; r: number }[]
  target: { x: number; y: number }
  boat: { x: number; y: number }
  emoji: string
}

/** 现在该去哪儿（规划 1.14.0 N2）：一次只给一个目标，小艇浮层画箭头指过去。 */
export interface FishingGuide {
  id: string
  kind: 'treasure' | 'chart' | 'ground' | 'freighter'
  label: string
  emoji: string
  x: number
  z: number
}

/**
 * 火箭发射台的现状（给小艇浮层的目标卡片显示）：等发射 / 倒计时 / 点火 / 升空。
 * `seconds` 是离发射还差几秒（倒计时、等发射阶段）；点火和升空阶段没有。
 */
export interface LaunchStatus {
  phase: 'waiting' | 'countdown' | 'ignition' | 'ascent'
  seconds: number | null
}

export interface FishingCatch {
  /**
   * 记进哪本收集：鱼进图鉴，漂流瓶、旧靴子这些怪东西进「怪东西」那一页，贝壳、海玻璃这些
   * 小收藏进「小收藏」那一页（`keepsakes`）。
   */
  collection?: 'fish' | 'oddities' | 'keepsakes'
  /**
   * 异色（闪光）版：`look` 已经换成异色的颜色。图鉴照常记进 `fish`，另外在 `shiny` 这本收集里
   * 记一条（`entryId` 同鱼种 id），点亮图鉴里的「异色」小格。
   */
  shiny?: boolean
  /** 卡片上多写一句（漂流瓶里的纸条）。 */
  note?: string
  /** 漂流瓶里的小地图。 */
  chart?: FishingChart
  speciesId: string
  name: string
  rarity: FishingRarity
  sizeCm: number
  /** 卡片上鱼的主色。 */
  color: string
  look: FishLook
}

export type FishingOutcome = 'caught' | 'snapped' | 'too-early' | 'missed' | 'gave-up'

/** 盲盒开出来的档位（规划 1.15.0 §3.4）：空箱、普通、稀有、隐藏款（金色）。 */
export type BoxTier = 'empty' | 'common' | 'rare' | 'hidden'

/**
 * 开出来的东西（规划 1.15.0 B2）：玩具记进 `toys`，空箱彩蛋记进 `boxeggs`（`entryId` 就是 `id`）。
 * 界面只认这一份，不认主题的玩具表。
 */
export interface BoxReveal {
  id: string
  collection: 'toys' | 'boxeggs'
  name: string
  tier: BoxTier
  series: 'mecha' | 'car' | 'dino' | 'space' | 'egg'
  /** 系列名（卡片上的小标）。 */
  seriesLabel: string
  emoji: string
  /** 卡片、光柱的主色。 */
  color: string
  /** 空箱彩蛋那一句话。 */
  line?: string
}

/**
 * 捞箱、开箱的几个阶段（规划 1.15.0 第二轮）：先收线（正在钓鱼时）→ 收竿换抓钩 → 甩出去钩住 →
 * 收绳把箱子拖到船边靠泊 → 屏幕中央的仪式：越转越快 → 炸开 → 玩具升起 → 卡片（等「收下」）。
 */
export type BoxStage =
  | 'retract'
  | 'stow'
  | 'hook'
  | 'pull'
  | 'spin'
  | 'burst'
  | 'reveal'
  | 'card'

/** 中央仪式的阶段（屏幕中央的覆盖层画；钓鱼面板不画）。 */
export const CEREMONY_STAGES: readonly BoxStage[] = ['spin', 'burst', 'reveal', 'card']

/**
 * 货轮的汽笛：到了（装满货回来）/ 卸完货走了；以及海上发射台的声音（规划 1.16.0 §4.4）：
 * 倒计时开始的警报、整十秒的报时（`launch-mark`）、最后十秒的嘀（`launch-tick`，最后三秒
 * `launch-tick-final` 更高更急）、点火前的低频隆隆（`launch-rumble`）、点火爆燃、升空轰鸣。
 */
export type FreighterHorn =
  | 'arrive'
  | 'leave'
  | 'launch-warn'
  | 'launch-mark'
  | 'launch-tick'
  | 'launch-tick-final'
  | 'launch-rumble'
  | 'launch-ignite'
  | 'launch-liftoff'

/** 没钓上来的那条鱼：结果卡片只给剪影和稀有度，不报名字（规划 1.13.0 T1）。 */
export interface FishingEscape {
  look: FishLook
  rarity: FishingRarity
  /** 断线时收线进度已过 `nearMissProgress`：标题改成「差一点！」。 */
  nearMiss: boolean
}

/**
 * 一竿的挥杆日志（规划 1.13.0 T0，云端表 `fishing_casts`）。从饵抛出去算起，到这一竿
 * 结束为止；力度条阶段就取消的不算一竿。只在一竿结束时产出一次，状态机里只累积数字。
 *
 * `cancelled` 是等鱼时放弃（或离开游戏、失焦时被中止）；收线中按 Q 是 `gave-up`。
 */
export interface FishingCastRecord {
  /** 规则版本（云端 `app_version`）：主题改了手感参数就换，数据按调参前后分开看。 */
  revision: string
  castAt: string
  outcome: FishingOutcome | 'cancelled'
  zone: string
  speciesId: string | null
  sizeClass: 'small' | 'medium' | 'large' | null
  sizeCm: number | null
  /** 抽到的鱼当时图鉴里还没有（检验新鱼加成）；没抽鱼时为 null。 */
  unseen: boolean | null
  castPower: number
  perfectCast: boolean
  strike: 'perfect' | 'normal' | null
  waitSec: number
  reelSec: number | null
  progressEnd: number | null
  maxTension: number | null
  struggles: number | null
  /** 挣扎时间里顶对方向的比例；没挣扎过为 null。 */
  counteredRatio: number | null
  wrongWaySec: number | null
  /** 这一竿处于连续失败后的保底放宽。 */
  assist: boolean
  /** 这一竿抛在鱼汛钓点上（鱼多、上钩快），成功率要和普通钓点分开看。 */
  frenzy: boolean
  behavior: string | null
  night: boolean
  rain: boolean
  input: FishingInputDevice
}

export type FishingSnapshot =
  /** 停在钓点里，可以按 F 抛竿；`frenzy` 是鱼汛钓点（鱼多、上钩快）。 */
  | { phase: 'ready'; spotLabel: string; frenzy?: boolean }
  /**
   * 停在漂着的箱子旁边（规划 1.15.0）：可以开箱（`cooldown` 秒后，0 = 现在就能开）；同时也在
   * 钓点里就带上 `spotLabel`，面板上两个按钮都给。`boxes` 是水里还有几只，`deck` 是甲板上还有几只。
   */
  | {
      phase: 'box-ready'
      cooldown: number
      boxes: number
      deck: number
      /** 圈里有箱子，但小艇开得太快：提示「慢一点」（捞不了）。 */
      tooFast?: boolean
      spotLabel?: string
      frenzy?: boolean
    }
  /** 力度条在近、远之间往返；`ideal*` 是落进圈心的那一段。`boxReady`：旁边有箱子能开。 */
  | { phase: 'casting'; power: number; idealMin: number; idealMax: number; boxReady?: boolean }
  /** 等鱼：`nibble` 是假咬（浮标轻点），`biting` 是真咬（窗口期内按 F 提竿）。 */
  | {
      phase: 'waiting'
      perfect: boolean
      nibble: boolean
      biting: boolean
      /**
       * 假咬的样子，暗示鱼多大（规划 1.13.0 T3）：`tap` 小鱼快速轻点、`dip` 中鱼点一下、
       * `drag` 大鱼慢慢往下拖。不在假咬时为 null。真咬三档一样。
       */
      nibbleKind?: 'tap' | 'dip' | 'drag' | null
      /** 旁边有箱子能开：按「开箱」先收线再开箱。 */
      boxReady?: boolean
    }
  /**
   * 收线：`run` 是鱼正往画面哪边冲（挣扎时 ±1，否则 0），`countering` 是玩家正往
   * 反方向拉竿顶住；`strike` 是提竿那一下的成色。
   */
  | {
      phase: 'reeling'
      progress: number
      tension: number
      struggling: boolean
      run: -1 | 0 | 1
      countering: boolean
      strike: 'perfect' | 'normal'
      /** 鱼的性格（规划 1.13.0 T2）；`default` 是原来的挣扎。 */
      behavior?: 'default' | 'glider' | 'clinger' | 'darter' | 'heavy'
      /** 扒底的鱼扒住了礁石：收线停住，松一下手就松开。 */
      clamped?: boolean
    }
  /** 开船停到漂流瓶指的地方：找到了宝物（规划 1.13.0 T6）。 */
  | {
      phase: 'found'
      treasureId: string
      name: string
      emoji: string
      text: string
      /** 找到的是宝物、海图碎片还是钓场（卡片标题和收进哪一页不同）；默认宝物。 */
      kind?: 'treasure' | 'chart' | 'ground'
    }
  | {
      phase: 'result'
      outcome: FishingOutcome
      catch: FishingCatch | null
      elapsed?: number
      /** 断线时知道是哪条鱼跑了：给剪影和稀有度色环。 */
      escaped?: FishingEscape
      boxReady?: boolean
    }
  /**
   * 捞箱、开箱（规划 1.15.0）：`elapsed` 是这一阶段过了几秒，`duration` 是这一阶段多长（拖箱按
   * 距离，卡片等「收下」时为 null）。`reveal` 在箱子靠泊那一刻定下（之后不会再变），之前为 null。
   */
  | {
      phase: 'box'
      stage: BoxStage
      elapsed: number
      duration?: number | null
      reveal: BoxReveal | null
    }

/** 图鉴里的一种鱼：没钓到时显示剪影和 `hint`。 */
export interface FishCatalogEntry {
  id: string
  name: string
  rarity: FishingRarity
  look: FishLook
  hint: string
  /** 能钓到它的水域（按出现多少排）。 */
  habitats: readonly string[]
  /** 一句话说去哪找（「礁坪最多，断崖边也有」）；图鉴卡片上就显示，没钓到也给。 */
  whereToFind?: string
  /** 只在夜里 / 雨天出现。 */
  conditionLabel?: string
  observation?: string
  sizeRangeCm?: readonly [number, number]
  /** 钓法小贴士：钓到过才显示（规划 1.13.0 T2）。 */
  tip?: string
  /** 鱼（默认）、钓上来的怪东西、小收藏、开船找到的宝物。宝物没有 3D 模型，用 `emoji` 画。 */
  kind?: 'fish' | 'oddity' | 'keepsake' | 'treasure' | 'chart'
  emoji?: string
  /** 这一条记在哪本收集里（`collection_entries.collection_id`）；默认 `fish`。 */
  collection?: 'fish' | 'oddities' | 'keepsakes' | 'treasures' | 'charts'
  /** 异色版的长相（只有鱼有）：图鉴「异色」小格里画它。 */
  shinyLook?: FishLook
}

/** 异色版记在这本收集里（`entryId` = 鱼种 id），和 `fish` 那本分开，旧条目不动。 */
export const SHINY_COLLECTION = 'shiny'

/** 图鉴「盲盒」里的一件（规划 1.15.0 B3）：玩具或空箱彩蛋。 */
export interface ToyCatalogEntry {
  id: string
  name: string
  series: 'mecha' | 'car' | 'dino' | 'space' | 'egg'
  tier: BoxTier
  emoji: string
  color: string
  accent: string
  hint: string
  /** 变形金刚的零件：属于哪一台（`robot` 是 `ToyRobot.id`）、哪个部位。 */
  robot?: string
  partLabel?: string
}

/** 一台变形金刚（图鉴里一格四个零件）。 */
export interface ToyRobot {
  id: string
  name: string
  factionLabel: string
  faction: 'autobot' | 'decepticon'
  vehicleLabel: string
  color: string
  /** 4 个零件的条目 id。 */
  parts: readonly string[]
}

/** 图鉴「盲盒」：三个架子（变形金刚、赛车、恐龙）+ 空箱彩蛋；`total` 是玩具总数（不含彩蛋）。 */
export interface ToyCatalog {
  label: string
  shelves: readonly {
    id: 'mecha' | 'car' | 'dino' | 'space' | 'egg'
    label: string
    icon: string
    entries: readonly ToyCatalogEntry[]
  }[]
  robots: readonly ToyRobot[]
  total: number
}

/** 玩具和空箱彩蛋各自记在哪本收集里。 */
export const TOY_COLLECTIONS = ['toys', 'boxeggs'] as const

/** 图鉴按水域分页：每种鱼放在它最常出现的那片水域。 */
export interface FishCatalog {
  pages: readonly {
    label: string
    entries: readonly FishCatalogEntry[]
    /** 图鉴目录里的分组名（如「水域」「钓场」）；不给就不分组。 */
    group?: string
    /** 目录里名字前的小图标（钓场用自己的 emoji）。 */
    icon?: string
  }[]
  /** 每片水域在海上长什么样（键是水域名）：孩子照着颜色找地方。 */
  zoneGuides?: Readonly<Record<string, string>>
  /** 不算进鱼的收集进度的附加页（「怪东西」：杂物和宝物）。 */
  extras?: { label: string; entries: readonly FishCatalogEntry[] }
  /** 附加页「海图」：海图碎片和钓场（规划 1.14.0）。同样不算进鱼的收集进度。 */
  charts?: { label: string; entries: readonly FishCatalogEntry[] }
  /** 附加页「小收藏」：贝壳、海玻璃、海星……（内容扩充 3），页上有自己的集齐进度。 */
  keepsakes?: { label: string; entries: readonly FishCatalogEntry[] }
  /** 异色版的概率（图鉴里「异色」那一格的说明用）。 */
  shinyChance?: number
  /** 「盲盒」大分类（规划 1.15.0 B3）。 */
  toys?: ToyCatalog
}

export interface BoatFishing {
  /** 抛竿到出结果之前为 true：这段时间小艇刹停、右键与 WASD 不驾驶。 */
  readonly engaged: boolean
  /** 这片海能钓到的全部鱼种（图鉴的目录）。 */
  readonly catalog: FishCatalog
  /** 用真实秒数推进；`pose` 是小艇此刻的位姿，`view` 是此刻的画面朝向。 */
  update(realSeconds: number, pose: BoatPose, input: FishingInput, view?: FishingView): void
  snapshot(): FishingSnapshot | null
  /** 告诉钓鱼会话图鉴里已有哪些鱼（没钓到过的更容易咬钩）；不关心的主题可以不实现。 */
  setCollected?(ids: Iterable<string>): void
  /** 取走上一次以来结束的挥杆日志（取走即清空）；不记日志的主题可以不实现。 */
  takeCastRecords?(): FishingCastRecord[]
  /** 告诉会话捞到过几个漂流瓶、找到过哪些宝物（决定哪些宝物点显形）。 */
  setTreasureProgress?(bottles: number, found: Iterable<string>): void
  /** 取走上一次以来找到的宝物 id（取走即清空）。 */
  takeDiscoveries?(): string[]
  /** 此刻该去哪儿；没有目标为 null。 */
  guideTarget?(): FishingGuide | null
  /** 发射台的现状：没解锁或没平台时为 null。目标卡片用它显示火箭倒计时。 */
  launchStatus?(): LaunchStatus | null
  /** 告诉会话图鉴里已有哪些玩具和彩蛋（没拿过的更容易开到，规划 1.15.0）。 */
  setCollectedToys?(ids: Iterable<string>): void
  /** 取走上一次以来开出来的东西（取走即清空）：记进 `toys` / `boxeggs`。 */
  takeBoxOpenings?(): BoxReveal[]
  /** 取走上一次以来货轮的汽笛（取走即清空）。 */
  takeHorns?(): FreighterHorn[]
  /** 本机存档（规划 1.15.0 第二轮）：货轮的库存、阶段、水里的箱子、保底、冷却；刷新接着走。 */
  saveBlindBox?(): unknown
  restoreBlindBox?(state: unknown): void
  /** 离开游戏、失焦等场合：中止当前这一竿，不算失败。 */
  cancel(): void
}

const KEY = 'boatFishing'
export function attachBoatFishing(root: THREE.Object3D, fishing: BoatFishing): void {
  root.userData[KEY] = fishing
}
export function getBoatFishing(root: THREE.Object3D): BoatFishing | undefined {
  return root.userData[KEY] as BoatFishing | undefined
}
