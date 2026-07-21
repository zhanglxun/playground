import * as THREE from 'three'

import { WORLD_CONFIG } from '../../config/worldConfig'
import type { FacilityDefinition, FacilityInstance } from '../../domain/facilities/Facility'
import { getRotatedFootprint } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import {
  createM3LargeRideModel,
  type LargeRideModel,
  type M3LargeRideModelKey,
} from './m3/LargeRideModels'

interface RenderedFacility {
  group: THREE.Group
  geometries: THREE.BufferGeometry[]
  materials: THREE.MeshStandardMaterial[]
  entranceMaterial: THREE.MeshStandardMaterial
  animatedRoot: THREE.Group | null
  largeRideModel: LargeRideModel | null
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
      const connected = instance.status !== 'closed' && Boolean(instance.entranceNodeId)
      rendered.entranceMaterial.color.setHex(connected ? 0x43cc72 : 0xf05a52)
      rendered.entranceMaterial.emissive.setHex(connected ? 0x165a31 : 0x6e1717)
      if (rendered.animatedRoot)
        rendered.animatedRoot.userData.running = instance.status === 'running'
      if (rendered.largeRideModel)
        rendered.largeRideModel.group.userData.running = instance.status === 'running'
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

  update(deltaSeconds: number): void {
    for (const rendered of this.rendered.values()) {
      if (rendered.animatedRoot?.userData.running === true) {
        rendered.animatedRoot.rotation.y += deltaSeconds * 0.9
      }
      rendered.largeRideModel?.update(
        deltaSeconds,
        rendered.largeRideModel.group.userData.running === true,
      )
    }
  }

  dispose(): void {
    for (const [facilityId, rendered] of this.rendered) {
      this.removeRendered(facilityId, rendered)
    }
  }

  private createRendered(facilityId: string, definition: FacilityDefinition): RenderedFacility {
    const entranceMaterial = new THREE.MeshStandardMaterial({
      color: 0xf05a52,
      emissive: 0x6e1717,
      emissiveIntensity: 0.35,
    })
    const rendered: RenderedFacility = {
      group: new THREE.Group(),
      geometries: [],
      materials: [],
      entranceMaterial,
      animatedRoot: null,
      largeRideModel: null,
    }
    rendered.group.name = `Facility ${facilityId}`
    rendered.group.userData.facilityId = facilityId

    if (definition.type === 'carousel') this.createCarousel(rendered, definition)
    else if (definition.type === 'bench') this.createBench(rendered, definition)
    else if (definition.type === 'ice-cream-shop') this.createIceCreamShop(rendered, definition)
    else if (definition.type === 'toilet') this.createToilet(rendered, definition)
    else if (definition.type === 'trash-bin') this.createTrashBin(rendered)
    else if (definition.type === 'drop-tower') this.createDropTower(rendered, definition)
    else if (definition.type === 'water-ride') this.createWaterRide(rendered, definition)
    else if (definition.type === 'observation-tower')
      this.createObservationTower(rendered, definition)
    else if (definition.type === 'harbour-cafe') this.createHarbourCafe(rendered, definition)
    else if (definition.type === 'ferris-wheel' || definition.type === 'roller-coaster') {
      const model = createM3LargeRideModel(
        definition.modelKey as M3LargeRideModelKey,
        this.grid.cellSize,
      )
      rendered.largeRideModel = model
      rendered.group.add(model.group)
    }
    this.createEntranceMarker(rendered, definition)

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
    const rideRoot = new THREE.Group()
    rideRoot.name = 'Carousel Animated Ride'
    rendered.animatedRoot = rideRoot
    rendered.group.add(rideRoot)

    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(radius, radius * 1.04, 0.42, 16),
      pink,
      0,
      0.34,
      0,
      rideRoot,
    )
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(0.17, 0.22, size * 0.58, 8),
      gold,
      0,
      size * 0.3,
      0,
      rideRoot,
    )
    this.addMesh(
      rendered,
      new THREE.ConeGeometry(radius * 1.08, size * 0.24, 16),
      blue,
      0,
      size * 0.68,
      0,
      rideRoot,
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
        rideRoot,
      )
      this.addMesh(
        rendered,
        new THREE.BoxGeometry(0.46, 0.34, 0.22),
        cream,
        x,
        size * 0.25,
        z,
        rideRoot,
      )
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

  private createIceCreamShop(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const size = definition.footprint.width * this.grid.cellSize
    const cream = this.createMaterial(rendered, 0xfff0cf)
    const pink = this.createMaterial(rendered, 0xf47f9b)
    const mint = this.createMaterial(rendered, 0x65c7a1)
    this.addMesh(rendered, new THREE.BoxGeometry(size * 0.78, 1.8, size * 0.7), cream, 0, 0.9, 0)
    this.addMesh(rendered, new THREE.ConeGeometry(size * 0.55, 1.2, 8), pink, 0, 2.35, 0)
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.45, 0.6, 0.15),
      mint,
      0,
      1.05,
      size * 0.36,
    )
  }

  private createToilet(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const size = definition.footprint.width * this.grid.cellSize
    const blue = this.createMaterial(rendered, 0x75b9d1)
    const cream = this.createMaterial(rendered, 0xf7f1df)
    const dark = this.createMaterial(rendered, 0x315a69)
    this.addMesh(rendered, new THREE.BoxGeometry(size * 0.82, 2.4, size * 0.72), blue, 0, 1.2, 0)
    this.addMesh(rendered, new THREE.BoxGeometry(size * 0.92, 0.25, size * 0.82), cream, 0, 2.5, 0)
    this.addMesh(rendered, new THREE.BoxGeometry(0.8, 1.65, 0.16), dark, 0, 0.85, size * 0.37)
  }

  private createTrashBin(rendered: RenderedFacility): void {
    const green = this.createMaterial(rendered, 0x3f9b68)
    const dark = this.createMaterial(rendered, 0x254f46)
    this.addMesh(rendered, new THREE.CylinderGeometry(0.46, 0.4, 1.05, 8), green, 0, 0.55, 0)
    this.addMesh(rendered, new THREE.CylinderGeometry(0.52, 0.52, 0.16, 8), dark, 0, 1.12, 0)
  }

  private createDropTower(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const size = definition.footprint.width * this.grid.cellSize
    const steel = this.createMaterial(rendered, 0x315d73)
    const coral = this.createMaterial(rendered, 0xf06f5e)
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(0.28, 0.5, size * 1.8, 8),
      steel,
      0,
      size * 0.9,
      0,
    )
    const gondola = new THREE.Group()
    rendered.animatedRoot = gondola
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(1.35, 1.35, 0.55, 12),
      coral,
      0,
      size * 1.25,
      0,
      gondola,
    )
    rendered.group.add(gondola)
  }

  private createWaterRide(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const width = definition.footprint.width * this.grid.cellSize
    const depth = definition.footprint.height * this.grid.cellSize
    const water = this.createMaterial(rendered, 0x48bddd)
    const rock = this.createMaterial(rendered, 0x9c8064)
    const boatMaterial = this.createMaterial(rendered, 0xffcc55)
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(width * 0.9, 0.25, depth * 0.76),
      water,
      0,
      0.18,
      0,
    )
    for (const x of [-width * 0.43, width * 0.43])
      this.addMesh(rendered, new THREE.BoxGeometry(0.5, 1.1, depth * 0.82), rock, x, 0.5, 0)
    const boat = new THREE.Group()
    rendered.animatedRoot = boat
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(1.5, 0.5, 2.5),
      boatMaterial,
      width * 0.25,
      0.65,
      0,
      boat,
    )
    rendered.group.add(boat)
  }

  private createObservationTower(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const size = definition.footprint.width * this.grid.cellSize
    const cream = this.createMaterial(rendered, 0xe8e4d5)
    const gold = this.createMaterial(rendered, 0xe5b94f)
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(0.42, 0.7, size * 2.2, 10),
      cream,
      0,
      size * 1.1,
      0,
    )
    const deck = new THREE.Group()
    rendered.animatedRoot = deck
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(2.1, 1.8, 0.75, 14),
      gold,
      0,
      size * 1.65,
      0,
      deck,
    )
    rendered.group.add(deck)
  }

  private createHarbourCafe(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const size = definition.footprint.width * this.grid.cellSize
    const sandstone = this.createMaterial(rendered, 0xe0bd8d)
    const orange = this.createMaterial(rendered, 0xe87948)
    const glass = this.createMaterial(rendered, 0x79b6c8)
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.74, 2.1, size * 0.7),
      sandstone,
      0,
      1.05,
      0,
    )
    this.addMesh(rendered, new THREE.ConeGeometry(size * 0.56, 1.6, 8), orange, 0, 2.85, 0)
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.38, 0.7, 0.15),
      glass,
      0,
      1.2,
      size * 0.36,
    )
  }

  private createEntranceMarker(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const geometry = new THREE.CylinderGeometry(
      this.grid.cellSize * 0.28,
      this.grid.cellSize * 0.28,
      0.14,
      16,
    )
    rendered.geometries.push(geometry)
    rendered.materials.push(rendered.entranceMaterial)
    const marker = new THREE.Mesh(geometry, rendered.entranceMaterial)
    marker.name = 'Facility Entrance'
    marker.position.set(
      (definition.entranceOffset.x + 0.5 - definition.footprint.width / 2) * this.grid.cellSize,
      0.16,
      (definition.entranceOffset.y + 0.5 - definition.footprint.height / 2) * this.grid.cellSize,
    )
    marker.receiveShadow = true
    rendered.group.add(marker)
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
    parent: THREE.Group = rendered.group,
  ): void {
    rendered.geometries.push(geometry)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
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
    rendered.largeRideModel?.dispose()
    rendered.geometries.forEach((geometry) => geometry.dispose())
    rendered.materials.forEach((material) => material.dispose())
    this.rendered.delete(facilityId)
  }
}
