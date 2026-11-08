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
  // MVP（2026-11）：只有一种工事、两条航线，只在开发环境出现；条件之后按正式主题再定。
  availability: 'playable',
  unlock: { kind: 'always' },
}

export const THEME_CATALOG: readonly ThemeCatalogEntry[] = [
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
    unlock: { kind: 'themes-visited', count: 3 },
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
    unlock: { kind: 'coins-in-one-park', amount: 20_000 },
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
    unlock: { kind: 'themes-visited', count: 3 },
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
    unlock: { kind: 'themes-visited', count: 3 },
  },
  // 崖岛要塞 MVP：只在开发环境出现（和注册表保持一致）。
  ...(import.meta.env.DEV ? [CLIFF_FORTRESS_ENTRY] : []),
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
    unlock: { kind: 'themes-visited', count: 3 },
  },
]
