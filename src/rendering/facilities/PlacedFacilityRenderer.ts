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
  BALLOON_ENVELOPE_GORE_COUNT,
  balloonEnvelopeColor,
  type BalloonPalette,
  pickBalloonPalette,
} from './balloonPalettes'
import {
  dropTowerHeightFraction,
  hotAirBalloonDriftPose,
  observationTowerHeightFraction,
  WATER_RIDE_PATH_MARGIN,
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
  | {
      /**
       * Free-flying hot air balloon: climb, wander on the wind (deliberately
       * allowed to overhang the footprint), settle back over the pad,
       * descend. `yawSpeed` is a very slow spin about the balloon's own
       * axis — real balloons rotate lazily as they drift.
       * See `hotAirBalloonDriftPose`.
       */
      kind: 'balloon-drift'
      restY: number
      cruiseY: number
      driftRadius: number
      yawSpeed: number
    }
  | {
      /**
       * Whole-ride spin plus an independent per-mount gallop bob, read from
       * `bobPhase`/`baseY` stashed on each direct child of the animated root
       * — only the horse-and-pole assemblies carry those, so the platform,
       * canopy and fence stay put while the mounts rise and fall out of
       * step with each other. See docs/design/specs/设施动效规范.md.
       */
      kind: 'carousel-gallop'
      spinSpeed: number
      bobAmplitude: number
      bobSpeed: number
    }

/** A material that should brighten only while its facility is running — the
 * drop tower's gondola beacon, the tower's crown light — instead of glowing
 * at full intensity whether or not a visitor is riding. */
interface RunningLight {
  material: THREE.MeshStandardMaterial
  litIntensity: number
  dimIntensity: number
}

const BALLOON_GLOW_COLOR = 0xffb066

let sharedFacilityGlowTexture: THREE.Texture | null = null

/**
 * Soft radial falloff for additive glow sprites — the same recipe as
 * `StreetlightGlowController`'s private texture, duplicated rather than
 * imported so this renderer does not reach into the environment layer for a
 * 15-line canvas gradient. Returns null under Vitest's node environment
 * (no `document`), where `map: null` is a perfectly valid SpriteMaterial.
 */
function getFacilityGlowTexture(): THREE.Texture | null {
  if (sharedFacilityGlowTexture) return sharedFacilityGlowTexture
  if (typeof document === 'undefined') return null
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  }
  sharedFacilityGlowTexture = new THREE.CanvasTexture(canvas)
  return sharedFacilityGlowTexture
}

/** Radial segments around the balloon envelope; a multiple of the gore count
 * so gore boundaries fall exactly on segment edges instead of cutting
 * through a quad. */
const BALLOON_ENVELOPE_SEGMENTS = 32
/** Extra rings inserted along each straight span of the envelope profile. */
const BALLOON_ENVELOPE_PROFILE_SUBDIVISIONS = 3

/**
 * The teardrop lathe profile, resampled along the exact same polyline.
 *
 * The control points are unchanged, so the silhouette is identical to the
 * eight-gore original; subdividing the straight spans between them just adds
 * rings, which is what horizontal bands and the rainbow gradient need in
 * order to land on a clean, near-horizontal edge (a lathe only creates rings
 * where the profile has points).
 */
function buildBalloonEnvelopeProfile(radius: number, height: number): THREE.Vector2[] {
  const controls = [
    [0, 0],
    [0.22, 0.05],
    [0.42, 0.14],
    [0.68, 0.28],
    [0.92, 0.46],
    [1.0, 0.6],
    [0.9, 0.76],
    [0.62, 0.9],
    [0.2, 0.98],
    [0, 1],
  ].map(([r, h]) => new THREE.Vector2(r! * radius, h! * height))

  const profile: THREE.Vector2[] = []
  for (let index = 0; index < controls.length - 1; index += 1) {
    const from = controls[index]!
    const to = controls[index + 1]!
    for (let step = 0; step < BALLOON_ENVELOPE_PROFILE_SUBDIVISIONS; step += 1) {
      profile.push(from.clone().lerp(to, step / BALLOON_ENVELOPE_PROFILE_SUBDIVISIONS))
    }
  }
  profile.push(controls[controls.length - 1]!)
  return profile
}

/**
 * Bakes a palette into a balloon envelope's `color` attribute, one flat
 * colour per triangle.
 *
 * The geometry must already be non-indexed: on an indexed lathe every seam
 * vertex is shared between the triangles on both sides of it, so writing
 * per-face colours would smear each pattern edge into a gradient across the
 * neighbouring faces. Non-indexed means each triangle owns its three
 * vertices outright and colour blocks stay crisp.
 *
 * Classification is by triangle centroid — height for the band/gradient
 * patterns, `atan2` around the axis for the gore patterns.
 */
function paintBalloonEnvelope(
  geometry: THREE.BufferGeometry,
  palette: BalloonPalette,
  envelopeHeight: number,
): void {
  const position = geometry.getAttribute('position')
  const colors = new Float32Array(position.count * 3)
  const color = new THREE.Color()

  for (let start = 0; start + 2 < position.count; start += 3) {
    let centroidX = 0
    let centroidY = 0
    let centroidZ = 0
    for (let corner = 0; corner < 3; corner += 1) {
      centroidX += position.getX(start + corner)
      centroidY += position.getY(start + corner)
      centroidZ += position.getZ(start + corner)
    }
    centroidX /= 3
    centroidY /= 3
    centroidZ /= 3

    const heightFraction = envelopeHeight > 0 ? centroidY / envelopeHeight : 0
    const turn = Math.atan2(centroidX, centroidZ) / (Math.PI * 2)
    const goreIndex = Math.floor((((turn % 1) + 1) % 1) * BALLOON_ENVELOPE_GORE_COUNT)
    balloonEnvelopeColor(palette, heightFraction, goreIndex, BALLOON_ENVELOPE_GORE_COUNT, color)

    for (let corner = 0; corner < 3; corner += 1) {
      colors[(start + corner) * 3] = color.r
      colors[(start + corner) * 3 + 1] = color.g
      colors[(start + corner) * 3 + 2] = color.b
    }
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

/**
 * A facility's after-dark lighting, driven per frame from the weather
 * system's `daylight`: an additive halo sprite riding along with the moving
 * part, plus an optional surface that glows like a paper lantern from
 * within.
 *
 * Both are tracked here rather than in `rendered.materials` for the same
 * reason `RunningLight` is: `applySelectionHighlight` overwrites every
 * material in that list with the selection emissive and then blacks it out
 * on deselect, which would kill the lantern permanently. `SpriteMaterial`
 * additionally isn't a `MeshStandardMaterial`, so it could not live there
 * anyway — hence the dedicated disposal path in `removeRendered`.
 */
interface NightGlow {
  sprite: THREE.Sprite
  spriteMaterial: THREE.SpriteMaterial
  spriteOpacity: number
  /** Envelope/shade material lit from inside after dark, if any. */
  lanternMaterial: THREE.MeshStandardMaterial | null
  lanternIntensity: number
  /** Multiplier applied while the facility is not running. */
  idleFactor: number
}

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
  runningLights: RunningLight[]
  nightGlow: NightGlow | null
}

export class PlacedFacilityRenderer {
  private readonly rendered = new Map<string, RenderedFacility>()
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private selectedFacilityId: string | null = null
  /** Wall-clock accumulator for effects that run whether or not a ride does. */
  private clockSeconds = 0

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
      this.applyRuntimeState(rendered, instance)
    })

    this.applySelectionHighlight()
  }

  /**
   * Pushes the state that changes *between* builds — whether the ride is
   * running, whether its entrance is still connected — onto facilities that
   * are already in the scene.
   *
   * This exists separately from `sync()` because `sync()` only runs on
   * build/demolish/move, while a ride's status cycles idle → boarding →
   * safety-check → running → unloading → cleaning many times between those
   * events (FacilitySystem mutates the instance in place). Without a
   * per-frame refresh the `running` flag stays latched at whatever it was
   * during the last build, so animated rides sit frozen on their pads while
   * the HUD reports 运行中 and revenue keeps accruing — the hot air balloon
   * bug from M11 play testing, which in fact affected every animated ride.
   *
   * Deliberately does not re-position or rebuild anything: position only
   * changes on a move, which goes through `sync()` anyway.
   */
  refreshRuntimeState(instances: readonly FacilityInstance[]): void {
    for (const instance of instances) {
      const rendered = this.rendered.get(instance.id)
      if (rendered) this.applyRuntimeState(rendered, instance)
    }
  }

  private applyRuntimeState(rendered: RenderedFacility, instance: FacilityInstance): void {
    const connected = instance.status !== 'closed' && Boolean(instance.entranceNodeId)
    rendered.entranceMaterial.color.setHex(connected ? 0x43cc72 : 0xf05a52)
    rendered.entranceMaterial.emissive.setHex(connected ? 0x165a31 : 0x6e1717)
    const running = instance.status === 'running'
    if (rendered.animatedRoot) rendered.animatedRoot.userData.running = running
    if (rendered.largeRideModel) rendered.largeRideModel.group.userData.running = running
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

  /**
   * @param daylight 0 = night, 1 = full daylight, from the weather system.
   *   Defaults to full daylight so callers that don't have (or care about)
   *   the day/night signal keep their previous behaviour.
   */
  update(deltaSeconds: number, daylight = 1): void {
    this.clockSeconds += deltaSeconds
    // Same curve as StreetlightGlowController: hold a convincing warm glow
    // through twilight, then fade it out as the sky reaches full daylight,
    // so weather-driven daylight swings don't make lights blink on and off.
    const nightFactor =
      1 - THREE.MathUtils.smoothstep(THREE.MathUtils.clamp(daylight, 0, 1), 0.18, 0.82)
    // One shared breath for every glow in the park; a per-facility phase
    // would only be noticeable if two balloons were side by side.
    const pulse = 0.86 + 0.14 * Math.sin(this.clockSeconds * 1.7)

    for (const rendered of this.rendered.values()) {
      const running =
        rendered.animatedRoot?.userData.running === true ||
        rendered.largeRideModel?.group.userData.running === true
      if (rendered.animatedRoot && rendered.animation && running) {
        rendered.animationTime += deltaSeconds
        this.applyAnimation(rendered.animatedRoot, rendered.animation, rendered.animationTime)
      }
      rendered.largeRideModel?.update(deltaSeconds, running)
      for (const light of rendered.runningLights) {
        light.material.emissiveIntensity = running ? light.litIntensity : light.dimIntensity
      }
      if (rendered.nightGlow) {
        const glow = rendered.nightGlow
        const gate = (running ? 1 : glow.idleFactor) * nightFactor * pulse
        glow.spriteMaterial.opacity = glow.spriteOpacity * gate
        glow.sprite.visible = glow.spriteMaterial.opacity > 0.001
        if (glow.lanternMaterial) {
          glow.lanternMaterial.emissiveIntensity = glow.lanternIntensity * gate
        }
      }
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
      case 'balloon-drift': {
        const pose = hotAirBalloonDriftPose(elapsedSeconds, animation)
        root.position.set(pose.x, pose.y, pose.z)
        root.rotation.y = elapsedSeconds * animation.yawSpeed
        return
      }
      case 'carousel-gallop':
        root.rotation.y = elapsedSeconds * animation.spinSpeed
        root.children.forEach((child) => {
          const phase = child.userData.bobPhase
          const baseY = child.userData.bobBaseY
          if (typeof phase !== 'number' || typeof baseY !== 'number') return
          child.position.y =
            baseY + Math.sin(elapsedSeconds * animation.bobSpeed + phase) * animation.bobAmplitude
        })
        return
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
      runningLights: [],
      nightGlow: null,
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
    else if (definition.type === 'oasis-rest-stop') this.createOasisRestStop(rendered, definition)
    else if (definition.type === 'hot-air-balloon')
      this.createHotAirBalloon(rendered, definition, facilityId)
    else if (definition.type === 'paragliding') this.createParagliding(rendered, definition)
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

  /**
   * P3-direction carousel: real horse-shaped mounts (body, neck, head, ears,
   * mane, tail, galloping legs, saddle) instead of the plain box "seats" the
   * facility shipped with, plus a layered canopy, roof-rim string lights, a
   * perimeter fence with an entrance/exit gap, and a paved forecourt — the
   * same "segmented structure + secondary detail + entrance treatment" plan
   * used for the ferris wheel (see `LargeRideModels.createFerrisWheelModel`)
   * and the Sydney lighthouse. Each mount also gallops independently of the
   * others via `carousel-gallop`'s per-child bob, echoing how the ferris
   * wheel's cabins stay upright while their parent wheel turns.
   */
  private createCarousel(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const size =
      Math.min(definition.footprint.width, definition.footprint.height) * this.grid.cellSize
    const radius = size * 0.36
    const pink = this.createMaterial(rendered, 0xf37b8d)
    const gold = this.createMaterial(rendered, 0xffcc5c)
    const blue = this.createMaterial(rendered, 0x52b9cf)
    const ivory = this.createMaterial(rendered, 0xfaf3e4)
    const chestnut = this.createMaterial(rendered, 0xa8632f)
    const saddleRed = this.createMaterial(rendered, 0xc94a3c)

    // The horse figures themselves are built from fixed, absolute-unit
    // dimensions (a 0.5-long body reads the same on a small ride as a large
    // one) — unlike the platform/pole/canopy below, which are deliberately
    // `size`-scaled. Riding height and bob range are computed from the
    // platform's own surface for the same reason: keyed to the mesh they sit
    // on, not to the ride's footprint. See the earlier version's mistake —
    // `size * 0.22` put the horses over a metre above the platform on this
    // ride's actual footprint.
    const platformTopY = 0.34 + 0.42 / 2 // top face of the platform mesh below
    const canopyBottomY = size * 0.53 // underside of the roof skirt below
    const horseScale = 1.3
    const legReachBelowOrigin = 0.32 * horseScale // how far the hooves hang below the horse group's own origin
    const horseBaseY = platformTopY + legReachBelowOrigin // hooves land right on the platform
    const poleHeight = canopyBottomY - platformTopY
    const poleLocalCenterY = (canopyBottomY + platformTopY) / 2 - horseBaseY

    const rideRoot = new THREE.Group()
    rideRoot.name = 'Carousel Animated Ride'
    rendered.animatedRoot = rideRoot
    rendered.animation = {
      kind: 'carousel-gallop',
      spinSpeed: 0.75,
      bobAmplitude: 0.15,
      bobSpeed: 2.1,
    }
    rendered.group.add(rideRoot)

    // Paved forecourt beneath the platform, so the ride reads as sitting on
    // its own plaza rather than floating on bare grass.
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(radius * 1.34, radius * 1.34, 0.08, 20),
      ivory,
      0,
      0.04,
      0,
    )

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
    // Layered roof: a skirt band below the cone rather than one plain cone,
    // so the canopy reads as built from tiers.
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(radius * 1.1, radius * 1.16, size * 0.06, 16, 1, true),
      blue,
      0,
      size * 0.56,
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
    this.addMesh(rendered, new THREE.ConeGeometry(0.08, 0.22, 8), gold, 0, size * 0.82, 0, rideRoot)

    // Roof-rim support poles, independent of the horse mounts inside them.
    for (let index = 0; index < 8; index += 1) {
      const angle = (index / 8) * Math.PI * 2
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(0.03, 0.03, size * 0.56, 6),
        gold,
        Math.cos(angle) * radius * 1.1,
        size * 0.28,
        Math.sin(angle) * radius * 1.1,
        rideRoot,
      )
    }

    // String lights along the roof rim, brighter while the ride is running.
    for (let index = 0; index < 16; index += 1) {
      const angle = (index / 16) * Math.PI * 2
      this.addRunningLight(
        rendered,
        new THREE.SphereGeometry(0.045, 6, 4),
        index % 2 === 0 ? 0xffd873 : 0xff9fc0,
        1.1,
        Math.cos(angle) * radius * 1.13,
        size * 0.56,
        Math.sin(angle) * radius * 1.13,
        rideRoot,
      )
    }

    // Perimeter fence with a gap on +Z (the entrance side) flanked by two
    // gate posts, rather than a closed ring visitors could never enter.
    const fenceRadius = radius * 1.42
    const entranceAngle = Math.PI / 2
    const entranceGapHalfWidth = 0.5
    const postCount = 14
    for (let index = 0; index < postCount; index += 1) {
      const angle = (index / postCount) * Math.PI * 2
      if (Math.abs(angle - entranceAngle) < entranceGapHalfWidth) continue
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(0.035, 0.035, 0.5, 6),
        gold,
        Math.cos(angle) * fenceRadius,
        0.25,
        Math.sin(angle) * fenceRadius,
      )
    }
    for (const angle of [
      entranceAngle - entranceGapHalfWidth,
      entranceAngle + entranceGapHalfWidth,
    ]) {
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(0.05, 0.06, 0.68, 6),
        saddleRed,
        Math.cos(angle) * fenceRadius,
        0.34,
        Math.sin(angle) * fenceRadius,
      )
    }

    // Six horse mounts: three alternating coat colours and a staggered
    // starting height, each galloping on its own phase (see
    // `rendered.animation` above) so the ring never reads as one animal
    // repeated six times.
    const coats = [chestnut, ivory, saddleRed]
    const mountCount = 6
    for (let index = 0; index < mountCount; index += 1) {
      const angle = (index / mountCount) * Math.PI * 2
      const mountX = Math.cos(angle) * radius * 0.66
      const mountZ = Math.sin(angle) * radius * 0.66
      const baseY = horseBaseY + (index % 2) * 0.08
      const mount = new THREE.Group()
      mount.name = `Carousel Horse Mount ${index + 1}`
      mount.position.set(mountX, baseY, mountZ)
      // Face tangentially, in the direction the ride actually carries it.
      //
      // `rideRoot.rotation.y` increases over time (`carousel-gallop`'s
      // `spinSpeed` is positive), which under three.js's rotation convention
      // moves a point at parametric angle `angle` toward *decreasing* angle —
      // i.e. its velocity direction is (sin(angle), -cos(angle)), not
      // (-sin(angle), cos(angle)). Facing local +X (the body/neck/head axis
      // below) that way needs `Math.PI / 2 - angle`; the previous
      // `-angle - Math.PI / 2` was that formula rotated a full 180° short, so
      // every horse galloped tail-first against the ride's own spin.
      mount.rotation.y = Math.PI / 2 - angle
      mount.userData.bobPhase = index * 1.4
      mount.userData.bobBaseY = baseY
      rideRoot.add(mount)

      // Pole running from the platform up into the canopy — full height, as
      // on a real carousel, but this stays a thin rod so it never blocks the
      // horse below it the way the roof would.
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(0.035, 0.035, poleHeight, 6),
        gold,
        0,
        poleLocalCenterY,
        0,
        mount,
      )

      const coat = coats[index % coats.length]!
      const horse = new THREE.Group()
      horse.name = `Carousel Horse ${index + 1}`
      horse.scale.setScalar(horseScale)
      mount.add(horse)
      this.addMesh(rendered, new THREE.BoxGeometry(0.5, 0.24, 0.16), coat, 0, 0, 0, horse)
      this.addMesh(
        rendered,
        new THREE.BoxGeometry(0.14, 0.24, 0.13),
        coat,
        0.22,
        0.14,
        0,
        horse,
        new THREE.Euler(0, 0, -0.5),
      )
      this.addMesh(
        rendered,
        new THREE.BoxGeometry(0.16, 0.13, 0.12),
        coat,
        0.35,
        0.24,
        0,
        horse,
        new THREE.Euler(0, 0, -0.25),
      )
      for (const side of [-1, 1] as const) {
        this.addMesh(
          rendered,
          new THREE.ConeGeometry(0.02, 0.06, 4),
          coat,
          0.38,
          0.31,
          side * 0.045,
          horse,
        )
      }
      this.addMesh(rendered, new THREE.BoxGeometry(0.03, 0.22, 0.1), ivory, 0.14, 0.2, 0, horse)
      this.addMesh(
        rendered,
        new THREE.ConeGeometry(0.05, 0.22, 6),
        ivory,
        -0.27,
        -0.02,
        0,
        horse,
        new THREE.Euler(0, 0, Math.PI / 2 + 0.3),
      )
      // Galloping legs: front pair reaching forward, back pair reaching back.
      for (const [dx, tilt] of [
        [0.16, -0.5],
        [-0.16, 0.5],
      ] as const) {
        for (const side of [-1, 1] as const) {
          this.addMesh(
            rendered,
            new THREE.BoxGeometry(0.045, 0.24, 0.045),
            coat,
            dx,
            -0.2,
            side * 0.05,
            horse,
            new THREE.Euler(0, 0, tilt),
          )
        }
      }
      this.addMesh(
        rendered,
        new THREE.BoxGeometry(0.22, 0.07, 0.19),
        saddleRed,
        -0.02,
        0.14,
        0,
        horse,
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

  /**
   * Shared "设施周边套件" piece: a short straight queue/dock railing along
   * local X at a fixed Z — evenly spaced posts plus one top rail. The
   * observation tower's queue railing and the water ride's dock railing
   * used to hand-roll this same loop with slightly different numbers each
   * time; this is that loop pulled out once so the next ride's railing is
   * one call instead of a copy-pasted post loop.
   */
  private addQueueRailing(
    rendered: RenderedFacility,
    centerX: number,
    z: number,
    width: number,
    postHeight: number,
    material: THREE.MeshStandardMaterial,
    postCount = 4,
    parent: THREE.Group = rendered.group,
    baseY = 0,
  ): void {
    for (let index = 0; index < postCount; index += 1) {
      const x = centerX + (postCount === 1 ? 0 : (index / (postCount - 1) - 0.5) * width)
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(0.03, 0.03, postHeight, 6),
        material,
        x,
        baseY + postHeight / 2,
        z,
        parent,
      )
    }
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(width, 0.06, 0.06),
      material,
      centerX,
      baseY + postHeight * 0.93,
      z,
      parent,
    )
  }

  /**
   * P3-direction drop tower: a segmented (not single-cone) mast, free-standing
   * guide rails, a caution collar, a base queue platform, and a gondola with
   * a railing ring and seat backs. The crown beacon and under-gondola lights
   * are `runningLights` — dim until a visitor is actually riding, per the
   * plan's "运行时吊舱亮灯" requirement — rather than lit all the time.
   */
  private createDropTower(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const size = definition.footprint.width * this.grid.cellSize
    const steelDark = this.createMaterial(rendered, 0x2a4b5c)
    const steelLight = this.createMaterial(rendered, 0x4d7690)
    const coral = this.createMaterial(rendered, 0xf06f5e)
    const caution = this.createMaterial(rendered, 0xf2c249)
    const cautionDark = this.createMaterial(rendered, 0x2a2a2a)
    const plaza = this.createMaterial(rendered, 0xdcd3bd)
    const mastHeight = size * 1.8

    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(size * 0.62, size * 0.62, 0.1, 16),
      plaza,
      0,
      0.05,
      0,
    )

    // Segmented mast: three tapering drums, alternating tone, rather than
    // one uniform cone.
    const segments = [
      { height: mastHeight * 0.42, rBottom: 0.5, rTop: 0.38, material: steelDark },
      { height: mastHeight * 0.36, rBottom: 0.38, rTop: 0.28, material: steelLight },
      { height: mastHeight * 0.22, rBottom: 0.28, rTop: 0.18, material: steelDark },
    ]
    let mastTop = 0
    for (const segment of segments) {
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(segment.rTop, segment.rBottom, segment.height, 8),
        segment.material,
        0,
        mastTop + segment.height / 2,
        0,
      )
      mastTop += segment.height
    }

    // Caution collar low on the mast: alternating slats stand in for hazard
    // stripes without needing a texture.
    const collarY = mastHeight * 0.12
    for (let index = 0; index < 12; index += 1) {
      const angle = (index / 12) * Math.PI * 2
      this.addMesh(
        rendered,
        new THREE.BoxGeometry(0.16, 0.34, 0.06),
        index % 2 === 0 ? caution : cautionDark,
        Math.cos(angle) * 0.55,
        collarY,
        Math.sin(angle) * 0.55,
        rendered.group,
        new THREE.Euler(0, -angle, 0),
      )
    }

    // Three free-standing guide rails the gondola travels alongside.
    for (let index = 0; index < 3; index += 1) {
      const angle = (index / 3) * Math.PI * 2
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(0.035, 0.035, mastHeight * 0.88, 5),
        steelLight,
        Math.cos(angle) * 0.34,
        mastHeight * 0.44,
        Math.sin(angle) * 0.34,
      )
    }

    // Crown beacon: lit only while a gondola is actually running.
    this.addRunningLight(
      rendered,
      new THREE.SphereGeometry(0.22, 10, 8),
      0xffcf6b,
      1.6,
      0,
      mastTop + 0.28,
      0,
    )
    this.addMesh(
      rendered,
      new THREE.TorusGeometry(0.26, 0.04, 6, 12),
      steelDark,
      0,
      mastTop + 0.05,
      0,
      rendered.group,
      new THREE.Euler(Math.PI / 2, 0, 0),
    )

    const gondola = new THREE.Group()
    gondola.name = 'Drop Tower Gondola'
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
    rendered.group.add(gondola)

    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(1.35, 1.35, 0.28, 12),
      coral,
      0,
      0,
      0,
      gondola,
    )
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(1.32, 1.32, 0.42, 12, 1, true),
      steelLight,
      0,
      0.35,
      0,
      gondola,
    )
    for (let index = 0; index < 8; index += 1) {
      const angle = (index / 8) * Math.PI * 2
      this.addMesh(
        rendered,
        new THREE.BoxGeometry(0.34, 0.4, 0.08),
        caution,
        Math.cos(angle) * 1.05,
        0.35,
        Math.sin(angle) * 1.05,
        gondola,
        new THREE.Euler(0, -angle, 0),
      )
    }
    for (let index = 0; index < 6; index += 1) {
      const angle = (index / 6) * Math.PI * 2
      this.addRunningLight(
        rendered,
        new THREE.SphereGeometry(0.05, 6, 4),
        0xff8a5c,
        1.2,
        Math.cos(angle) * 1.15,
        -0.16,
        Math.sin(angle) * 1.15,
        gondola,
      )
    }

    // Queue platform at the base, on the entrance side (+Z).
    const queue = this.createFeatureGroup(rendered, 'Drop Tower Queue Area')
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.5, 0.16, size * 0.32),
      plaza,
      0,
      0.08,
      size * 0.55,
      queue,
    )
    for (const x of [-size * 0.22, size * 0.22]) {
      for (const z of [size * 0.42, size * 0.68]) {
        this.addMesh(
          rendered,
          new THREE.CylinderGeometry(0.03, 0.03, 0.6, 6),
          steelDark,
          x,
          0.3,
          z,
          queue,
        )
      }
    }
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.3, 0.24, 0.06),
      coral,
      0,
      0.72,
      size * 0.55,
      queue,
    )
    this.addQueueRailing(rendered, 0, size * 0.78, size * 0.4, 0.5, steelDark, 4, queue)
  }

  /**
   * P3-direction water ride: an elliptical channel wall built on the exact
   * ellipse the boat travels (`WATER_RIDE_PATH_MARGIN`, shared with
   * `waterRideBoatPose` so the two can never drift apart), a lift-hill
   * housing, a proper bow/stern boat hull with seat backs and trailing
   * splash planes, a dock with railing, and a water material tuned for a
   * sharp specular highlight instead of added transparency (per the plan's
   * "不泛滥透明材质" note).
   */
  private createWaterRide(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const width = definition.footprint.width * this.grid.cellSize
    const depth = definition.footprint.height * this.grid.cellSize
    const water = this.createMaterial(rendered, 0x3fb4d6)
    water.roughness = 0.22
    water.metalness = 0.05
    const rock = this.createMaterial(rendered, 0x9c8064)
    const hull = this.createMaterial(rendered, 0xffcc55)
    const hullTrim = this.createMaterial(rendered, 0xe0672f)
    const deckWood = this.createMaterial(rendered, 0xb5854a)
    const splash = this.createMaterial(rendered, 0xdff5fb)
    splash.transparent = true
    splash.opacity = 0.55
    splash.side = THREE.DoubleSide

    this.addMesh(
      rendered,
      new THREE.BoxGeometry(width * 0.9, 0.25, depth * 0.76),
      water,
      0,
      0.18,
      0,
    )

    // Channel wall around the boat's actual ellipse, not a hand-picked one.
    const semiAxisX = width * 0.45
    const semiAxisZ = depth * 0.38
    const wallSteps = 20
    const wallPoints: THREE.Vector3[] = []
    for (let index = 0; index <= wallSteps; index += 1) {
      const angle = (index / wallSteps) * Math.PI * 2
      wallPoints.push(
        new THREE.Vector3(
          Math.cos(angle) * semiAxisX * (WATER_RIDE_PATH_MARGIN + 0.08),
          0,
          Math.sin(angle) * semiAxisZ * (WATER_RIDE_PATH_MARGIN + 0.08),
        ),
      )
    }
    for (let index = 0; index < wallSteps; index += 1) {
      this.addWallSegment(rendered, wallPoints[index]!, wallPoints[index + 1]!, 0.45, 0.16, rock)
    }

    // Lift-hill conveyor housing, opposite the dock, breaking up the loop's
    // silhouette.
    const liftHill = this.createFeatureGroup(rendered, 'Water Ride Lift Hill Housing')
    const liftAngle = Math.PI
    const liftX = Math.cos(liftAngle) * semiAxisX * WATER_RIDE_PATH_MARGIN
    const liftZ = Math.sin(liftAngle) * semiAxisZ * WATER_RIDE_PATH_MARGIN
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(1.6, 0.5, 2.2),
      deckWood,
      liftX,
      0.52,
      liftZ,
      liftHill,
      new THREE.Euler(-0.35, 0, 0),
    )
    for (const side of [-1, 1] as const) {
      this.addMesh(
        rendered,
        new THREE.BoxGeometry(0.08, 0.4, 2.1),
        hullTrim,
        liftX + side * 0.75,
        0.88,
        liftZ,
        liftHill,
        new THREE.Euler(-0.35, 0, 0),
      )
    }

    // Dock and railing on the entrance side (+Z), at the same point the boat
    // passes closest to +Z.
    const dockZ = semiAxisZ * WATER_RIDE_PATH_MARGIN
    const dock = this.createFeatureGroup(rendered, 'Water Ride Dock')
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(2.2, 0.16, 1.1),
      deckWood,
      0,
      0.42,
      dockZ + 0.9,
      dock,
    )
    for (const x of [-1, 1] as const) {
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(0.03, 0.03, 0.55, 6),
        hullTrim,
        x,
        0.68,
        dockZ + 1.35,
        dock,
      )
    }
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(2.1, 0.06, 0.06),
      hullTrim,
      0,
      0.93,
      dockZ + 1.35,
      dock,
    )
    this.addQueueRailing(rendered, 0, dockZ + 1.5, 2.8, 0.5, hullTrim, 4, dock, 0.1)

    const boat = new THREE.Group()
    boat.name = 'Water Ride Boat'
    rendered.animatedRoot = boat
    rendered.animation = {
      kind: 'orbit-path',
      semiAxisX,
      semiAxisZ,
      baseY: 0.65,
    }
    rendered.group.add(boat)
    // Hull with a pointed bow and a lower, blunter stern.
    this.addMesh(rendered, new THREE.BoxGeometry(1.3, 0.4, 2), hull, 0, 0, 0, boat)
    this.addMesh(
      rendered,
      new THREE.ConeGeometry(0.7, 0.7, 4),
      hullTrim,
      0,
      0.05,
      1.15,
      boat,
      new THREE.Euler(Math.PI / 2, 0, 0),
    )
    this.addMesh(
      rendered,
      new THREE.ConeGeometry(0.7, 0.5, 4),
      hullTrim,
      0,
      0.02,
      -1.15,
      boat,
      new THREE.Euler(-Math.PI / 2, 0, 0),
    )
    for (const z of [-0.35, 0.35]) {
      this.addMesh(rendered, new THREE.BoxGeometry(1, 0.28, 0.14), hullTrim, 0, 0.3, z, boat)
    }
    // Splash planes trailing the stern.
    for (const offset of [0.25, 0.55]) {
      this.addMesh(
        rendered,
        new THREE.PlaneGeometry(0.9 - offset * 0.5, 0.5),
        splash,
        0,
        0.15,
        -1.3 - offset,
        boat,
        new THREE.Euler(-0.5, 0, 0),
      )
    }
  }

  /**
   * P3-direction observation tower: a layered shaft, a glazed observation
   * pod (deck + open-ended glass ring + frame rings) instead of a bare gold
   * disc, a top beacon, a base plaza, and queue railing. The beacon and
   * deck-ring lights double as the plan's "夜景轮廓光" — they only brighten
   * while the ride is running.
   */
  private createObservationTower(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const size = definition.footprint.width * this.grid.cellSize
    const cream = this.createMaterial(rendered, 0xe8e4d5)
    const creamDark = this.createMaterial(rendered, 0xd0c9ae)
    const gold = this.createMaterial(rendered, 0xe5b94f)
    const glass = this.createMaterial(rendered, 0x8fc3d6)
    const steel = this.createMaterial(rendered, 0x3f5b68)
    const plaza = this.createMaterial(rendered, 0xdcd3bd)
    const mastHeight = size * 2.2

    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(size * 0.66, size * 0.66, 0.1, 16),
      plaza,
      0,
      0.05,
      0,
    )

    const segments = [
      { height: mastHeight * 0.34, rBottom: 0.7, rTop: 0.58, material: cream },
      { height: mastHeight * 0.34, rBottom: 0.58, rTop: 0.48, material: creamDark },
      { height: mastHeight * 0.32, rBottom: 0.48, rTop: 0.4, material: cream },
    ]
    let mastTop = 0
    for (const segment of segments) {
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(segment.rTop, segment.rBottom, segment.height, 10),
        segment.material,
        0,
        mastTop + segment.height / 2,
        0,
      )
      mastTop += segment.height
    }

    this.addRunningLight(
      rendered,
      new THREE.SphereGeometry(0.18, 10, 8),
      0xfff0b0,
      1.7,
      0,
      mastTop + 0.22,
      0,
    )
    this.addMesh(rendered, new THREE.ConeGeometry(0.22, 0.4, 8), steel, 0, mastTop + 0.5, 0)

    const deck = new THREE.Group()
    deck.name = 'Observation Tower Deck'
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
    rendered.group.add(deck)

    this.addMesh(rendered, new THREE.CylinderGeometry(2.1, 1.8, 0.5, 14), gold, 0, 0, 0, deck)
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(2.05, 1.75, 0.9, 14, 1, true),
      glass,
      0,
      0.62,
      0,
      deck,
    )
    for (const y of [0.2, 1.05]) {
      this.addMesh(
        rendered,
        new THREE.TorusGeometry(2.05, 0.05, 6, 14),
        steel,
        0,
        y,
        0,
        deck,
        new THREE.Euler(Math.PI / 2, 0, 0),
      )
    }
    for (let index = 0; index < 10; index += 1) {
      const angle = (index / 10) * Math.PI * 2
      this.addRunningLight(
        rendered,
        new THREE.SphereGeometry(0.05, 6, 4),
        0xfff0b0,
        1,
        Math.cos(angle) * 2,
        1,
        Math.sin(angle) * 2,
        deck,
      )
    }

    const queue = this.createFeatureGroup(rendered, 'Observation Tower Queue Railing')
    this.addQueueRailing(rendered, 0, size * 0.62, size * 0.7, 0.6, steel, 4, queue)
  }

  /**
   * P3-direction harbour cafe: a two-tier roof (skirt cone + cap cone,
   * matching the layered-roof technique used elsewhere in this file) instead
   * of one plain cone, a counter/awning/menu board built out from the
   * service window, an outdoor table and stools on the entrance side, and a
   * fixed warm window glow for "夜间窗光" — kept as a plain always-on
   * emissive rather than a `RunningLight`, since shops have no
   * `animatedRoot`/`largeRideModel` to drive a running-gated light from.
   */
  private createHarbourCafe(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const size = definition.footprint.width * this.grid.cellSize
    const sandstone = this.createMaterial(rendered, 0xe0bd8d)
    const orange = this.createMaterial(rendered, 0xe87948)
    const glass = this.createMaterial(rendered, 0x79b6c8)
    const cupWhite = this.createMaterial(rendered, 0xfaf6ec)
    const steamWhite = this.createMaterial(rendered, 0xf3f7f8)
    const timber = this.createMaterial(rendered, 0xa9793f)
    const windowGlow = this.createMaterial(rendered, 0xffd98a)
    windowGlow.emissive.setHex(0xffb347)
    windowGlow.emissiveIntensity = 0.6

    const wallHeight = 2.1
    const wallTopY = 1.05 + wallHeight / 2
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.74, wallHeight, size * 0.7),
      sandstone,
      0,
      1.05,
      0,
    )

    // Layered roof: a wide skirt cone, an eave ring at the wall seam, then a
    // narrower cap cone — reads as tiled roofing rather than one moulded
    // cone.
    const skirtHeight = 1.0
    const skirtY = wallTopY + skirtHeight / 2
    this.addMesh(
      rendered,
      new THREE.ConeGeometry(size * 0.62, skirtHeight, 8),
      orange,
      0,
      skirtY,
      0,
    )
    this.addMesh(
      rendered,
      new THREE.TorusGeometry(size * 0.63, size * 0.03, 6, 8),
      sandstone,
      0,
      wallTopY,
      0,
      rendered.group,
      new THREE.Euler(Math.PI / 2, 0, 0),
    )
    const capHeight = 0.9
    const capY = skirtY + skirtHeight / 2 + capHeight / 2
    this.addMesh(rendered, new THREE.ConeGeometry(size * 0.38, capHeight, 8), orange, 0, capY, 0)
    const roofApexY = capY + capHeight / 2

    // Service window, with a counter shelf below and an awning above, all on
    // the entrance side (+Z).
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.38, 0.7, 0.15),
      glass,
      0,
      1.2,
      size * 0.36,
    )
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.34, 0.06, 0.1),
      windowGlow,
      0,
      1.2,
      size * 0.36 + 0.03,
    )
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.44, 0.08, 0.3),
      timber,
      0,
      0.82,
      size * 0.42,
    )
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.5, 0.5, 0.06),
      orange,
      0,
      1.85,
      size * 0.4,
      rendered.group,
      new THREE.Euler(-0.5, 0, 0),
    )
    for (const x of [-size * 0.24, size * 0.24]) {
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6),
        timber,
        x,
        1.65,
        size * 0.5,
      )
    }

    // Menu board beside the counter.
    const menuBoard = this.createFeatureGroup(rendered, 'Harbour Cafe Menu Board')
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(0.02, 0.02, 0.75, 6),
      timber,
      size * 0.42,
      0.38,
      size * 0.44,
      menuBoard,
    )
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(0.36, 0.5, 0.04),
      sandstone,
      size * 0.42,
      0.9,
      size * 0.44,
      menuBoard,
    )

    // Outdoor table and stools, clear of the counter and the entrance disc.
    const seating = this.createFeatureGroup(rendered, 'Harbour Cafe Outdoor Seating')
    const tableX = -size * 0.42
    const tableZ = size * 0.5
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(0.05, 0.06, 0.55, 6),
      timber,
      tableX,
      0.27,
      tableZ,
      seating,
    )
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(0.32, 0.32, 0.05, 12),
      timber,
      tableX,
      0.55,
      tableZ,
      seating,
    )
    for (const angle of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(0.14, 0.14, 0.32, 8),
        orange,
        tableX + Math.cos(angle) * 0.42,
        0.16,
        tableZ + Math.sin(angle) * 0.42,
        seating,
      )
    }

    // A rooftop coffee-cup ornament — distinct silhouette from the ice cream
    // shop's cone-and-scoops roof so the two kiosks read apart at a glance
    // even though both keep a conical roof. See
    // docs/design/specs/场景与设施尺度规范.md.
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
   * A single round cactus ("仙人球"): a vertically-stretched sphere for the
   * barrel body, optional rib fins for the largest specimens (skipped on
   * small ones to keep triangle count down), a spine ring, and an optional
   * flower crown accent. Shared by `createOasisRestStop` to build a
   * clustered, staggered-height group instead of one repeated shape.
   */
  private addCactus(
    rendered: RenderedFacility,
    materials: {
      body: THREE.MeshStandardMaterial
      bodyDark: THREE.MeshStandardMaterial
      spine: THREE.MeshStandardMaterial
      flower: THREE.MeshStandardMaterial
    },
    parent: THREE.Group,
    x: number,
    z: number,
    radius: number,
    height: number,
    options: { ribs?: boolean; spines?: boolean; flower?: boolean } = {},
  ): void {
    const bodyGeometry = new THREE.SphereGeometry(radius, 10, 8)
    rendered.geometries.push(bodyGeometry)
    const body = new THREE.Mesh(bodyGeometry, materials.body)
    body.scale.set(1, height / (radius * 2), 1)
    body.position.set(x, height / 2, z)
    body.castShadow = true
    body.receiveShadow = true
    parent.add(body)

    if (options.ribs) {
      const ribCount = 6
      for (let index = 0; index < ribCount; index += 1) {
        const angle = (index / ribCount) * Math.PI * 2
        this.addMesh(
          rendered,
          new THREE.BoxGeometry(radius * 0.16, height * 0.86, radius * 0.16),
          materials.bodyDark,
          x + Math.cos(angle) * radius * 0.92,
          height / 2,
          z + Math.sin(angle) * radius * 0.92,
          parent,
          new THREE.Euler(0, -angle, 0),
        )
      }
    }

    if (options.spines) {
      const spineRingCount = 3
      for (let ring = 0; ring < spineRingCount; ring += 1) {
        const ringY = height * (0.22 + ring * 0.28)
        const ringRadius = radius * Math.sin(Math.min((ringY / height) * Math.PI, Math.PI * 0.85))
        const spineCount = 5
        for (let index = 0; index < spineCount; index += 1) {
          const angle = (index / spineCount) * Math.PI * 2 + ring * 0.4
          this.addMesh(
            rendered,
            new THREE.ConeGeometry(radius * 0.035, radius * 0.26, 4),
            materials.spine,
            x + Math.cos(angle) * ringRadius,
            ringY,
            z + Math.sin(angle) * ringRadius,
            parent,
            new THREE.Euler(0, 0, Math.PI / 2 - angle),
          )
        }
      }
    }

    if (options.flower) {
      this.addMesh(
        rendered,
        new THREE.SphereGeometry(radius * 0.22, 8, 6),
        materials.flower,
        x,
        height + radius * 0.12,
        z,
        parent,
      )
    }
  }

  /**
   * M11 public facility: a shade canopy over a bench (entrance side, +Z)
   * plus a cluster of four round barrel cacti ("仙人球") on the far side —
   * staggered radii (0.5–0.75) and heights (2.9–5.8, several visitor
   * figures tall — see VisitorRenderer.ts's ~1.34-unit figure) so they read
   * as a huddled group rather than one repeated shape, with ribs and a
   * spine ring on three of the four. A themed, fully static amenity in the
   * same tier as the bench/toilet, no animatedRoot needed. See
   * docs/planning/milestones/M11-热气球滑翔伞与仙人掌驿站.md §3.3.
   */
  private createOasisRestStop(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const size = definition.footprint.width * this.grid.cellSize
    const sand = this.createMaterial(rendered, 0xe4c383)
    const cactusGreen = this.createMaterial(rendered, 0x4f8f5c)
    const cactusGreenDark = this.createMaterial(rendered, 0x3c7048)
    const spine = this.createMaterial(rendered, 0xe9d9a0)
    const canopyCloth = this.createMaterial(rendered, 0xd9713c)
    const pole = this.createMaterial(rendered, 0x8a5a34)
    const wood = this.createMaterial(rendered, 0xb5854a)

    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(size * 0.56, size * 0.56, 0.1, 14),
      sand,
      0,
      0.05,
      0,
    )

    const shade = this.createFeatureGroup(rendered, 'Oasis Rest Stop Shade Canopy')
    const canopyY = 1.9
    const canopyZ = size * 0.22
    for (const x of [-size * 0.34, size * 0.34]) {
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(0.05, 0.06, canopyY, 6),
        pole,
        x,
        canopyY / 2,
        canopyZ,
        shade,
      )
    }
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.82, 0.08, size * 0.5),
      canopyCloth,
      0,
      canopyY,
      canopyZ,
      shade,
      new THREE.Euler(-0.06, 0, 0),
    )
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.6, 0.42, 0.16),
      wood,
      0,
      0.35,
      canopyZ,
      shade,
    )
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(size * 0.6, 0.5, 0.1),
      wood,
      0,
      0.68,
      canopyZ - 0.22,
      shade,
      new THREE.Euler(-0.15, 0, 0),
    )

    const cluster = this.createFeatureGroup(rendered, 'Oasis Rest Stop Cactus Cluster')
    const flower = this.createMaterial(rendered, 0xe8879c)
    const cactusMaterials = { body: cactusGreen, bodyDark: cactusGreenDark, spine, flower }
    // Four round cacti clustered on the far side from the entrance/canopy —
    // same shape/rib/spine/flower treatment as before (see the class-level
    // doc comment above `addCactus`), just scaled up: roughly 3× the
    // previous heights (2.9–3.6 world units, taller than the ~1.34-unit
    // visitor figure — see VisitorRenderer.ts) and ~1.5× the radii, with
    // one fewer specimen so the bigger shapes still read as huddled rather
    // than jammed.
    const cacti = [
      {
        x: size * -0.075,
        z: size * -0.325,
        radius: 0.75,
        height: 5.8,
        ribs: true,
        spines: true,
        flower: true,
      },
      { x: size * 0.14, z: size * -0.36, radius: 0.62, height: 4.5, ribs: true, spines: true },
      { x: size * -0.29, z: size * -0.1625, radius: 0.5, height: 3.1, spines: true },
      { x: size * 0.25, z: size * -0.2375, radius: 0.58, height: 4.9, ribs: true, spines: true },
    ] as const
    for (const cactus of cacti) {
      this.addCactus(
        rendered,
        cactusMaterials,
        cluster,
        cactus.x,
        cactus.z,
        cactus.radius,
        cactus.height,
        {
          ribs: 'ribs' in cactus ? cactus.ribs : undefined,
          spines: 'spines' in cactus ? cactus.spines : undefined,
          flower: 'flower' in cactus ? cactus.flower : undefined,
        },
      )
    }
  }

  /**
   * M11 ride: a free-flying hot air balloon that lifts off its pad, wanders
   * on the wind well outside its own footprint, drifts back overhead and
   * settles (`balloon-drift` + `hotAirBalloonDriftPose` — see
   * motionProfiles.ts). The whole rig (basket, ropes, burner glow, envelope)
   * flies as one rigid `animatedRoot`, turning slowly on its own axis the
   * way real balloons do.
   *
   * It used to be *tethered*: two faint mooring cables and four ground
   * anchors existed purely as a stationary reference so the player could
   * tell the balloon was moving at all. Horizontal drift is a far stronger
   * motion cue, and a balloon that flies off over the park while roped to
   * the ground reads as a bug, so cables and anchors are gone
   * (M11 §9.1 item 1).
   *
   * The envelope is one `THREE.LatheGeometry` teardrop (narrow neck, bulge
   * past the middle, rounded crown) painted with per-triangle vertex colours
   * from `balloonPalettes.ts` — one draw call for the whole envelope instead
   * of the eight alternating-colour gore wedges it replaced, and a different
   * scheme per balloon, chosen by hashing the facility id so it survives a
   * save/reload. Two small rider figures poke up from the basket rim.
   *
   * The burner is a `RunningLight` (glows only while a visitor is riding),
   * and after dark the burner halo sprite and the envelope's lantern glow
   * come up via `rendered.nightGlow`. See
   * docs/planning/milestones/M11-热气球滑翔伞与仙人掌驿站.md §3.1 and §9.
   */
  private createHotAirBalloon(
    rendered: RenderedFacility,
    definition: FacilityDefinition,
    facilityId: string,
  ): void {
    const size = definition.footprint.width * this.grid.cellSize
    const sand = this.createMaterial(rendered, 0xdccb96)
    const rigging = this.createMaterial(rendered, 0x6b503a)
    const basketWicker = this.createMaterial(rendered, 0xb5854a)
    const steel = this.createMaterial(rendered, 0x3f5b68)
    const riderSkin = this.createMaterial(rendered, 0xf1b58a)
    const riderShirtA = this.createMaterial(rendered, 0x46a7d4)
    const riderShirtB = this.createMaterial(rendered, 0xf07886)

    // Landing pad. Deliberately small: at the old `size * 0.6` the sand disc
    // dominated the tile and made the balloon look like an accessory to its
    // own apron.
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(size * 0.35, size * 0.37, 0.1, 16),
      sand,
      0,
      0.05,
      0,
    )

    const minY = 0.75
    const maxY = size * 3.0

    const queue = this.createFeatureGroup(rendered, 'Hot Air Balloon Queue Railing')
    this.addQueueRailing(rendered, 0, size * 0.34, size * 0.5, 0.55, steel, 4, queue)

    const rig = new THREE.Group()
    rig.name = 'Hot Air Balloon Rig'
    rendered.animatedRoot = rig
    rendered.animation = {
      kind: 'balloon-drift',
      restY: minY,
      cruiseY: maxY,
      // Peaks at roughly 1.6x the 4x4 footprint's half-width — the visual
      // overhang signed off in M11 §9.3 ①. Nothing up there to collide with.
      driftRadius: size,
      yawSpeed: 0.05,
    }
    rig.position.y = minY
    rendered.group.add(rig)

    // Basket — still narrower than the envelope above it (real baskets are
    // a fraction of the envelope's width), but roomy enough to visibly hold
    // riders now. Two simplified rider figures (head + body, no legs —
    // they're standing inside the basket wall) poke up from the rim.
    const basketHeight = 0.6
    const basketTopY = basketHeight
    this.addMesh(
      rendered,
      new THREE.CylinderGeometry(0.46, 0.38, basketHeight, 8),
      basketWicker,
      0,
      basketHeight / 2,
      0,
      rig,
    )
    const riders = this.createFeatureGroup(rendered, 'Hot Air Balloon Riders')
    for (const [x, shirt] of [
      [-0.15, riderShirtA],
      [0.15, riderShirtB],
    ] as const) {
      this.addMesh(
        rendered,
        new THREE.CapsuleGeometry(0.09, 0.14, 2, 5),
        shirt,
        x,
        basketTopY + 0.11,
        0,
        riders,
      )
      this.addMesh(
        rendered,
        new THREE.SphereGeometry(0.09, 8, 6),
        riderSkin,
        x,
        basketTopY + 0.29,
        0,
        riders,
      )
    }

    // Ropes span the gap between the basket rim and the envelope's neck —
    // kept short enough to read as "connected", not stretched apart.
    const neckBottomY = 1.95
    const ropeLength = neckBottomY - basketTopY
    for (let index = 0; index < 4; index += 1) {
      const angle = (index / 4) * Math.PI * 2
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(0.02, 0.02, ropeLength, 4),
        rigging,
        Math.cos(angle) * 0.3,
        basketTopY + ropeLength / 2,
        Math.sin(angle) * 0.3,
        rig,
      )
    }

    this.addRunningLight(
      rendered,
      new THREE.SphereGeometry(0.13, 8, 6),
      0xffb347,
      1.6,
      0,
      neckBottomY - 0.12,
      0,
      rig,
    )

    // Envelope: one full-revolution lathe of the same inverted-teardrop
    // profile as before (narrow neck at the bottom, widest a little past the
    // middle, rounded crown), coloured per triangle instead of being built
    // from eight separately-materialled gore wedges.
    const envelopeRadius = size * 0.34
    const envelopeHeight = envelopeRadius * 2.3
    const envelopeGeometry = new THREE.LatheGeometry(
      buildBalloonEnvelopeProfile(envelopeRadius, envelopeHeight),
      BALLOON_ENVELOPE_SEGMENTS,
    ).toNonIndexed()
    paintBalloonEnvelope(envelopeGeometry, pickBalloonPalette(facilityId), envelopeHeight)
    rendered.geometries.push(envelopeGeometry)

    // Not registered through `createMaterial`: `applySelectionHighlight`
    // would overwrite this material's emissive (and black it out on
    // deselect), permanently killing the night lantern glow. Disposed via
    // `rendered.nightGlow` instead, the same arrangement `RunningLight` uses.
    const envelopeMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      emissive: BALLOON_GLOW_COLOR,
      emissiveIntensity: 0,
    })
    const envelope = new THREE.Mesh(envelopeGeometry, envelopeMaterial)
    envelope.position.set(0, neckBottomY, 0)
    envelope.castShadow = true
    envelope.receiveShadow = true
    rig.add(envelope)

    // After-dark burner halo. An additive sprite, not a PointLight: real
    // lights are the project's hard performance red line
    // (docs/planning/建模视觉升级实施计划.md §8), and
    // `StreetlightGlowController` can't help here — it scans the scene once
    // at construction, so it never sees a facility the player builds later,
    // let alone follows one into the sky. Parented to the rig so it rides
    // along; `Sprite.scale` is world-space, which is the only sizing that
    // works under this game's orthographic camera.
    const glowMaterial = new THREE.SpriteMaterial({
      map: getFacilityGlowTexture(),
      color: BALLOON_GLOW_COLOR,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const glowSprite = new THREE.Sprite(glowMaterial)
    glowSprite.position.set(0, neckBottomY - 0.1, 0)
    glowSprite.scale.set(2.6, 2.6, 1)
    glowSprite.visible = false
    rig.add(glowSprite)

    rendered.nightGlow = {
      sprite: glowSprite,
      spriteMaterial: glowMaterial,
      spriteOpacity: 0.7,
      lanternMaterial: envelopeMaterial,
      lanternIntensity: 0.5,
      // A parked balloon still keeps its pilot light on, just much dimmer.
      idleFactor: 0.18,
    }
  }

  /**
   * M11 ride: a paraglider that loops around an elliptical flight path
   * above the footprint, reusing the water ride's `orbit-path` motion
   * (`waterRideBoatPose`/`WATER_RIDE_PATH_MARGIN`) with `baseY` raised well
   * above ground instead of new flight-path math — the ellipse-plus-heading
   * math is identical, only the altitude differs. A static launch platform
   * (rock outcrop + wooden deck + queue railing) sits on the entrance side
   * (+Z), matching the water ride dock convention. See
   * docs/planning/milestones/M11-热气球滑翔伞与仙人掌驿站.md §3.2.
   */
  private createParagliding(rendered: RenderedFacility, definition: FacilityDefinition): void {
    const width = definition.footprint.width * this.grid.cellSize
    const depth = definition.footprint.height * this.grid.cellSize
    const rock = this.createMaterial(rendered, 0x8a7a63)
    const deckWood = this.createMaterial(rendered, 0xb5854a)
    const rail = this.createMaterial(rendered, 0x3f5b68)
    const canopyA = this.createMaterial(rendered, 0x5c9e5a)
    const canopyB = this.createMaterial(rendered, 0xdfe7ee)
    const harness = this.createMaterial(rendered, 0x6b503a)
    const lines = this.createMaterial(rendered, 0xd9d2c1)

    const semiAxisX = width * 0.58
    const semiAxisZ = depth * 0.58
    const platformZ = semiAxisZ * WATER_RIDE_PATH_MARGIN + 0.6

    this.addMesh(rendered, new THREE.CylinderGeometry(1.6, 2.1, 1.4, 8), rock, 0, 0.7, platformZ)
    const deck = this.createFeatureGroup(rendered, 'Paragliding Launch Deck')
    this.addMesh(
      rendered,
      new THREE.BoxGeometry(2.6, 0.16, 1.8),
      deckWood,
      0,
      1.46,
      platformZ,
      deck,
    )
    this.addQueueRailing(rendered, 0, platformZ + 1, 2.4, 0.55, rail, 4, deck, 1.5)

    const glider = new THREE.Group()
    glider.name = 'Paragliding Glider'
    rendered.animatedRoot = glider
    rendered.animation = {
      kind: 'orbit-path',
      semiAxisX,
      semiAxisZ,
      baseY: Math.max(width, depth) * 0.62,
    }
    rendered.group.add(glider)

    // Wing-shaped canopy: a shallow arc of alternating-colour segments
    // instead of one flat rectangle. Sized to clear a visitor figure
    // (~1.34 world units tall, see VisitorRenderer.ts) by several times
    // over — this is meant to read as a prominent flying landmark, not a
    // bird-sized silhouette.
    const canopySpan = 5.6
    const segmentCount = 8
    for (let index = 0; index < segmentCount; index += 1) {
      const t = (index / (segmentCount - 1)) * 2 - 1
      const segX = t * (canopySpan / 2)
      const arcDrop = (1 - t * t) * 0.5
      this.addMesh(
        rendered,
        new THREE.BoxGeometry(canopySpan / segmentCount + 0.08, 0.12, 1.4),
        index % 2 === 0 ? canopyA : canopyB,
        segX,
        2.0 + arcDrop,
        0,
        glider,
        new THREE.Euler(-0.12, 0, 0),
      )
    }

    for (const x of [-1.9, -1.1, -0.35, 0.35, 1.1, 1.9]) {
      this.addMesh(
        rendered,
        new THREE.CylinderGeometry(0.022, 0.022, 1.9, 4),
        lines,
        x,
        1.15,
        0,
        glider,
      )
    }
    this.addMesh(rendered, new THREE.BoxGeometry(0.64, 0.2, 0.85), harness, 0, 0.16, 0, glider)
    this.addMesh(rendered, new THREE.SphereGeometry(0.26, 8, 6), harness, 0, 0.5, -0.16, glider)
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

  /**
   * A mesh whose glow brightens only while the facility is running (see
   * `RunningLight`). Its material is tracked in `rendered.runningLights`
   * instead of `rendered.materials` on purpose: `applySelectionHighlight`
   * zeroes every material in `rendered.materials`' emissive colour on
   * deselect with no way back, which would permanently blacken a beacon's
   * own hue the first time its facility was deselected. `removeRendered`
   * disposes these via `runningLights` instead.
   */
  private addRunningLight(
    rendered: RenderedFacility,
    geometry: THREE.BufferGeometry,
    color: number,
    litIntensity: number,
    x: number,
    y: number,
    z: number,
    parent: THREE.Group = rendered.group,
    rotation: THREE.Euler | null = null,
    dimIntensity = 0.08,
  ): THREE.Mesh {
    rendered.geometries.push(geometry)
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: dimIntensity,
      roughness: 0.4,
    })
    rendered.runningLights.push({ material, litIntensity, dimIntensity })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    if (rotation) mesh.rotation.copy(rotation)
    mesh.castShadow = false
    mesh.receiveShadow = false
    parent.add(mesh)
    return mesh
  }

  /**
   * A flat wall segment standing on the ground between two horizontal
   * points, oriented by the straight line between them rather than a
   * hand-picked rotation — used to build a curved wall (e.g. the water
   * ride's channel) from short straight pieces without per-segment trig.
   */
  private addWallSegment(
    rendered: RenderedFacility,
    start: THREE.Vector3,
    end: THREE.Vector3,
    height: number,
    thickness: number,
    material: THREE.MeshStandardMaterial,
    parent: THREE.Group = rendered.group,
  ): void {
    const direction = end.clone().sub(start)
    const geometry = new THREE.BoxGeometry(direction.length(), height, thickness)
    rendered.geometries.push(geometry)
    const segment = new THREE.Mesh(geometry, material)
    segment.position.copy(start).add(end).multiplyScalar(0.5)
    segment.position.y += height / 2
    segment.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), direction.normalize())
    segment.castShadow = true
    segment.receiveShadow = true
    parent.add(segment)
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
    rendered.runningLights.forEach((light) => light.material.dispose())
    if (rendered.nightGlow) {
      // Neither of these lives in `rendered.materials` (see `NightGlow`), so
      // the sweep above misses them — the sprite material especially, which
      // isn't even a `MeshStandardMaterial`. The shared glow texture is
      // module-level and intentionally not disposed here.
      rendered.nightGlow.sprite.removeFromParent()
      rendered.nightGlow.spriteMaterial.dispose()
      rendered.nightGlow.lanternMaterial?.dispose()
      rendered.nightGlow = null
    }
    this.rendered.delete(facilityId)
  }
}
