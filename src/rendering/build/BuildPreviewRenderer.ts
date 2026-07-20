import * as THREE from 'three'

import { WORLD_CONFIG } from '../../config/worldConfig'
import type { FacilityDefinition, FacilityRotation } from '../../domain/facilities/Facility'
import { getRotatedFootprint } from '../../domain/facilities/Facility'
import type { GridCoordinate } from '../../domain/world/MapGrid'
import { MapGrid } from '../../domain/world/MapGrid'

const VALID_COLOR = 0x32d47b
const INVALID_COLOR = 0xff5b62

export class BuildPreviewRenderer {
  private readonly root = new THREE.Group()
  private readonly material = new THREE.MeshStandardMaterial({
    color: VALID_COLOR,
    transparent: true,
    opacity: 0.58,
    roughness: 0.7,
    depthWrite: false,
  })
  private readonly geometries = new Set<THREE.BufferGeometry>()
  private definition: FacilityDefinition | null = null

  constructor(
    private readonly scene: THREE.Scene,
    private readonly grid: MapGrid,
  ) {
    this.root.name = 'Facility Build Preview'
    this.root.visible = false
    this.root.renderOrder = 6
    this.scene.add(this.root)
  }

  setDefinition(definition: FacilityDefinition): void {
    this.clearMeshes()
    this.definition = definition

    const width = definition.footprint.width * this.grid.cellSize
    const height = definition.footprint.height * this.grid.cellSize
    this.addMesh(new THREE.BoxGeometry(width - 0.12, 0.14, height - 0.12), 0, 0.07, 0)

    if (definition.type === 'carousel') {
      this.createCarouselModel(Math.min(width, height))
    } else if (definition.type === 'bench') {
      this.createBenchModel(width, height)
    }
  }

  showPlacement(anchor: GridCoordinate, rotation: FacilityRotation, valid: boolean): void {
    if (!this.definition) return

    const footprint = getRotatedFootprint(this.definition.footprint, rotation)
    const centerX = this.grid.originWorldX + (anchor.x + footprint.width / 2) * this.grid.cellSize
    const centerZ = this.grid.originWorldZ + (anchor.y + footprint.height / 2) * this.grid.cellSize

    this.material.color.setHex(valid ? VALID_COLOR : INVALID_COLOR)
    this.root.position.set(centerX, WORLD_CONFIG.groundSurfaceY + 0.035, centerZ)
    this.root.rotation.y = THREE.MathUtils.degToRad(-rotation)
    this.root.visible = true
  }

  hidePlacement(): void {
    this.root.visible = false
  }

  clear(): void {
    this.hidePlacement()
    this.definition = null
    this.clearMeshes()
  }

  dispose(): void {
    this.clear()
    this.scene.remove(this.root)
    this.material.dispose()
  }

  private createCarouselModel(size: number): void {
    const radius = size * 0.36
    this.addMesh(new THREE.CylinderGeometry(radius, radius * 1.04, 0.42, 16), 0, 0.34, 0)
    this.addMesh(new THREE.CylinderGeometry(0.17, 0.22, size * 0.58, 8), 0, size * 0.3, 0)
    this.addMesh(new THREE.ConeGeometry(radius * 1.08, size * 0.24, 16), 0, size * 0.68, 0)

    for (let index = 0; index < 6; index += 1) {
      const angle = (index / 6) * Math.PI * 2
      const x = Math.cos(angle) * radius * 0.66
      const z = Math.sin(angle) * radius * 0.66
      this.addMesh(new THREE.CylinderGeometry(0.06, 0.06, size * 0.3, 6), x, size * 0.3, z)
      this.addMesh(new THREE.BoxGeometry(0.46, 0.34, 0.22), x, size * 0.25, z)
    }
  }

  private createBenchModel(width: number, height: number): void {
    const seatWidth = width * 0.78
    this.addMesh(new THREE.BoxGeometry(seatWidth, 0.22, height * 0.42), 0, 0.62, 0)
    this.addMesh(new THREE.BoxGeometry(seatWidth, 0.72, 0.16), 0, 0.96, height * 0.18)
    this.addMesh(new THREE.BoxGeometry(0.16, 0.58, 0.16), -seatWidth * 0.36, 0.3, 0)
    this.addMesh(new THREE.BoxGeometry(0.16, 0.58, 0.16), seatWidth * 0.36, 0.3, 0)
  }

  private addMesh(geometry: THREE.BufferGeometry, x: number, y: number, z: number): THREE.Mesh {
    this.geometries.add(geometry)
    const mesh = new THREE.Mesh(geometry, this.material)
    mesh.position.set(x, y, z)
    mesh.castShadow = false
    mesh.receiveShadow = false
    this.root.add(mesh)
    return mesh
  }

  private clearMeshes(): void {
    this.root.clear()
    this.geometries.forEach((geometry) => geometry.dispose())
    this.geometries.clear()
  }
}
