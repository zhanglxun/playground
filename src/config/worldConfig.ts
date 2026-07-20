export const WORLD_CONFIG = {
  playableHalfSize: 42,
  cameraBoundary: 46,
  groundSurfaceY: 0.42,
  waterLevel: -0.55,
  backgroundColor: 0x9adcf7,
  fogNear: 110,
  fogFar: 230,
} as const

export const MAP_GRID_CONFIG = {
  width: 50,
  height: 50,
  cellSize: 2,
  originWorldX: -50,
  originWorldZ: -50,
  buildableRadius: WORLD_CONFIG.playableHalfSize,
} as const

export const PARK_ENTRANCE_GRID = { x: 24, y: 44 } as const
