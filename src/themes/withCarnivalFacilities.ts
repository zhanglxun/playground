import {
  CARNIVAL_FACILITY_DEFINITIONS,
  CARNIVAL_FACILITY_IDS,
  CARNIVAL_FACILITY_MENU,
} from '../data/carnivalFacilities'
import type { ThemePack } from './types'
import { validateThemePack } from './validateThemePack'

/** The only shared-content injection point. Never mutate a theme's local catalog. */
export function withCarnivalFacilities<T extends ThemePack>(theme: T): T {
  for (const id of CARNIVAL_FACILITY_IDS)
    if (theme.facilities.definitions[id]) throw new Error(`共享设施 ID 冲突: ${id}`)
  const definitions = { ...theme.facilities.definitions }
  const presentations = { ...theme.facilities.presentations }
  const menuItems = [...theme.facilities.menuItems]
  for (const [id, source] of Object.entries(CARNIVAL_FACILITY_DEFINITIONS)) {
    const definition = {
      ...source,
      footprint: { ...source.footprint },
      entranceOffset: { ...source.entranceOffset },
    }
    definitions[id] = definition
    presentations[id] = {
      name: definition.name,
      description: definition.description,
      modelKey: definition.modelKey,
      ...CARNIVAL_FACILITY_MENU[id]!,
    }
    menuItems.push({
      definitionId: id,
      icon: presentations[id]!.icon,
      order: presentations[id]!.menuOrder,
    })
  }
  const result = {
    ...theme,
    facilities: {
      ...theme.facilities,
      definitions,
      presentations,
      menuItems: menuItems.sort((a, b) => a.order - b.order),
      sharedFacilityIds: [...theme.facilities.sharedFacilityIds, ...CARNIVAL_FACILITY_IDS],
    },
    models: {
      ...theme.models,
      facilityModelKeys: [
        ...new Set([...theme.models.facilityModelKeys, ...CARNIVAL_FACILITY_IDS]),
      ],
    },
    missions: {
      ...theme.missions,
      initialUnlockedFacilityIds: [
        ...theme.missions.initialUnlockedFacilityIds,
        ...CARNIVAL_FACILITY_IDS,
      ],
    },
  }
  validateThemePack(result)
  return result
}
