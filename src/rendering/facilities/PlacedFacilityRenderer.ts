import * as THREE from 'three'

import type { FacilityDefinition, FacilityInstance } from '../../domain/facilities/Facility'
import { getRotatedFootprint } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import {
  createM3LargeRideModel,
  type LargeRideModel,
  type M3LargeRideModelKey,
} from './m3/LargeRideModels'
import {
  dropTowerHeightFraction,
  observationTowerHeightFraction,
  waterRideBoatPose,
} from './motionProfiles'

/**
 * Per-facility decorative motion. Each kind maps to a distinct physical
 * behaviour (spin in place, travel up/down a mast, drift along a path) so
 * rides read as doing what they are instead of sharing one generic spin.
 * See docs/design/specs/设施动效规范.md.
 */
type RideAnimation =
  | { kind: 'spin'; speed: number }
  | {
      kind: 'vertical-bob'
      baseY: number
      travel: number
      heightFraction: (elapsedSeconds: number) => number
    }
  | { kind: 'orbit-path'; semiAxisX: number; semiAxisZ: number; baseY: number }

interface RenderedFacility {
  skinId: string | null
  group: THREE.Group
  geometries: THREE.BufferGeometry[]
  materials: THREE.MeshStandardMaterial[]
  entranceMaterial: THREE.MeshStandardMaterial
  animatedRoot: THREE.Group | null
  animation: RideAnimation | null
  animationTime: number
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
    private readonly groundSurfaceY: number,
  ) {}

  sync(
    instances: readonly FacilityInstance[],
    skinSelections: Readonly<Record<string, string>> = {},
  ): void {
    const activeIds = new Set(instances.map((instance) => instance.id))

    for (const [facilityId, rendered] of this.rendered) {
      if (!activeIds.has(facilityId)) this.removeRendered(facilityId, rendered)
    }

    instances.forEach((instance) => {
      const definition = this.definitions[instance.definitionId]
      if (!definition) return

      const skinId = skinSelections[instance.id] ?? null
      const existing = this.rendered.get(instance.id)
      if (existing && existing.skinId !== skinId) this.removeRendered(instance.id, existing)
      const rendered =
        this.rendered.get(instance.id) ?? this.createRendered(instance.id, definition, skinId)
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

  /**
   * World-space position of this facility's moving part, for the camera
   * follow feature. Returns null once the facility is demolished, or for
   * facility types with no animated part. See
   * docs/design/specs/相机跟随视角规范.md.
   */
  getFollowWorldPosition(facilityId: string): THREE.Vector3 | null {
    const rendered = this.rendered.get(facilityId)
    if (!rendered) return null
    const target = rendered.animatedRoot ?? rendered.largeRideModel?.followTarget ?? null
    if (!target) return null
    return target.getWorldPosition(new THREE.Vector3())
  }

  update(deltaSeconds: number): void {
    for (const rendered of this.rendered.values()) {
      const running = rendered.animatedRoot?.userData.running === true
      if (rendered.animatedRoot && rendered.animation && running) {
        rendered.animationTime += deltaSeconds
        this.applyAnimation(rendered.animatedRoot, rendered.animation, rendered.animationTime)
      }
      rendered.largeRideModel?.update(
        deltaSeconds,
        rendered.largeRideModel.group.userData.running === true,
      )
    }
  }

  private applyAnimation(
    root: THREE.Group,
    animation: RideAnimation,
    elapsedSeconds: number,
  ): void {
    switch (animation.kind) {
      case 'spin':
        root.rotation.y = elapsedSeconds * animation.speed
        return
      case 'vertical-bob':
        root.position.y =
          animation.baseY + animation.travel * animation.heightFraction(elapsedSeconds)
        return
      case 'orbit-path': {
        const pose = waterRideBoatPose(
          elapsedSeconds,
          animation.semiAxisX,
          animation.semiAxisZ,
          animation.baseY,
        )
        root.position.set(pose.x, pose.y, pose.z)
        root.rotation.y = pose.headingRadians
        return
      }
    }
  }

  dispose(): void {
    for (const [facilityId, rendered] of this.rendered) {
      this.removeRendered(facilityId, rendered)
    }
  }

  private createRendered(
    facilityId: string,
    definition: FacilityDefinition,
    skinId: string | null,
  ): RenderedFacility {
    const entranceMaterial = new THREE.MeshStandardMaterial({
      color: 0xf05a52,
      emissive: 0x6e1717,
      emissiveIntensity: 0.35,
    })
    const rendered: RenderedFacility = {
      skinId,
      group: new THREE.Group(),
      geometries: [],
      materials: [],
      entranceMaterial,
      animatedRoot: null,
      animation: null,
      animationTime: 0,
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
        definition.footprint.width * this.grid.cellSize,
        definition.footprint.height * this.grid.cellSize,
      )
      rendered.largeRideModel = model
      rendered.group.add(model.group)
    }
    this.createThemeSkinDetails(rendered, definition, skinId)
    this.createEntranceMarker(rendered, definition)

    rendered.group.traverse((object) => {
      object.userData.facilityId = facilityId
    })
    this.scene.add(rendered.group)
    this.rendered.set(facilityId, rendered)
    return rendered
  }

  private createThemeSkinDetails(
    rendered: RenderedFacility,
    definition: FacilityDefinition,
    skinId: string | null,
  ): void {
    if (!skinId) return
    rendered.group.userData.facilitySkinId = skinId
    const width = definition.footprint.width * this.grid.cellSize
    const depth = definition.footprint.height * this.grid.cellSize

    if (skinId === 'art-carousel') {
      const gold = this.createMaterial(rendered, 0xd3a849)
      const burgundy = this.createMaterial(rendered, 0x8f3045)
      this.addMesh(
        rendered,
        new THREE.TorusGeometry(Math.min(width, depth) * 0.43, 0.1, 8, 24),
        gold,
        0,
        Math.min(width, depth) * 0.7,
        0,
        rendered.group,
        new THREE.Euler(Math.PI / 2, 0, 0),
      )
      for (const x of [-width * 0.34, width * 0.34]) {
        this.addMesh(rendered, new THREE.BoxGeometry(0.12, 1.4, 0.12), gold, x, 1.05, -depth * 0.36)
        this.addMesh(
          rendered,
          new THREE.BoxGeometry(0.62, 0.42, 0.08),
          burgundy,
          x,
          1.55,
          -depth * 0.36,
        )
      }
      return
    }

    if (skinId === 'riverside-wheel') {
      const iron = this.createMaterial(rendered, 0x315e59)
      const flower = this.createMaterial(rendered, 0xa63f57)
      const gold = this.createMaterial(rendered, 0xcaa557)
      for (const x of [-width * 0.32, width * 0.32]) {
        this.addMesh(
          rendered,
          new THREE.BoxGeometry(width * 0.22, 0.48, depth * 0.18),
          iron,
          x,
          0.3,
          depth * 0.36,
        )
        this.addMesh(rendered, new THREE.SphereGeometry(0.22, 8, 6), flower, x, 0.68, depth * 0.36)
      }
      this.addMesh(
        rendered,
        new THREE.TorusGeometry(width * 0.34, 0.1, 8, 20, Math.PI),
        gold,
        0,
        width * 0.35,
        depth * 0.4,
      )
      return
    }

    if (skinId === 'ocean-ferris-wheel') {
      const navy = this.createMaterial(rendered, 0x1f3a5f)
      const white = this.createMaterial(rendered, 0xf2f4f6)
      for (const x of [-width * 0.32, width * 0.32]) {
        this.addMesh(
          rendered,
          new THREE.BoxGeometry(width * 0.2, 0.5, depth * 0.18),
          navy,
          x,
          0.32,
          depth * 0.36,
        )
        this.addMesh(
          rendered,
          new THREE.SphereGeometry(0.18, 8, 6),
          white,
          x,
          0.55,
          depth * 0.36 + 0.1,
        )
      }
      this.addMesh(
        rendered,
        new THREE.TorusGeometry(width * 0.34, 0.09, 8, 20, Math.PI),
        white,
        0,
        width * 0.35,
        depth * 0.4,
      )
      return
    }

    if (skinId === 'jungle-carousel') {
      const terracotta = this.createMaterial(rendered, 0xa8613c)
      const leafGreen = this.createMaterial(rendered, 0x5f8a4f)
      this.addMesh(
        rendered,
        new THREE.TorusGeometry(Math.min(width, depth) * 0.43, 0.1, 8, 24),
        terracotta,
        0,
        Math.min(width, depth) * 0.7,
        0,
        rendered.group,
        new THREE.Euler(Math.PI / 2, 0, 0),
      )
      for (const x of [-width * 0.34, width * 0.34]) {
        this.addMesh(
          rendered,
          new THREE.SphereGeometry(0.32, 8, 6),
          leafGreen,
          x,
          1.65,
          -depth * 0.36,
        )
      }
      return
    }

    if (skinId === 'water-town-ice-cream-kiosk') {
      const greyBrick = this.createMaterial(rendered, 0x8d8880)
      const vermillion = this.createMaterial(rendered, 0xb23a2f)
      this.addMesh(
        rendered,
        new THREE.BoxGeometry(width * 0.9, 0.14, depth * 0.35),
        greyBrick,
        0,
        1.55,
        -depth * 0.2,
      )
      for (const x of [-width * 0.28, width * 0.28]) {
        this.addMesh(
          rendered,
          new THREE.CylinderGeometry(0.06, 0.06, 0.5, 8),
          vermillion,
          x,
          1.3,
          -depth * 0.2,
        )
      }
      return
    }

    if (skinId === 'lion-dance-carousel') {
      const red = this.createMaterial(rendered, 0xb23a2f)
      const gold = this.createMaterial(rendered, 0xd9a840)
      this.addMesh(
        rendered,
        new THREE.TorusGeometry(Math.min(width, depth) * 0.43, 0.11, 8, 24),
        gold,
        0,
        Math.min(width, depth) * 0.7,
        0,
        rendered.group,
        new THREE.Euler(Math.PI / 2, 0, 0),
      )
      for (const x of [-width * 0.32, width * 0.32]) {
        this.addMesh(rendered, new THREE.SphereGeometry(0.3, 8, 6), red, x, 1.6, -depth * 0.36)
        this.addMesh(rendered, new THREE.ConeGeometry(0.16, 0.3, 8), gold, x, 1.95, -depth * 0.36)
      }
      return
    }

    if (skinId === 'desert-observation-tower') {
      const gold = this.createMaterial(rendered, 0xe8c96a)
      const lapis = this.createMaterial(rendered, 0x2f5f8c)
      const towerHeight = Math.min(width, depth) * 2.2
      this.addMesh(rendered, new THREE.ConeGeometry(0.5, 0.9, 4), gold, 0, towerHeight + 0.45, 0)
      for (const x of [-width * 0.3, width * 0.3]) {
        this.addMesh(
          rendered,
          new THREE.BoxGeometry(0.1, 1.1, 0.7),
          lapis,
          x,
          towerHeight * 0.55,
          0,
        )
      }
      return
    }

    if (skinId === 'market-carousel') {
      const terracotta = this.createMaterial(rendered, 0xc9432f)
      const camelTan = this.createMaterial(rendered, 0xc9a06a)
      this.addMesh(
        rendered,
        new THREE.TorusGeometry(Math.min(width, depth) * 0.43, 0.1, 8, 24),
        terracotta,
        0,
        Math.min(width, depth) * 0.7,
        0,
        rendered.group,
        new THREE.Euler(Math.PI / 2, 0, 0),
      )
      for (const x of [-width * 0.32, width * 0.32]) {
        this.addMesh(
          rendered,
          new THREE.SphereGeometry(0.22, 8, 6),
          camelTan,
          x,
          1.7,
          -depth * 0.36,
        )
        this.addMesh(
          rendered,
          new THREE.SphereGeometry(0.14, 6, 5),
          camelTan,
          x,
          2.0,
          -depth * 0.36,
        )
      }
    }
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
    rendered.animation = { kind: 'spin', speed: 0.9 }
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
    const depth = definition.footprint.height * this.grid.cellSize
    const wood = this.createMaterial(rendered, 0xf1a457)
    const steel = this.createMaterial(rendered, 0x426b78)
    const accent = this.createMaterial(rendered, 0xf7d36d)
    const seatWidth = width * 0.78
    const details = this.createFeatureGroup(rendered, 'Bench slats and armrests')

    for (const z of [-0.18, -0.06, 0.06, 0.18]) {
      this.addMesh(
        rendered,
        new THREE.BoxGeometry(seatWidth, 0.1, depth * 0.095),
        wood,
        0,
        0.66,
        z,
        details,
      )
    }
    for (const y of [0.98, 1.19, 1.4]) {
      this.addMesh(
        rendered,
        new THREE.BoxGeometry(seatWidth, 0.13, 0.12),
        wood,
        0,
        y,
        depth * 0.23,
        details,
        new THREE.Euler(-0.12, 0, 0),
      )
    }
    for (const x of [-seatWidth * 0.36, seatWidth * 0.36]) {
      this.addMesh(rendered, new THREE.BoxGeometry(0.16, 0.62, 0.18), steel, x, 0.31, 0, details)
      this.addMesh(rendered, new THREE.BoxGeometry(0.12, 0.5, 0.12), steel, x, 0.98, 0.02, details)
      this.addMesh(rendered, new THREE.BoxGeometry(0.32, 0.1, 0.12), accent, x, 1.22, 0.02, details)
    }
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(seatWidth * 0.72, 0.1, 0.1),
      steel,
      0,
      0.32,
      0,
      details,
    )
  }

  private createIceCreamShop(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const size = definition.footprint.width * this.grid.cellSize
    const cream = this.createMaterial(rendered, 0xfff0cf)
    const mint = this.createMaterial(rendered, 0x65c7a1)
    const waffle = this.createMaterial(rendered, 0xdba468)
    const scoopPink = this.createMaterial(rendered, 0xf47f9b)
    const scoopCream = this.createMaterial(rendered, 0xfff6e0)
    const cherryRed = this.createMaterial(rendered, 0xd8465a)
    this.addMesh(rendered, new THREE.BoxGeometry(size * 0.78, 1.8, size * 0.7), cream, 0, 0.9, 0)

    const counter = this.createFeatureGroup(rendered, 'Ice cream counter and awning')
    // The serving counter is on the same side as the entrance marker (+Z for
    // this definition), so visitors arrive at the recognisable shop frontage
    // instead of its plain rear wall.
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.58, 0.58, 0.1),
      mint,
      0,
      1.08,
      size * 0.36,
      counter,
    )
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.68, 0.14, size * 0.22),
      waffle,
      0,
      0.76,
      size * 0.45,
      counter,
    )
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.8, 0.16, size * 0.28),
      mint,
      0,
      1.48,
      size * 0.43,
      counter,
    )
    for (const x of [-size * 0.28, size * 0.28]) {
      this.addMesh(
        rendered,
        new THREE.BoxGeometry(0.09, 0.55, 0.09),
        waffle,
        x,
        1.16,
        size * 0.43,
        counter,
      )
    }

    // The roof itself is an oversized ice-cream cone (tip down, scoops on
    // top) so the silhouette reads as "ice cream" at a glance instead of a
    // generic cone roof shared with every other kiosk. See
    // docs/design/specs/场景与设施尺度规范.md.
    const coneApexY = 1.85
    const coneHeight = size * 0.22
    const coneRadius = size * 0.2
    const rooftop = this.createFeatureGroup(rendered, 'Ice cream cone rooftop')
    this.addMesh(
      rendered,
      new THREE.ConeGeometry(coneRadius, coneHeight, 8),
      waffle,
      0,
      coneApexY + coneHeight / 2,
      0,
      rooftop,
      new THREE.Euler(Math.PI, 0, 0),
    )
    const coneTopY = coneApexY + coneHeight
    const scoop1Radius = size * 0.15
    const scoop1Y = coneTopY + scoop1Radius * 0.4
    this.addMesh(
      rendered,
      new THREE.SphereGeometry(scoop1Radius, 10, 8),
      scoopPink,
      0,
      scoop1Y,
      0,
      rooftop,
    )
    const scoop2Radius = size * 0.11
    const scoop2Y = scoop1Y + scoop1Radius * 0.75 + scoop2Radius * 0.6
    this.addMesh(
      rendered,
      new THREE.SphereGeometry(scoop2Radius, 10, 8),
      scoopCream,
      size * 0.04,
      scoop2Y,
      -size * 0.03,
      rooftop,
    )
    const cherryRadius = size * 0.04
    const cherryY = scoop2Y + scoop2Radius * 0.7 + cherryRadius * 0.6
    this.addMesh(
      rendered,
      new THREE.SphereGeometry(cherryRadius, 8, 6),
      cherryRed,
      0,
      cherryY,
      0,
      rooftop,
    )
    for (const y of [coneApexY + coneHeight * 0.3, coneApexY + coneHeight * 0.62]) {
      this.addMesh(
        rendered,
        new THREE.TorusGeometry(coneRadius * 0.7, 0.025, 6, 12),
        cream,
        0,
        y,
        0,
        rooftop,
      )
    }
  }

  private createToilet(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const size = definition.footprint.width * this.grid.cellSize
    const blue = this.createMaterial(rendered, 0x75b9d1)
    const cream = this.createMaterial(rendered, 0xf7f1df)
    const dark = this.createMaterial(rendered, 0x315a69)
    const koalaGrey = this.createMaterial(rendered, 0x7c8587)
    this.addMesh(rendered, new THREE.BoxGeometry(size * 0.82, 2.4, size * 0.72), blue, 0, 1.2, 0)
    this.addMesh(rendered, new THREE.BoxGeometry(size * 0.92, 0.25, size * 0.82), cream, 0, 2.5, 0)
    const facade = this.createFeatureGroup(rendered, 'Toilet koala face and cubicles')
    for (const x of [-size * 0.23, size * 0.23]) {
      this.addMesh(
        rendered,
        new THREE.BoxGeometry(size * 0.28, 1.42, 0.1),
        dark,
        x,
        0.8,
        size * 0.38,
        facade,
      )
      this.addMesh(
        rendered,
        new THREE.SphereGeometry(size * 0.1, 8, 6),
        cream,
        x,
        1.85,
        size * 0.43,
        facade,
      )
    }
    this.addMesh(
      rendered,
      new THREE.SphereGeometry(size * 0.19, 10, 8),
      cream,
      0,
      2.2,
      size * 0.45,
      facade,
    )
    this.addMesh(
      rendered,
      new THREE.SphereGeometry(size * 0.07, 8, 6),
      dark,
      0,
      2.21,
      size * 0.58,
      facade,
    )
    for (const x of [-size * 0.3, size * 0.3]) {
      this.addMesh(
        rendered,
        new THREE.SphereGeometry(size * 0.14, 8, 6),
        koalaGrey,
        x,
        2.72,
        size * 0.02,
        facade,
      )
    }
  }

  private createTrashBin(rendered: RenderedFacility): void {
    const green = this.createMaterial(rendered, 0x3f9b68)
    const dark = this.createMaterial(rendered, 0x254f46)
    const cream = this.createMaterial(rendered, 0xfff6df)
    this.addMesh(rendered, new THREE.CylinderGeometry(0.46, 0.4, 1.05, 8), green, 0, 0.55, 0)
    this.addMesh(rendered, new THREE.CylinderGeometry(0.52, 0.52, 0.16, 8), dark, 0, 1.12, 0)
    const details = this.createFeatureGroup(rendered, 'Trash bin face, slot and pedal')
    this.addMesh(rendered, new THREE.BoxGeometry(0.34, 0.11, 0.08), dark, 0, 0.92, 0.49, details)
    for (const x of [-0.17, 0.17]) {
      this.addMesh(rendered, new THREE.SphereGeometry(0.11, 8, 6), cream, x, 0.75, 0.46, details)
      this.addMesh(rendered, new THREE.SphereGeometry(0.045, 6, 5), dark, x, 0.75, 0.55, details)
      this.addMesh(rendered, new THREE.BoxGeometry(0.1, 0.26, 0.1), dark, x, 0.18, 0, details)
    }
    this.addMesh(rendered, new THREE.BoxGeometry(0.38, 0.08, 0.25), green, 0, 0.1, 0.47, details)
    for (const x of [-0.48, 0.48]) {
      this.addMesh(
        rendered,
        new THREE.TorusGeometry(0.14, 0.035, 6, 10, Math.PI),
        dark,
        x,
        0.88,
        0,
        details,
        new THREE.Euler(0, Math.PI / 2, 0),
      )
    }
  }

  private createFeatureGroup(rendered: RenderedFacility, name: string): THREE.Group {
    const group = new THREE.Group()
    group.name = name
    rendered.group.add(group)
    return group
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
    const minY = size * 0.32
    const maxY = size * 1.3
    rendered.animation = {
      kind: 'vertical-bob',
      baseY: minY,
      travel: maxY - minY,
      heightFraction: dropTowerHeightFraction,
    }
    gondola.position.y = minY
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(1.35, 1.35, 0.55, 12),
      coral,
      0,
      0,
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
    rendered.animation = {
      kind: 'orbit-path',
      semiAxisX: width * 0.45,
      semiAxisZ: depth * 0.38,
      baseY: 0.65,
    }
    this.addMesh(rendered, new THREE.BoxGeometry(1.5, 0.5, 2.5), boatMaterial, 0, 0, 0, boat)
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
    const minY = size * 0.55
    const maxY = size * 1.65
    rendered.animation = {
      kind: 'vertical-bob',
      baseY: minY,
      travel: maxY - minY,
      heightFraction: observationTowerHeightFraction,
    }
    deck.position.y = minY
    this.addMesh(rendered, new THREE.CylinderGeometry(2.1, 1.8, 0.75, 14), gold, 0, 0, 0, deck)
    rendered.group.add(deck)
  }

  private createHarbourCafe(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const size = definition.footprint.width * this.grid.cellSize
    const sandstone = this.createMaterial(rendered, 0xe0bd8d)
    const orange = this.createMaterial(rendered, 0xe87948)
    const glass = this.createMaterial(rendered, 0x79b6c8)
    const cupWhite = this.createMaterial(rendered, 0xfaf6ec)
    const steamWhite = this.createMaterial(rendered, 0xf3f7f8)
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.74, 2.1, size * 0.7),
      sandstone,
      0,
      1.05,
      0,
    )
    const roofHeight = 1.6
    const roofY = 2.85
    this.addMesh(rendered, new THREE.ConeGeometry(size * 0.56, roofHeight, 8), orange, 0, roofY, 0)
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.38, 0.7, 0.15),
      glass,
      0,
      1.2,
      size * 0.36,
    )

    // A rooftop coffee-cup ornament — distinct silhouette from the ice cream
    // shop's cone-and-scoops roof so the two kiosks read apart at a glance
    // even though both keep a conical roof. See
    // docs/design/specs/场景与设施尺度规范.md.
    const roofApexY = roofY + roofHeight / 2
    const cupHeight = size * 0.09
    const cupY = roofApexY + cupHeight / 2 + 0.05
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(size * 0.07, size * 0.055, cupHeight, 10),
      cupWhite,
      0,
      cupY,
      0,
    )
    this.addMesh(
      rendered,
      new THREE.TorusGeometry(size * 0.035, size * 0.012, 6, 12),
      cupWhite,
      size * 0.08,
      cupY,
      0,
      rendered.group,
      new THREE.Euler(0, Math.PI / 2, 0),
    )
    for (const offset of [0, 1]) {
      this.addMesh(
        rendered,
        new THREE.TorusGeometry(size * 0.025, size * 0.008, 6, 10),
        steamWhite,
        size * 0.02 * (offset === 0 ? 1 : -1),
        cupY + cupHeight / 2 + 0.12 + offset * 0.16,
        0,
      )
    }
  }

  /**
   * A flat disc alone reads as an easy-to-miss dot from the game's elevated
   * default camera. Adding a pole + flag gives the entrance a vertical
   * silhouette that's visible from any zoom level, while still sharing the
   * same red/green connection-state material as before. See
   * docs/design/reviews/2026-07-21-场景建筑与建造菜单体验评审.md P2 第 10 条.
   */
  private createEntranceMarker(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const cell = this.grid.cellSize
    const entranceGroup = new THREE.Group()
    entranceGroup.name = 'Facility Entrance'
    entranceGroup.position.set(
      (definition.entranceOffset.x + 0.5 - definition.footprint.width / 2) * cell,
      0,
      (definition.entranceOffset.y + 0.5 - definition.footprint.height / 2) * cell,
    )
    rendered.materials.push(rendered.entranceMaterial)

    const discGeometry = new THREE.CylinderGeometry(cell * 0.4, cell * 0.4, 0.14, 20)
    rendered.geometries.push(discGeometry)
    const disc = new THREE.Mesh(discGeometry, rendered.entranceMaterial)
    disc.position.y = 0.16
    disc.receiveShadow = true
    entranceGroup.add(disc)

    const poleHeight = cell * 1.1
    const poleGeometry = new THREE.CylinderGeometry(cell * 0.02, cell * 0.03, poleHeight, 6)
    rendered.geometries.push(poleGeometry)
    const pole = new THREE.Mesh(poleGeometry, rendered.entranceMaterial)
    pole.position.y = poleHeight / 2
    pole.castShadow = true
    entranceGroup.add(pole)

    const flagWidth = cell * 0.36
    const flagGeometry = new THREE.BoxGeometry(flagWidth, cell * 0.22, 0.02)
    rendered.geometries.push(flagGeometry)
    const flag = new THREE.Mesh(flagGeometry, rendered.entranceMaterial)
    flag.position.set(flagWidth / 2, poleHeight * 0.82, 0)
    flag.castShadow = true
    entranceGroup.add(flag)

    rendered.group.add(entranceGroup)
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

    group.position.set(centerX, this.groundSurfaceY, centerZ)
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
    rotation: THREE.Euler | null = null,
  ): void {
    rendered.geometries.push(geometry)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    if (rotation) mesh.rotation.copy(rotation)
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
