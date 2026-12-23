import type { ThemeId } from './types'
import type { ThemeUnlockCondition } from './themeUnlock'

export interface ThemeCatalogEntry {
  id: ThemeId
  cityName: string
  title: string
  description: string
  icon: string
  availability: 'playable' | 'planned'
  /**
   * 解锁条件。**未解锁卡片上那句话由它推导**（`describeThemeUnlock`），不要在 UI 里
   * 另写一份——那正是这份字段要根除的问题，见 `themeUnlock.ts` 顶部。
   *
   * 六个已上线主题一律 `always`：解锁系统只管新主题，不去锁老玩家已经在玩的乐园。
   */
  unlock: ThemeUnlockCondition
}

const CLIFF_FORTRESS_ENTRY: ThemeCatalogEntry = {
  id: 'cliff-fortress',
  cityName: '崖岛要塞',
  title: '崖岛要塞 · 海防战',
  description: '海盗从海上来！在要塞与海湾架起岸防炮，守住码头和六边形要塞，一波比一波更猛。',
  icon: '🏰',
  // 2026-11-10 正式接入。解锁梯子的最后一级（见 UNLOCK_LADDER_NOTE）。
  availability: 'playable',
  unlock: { kind: 'coins-in-one-park', amount: 18_000 },
}

/**
 * 解锁梯子（2026-11-22，奇境乐园产品化 1.18.1）：新主题不再是「经营过 3 个主题」一把钥匙开所有门，
 * 而是按**单座乐园的金币余额**逐级开放——1,000 → 2,500 → 3,500 → 5,000 → 6,000 → 8,000 → 12,000 → 18,000
 * （3,500 是 2026-12-02 潮汐滩涂、6,000 是 2026-12-23 鲸屿接入时插进来的）。
 * 玩家永远看得到下一座岛离自己还有多远，选择页把它画成「雾中的岛」+ 进度环。
 *
 * 数值怎么定的：判据是存档摘要里的**当前余额**（不是累计收入——选择页不读存档正文，见 D5，
 * 加累计字段要动存档版本，而升版本有云同步的前科），而玩家会不断把钱花在建造上，余额天然低于累计。
 * 所以锚点取成就里「累计赚取」的档位（2,000 / 10,000 / 40,000）的一半以下：开局 500，
 * 第一座新岛对应「攒下一笔」，最后一座对应「中期富余」，都低于三星成就。
 * **这是第一版，没有用真实玩家曲线核对过**；内测后按战报/存档里的余额分布再调——只改这一处，
 * 文案和进度自动跟着变。已经解锁过的主题不会被收回（`unlockThemes` 只并不删），老玩家不受影响。
 */
/**
 * 只在本地开发环境出现的在建主题卡片，与 `themes/index.ts` 的 `DEV_PLAYABLE_THEMES` 对应。
 * 目前没有（潮汐滩涂 2026-12-02 已毕业）。
 */
const DEV_PLAYABLE_CATALOG: readonly ThemeCatalogEntry[] = []

export const THEME_CATALOG: readonly ThemeCatalogEntry[] = [
  ...DEV_PLAYABLE_CATALOG,
  {
    id: 'coral-cove',
    cityName: '珊瑚秘湾',
    title: '珊瑚秘湾',
    description: '在双岛花园与珊瑚浅湾之间自由驾驶，保留标准建设、天气与任务系统。',
    icon: '🏝️',
    availability: 'playable',
    unlock: { kind: 'always' },
  },
  // 珊瑚秘湾的升级版，排在它后面。2026-10-27 正式接入，按新主题的标准带条件开放。
  {
    id: 'coral-archipelago',
    cityName: '珊瑚群岛',
    title: '珊瑚群岛',
    description: '珊瑚秘湾的升级版：一片海上散落着六座小岛，开船、靠岸、钓鱼，坐渡轮去小岛上建设。',
    icon: '⛵',
    availability: 'playable',
    unlock: { kind: 'coins-in-one-park', amount: 1_000 },
  },
  {
    id: 'jade-peak',
    cityName: '翡翠孤峰',
    title: '翡翠孤峰',
    description: '走进火山孤峰与环礁潟湖，在山岚小舍、白沙滩和 Z 字水屋浮桥之间建设海岛乐园。',
    icon: '⛰️',
    availability: 'playable',
    unlock: { kind: 'always' },
  },
  {
    id: 'sydney',
    cityName: '悉尼',
    title: '海港小小乐园',
    description: '在歌剧院、海港大桥和滨水天际线之间建设亲子主题乐园。',
    icon: '🌉',
    availability: 'playable',
    unlock: { kind: 'always' },
  },
  {
    id: 'guangzhou',
    cityName: '广州',
    title: '珠江岭南乐园',
    description: '沿珠江探索广州塔、珠江新城与岭南绿化主题。',
    icon: '🌆',
    availability: 'playable',
    unlock: { kind: 'always' },
  },
  {
    id: 'paris',
    cityName: '巴黎',
    title: '塞纳河艺术乐园',
    description: '在卢浮宫、玻璃金字塔与塞纳河畔建设优雅的艺术主题乐园。',
    icon: '🗼',
    availability: 'playable',
    unlock: { kind: 'always' },
  },
  {
    id: 'egypt',
    cityName: '埃及',
    title: '金字塔绿洲乐园',
    description: '在吉萨金字塔、狮身人面像与尼罗河畔建设阳光沙漠主题乐园。',
    icon: '🐫',
    availability: 'playable',
    unlock: { kind: 'always' },
  },
  {
    id: 'new-zealand',
    cityName: '新西兰',
    title: '南北岛牧场乐园',
    description: '在南岛库克山牧场与北岛银蕨森林之间架起跨海大桥，经营一座横跨两岛的乐园。',
    icon: '🐑',
    availability: 'playable',
    unlock: { kind: 'always' },
  },
  {
    id: 'atoll-lagoon',
    cityName: '热带环礁',
    title: '环礁潟湖乐园',
    description: '在礁湖、白沙滩与三座外岛之间经营一座热带海岛乐园，看帆船、鱼群与海鸟往来。',
    icon: '🐠',
    availability: 'playable',
    unlock: { kind: 'always' },
  },
  // 以下主题最初作为未解锁规划项加入目录；开放状态和条件继续由同一份数据驱动。
  // 设定出处：docs/planning/后续自然奇观主题规划.md
  {
    id: 'glacier-aurora',
    cityName: '冰川极光',
    title: '冰川极光乐园',
    description: '在蓝冰、漂浮冰山和夜空光幕之间经营一座科考式乐园。',
    icon: '❄️',
    availability: 'playable',
    unlock: { kind: 'coins-in-one-park', amount: 12_000 },
  },
  {
    id: 'red-rock-canyon',
    cityName: '红岩峡谷',
    title: '红岩峡谷乐园',
    description: '在红土平原上经营乐园，脚下是切进高原的河谷，天边立着三座平顶孤峰。',
    icon: '🏜️',
    // 第七个可玩主题（2026-09-06），也是**首个带高度的主题**——地貌是台地系统的逐格
    // 层号，不是画在世界文件里的装饰几何。见
    // docs/planning/milestones/台地地形系统与红岩峡谷场景-实施计划.md。
    availability: 'playable',
    // 这是解锁系统落地后**第一个带真实条件的主题**：六个老主题一律 `always`，
    // 锁只管新的。卡片上那句「经营过 3 个主题后开放」由这个条件推导，不是手写文案。
    unlock: { kind: 'coins-in-one-park', amount: 2_500 },
  },
  {
    id: 'black-sand-coast',
    cityName: '黑沙火山岸',
    title: '黑沙火山岸',
    description: '在北方苔原上经营乐园，脚下是黑沙滩与白色碎浪，远处矮火山，东岸熔岩流进冷海。',
    icon: '🌋',
    // 第十一个可玩主题（2026-10-06）。场景仍在打磨：排在选择页最末，
    // 并像红岩峡谷一样带解锁条件，不让新玩家一进来就从这里开始。
    availability: 'playable',
    unlock: { kind: 'coins-in-one-park', amount: 5_000 },
  },
  {
    id: 'tidal-flats',
    cityName: '潮汐滩涂',
    title: '潮汐滩涂',
    description:
      '海堤后面建乐园，往海那边是一片每天被淹两次的泥滩：树枝状潮沟、绯红盐沼，退潮后去赶海，坐小火车上灯塔岛。',
    icon: '🦀',
    // 第十五个可玩主题（2026-12-02，1.19.0）。场景和声音还在调优：带条件开放，排在黑沙岸后面。
    availability: 'playable',
    unlock: { kind: 'coins-in-one-park', amount: 3_500 },
  },
  {
    id: 'whale-isle',
    cityName: '鲸屿',
    title: '鲸屿',
    description:
      '一座弯弯的小岛，有渔村、樱花坡和灯塔。住在这儿的人都说，夜里贴着地面，能听见很慢很慢的心跳。',
    icon: '🐋',
    // 第十六个可玩主题（2026-12-23，1.19.0）。
    availability: 'playable',
    unlock: { kind: 'coins-in-one-park', amount: 6_000 },
  },
  // 崖岛要塞：2026-11-10 正式接入（和注册表保持一致）。
  CLIFF_FORTRESS_ENTRY,
  {
    id: 'golden-peak-lake',
    cityName: '金峰镜湖',
    title: '金峰镜湖',
    description:
      '在阿尔卑斯山谷里经营乐园：花岗岩巨墙上瀑布落进镜湖，小火车过拱桥，傍晚雪峰染成金顶。',
    icon: '🏔️',
    // 第十二个可玩主题（2026-10-12）。场景仍在打磨：排在选择页最末，
    // 和黑沙岸一样带解锁条件。
    availability: 'playable',
    unlock: { kind: 'coins-in-one-park', amount: 8_000 },
  },
]
