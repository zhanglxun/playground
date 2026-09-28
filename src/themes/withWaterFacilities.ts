import { WATER_FACILITY_DEFINITIONS, WATER_FACILITY_IDS } from '../data/waterFacilities'
import type { ThemeFacilityCatalog } from './createThemeFacilityCatalog'

/** 为明确支持水上建设的主题添加设施定义与菜单，不修改共享基础目录。 */
const WATER_MENU = {
  'jet-ski': { icon: '🚤', menuOrder: 111, followable: true, accentColor: '#f2c14e' },
  'parasail-tow': { icon: '🪂', menuOrder: 112, followable: true, accentColor: '#e8573f' },
  seaplane: { icon: '🛩️', menuOrder: 113, followable: true, accentColor: '#2a9d95' },
} as const

export function withWaterFacilities(base: ThemeFacilityCatalog): ThemeFacilityCatalog {
  for (const id of WATER_FACILITY_IDS)
    if (base.definitions[id]) throw new Error(`水上设施 ID 冲突: ${id}`)
  const definitions = { ...base.definitions }
  const presentations = { ...base.presentations }
  const menuItems = [...base.menuItems]
  for (const id of WATER_FACILITY_IDS) {
    const source = WATER_FACILITY_DEFINITIONS[id]
    definitions[id] = {
      ...source,
      footprint: { ...source.footprint },
      entranceOffset: { ...source.entranceOffset },
      waterfront: { ...source.waterfront, lane: { ...source.waterfront.lane } },
    }
    presentations[id] = {
      name: source.name,
      description: source.description,
      modelKey: source.modelKey,
      ...WATER_MENU[id],
    }
    menuItems.push({ definitionId: id, icon: WATER_MENU[id].icon, order: WATER_MENU[id].menuOrder })
  }
  return {
    ...base,
    definitions,
    presentations,
    menuItems: menuItems.sort((a, b) => a.order - b.order),
    themeSpecificFacilityIds: [...base.themeSpecificFacilityIds, ...WATER_FACILITY_IDS],
  }
}
