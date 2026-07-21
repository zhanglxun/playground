import type { ThemePack } from './types'

export type InitialFacilityAction = 'move' | 'demolish'

export function isInitialFacilityActionAllowed(
  theme: ThemePack,
  facilityId: string,
  action: InitialFacilityAction,
): boolean {
  const initialFacility = theme.initialState.facilities.find(({ id }) => id === facilityId)
  if (!initialFacility) return true
  return action === 'move' ? initialFacility.movable : initialFacility.demolishable
}
