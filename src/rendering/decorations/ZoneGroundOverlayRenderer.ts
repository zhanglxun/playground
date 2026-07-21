import * as THREE from 'three'

import type { FormedZone } from '../../domain/world/ZoneDetector'
import { MapGrid } from '../../domain/world/MapGrid'
import type { ZonePack } from '../../themes/types'

export class ZoneGroundOverlayRenderer {
  private readonly root = new THREE.Group()
  private readonly meshes: THREE.Mesh[] = []
  constructor(
    scene: THREE.Scene,
    private readonly grid: MapGrid,
    private readonly groundY: number,
  ) {
    this.root.name = 'Derived Theme Zone Paving'
    scene.add(this.root)
  }
  sync(zones: readonly FormedZone[], definitions: readonly ZonePack[]): void {
    this.clear()
    const zoneById = new Map(definitions.map((zone) => [zone.id, zone]))
    for (const formed of zones) {
      const zone = zoneById.get(formed.zonePackId)
      if (!zone) continue
      const material = new THREE.MeshStandardMaterial({
        color: zone.groundPavingKey === 'cobblestone' ? 0xaaa79e : 0xd8c9a9,
        roughness: 0.95,
        transparent: true,
        opacity: 0.82,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
      for (const cell of formed.cells) {
        const world = this.grid.gridToWorld(cell)
        const mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(this.grid.cellSize * 0.94, this.grid.cellSize * 0.94),
          material,
        )
        mesh.rotation.x = -Math.PI / 2
        mesh.position.set(world.x, this.groundY + 0.045, world.z)
        mesh.receiveShadow = true
        this.root.add(mesh)
        this.meshes.push(mesh)
      }
    }
  }
  dispose(): void {
    this.clear()
    this.root.removeFromParent()
  }
  private clear(): void {
    const materials = new Set<THREE.Material>()
    for (const mesh of this.meshes) {
      mesh.geometry.dispose()
      ;(Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((material) =>
        materials.add(material),
      )
      mesh.removeFromParent()
    }
    materials.forEach((material) => material.dispose())
    this.meshes.length = 0
  }
}
