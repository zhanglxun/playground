export interface GridCoordinate {
  x: number
  y: number
}

export interface WorldCoordinate {
  x: number
  z: number
}

export type CellTerrain = 'buildable' | 'background' | 'water' | 'protected'

export interface CellTerrainOverride {
  coordinate: GridCoordinate
  terrain: Exclude<CellTerrain, 'buildable'>
}

export interface MapGridConfig {
  width: number
  height: number
  cellSize: number
  originWorldX: number
  originWorldZ: number
  buildableRadius: number
  buildableHalfWidth?: number
  buildableHalfDepth?: number
  terrainOverrides?: readonly CellTerrainOverride[]
}

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new RangeError(`${name} 必须是正整数`)
  }
}

export class MapGrid {
  readonly width: number
  readonly height: number
  readonly cellSize: number
  readonly originWorldX: number
  readonly originWorldZ: number
  readonly buildableRadius: number
  readonly buildableHalfWidth?: number
  readonly buildableHalfDepth?: number
  private readonly terrainOverrides = new Map<string, CellTerrain>()

  constructor(config: MapGridConfig) {
    assertPositiveInteger(config.width, 'width')
    assertPositiveInteger(config.height, 'height')

    if (!Number.isFinite(config.cellSize) || config.cellSize <= 0) {
      throw new RangeError('cellSize 必须是正有限数')
    }

    if (!Number.isFinite(config.buildableRadius) || config.buildableRadius <= 0) {
      throw new RangeError('buildableRadius 必须是正有限数')
    }

    this.width = config.width
    this.height = config.height
    this.cellSize = config.cellSize
    this.originWorldX = config.originWorldX
    this.originWorldZ = config.originWorldZ
    this.buildableRadius = config.buildableRadius
    this.buildableHalfWidth = config.buildableHalfWidth
    this.buildableHalfDepth = config.buildableHalfDepth
    if (
      (this.buildableHalfWidth !== undefined &&
        (!Number.isFinite(this.buildableHalfWidth) || this.buildableHalfWidth <= 0)) ||
      (this.buildableHalfDepth !== undefined &&
        (!Number.isFinite(this.buildableHalfDepth) || this.buildableHalfDepth <= 0))
    ) {
      throw new RangeError('可建造矩形范围必须大于 0')
    }
    for (const override of config.terrainOverrides ?? []) {
      if (!this.isInBounds(override.coordinate)) {
        throw new RangeError(
          `地形覆盖坐标越界: (${override.coordinate.x}, ${override.coordinate.y})`,
        )
      }
      const key = this.coordinateKey(override.coordinate)
      if (this.terrainOverrides.has(key)) throw new Error(`地形覆盖坐标重复: ${key}`)
      this.terrainOverrides.set(key, override.terrain)
    }
  }

  isInBounds(coordinate: GridCoordinate): boolean {
    return (
      Number.isInteger(coordinate.x) &&
      Number.isInteger(coordinate.y) &&
      coordinate.x >= 0 &&
      coordinate.y >= 0 &&
      coordinate.x < this.width &&
      coordinate.y < this.height
    )
  }

  gridToWorld(coordinate: GridCoordinate): WorldCoordinate {
    this.assertInBounds(coordinate)

    return {
      x: this.originWorldX + (coordinate.x + 0.5) * this.cellSize,
      z: this.originWorldZ + (coordinate.y + 0.5) * this.cellSize,
    }
  }

  worldToGrid(world: WorldCoordinate): GridCoordinate | null {
    if (!Number.isFinite(world.x) || !Number.isFinite(world.z)) return null

    const coordinate = {
      x: Math.floor((world.x - this.originWorldX) / this.cellSize),
      y: Math.floor((world.z - this.originWorldZ) / this.cellSize),
    }

    return this.isInBounds(coordinate) ? coordinate : null
  }

  getTerrain(coordinate: GridCoordinate): CellTerrain {
    this.assertInBounds(coordinate)
    const override = this.terrainOverrides.get(this.coordinateKey(coordinate))
    if (override) return override
    return this.isCellFullyInsideBuildableArea(coordinate) ? 'buildable' : 'background'
  }

  isBuildable(coordinate: GridCoordinate): boolean {
    return this.isInBounds(coordinate) && this.getTerrain(coordinate) === 'buildable'
  }

  /**
   * 中途放开一批格子（鲸屿升星后抬出水面的滩地）。只放开、不收回：玩家可能已经在上面建了东西。
   * 返回真正变化的格数，重复调用无害。
   */
  openCells(coordinates: readonly GridCoordinate[]): number {
    let opened = 0
    for (const coordinate of coordinates) {
      this.assertInBounds(coordinate)
      if (this.isBuildable(coordinate)) continue
      this.terrainOverrides.delete(this.coordinateKey(coordinate))
      if (this.isBuildable(coordinate)) opened += 1
    }
    return opened
  }

  forEachBuildableCell(visitor: (coordinate: GridCoordinate) => void): void {
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const coordinate = { x, y }
        if (this.isBuildable(coordinate)) visitor(coordinate)
      }
    }
  }

  countBuildableCells(): number {
    let count = 0
    this.forEachBuildableCell(() => {
      count += 1
    })
    return count
  }

  private isCellFullyInsideBuildableArea(coordinate: GridCoordinate): boolean {
    const center = this.gridToWorld(coordinate)
    const halfCell = this.cellSize / 2
    const farthestX = Math.abs(center.x) + halfCell
    const farthestZ = Math.abs(center.z) + halfCell
    if (this.buildableHalfWidth !== undefined && this.buildableHalfDepth !== undefined) {
      return farthestX <= this.buildableHalfWidth && farthestZ <= this.buildableHalfDepth
    }
    return Math.hypot(farthestX, farthestZ) <= this.buildableRadius
  }

  private assertInBounds(coordinate: GridCoordinate): void {
    if (!this.isInBounds(coordinate)) {
      throw new RangeError(`网格坐标越界: (${coordinate.x}, ${coordinate.y})`)
    }
  }

  private coordinateKey(coordinate: GridCoordinate): string {
    return `${coordinate.x}:${coordinate.y}`
  }
}
