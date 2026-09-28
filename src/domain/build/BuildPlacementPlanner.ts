import type { FacilityDefinition, FacilityRotation } from '../facilities/Facility'
import {
  createFacilityInstance,
  getFacilityOccupiedCells,
  getRotatedFootprint,
} from '../facilities/Facility'
import type { GridCoordinate } from '../world/MapGrid'
import type { PlacementResult } from '../world/MapOccupancy'
import { MapOccupancy } from '../world/MapOccupancy'

export interface FacilityPlacementPlan {
  anchor: GridCoordinate
  cells: GridCoordinate[]
  result: PlacementResult
  rotation: FacilityRotation
}

export function getCenteredFacilityAnchor(
  hoveredCell: GridCoordinate,
  definition: Pick<FacilityDefinition, 'footprint'>,
  rotation: FacilityRotation,
): GridCoordinate {
  const footprint = getRotatedFootprint(definition.footprint, rotation)
  return {
    x: hoveredCell.x - Math.floor((footprint.width - 1) / 2),
    y: hoveredCell.y - Math.floor((footprint.height - 1) / 2),
  }
}

export function planFacilityPlacement(
  definition: FacilityDefinition,
  hoveredCell: GridCoordinate,
  rotation: FacilityRotation,
  occupancy: MapOccupancy,
  ignoreEntityId?: string,
): FacilityPlacementPlan {
  const anchor = getCenteredFacilityAnchor(hoveredCell, definition, rotation)
  const previewInstance = createFacilityInstance('build-preview', definition, anchor, rotation)
  const cells = getFacilityOccupiedCells(previewInstance, definition)

  return {
    anchor,
    cells,
    result: occupancy.checkFacilityPlacement(previewInstance, definition, { ignoreEntityId }),
    rotation,
  }
}
