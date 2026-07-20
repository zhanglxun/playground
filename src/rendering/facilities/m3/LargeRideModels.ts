import * as THREE from 'three'

export interface LargeRideModel {
  readonly group: THREE.Group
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
): LargeRideModel {
  let disposed = false
  return {
    group,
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

/** Creates a wheel whose axle runs along the local Z axis; its entrance faces +Z. */
export function createFerrisWheelModel(cellSize = 1): LargeRideModel {
  const group = new THREE.Group()
  group.name = 'M3 Ferris Wheel'
  const resources: ModelResources = { geometries: [], materials: [] }
  const navy = material(resources, 0x174a66)
  const coral = material(resources, 0xf06c61)
  const cream = material(resources, 0xffe8ba)
  const turquoise = material(resources, 0x53c5b3)
  const radius = cellSize * 1.15
  const hubHeight = cellSize * 1.45

  const base = mesh(resources, new THREE.BoxGeometry(cellSize * 3.6, 0.2, cellSize * 1.7), cream)
  base.position.y = 0.1
  group.add(base)

  for (const z of [-0.42, 0.42]) {
    for (const x of [-0.82, 0.82]) {
      const support = mesh(
        resources,
        new THREE.CylinderGeometry(0.09, 0.12, cellSize * 1.75, 8),
        navy,
      )
      support.position.set(x * cellSize, hubHeight * 0.55, z * cellSize)
      support.rotation.z = x > 0 ? -0.48 : 0.48
      group.add(support)
    }
  }

  const wheel = new THREE.Group()
  wheel.name = 'Ferris Wheel Animated Root'
  wheel.position.y = hubHeight
  group.add(wheel)
  const rim = mesh(resources, new THREE.TorusGeometry(radius, 0.09, 8, 28), turquoise)
  wheel.add(rim)
  const hub = mesh(resources, new THREE.CylinderGeometry(0.18, 0.18, cellSize * 0.95, 12), coral)
  hub.rotation.x = Math.PI / 2
  wheel.add(hub)

  const cabins: THREE.Group[] = []
  for (let index = 0; index < 10; index += 1) {
    const angle = (index / 10) * Math.PI * 2
    const spoke = mesh(resources, new THREE.BoxGeometry(0.045, radius * 2, 0.045), cream)
    spoke.rotation.z = angle
    wheel.add(spoke)
    const cabin = new THREE.Group()
    cabin.position.set(Math.sin(angle) * radius, Math.cos(angle) * radius, 0)
    const body = mesh(resources, new THREE.BoxGeometry(0.45, 0.36, 0.48), index % 2 ? coral : cream)
    body.position.y = -0.2
    cabin.add(body)
    wheel.add(cabin)
    cabins.push(cabin)
  }

  return createModel(group, resources, (deltaSeconds, running) => {
    if (!running) return
    wheel.rotation.z -= deltaSeconds * 0.24
    // Cabins stay upright while their parent wheel turns.
    cabins.forEach((cabin) => {
      cabin.rotation.z = -wheel.rotation.z
    })
  })
}

function createCoasterCurve(cellSize: number): THREE.CatmullRomCurve3 {
  const points = [
    new THREE.Vector3(-3.25, 0.55, 1.8),
    new THREE.Vector3(-2.6, 0.7, -1.7),
    new THREE.Vector3(-1.3, 2.35, -2.15),
    new THREE.Vector3(0.4, 1.25, -2.0),
    new THREE.Vector3(3.1, 0.75, -1.0),
    new THREE.Vector3(3.25, 1.55, 1.55),
    new THREE.Vector3(1.0, 0.65, 2.15),
    new THREE.Vector3(-1.65, 1.25, 1.8),
  ].map((point) => point.multiplyScalar(cellSize))
  return new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.35)
}

/** Creates a compact fixed-track coaster; its station/entrance faces +Z. */
export function createRollerCoasterModel(cellSize = 1): LargeRideModel {
  const group = new THREE.Group()
  group.name = 'M3 Fixed Track Roller Coaster'
  const resources: ModelResources = { geometries: [], materials: [] }
  const trackMaterial = material(resources, 0xf0804e)
  const supportMaterial = material(resources, 0x29566d)
  const trainMaterial = material(resources, 0xffd45b)
  const stationMaterial = material(resources, 0x5dc5af)
  const curve = createCoasterCurve(cellSize)

  const track = mesh(
    resources,
    new THREE.TubeGeometry(curve, 128, cellSize * 0.075, 6, true),
    trackMaterial,
  )
  group.add(track)
  for (let index = 0; index < 16; index += 1) {
    const point = curve.getPointAt(index / 16)
    const support = mesh(
      resources,
      new THREE.CylinderGeometry(cellSize * 0.045, cellSize * 0.075, point.y, 6),
      supportMaterial,
    )
    support.position.set(point.x, point.y / 2, point.z)
    group.add(support)
  }

  const station = mesh(
    resources,
    new THREE.BoxGeometry(cellSize * 2.1, 0.24, cellSize * 1.1),
    stationMaterial,
  )
  station.position.set(-cellSize * 1.8, 0.3, cellSize * 1.75)
  group.add(station)

  const train = new THREE.Group()
  train.name = 'Coaster Train Animated Root'
  group.add(train)
  for (let index = 0; index < 3; index += 1) {
    const car = mesh(resources, new THREE.BoxGeometry(0.55, 0.35, 0.72), trainMaterial)
    car.position.z = index * 0.55
    train.add(car)
  }
  let progress = 0
  const forward = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)

  return createModel(group, resources, (deltaSeconds, running) => {
    if (!running) return
    progress = (progress + deltaSeconds * 0.045) % 1
    train.position.copy(curve.getPointAt(progress))
    forward.copy(curve.getTangentAt(progress)).normalize()
    train.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), forward)
    // Keep roll restrained for a friendly family coaster.
    if (train.up.dot(up) < 0) train.rotateZ(Math.PI)
  })
}

/** Registry entry point for renderers that dispatch from FacilityDefinition.modelKey. */
export function createM3LargeRideModel(
  modelKey: M3LargeRideModelKey,
  cellSize = 1,
): LargeRideModel {
  switch (modelKey) {
    case 'ferris-wheel-harbour-low-poly':
      return createFerrisWheelModel(cellSize)
    case 'harbour-coaster-fixed-track-low-poly':
      return createRollerCoasterModel(cellSize)
  }
}
