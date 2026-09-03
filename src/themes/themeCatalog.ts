import type { ThemeId } from './types'

export interface ThemeCatalogEntry {
  id: ThemeId
  cityName: string
  title: string
  description: string
  icon: string
  availability: 'playable' | 'planned'
}

export const THEME_CATALOG: readonly ThemeCatalogEntry[] = [
  {
    id: 'sydney',
    cityName: '悉尼',
    title: '海港小小乐园',
    description: '在歌剧院、海港大桥和滨水天际线之间建设亲子主题乐园。',
    icon: '🌉',
    availability: 'playable',
  },
  {
    id: 'guangzhou',
    cityName: '广州',
    title: '珠江岭南乐园',
    description: '沿珠江探索广州塔、珠江新城与岭南绿化主题。',
    icon: '🌆',
    availability: 'playable',
  },
  {
    id: 'paris',
    cityName: '巴黎',
    title: '塞纳河艺术乐园',
    description: '在卢浮宫、玻璃金字塔与塞纳河畔建设优雅的艺术主题乐园。',
    icon: '🗼',
    availability: 'playable',
  },
  {
    id: 'egypt',
    cityName: '埃及',
    title: '金字塔绿洲乐园',
    description: '在吉萨金字塔、狮身人面像与尼罗河畔建设阳光沙漠主题乐园。',
    icon: '🐫',
    availability: 'playable',
  },
  {
    id: 'new-zealand',
    cityName: '新西兰',
    title: '南北岛牧场乐园',
    description: '在南岛库克山牧场与北岛银蕨森林之间架起跨海大桥，经营一座横跨两岛的乐园。',
    icon: '🐑',
    availability: 'playable',
  },
  {
    id: 'atoll-lagoon',
    cityName: '热带环礁',
    title: '环礁潟湖乐园',
    description: '在礁湖、白沙滩与三座外岛之间经营一座热带海岛乐园，看帆船、鱼群与海鸟往来。',
    icon: '🐠',
    availability: 'playable',
  },
]
