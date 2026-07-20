import * as THREE from 'three'

import { WORLD_CONFIG } from '../../config/worldConfig'
import type { GridCoordinate } from '../../domain/world/MapGrid'
import { MapGrid } from '../../domain/world/MapGrid'
import type { RoadCell } from '../../domain/world/RoadNetwork'

export class RoadRenderer {
  readonly root = new THREE.Group()
  private readonly roadGeometry: THREE.BoxGeometry
  private readonly roadMaterial = new THREE.MeshStandardMaterial({
    color: 0xe4c98e,
    roughness: 0.92,
  })
  private readonly validMaterial = new THREE.MeshStandardMaterial({
    color: 0x55dc83,
    transparent: true,
    opacity: 0.65,
  })
  private readonly invalidMaterial = new THREE.MeshStandardMaterial({
    color: 0xef5b56,
    transparent: true,
    opacity: 0.7,
  })
  private readonly preview = new THREE.Group()

  constructor(
    private readonly grid: MapGrid,
    scene: THREE.Scene,
  ) {
    this.root.name = 'Park Roads'
    this.roadGeometry = new THREE.BoxGeometry(grid.cellSize * 0.92, 0.12, grid.cellSize * 0.92)
    this.preview.name = 'Road Preview'
    scene.add(this.root, this.preview)
  }

  sync(cells: readonly RoadCell[]): void {
    this.clearGroup(this.root)
    cells.forEach(({ coordinate }) =>
      this.root.add(this.createTile(coordinate, this.roadMaterial, 0.08)),
    )
  }

  showPreview(cells: readonly GridCoordinate[], valid: boolean): void {
    this.clearGroup(this.preview)
    const material = valid ? this.validMaterial : this.invalidMaterial
    cells.forEach((coordinate) => this.preview.add(this.createTile(coordinate, material, 0.2)))
  }

  clearPreview(): void {
    this.clearGroup(this.preview)
  }

  dispose(): void {
    this.root.removeFromParent()
    this.preview.removeFromParent()
    this.clearGroup(this.root)
    this.clearGroup(this.preview)
    this.roadGeometry.dispose()
    this.roadMaterial.dispose()
    this.validMaterial.dispose()
    this.invalidMaterial.dispose()
  }

  private createTile(
    coordinate: GridCoordinate,
    material: THREE.Material,
    height: number,
  ): THREE.Mesh {
    const world = this.grid.gridToWorld(coordinate)
    const tile = new THREE.Mesh(this.roadGeometry, material)
    tile.position.set(world.x, WORLD_CONFIG.groundSurfaceY + height, world.z)
    tile.receiveShadow = true
    return tile
  }

  private clearGroup(group: THREE.Group): void {
    group.clear()
  }
}
