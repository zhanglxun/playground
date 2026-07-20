import { MAP_GRID_CONFIG } from '../../config/worldConfig'
import { MapGrid } from './MapGrid'

export function createDefaultMapGrid(): MapGrid {
  return new MapGrid(MAP_GRID_CONFIG)
}
