import * as THREE from 'three'

import type { GridCoordinate } from '../../domain/world/MapGrid'
import { MapGrid } from '../../domain/world/MapGrid'
import { jadeLandingPoint } from '../../themes/jadePeak/jadePeakFootprints'
import { buildJadeEntrance } from './jadeEntrance'
import { buildBlackSandEntrance } from './blackSandEntrance'
import { buildArchipelagoEntrance } from './archipelagoEntrance'
import { ARCHIPELAGO_LAYOUT } from '../../themes/coralArchipelago/archipelagoGeometry'
import { archipelagoEntrance } from '../../themes/coralArchipelago/archipelagoEntrance'
import type { LowPolyModelContext } from '../../themes/shared/lowPolyModelContext'

export class ParkEntranceRenderer {
  readonly root = new THREE.Group()
  private readonly islandContext?: LowPolyModelContext
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.MeshStandardMaterial[] = []

  constructor(
    scene: THREE.Scene,
    grid: MapGrid,
    coordinate: GridCoordinate,
    groundSurfaceY: number,
    themeId?: string,
  ) {
    const world = grid.gridToWorld(coordinate)
    this.root.name = 'Park Visitor Entrance'
    this.root.position.set(world.x, groundSurfaceY, world.z)
    if (themeId === 'black-sand-coast') {
      this.islandContext = buildBlackSandEntrance(this.root)
      scene.add(this.root)
      return
    }
    if (themeId === 'coral-archipelago') {
      // 码头上岸处的大门，门洞正对码头。
      this.islandContext = buildArchipelagoEntrance(this.root)
      this.root.rotation.y = archipelagoEntrance(ARCHIPELAGO_LAYOUT).rotationY
      scene.add(this.root)
      return
    }
    if (themeId === 'jade-peak') {
      this.islandContext = buildJadeEntrance(this.root)
      const landing = jadeLandingPoint()
      this.root.rotation.y = Math.atan2(landing.x - world.x, landing.y - world.z)
      scene.add(this.root)
      return
    }
    const coral = this.material(0xf06f5e)
    const cream = this.material(0xfff0c9)
    const postGeometry = this.geometry(new THREE.BoxGeometry(0.28, 2.4, 0.28))
    const beamGeometry = this.geometry(new THREE.BoxGeometry(2.5, 0.38, 0.34))
    const markerGeometry = this.geometry(new THREE.ConeGeometry(0.34, 0.75, 4))
    this.add(postGeometry, cream, -0.9, 1.2, 0)
    this.add(postGeometry, cream, 0.9, 1.2, 0)
    this.add(beamGeometry, coral, 0, 2.3, 0)
    const marker = this.add(markerGeometry, coral, 0, 3, 0)
    marker.rotation.z = Math.PI
    scene.add(this.root)
  }

  dispose(): void {
    this.root.removeFromParent()
    this.islandContext?.dispose()
    this.geometries.forEach((geometry) => geometry.dispose())
    this.materials.forEach((material) => material.dispose())
  }

  private geometry<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry)
    return geometry
  }

  private material(color: number): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.75 })
    this.materials.push(material)
    return material
  }

  private add(
    geometry: THREE.BufferGeometry,
    material: THREE.MeshStandardMaterial,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    this.root.add(mesh)
    return mesh
  }
}
