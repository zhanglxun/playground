import * as THREE from 'three'

import { WORLD_CONFIG } from '../../config/worldConfig'
import type { GridCoordinate } from '../../domain/world/MapGrid'
import { MapGrid } from '../../domain/world/MapGrid'

export class ParkEntranceRenderer {
  readonly root = new THREE.Group()
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.MeshStandardMaterial[] = []

  constructor(scene: THREE.Scene, grid: MapGrid, coordinate: GridCoordinate) {
    const world = grid.gridToWorld(coordinate)
    this.root.name = 'Park Visitor Entrance'
    this.root.position.set(world.x, WORLD_CONFIG.groundSurfaceY, world.z)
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
