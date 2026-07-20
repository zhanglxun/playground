import * as THREE from 'three'

import { WORLD_CONFIG } from '../../config/worldConfig'
import type { FacilityDefinition, FacilityInstance } from '../../domain/facilities/Facility'
import { getRotatedFootprint } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'

interface RenderedFacility {
  group: THREE.Group
  geometries: THREE.BufferGeometry[]
  materials: THREE.MeshStandardMaterial[]
}

export class PlacedFacilityRenderer {
  private readonly rendered = new Map<string, RenderedFacility>()
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private selectedFacilityId: string | null = null

  constructor(
    private readonly scene: THREE.Scene,
    private readonly grid: MapGrid,
    private readonly definitions: Readonly<Record<string, FacilityDefinition>>,
  ) {}

  sync(instances: readonly FacilityInstance[]): void {
    const activeIds = new Set(instances.map((instance) => instance.id))

    for (const [facilityId, rendered] of this.rendered) {
      if (!activeIds.has(facilityId)) this.removeRendered(facilityId, rendered)
    }

    instances.forEach((instance) => {
      const definition = this.definitions[instance.definitionId]
      if (!definition) return

      const rendered =
        this.rendered.get(instance.id) ?? this.createRendered(instance.id, definition)
      this.positionRendered(rendered.group, instance, definition)
    })

    this.applySelectionHighlight()
  }

  pickFacility(event: MouseEvent, camera: THREE.Camera, canvas: HTMLCanvasElement): string | null {
    const bounds = canvas.getBoundingClientRect()
    this.pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(this.pointer, camera)

    const intersections = this.raycaster.intersectObjects(
      [...this.rendered.values()].map(({ group }) => group),
      true,
    )
    const first = intersections[0]?.object
    if (!first) return null

    let current: THREE.Object3D | null = first
    while (current) {
      if (typeof current.userData.facilityId === 'string') return current.userData.facilityId
      current = current.parent
    }
    return null
  }

  setSelected(facilityId: string | null): void {
    this.selectedFacilityId = facilityId
    this.applySelectionHighlight()
  }

  setVisible(facilityId: string, visible: boolean): void {
    const rendered = this.rendered.get(facilityId)
    if (rendered) rendered.group.visible = visible
  }

  dispose(): void {
    for (const [facilityId, rendered] of this.rendered) {
      this.removeRendered(facilityId, rendered)
    }
  }

  private createRendered(facilityId: string, definition: FacilityDefinition): RenderedFacility {
    const rendered: RenderedFacility = {
      group: new THREE.Group(),
      geometries: [],
      materials: [],
    }
    rendered.group.name = `Facility ${facilityId}`
    rendered.group.userData.facilityId = facilityId

    if (definition.type === 'carousel') this.createCarousel(rendered, definition)
    else if (definition.type === 'bench') this.createBench(rendered, definition)

    rendered.group.traverse((object) => {
      object.userData.facilityId = facilityId
    })
    this.scene.add(rendered.group)
    this.rendered.set(facilityId, rendered)
    return rendered
  }

  private createCarousel(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const size =
      Math.min(definition.footprint.width, definition.footprint.height) * this.grid.cellSize
    const radius = size * 0.36
    const pink = this.createMaterial(rendered, 0xf37b8d)
    const gold = this.createMaterial(rendered, 0xffcc5c)
    const blue = this.createMaterial(rendered, 0x52b9cf)
    const cream = this.createMaterial(rendered, 0xfff1d1)

    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(radius, radius * 1.04, 0.42, 16),
      pink,
      0,
      0.34,
      0,
    )
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(0.17, 0.22, size * 0.58, 8),
      gold,
      0,
      size * 0.3,
      0,
    )
    this.addMesh(
      rendered,
      new THREE.ConeGeometry(radius * 1.08, size * 0.24, 16),
      blue,
      0,
      size * 0.68,
      0,
    )

    for (let index = 0; index < 6; index += 1) {
      const angle = (index / 6) * Math.PI * 2
      const x = Math.cos(angle) * radius * 0.66
      const z = Math.sin(angle) * radius * 0.66
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(0.06, 0.06, size * 0.3, 6),
        gold,
        x,
        size * 0.3,
        z,
      )
      this.addMesh(rendered, new THREE.BoxGeometry(0.46, 0.34, 0.22), cream, x, size * 0.25, z)
    }
  }

  private createBench(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const width = definition.footprint.width * this.grid.cellSize
    const height = definition.footprint.height * this.grid.cellSize
    const wood = this.createMaterial(rendered, 0xf1a457)
    const steel = this.createMaterial(rendered, 0x426b78)
    const seatWidth = width * 0.78

    this.addMesh(rendered, new THREE.BoxGeometry(seatWidth, 0.22, height * 0.42), wood, 0, 0.62, 0)
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(seatWidth, 0.72, 0.16),
      wood,
      0,
      0.96,
      height * 0.18,
    )
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(0.16, 0.58, 0.16),
      steel,
      -seatWidth * 0.36,
      0.3,
      0,
    )
    this.addMesh(rendered, new THREE.BoxGeometry(0.16, 0.58, 0.16), steel, seatWidth * 0.36, 0.3, 0)
  }

  private positionRendered(
    group: THREE.Group,
    instance: FacilityInstance,
    definition: FacilityDefinition,
  ): void {
    const footprint = getRotatedFootprint(definition.footprint, instance.rotation)
    const centerX =
      this.grid.originWorldX + (instance.gridPosition.x + footprint.width / 2) * this.grid.cellSize
    const centerZ =
      this.grid.originWorldZ + (instance.gridPosition.y + footprint.height / 2) * this.grid.cellSize

    group.position.set(centerX, WORLD_CONFIG.groundSurfaceY, centerZ)
    group.rotation.y = THREE.MathUtils.degToRad(-instance.rotation)
  }

  private addMesh(
    rendered: RenderedFacility,
    geometry: THREE.BufferGeometry,
    material: THREE.MeshStandardMaterial,
    x: number,
    y: number,
    z: number,
  ): void {
    rendered.geometries.push(geometry)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    rendered.group.add(mesh)
  }

  private createMaterial(rendered: RenderedFacility, color: number): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.7 })
    rendered.materials.push(material)
    return material
  }

  private applySelectionHighlight(): void {
    for (const [facilityId, rendered] of this.rendered) {
      const selected = facilityId === this.selectedFacilityId
      rendered.materials.forEach((material) => {
        material.emissive.setHex(selected ? 0x3e8c6b : 0x000000)
        material.emissiveIntensity = selected ? 0.42 : 0
      })
    }
  }

  private removeRendered(facilityId: string, rendered: RenderedFacility): void {
    this.scene.remove(rendered.group)
    rendered.geometries.forEach((geometry) => geometry.dispose())
    rendered.materials.forEach((material) => material.dispose())
    this.rendered.delete(facilityId)
  }
}
