import {
  ALPINE_TRANSIT_DEFINITIONS,
  ALPINE_TRANSIT_IDS,
  RAILWAY_BOOTH,
  ROPEWAY_BOOTH,
} from '../../data/alpineTransit'
import type { ThemeFacilityCatalog } from '../createThemeFacilityCatalog'
import type { InitialFacilityState } from '../types'

/** 两条观光交通的展示：可跟随；不进建造菜单（只有预置的那一条）。 */
const TRANSIT_PRESENTATION = {
  'alpine-railway': { icon: '🚂', menuOrder: 120, followable: true, accentColor: '#b72d2b' },
  'alpine-ropeway': { icon: '🚡', menuOrder: 121, followable: true, accentColor: '#c0302b' },
} as const

/**
 * 给目录加上小火车与双峰索道（S3）。只加定义与展示，不加菜单项：玩家建不了第二条铁路，
 * 这两条是预置、不可移动不可拆的（见 {@link GOLDEN_PEAK_PRESET_FACILITIES}）。
 *
 * 目录底子暂借环礁潟湖，B1 经营接入时按拍板换成"共用前面主题的设施、文案重写、不放水上设施"。
 */
export function withAlpineTransit(base: ThemeFacilityCatalog): ThemeFacilityCatalog {
  for (const id of ALPINE_TRANSIT_IDS)
    if (base.definitions[id]) throw new Error(`观光交通设施 ID 冲突: ${id}`)
  const definitions = { ...base.definitions }
  const presentations = { ...base.presentations }
  for (const id of ALPINE_TRANSIT_IDS) {
    const source = ALPINE_TRANSIT_DEFINITIONS[id]
    definitions[id] = {
      ...source,
      footprint: { ...source.footprint },
      entranceOffset: { ...source.entranceOffset },
    }
    presentations[id] = {
      name: source.name,
      description: source.description,
      modelKey: source.modelKey,
      ...TRANSIT_PRESENTATION[id],
    }
  }
  return {
    ...base,
    definitions,
    presentations,
    themeSpecificFacilityIds: [...base.themeSpecificFacilityIds, ...ALPINE_TRANSIT_IDS],
  }
}

export const RAILWAY_ID = 'golden-peak-railway'
export const ROPEWAY_ID = 'golden-peak-ropeway'

/** 两间售票亭在小镇南缘的草甸上，门朝南。 */
export const GOLDEN_PEAK_PRESET_FACILITIES: readonly InitialFacilityState[] = [
  {
    id: RAILWAY_ID,
    definitionId: 'alpine-railway',
    gridPosition: RAILWAY_BOOTH,
    rotation: 0,
    movable: false,
    demolishable: false,
  },
  {
    id: ROPEWAY_ID,
    definitionId: 'alpine-ropeway',
    gridPosition: ROPEWAY_BOOTH,
    rotation: 0,
    movable: false,
    demolishable: false,
  },
]

export const ALPINE_TRANSIT_MODEL_KEYS = ALPINE_TRANSIT_IDS.map(
  (id) => ALPINE_TRANSIT_DEFINITIONS[id].modelKey,
)
