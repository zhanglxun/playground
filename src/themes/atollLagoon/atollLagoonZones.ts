import type { ZonePack } from '../types'

/**
 * 热带环礁乐园的两个首发主题区 —— **批次 D**（M12 §6）。
 *
 * 两区的地理定位不是随便选的，它们各自贴着一处已有的地标，玩家一眼能看出"这一片
 * 是干什么的"：
 *
 * | 区 | 贴着谁 | 性格 |
 * |---|---|---|
 * | 🪸 珊瑚探秘区 | 西侧观景木栈道与浮潜湾（`atoll-snorkel-boardwalk`） | 观察、色彩、海洋生态 |
 * | 🌴 海湾度假区 | 东侧海岛度假酒店（`atoll-island-hotel`） | 轻松、家庭、度假仪式感 |
 *
 * `unlock: {}` = 开局即可建。首发不给这两区加解锁门槛：主岛开局是一整块空地，
 * 再把装饰锁起来，新档头半小时就只剩铺路可做。
 *
 * `zoneDetection` 两区都是 `minCount: 4` / `adjacency: 8`，与新西兰一致——跨主题
 * 保持同一个成区手感，玩家不必为每个主题重新学一遍要摆几个。
 */
export const ATOLL_LAGOON_ZONES = [
  {
    id: 'coral-discovery',
    name: '珊瑚探秘区',
    icon: '🪸',
    scope: 'atoll-lagoon',
    palette: 'coral-reef',
    groundPavingKey: 'coral-shingle',
    decorations: [
      'coral-garden',
      'diving-telescope',
      'turtle-sign',
      'tide-pool',
      'buoy-string',
      'shell-bench',
    ],
    facilitySkins: ['coral-dive-drop-tower', 'turtle-carousel'],
    unlock: {},
    zoneDetection: { minCount: 4, adjacency: 8 },
  },
  {
    id: 'bay-resort',
    name: '海湾度假区',
    icon: '🌴',
    scope: 'atoll-lagoon',
    palette: 'bay-resort',
    groundPavingKey: 'boardwalk-sand',
    decorations: [
      'palm-lounger',
      'striped-parasol',
      'sandcastle',
      'surfboard-rack',
      'flower-arch',
      'cocktail-cart',
    ],
    facilitySkins: ['palm-cafe', 'bay-ferris-wheel'],
    unlock: {},
    zoneDetection: { minCount: 4, adjacency: 8 },
  },
] as const satisfies readonly ZonePack[]
