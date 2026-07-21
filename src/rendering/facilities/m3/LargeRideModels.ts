import * as THREE from 'three'

export interface LargeRideModel {
  readonly group: THREE.Group
  /**
   * A moving part suitable for the camera follow feature (a ferris wheel
   * cabin, a coaster train), or null if this ride has no single moving
   * part worth following. See docs/design/specs/相机跟随视角规范.md.
   */
  readonly followTarget: THREE.Object3D | null
  /** Advance the ride animation. Paused rides retain their current pose. */
  update(deltaSeconds: number, running: boolean): void
  /** Release GPU resources owned by the model. */
  dispose(): void
}

export type M3LargeRideModelKey =
  'ferris-wheel-harbour-low-poly' | 'harbour-coaster-fixed-track-low-poly'

interface ModelResources {
  geometries: THREE.BufferGeometry[]
  materials: THREE.Material[]
}

function material(resources: ModelResources, color: number): THREE.MeshStandardMaterial {
  const value = new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.08 })
  resources.materials.push(value)
  return value
}

function mesh(
  resources: ModelResources,
  geometry: THREE.BufferGeometry,
  surface: THREE.Material,
): THREE.Mesh {
  resources.geometries.push(geometry)
  const value = new THREE.Mesh(geometry, surface)
  value.castShadow = true
  value.receiveShadow = true
  return value
}

function createModel(
  group: THREE.Group,
  resources: ModelResources,
  update: (deltaSeconds: number, running: boolean) => void,
  followTarget: THREE.Object3D | null = null,
): LargeRideModel {
  let disposed = false
  return {
    group,
    followTarget,
    update(deltaSeconds, running) {
      if (!disposed && deltaSeconds > 0) update(deltaSeconds, running)
    },
    dispose() {
      if (disposed) return
      disposed = true
      resources.geometries.forEach((geometry) => geometry.dispose())
      resources.materials.forEach((surface) => surface.dispose())
      group.removeFromParent()
      group.clear()
    },
  }
}

/**
 * Creates a wheel whose axle runs along the local Z axis; its entrance faces +Z.
 * Sized from the facility's reserved world-space footprint (see
 * docs/design/specs/场景与设施尺度规范.md) so the wheel fills its build pad and
 * reads as the park's tallest ride silhouette instead of a fixed prop size.
 */
export function createFerrisWheelModel(footprintWidth = 12, footprintDepth = 6): LargeRideModel {
  const group = new THREE.Group()
  group.name = 'M3 Ferris Wheel'
  const resources: ModelResources = { geometries: [], materials: [] }
  const navy = material(resources, 0x174a66)
  const coral = material(resources, 0xf06c61)
  const cream = material(resources, 0xffe8ba)
  const turquoise = material(resources, 0x53c5b3)
  const radius = footprintWidth * 0.375
  const hubHeight = radius * 2.2
  const baseWidth = footprintWidth * 0.6
  const baseDepth = footprintDepth * 0.55
  const legHeight = hubHeight * 0.85

  const base = mesh(resources, new THREE.BoxGeometry(baseWidth, 0.2, baseDepth), cream)
  base.position.y = 0.1
  group.add(base)

  for (const z of [-0.42, 0.42]) {
    for (const x of [-0.36, 0.36]) {
      const support = mesh(resources, new THREE.CylinderGeometry(0.14, 0.2, legHeight, 8), navy)
      support.position.set(x * footprintWidth, legHeight * 0.55, z * baseDepth)
      support.rotation.z = x > 0 ? -0.42 : 0.42
      group.add(support)
    }
  }

  const wheel = new THREE.Group()
  wheel.name = 'Ferris Wheel Animated Root'
  wheel.position.y = hubHeight
  group.add(wheel)
  const rim = mesh(resources, new THREE.TorusGeometry(radius, radius * 0.04, 8, 28), turquoise)
  wheel.add(rim)
  const hub = mesh(resources, new THREE.CylinderGeometry(0.18, 0.18, baseDepth * 0.56, 12), coral)
  hub.rotation.x = Math.PI / 2
  wheel.add(hub)

  const cabins: THREE.Group[] = []
  const cabinWidth = radius * 0.2
  const cabinHeight = radius * 0.16
  const cabinDepth = radius * 0.21
  for (let index = 0; index < 10; index += 1) {
    const angle = (index / 10) * Math.PI * 2
    const spoke = mesh(
      resources,
      new THREE.BoxGeometry(radius * 0.02, radius * 2, radius * 0.02),
      cream,
    )
    spoke.rotation.z = angle
    wheel.add(spoke)
    const cabin = new THREE.Group()
    cabin.position.set(Math.sin(angle) * radius, Math.cos(angle) * radius, 0)
    const body = mesh(
      resources,
      new THREE.BoxGeometry(cabinWidth, cabinHeight, cabinDepth),
      index % 2 ? coral : cream,
    )
    body.position.y = -cabinHeight * 0.55
    cabin.add(body)
    wheel.add(cabin)
    cabins.push(cabin)
  }

  return createModel(
    group,
    resources,
    (deltaSeconds, running) => {
      if (!running) return
      wheel.rotation.z -= deltaSeconds * 0.24
      // Cabins stay upright while their parent wheel turns.
      cabins.forEach((cabin) => {
        cabin.rotation.z = -wheel.rotation.z
      })
    },
    cabins[0] ?? null,
  )
}

/** Height is a deliberate design constant, not footprint-derived: footprint is a floor
 * plan and does not dictate how dramatic the drop should read. See
 * docs/design/specs/场景与设施尺度规范.md. */
const COASTER_HEIGHT_SCALE = 4.3

function createCoasterCurve(
  footprintWidth: number,
  footprintDepth: number,
): THREE.CatmullRomCurve3 {
  const scaleX = (footprintWidth * 0.78) / 6.5
  const scaleZ = (footprintDepth * 0.78) / 4.3
  const points = [
    new THREE.Vector3(-3.25, 0.55, 1.8),
    new THREE.Vector3(-2.6, 0.7, -1.7),
    new THREE.Vector3(-1.3, 2.35, -2.15),
    new THREE.Vector3(0.4, 1.25, -2.0),
    new THREE.Vector3(3.1, 0.75, -1.0),
    new THREE.Vector3(3.25, 1.55, 1.55),
    new THREE.Vector3(1.0, 0.65, 2.15),
    new THREE.Vector3(-1.65, 1.25, 1.8),
  ].map(
    (point) =>
      new THREE.Vector3(point.x * scaleX, point.y * COASTER_HEIGHT_SCALE, point.z * scaleZ),
  )
  return new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.35)
}

/**
 * Creates a compact fixed-track coaster; its station/entrance faces +Z. Sized
 * from the facility's reserved world-space footprint so the track fills its
 * build pad and the drop reads as dramatic against the skyline (see
 * docs/design/specs/场景与设施尺度规范.md).
 */
export function createRollerCoasterModel(footprintWidth = 16, footprintDepth = 12): LargeRideModel {
  const group = new THREE.Group()
  group.name = 'M3 Fixed Track Roller Coaster'
  const resources: ModelResources = { geometries: [], materials: [] }
  const trackMaterial = material(resources, 0xf0804e)
  const supportMaterial = material(resources, 0x29566d)
  const trainMaterial = material(resources, 0xffd45b)
  const stationMaterial = material(resources, 0x5dc5af)
  const curve = createCoasterCurve(footprintWidth, footprintDepth)
  const detailScale = (footprintWidth / 8 + footprintDepth / 6) / 2

  const track = mesh(
    resources,
    new THREE.TubeGeometry(curve, 128, detailScale * 0.075, 6, true),
    trackMaterial,
  )
  group.add(track)
  for (let index = 0; index < 16; index += 1) {
    const point = curve.getPointAt(index / 16)
    const support = mesh(
      resources,
      new THREE.CylinderGeometry(detailScale * 0.045, detailScale * 0.075, point.y, 6),
      supportMaterial,
    )
    support.position.set(point.x, point.y / 2, point.z)
    group.add(support)
  }

  const station = mesh(
    resources,
    new THREE.BoxGeometry(detailScale * 2.1, 0.24, detailScale * 1.1),
    stationMaterial,
  )
  station.position.set(-detailScale * 1.8, 0.3, detailScale * 1.75)
  group.add(station)

  const train = new THREE.Group()
  train.name = 'Coaster Train Animated Root'
  group.add(train)
  for (let index = 0; index < 3; index += 1) {
    const car = mesh(
      resources,
      new THREE.BoxGeometry(detailScale * 0.55, detailScale * 0.35, detailScale * 0.72),
      trainMaterial,
    )
    car.position.z = index * detailScale * 0.55
    train.add(car)
  }
  let progress = 0
  const forward = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)

  return createModel(
    group,
    resources,
    (deltaSeconds, running) => {
      if (!running) return
      progress = (progress + deltaSeconds * 0.045) % 1
      train.position.copy(curve.getPointAt(progress))
      forward.copy(curve.getTangentAt(progress)).normalize()
      train.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), forward)
      // Keep roll restrained for a friendly family coaster.
      if (train.up.dot(up) < 0) train.rotateZ(Math.PI)
    },
    train,
  )
}

/**
 * Registry entry point for renderers that dispatch from FacilityDefinition.modelKey.
 * `footprintWidth`/`footprintDepth` are the facility's reserved world-space
 * footprint (already multiplied by grid cell size), not a raw cell count.
 */
export function createM3LargeRideModel(
  modelKey: M3LargeRideModelKey,
  footprintWidth = 12,
  footprintDepth = 6,
): LargeRideModel {
  switch (modelKey) {
    case 'ferris-wheel-harbour-low-poly':
      return createFerrisWheelModel(footprintWidth, footprintDepth)
    case 'harbour-coaster-fixed-track-low-poly':
      return createRollerCoasterModel(footprintWidth, footprintDepth)
  }
}
