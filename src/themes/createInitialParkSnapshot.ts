import { createFacilityInstance, type FacilityInstance } from '../domain/facilities/Facility'
import type { RoadCell } from '../domain/world/RoadNetwork'
import type { ThemePack } from './types'
import type { DecorationInstance } from '../domain/decorations/Decoration'

export interface InitialParkSnapshot {
  themeId: string
  themeVersion: number
  layoutVersion: number
  coins: number
  cleanliness: number
  facilities: FacilityInstance[]
  roads: RoadCell[]
  decorations: DecorationInstance[]
}

export function createInitialParkSnapshot(theme: ThemePack): InitialParkSnapshot {
  return {
    themeId: theme.id,
    themeVersion: theme.version,
    layoutVersion: theme.initialState.layoutVersion,
    coins: theme.initialState.coins,
    cleanliness: theme.initialState.cleanliness,
    facilities: theme.initialState.facilities.map((facility) => {
      const definition = theme.facilities.definitions[facility.definitionId]
      if (!definition) throw new Error(`预置设施 ${facility.id} 引用了未知设施`)
      return createFacilityInstance(
        facility.id,
        definition,
        facility.gridPosition,
        facility.rotation,
      )
    }),
    decorations: [...structuredClone(theme.initialState.decorations ?? [])],
    roads: theme.initialState.roads.map((coordinate) => ({
      coordinate: { ...coordinate },
      visitorCount: 0,
    })),
  }
}
