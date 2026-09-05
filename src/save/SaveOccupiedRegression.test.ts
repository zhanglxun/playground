import { describe, it, expect } from 'vitest'
import { PARIS_THEME } from '../themes/paris/parisTheme'
import { createInitialParkSnapshot } from '../themes/createInitialParkSnapshot'
import { MapGrid } from '../domain/world/MapGrid'
import { MapOccupancy } from '../domain/world/MapOccupancy'
import { RoadNetwork } from '../domain/world/RoadNetwork'
import { ParkBuildSystem } from '../domain/build/ParkBuildSystem'
import { DecorationBuildSystem } from '../domain/decorations/DecorationBuildSystem'
import type { FacilityInstance } from '../domain/facilities/Facility'

describe('Paris Occupied Grid Regression', () => {
  it('prevents occupied grid collision when saved facilities replace initial decorations', () => {
    const grid = new MapGrid(PARIS_THEME.world.mapGrid)
    const occupancy = new MapOccupancy(grid)
    const facilities = PARIS_THEME.facilities.definitions
    const roads = new RoadNetwork(grid, occupancy)
    const park = new ParkBuildSystem(occupancy, facilities, {
      initialCoins: PARIS_THEME.initialState.coins,
    })
    const decorations = new DecorationBuildSystem(
      occupancy,
      PARIS_THEME.content?.decorations ?? {},
      park,
    )

    // 1. Initial world creation (matches Game constructor)
    const initialPark = createInitialParkSnapshot(PARIS_THEME)
    park.restore({ coins: initialPark.coins, facilities: initialPark.facilities })
    decorations.restore(initialPark.decorations)

    // Initial state has paris-guide-easel at (29, 41)
    expect(occupancy.getOccupant({ x: 29, y: 41 })).toEqual({
      entityId: 'paris-guide-easel',
      kind: 'decoration',
    })

    // Saved facility: clock-tower (2x2) at (28, 40), covering (28,40), (29,40), (28,41), (29,41)
    const savedClockTower: FacilityInstance = {
      id: 'facility-11',
      level: 1,
      status: 'boarding',
      rotation: 0,
      durability: 100,
      definitionId: 'clock-tower',
      gridPosition: { x: 28, y: 40 },
      totalRevenue: 0,
      entranceNodeId: 'road:28:42',
      queueVisitorIds: [],
      ridingVisitorIds: [],
    }

    // 2. Load game sequence with the fix:
    // Both initial facilities AND initial decorations must be released before restoring saved state
    park.restore({ coins: 1000, facilities: [] })
    decorations.restore([])
    roads.restore([{ coordinate: { ...PARIS_THEME.world.entrance }, visitorCount: 0 }])
    park.restore({ coins: 1000, facilities: [savedClockTower] })
    decorations.restore([])

    // Now (29, 41) is occupied by facility-11 (clock-tower), without any PlacementError!
    expect(occupancy.getOccupant({ x: 29, y: 41 })).toEqual({
      entityId: 'facility-11',
      kind: 'facility',
    })
  })
})
