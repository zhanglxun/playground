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

function emissiveMaterial(
  resources: ModelResources,
  color: number,
  emissiveIntensity: number,
): THREE.MeshStandardMaterial {
  const value = material(resources, color)
  value.emissive.setHex(color)
  value.emissiveIntensity = emissiveIntensity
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
  const windowGlass = material(resources, 0x285b70)
  // These are materials rather than realtime lights, so every wheel remains cheap to render.
  const lightGold = emissiveMaterial(resources, 0xffc857, 0.45)
  const entranceGlow = emissiveMaterial(resources, 0xffaa5c, 0.25)
  const radius = footprintWidth * 0.375
  const hubHeight = radius * 2.2
  const baseWidth = footprintWidth * 0.6
  const baseDepth = footprintDepth * 0.55
  const supportZ = baseDepth * 0.43
  const supportFootX = baseWidth * 0.43

  const addBeam = (
    parent: THREE.Object3D,
    name: string,
    start: THREE.Vector3,
    end: THREE.Vector3,
    radius: number,
    surface: THREE.Material,
  ): THREE.Mesh => {
    const direction = end.clone().sub(start)
    const beam = mesh(
      resources,
      new THREE.CylinderGeometry(radius, radius * 1.12, direction.length(), 6),
      surface,
    )
    beam.name = name
    beam.position.copy(start).add(end).multiplyScalar(0.5)
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())
    parent.add(beam)
    return beam
  }

  const base = new THREE.Group()
  base.name = 'Ferris Wheel Tiered Base'
  const foundation = mesh(
    resources,
    new THREE.BoxGeometry(baseWidth * 1.06, 0.24, baseDepth * 1.08),
    cream,
  )
  foundation.position.y = 0.12
  base.add(foundation)
  const plinth = mesh(
    resources,
    new THREE.BoxGeometry(baseWidth * 0.78, 0.28, baseDepth * 0.76),
    coral,
  )
  plinth.position.y = 0.38
  base.add(plinth)
  for (const z of [-supportZ, supportZ]) {
    for (const x of [-supportFootX, supportFootX]) {
      const footing = mesh(resources, new THREE.CylinderGeometry(0.44, 0.56, 0.3, 6), navy)
      footing.name = 'Ferris Wheel A-Frame Footing'
      footing.position.set(x, 0.55, z)
      base.add(footing)
    }
  }
  group.add(base)

  const supportFrame = new THREE.Group()
  supportFrame.name = 'Ferris Wheel Double A-Frame Support'
  group.add(supportFrame)
  for (const z of [-supportZ, supportZ]) {
    const frame = new THREE.Group()
    frame.name = `Ferris Wheel ${z > 0 ? 'Front' : 'Back'} A-Frame`
    const axlePoint = new THREE.Vector3(0, hubHeight, z)
    addBeam(
      frame,
      `Ferris Wheel ${z > 0 ? 'Front' : 'Back'} A-Frame Left Leg`,
      new THREE.Vector3(-supportFootX, 0.68, z),
      axlePoint,
      0.22,
      navy,
    )
    addBeam(
      frame,
      `Ferris Wheel ${z > 0 ? 'Front' : 'Back'} A-Frame Right Leg`,
      new THREE.Vector3(supportFootX, 0.68, z),
      axlePoint,
      0.22,
      navy,
    )
    addBeam(
      frame,
      `Ferris Wheel ${z > 0 ? 'Front' : 'Back'} A-Frame Cross Brace`,
      new THREE.Vector3(-supportFootX * 0.72, hubHeight * 0.28, z),
      new THREE.Vector3(supportFootX * 0.72, hubHeight * 0.57, z),
      0.1,
      cream,
    )
    addBeam(
      frame,
      `Ferris Wheel ${z > 0 ? 'Front' : 'Back'} A-Frame Lower Brace`,
      new THREE.Vector3(supportFootX * 0.72, hubHeight * 0.28, z),
      new THREE.Vector3(-supportFootX * 0.72, hubHeight * 0.57, z),
      0.1,
      cream,
    )
    supportFrame.add(frame)
  }
  addBeam(
    supportFrame,
    'Ferris Wheel Support Crossbar',
    new THREE.Vector3(-supportFootX, hubHeight * 0.3, -supportZ),
    new THREE.Vector3(-supportFootX, hubHeight * 0.3, supportZ),
    0.13,
    navy,
  )
  addBeam(
    supportFrame,
    'Ferris Wheel Support Rear Crossbar',
    new THREE.Vector3(supportFootX, hubHeight * 0.3, -supportZ),
    new THREE.Vector3(supportFootX, hubHeight * 0.3, supportZ),
    0.13,
    navy,
  )

  // The entrance faces +Z. Its compact silhouette remains inside the reserved pad.
  const entrance = new THREE.Group()
  entrance.name = 'Ferris Wheel Entrance Platform'
  const platformWidth = baseWidth * 0.82
  const platformDepth = footprintDepth * 0.18
  const platformZ = baseDepth / 2 + platformDepth / 2
  const platform = mesh(resources, new THREE.BoxGeometry(platformWidth, 0.18, platformDepth), cream)
  platform.position.set(0, 0.62, platformZ)
  entrance.add(platform)
  const entranceArch = mesh(
    resources,
    new THREE.BoxGeometry(platformWidth * 0.62, 0.56, 0.1),
    coral,
  )
  entranceArch.name = 'Ferris Wheel Entrance Arch'
  entranceArch.position.set(0, 0.93, platformZ - platformDepth * 0.24)
  entrance.add(entranceArch)
  const ticketSign = mesh(
    resources,
    new THREE.BoxGeometry(platformWidth * 0.38, 0.26, 0.06),
    entranceGlow,
  )
  ticketSign.name = 'Ferris Wheel Ticket Sign'
  ticketSign.position.set(0, 1.29, platformZ - platformDepth * 0.24)
  entrance.add(ticketSign)
  const queueRails = new THREE.Group()
  queueRails.name = 'Ferris Wheel Queue Rails'
  const railZ = platformZ + platformDepth * 0.22
  for (const x of [-0.42, -0.14, 0.14, 0.42]) {
    const rail = mesh(resources, new THREE.BoxGeometry(0.07, 0.38, 0.07), navy)
    rail.position.set(x * platformWidth, 0.85, railZ)
    queueRails.add(rail)
  }
  for (const x of [-0.28, 0.28]) {
    const rail = mesh(resources, new THREE.BoxGeometry(0.07, 0.38, 0.07), navy)
    rail.position.set(x * platformWidth, 0.85, platformZ - platformDepth * 0.24)
    queueRails.add(rail)
  }
  for (const z of [-0.24, 0.22]) {
    const handrail = mesh(resources, new THREE.BoxGeometry(platformWidth * 0.84, 0.06, 0.06), navy)
    handrail.position.set(0, 1.01, platformZ + z * platformDepth)
    queueRails.add(handrail)
  }
  entrance.add(queueRails)
  group.add(entrance)

  const wheel = new THREE.Group()
  wheel.name = 'Ferris Wheel Animated Root'
  wheel.position.y = hubHeight
  group.add(wheel)
  const rim = mesh(resources, new THREE.TorusGeometry(radius, radius * 0.04, 8, 28), turquoise)
  rim.name = 'Ferris Wheel Rim'
  wheel.add(rim)
  const axleHousing = mesh(
    resources,
    new THREE.CylinderGeometry(radius * 0.14, radius * 0.14, baseDepth * 1.04, 10),
    navy,
  )
  axleHousing.name = 'Ferris Wheel Axle Housing'
  axleHousing.rotation.x = Math.PI / 2
  group.add(axleHousing)
  const hub = mesh(
    resources,
    new THREE.CylinderGeometry(radius * 0.09, radius * 0.09, baseDepth * 0.84, 12),
    coral,
  )
  hub.name = 'Ferris Wheel Hub'
  hub.rotation.x = Math.PI / 2
  wheel.add(hub)
  for (const z of [-1, 1]) {
    const hubCap = mesh(
      resources,
      new THREE.CylinderGeometry(radius * 0.145, radius * 0.145, radius * 0.05, 10),
      cream,
    )
    hubCap.name = `Ferris Wheel Hub Cover ${z > 0 ? 'Front' : 'Back'}`
    hubCap.rotation.x = Math.PI / 2
    hubCap.position.z = z * (baseDepth * 0.5)
    wheel.add(hubCap)
  }
  const gear = mesh(
    resources,
    new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, radius * 0.07, 10),
    lightGold,
  )
  gear.name = 'Ferris Wheel Front Axle Gear'
  gear.rotation.x = Math.PI / 2
  gear.position.z = baseDepth * 0.55
  wheel.add(gear)

  const lightBand = new THREE.Group()
  lightBand.name = 'Ferris Wheel Rim Light Band'
  lightBand.position.z = baseDepth * 0.045
  for (let index = 0; index < 16; index += 1) {
    const angle = (index / 16) * Math.PI * 2
    const bulb = mesh(resources, new THREE.SphereGeometry(radius * 0.035, 6, 4), lightGold)
    bulb.name = `Ferris Wheel Rim Light ${index + 1}`
    bulb.position.set(Math.sin(angle) * radius, Math.cos(angle) * radius, 0)
    lightBand.add(bulb)
  }
  wheel.add(lightBand)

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
    const spokeJoint = mesh(resources, new THREE.SphereGeometry(radius * 0.052, 6, 4), coral)
    spokeJoint.name = `Ferris Wheel Spoke Joint ${index + 1}`
    spokeJoint.position.set(Math.sin(angle) * radius * 0.82, Math.cos(angle) * radius * 0.82, 0)
    wheel.add(spokeJoint)
    const cabin = new THREE.Group()
    cabin.name = `Ferris Wheel Cabin ${index + 1}`
    cabin.position.set(Math.sin(angle) * radius, Math.cos(angle) * radius, 0)
    const body = mesh(
      resources,
      new THREE.BoxGeometry(cabinWidth, cabinHeight, cabinDepth),
      index % 2 ? coral : cream,
    )
    body.name = `Ferris Wheel Cabin ${index + 1} Body`
    body.position.y = -cabinHeight * 0.55
    cabin.add(body)
    const cabinDetails = new THREE.Group()
    cabinDetails.name = `Ferris Wheel Cabin ${index + 1} Door and Window Frames`
    const window = mesh(
      resources,
      new THREE.BoxGeometry(cabinWidth * 0.56, cabinHeight * 0.32, 0.035),
      windowGlass,
    )
    window.position.set(0, -cabinHeight * 0.48, cabinDepth / 2 + 0.02)
    cabinDetails.add(window)
    for (const x of [-0.31, 0.31]) {
      const frame = mesh(
        resources,
        new THREE.BoxGeometry(cabinWidth * 0.055, cabinHeight * 0.42, 0.055),
        cream,
      )
      frame.position.set(x * cabinWidth, -cabinHeight * 0.48, cabinDepth / 2 + 0.035)
      cabinDetails.add(frame)
    }
    for (const y of [-0.7, -0.26]) {
      const frame = mesh(
        resources,
        new THREE.BoxGeometry(cabinWidth * 0.68, cabinHeight * 0.055, 0.055),
        cream,
      )
      frame.position.set(0, y * cabinHeight, cabinDepth / 2 + 0.035)
      cabinDetails.add(frame)
    }
    const doorFrame = mesh(
      resources,
      new THREE.BoxGeometry(cabinWidth * 0.28, cabinHeight * 0.42, 0.045),
      navy,
    )
    doorFrame.name = `Ferris Wheel Cabin ${index + 1} Door Frame`
    doorFrame.position.set(0, -cabinHeight * 0.83, cabinDepth / 2 + 0.03)
    cabinDetails.add(doorFrame)
    cabin.add(cabinDetails)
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
  const stationRoofMaterial = material(resources, 0x174a66)
  const trainTrimMaterial = material(resources, 0xbf493c)
  const wheelMaterial = material(resources, 0x23313f)
  const curve = createCoasterCurve(footprintWidth, footprintDepth)
  const detailScale = (footprintWidth / 8 + footprintDepth / 6) / 2
  const railOffset = detailScale * 0.19
  const railPoints: [THREE.Vector3[], THREE.Vector3[]] = [[], []]
  const up = new THREE.Vector3(0, 1, 0)
  const tangent = new THREE.Vector3()
  const lateral = new THREE.Vector3()
  for (let index = 0; index <= 48; index += 1) {
    const progress = index / 48
    const point = curve.getPointAt(progress)
    tangent.copy(curve.getTangentAt(progress)).normalize()
    lateral.crossVectors(up, tangent).normalize()
    railPoints[0].push(point.clone().addScaledVector(lateral, railOffset))
    railPoints[1].push(point.clone().addScaledVector(lateral, -railOffset))
  }

  const track = new THREE.Group()
  track.name = 'Coaster Twin Rail Track'
  for (const points of railPoints) {
    const rail = mesh(
      resources,
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(points, true),
        96,
        detailScale * 0.052,
        5,
        true,
      ),
      trackMaterial,
    )
    track.add(rail)
  }
  group.add(track)

  const supportFrame = new THREE.Group()
  supportFrame.name = 'Coaster Support Frames'
  const supportGeometry = new THREE.CylinderGeometry(detailScale * 0.045, detailScale * 0.075, 1, 6)
  const supportColumns = new THREE.InstancedMesh(supportGeometry, supportMaterial, 16)
  supportColumns.name = 'Coaster Support Columns'
  supportColumns.castShadow = true
  supportColumns.receiveShadow = true
  resources.geometries.push(supportGeometry)
  supportFrame.add(supportColumns)
  const footingGeometry = new THREE.CylinderGeometry(
    detailScale * 0.15,
    detailScale * 0.18,
    0.18,
    6,
  )
  const supportFootings = new THREE.InstancedMesh(footingGeometry, stationMaterial, 16)
  supportFootings.name = 'Coaster Support Footings'
  supportFootings.castShadow = true
  supportFootings.receiveShadow = true
  resources.geometries.push(footingGeometry)
  supportFrame.add(supportFootings)
  const crossbeamGeometry = new THREE.BoxGeometry(
    detailScale * 0.78,
    detailScale * 0.1,
    detailScale * 0.13,
  )
  const supportCrossbeams = new THREE.InstancedMesh(crossbeamGeometry, supportMaterial, 16)
  supportCrossbeams.name = 'Coaster Support Crossbeams'
  supportCrossbeams.castShadow = true
  supportCrossbeams.receiveShadow = true
  resources.geometries.push(crossbeamGeometry)
  supportFrame.add(supportCrossbeams)
  const transform = new THREE.Object3D()
  for (let index = 0; index < 16; index += 1) {
    const point = curve.getPointAt(index / 16)
    tangent.copy(curve.getTangentAt(index / 16)).normalize()
    lateral.crossVectors(up, tangent).normalize()
    transform.position.set(point.x, point.y / 2, point.z)
    transform.scale.set(1, point.y, 1)
    transform.rotation.set(0, 0, 0)
    transform.updateMatrix()
    supportColumns.setMatrixAt(index, transform.matrix)
    transform.position.set(point.x, 0.09, point.z)
    transform.scale.set(1, 1, 1)
    transform.updateMatrix()
    supportFootings.setMatrixAt(index, transform.matrix)
    transform.position.copy(point)
    transform.position.y -= detailScale * 0.06
    transform.rotation.set(0, Math.atan2(lateral.z, lateral.x), 0)
    transform.updateMatrix()
    supportCrossbeams.setMatrixAt(index, transform.matrix)
  }
  supportColumns.instanceMatrix.needsUpdate = true
  supportFootings.instanceMatrix.needsUpdate = true
  supportCrossbeams.instanceMatrix.needsUpdate = true
  group.add(supportFrame)

  const station = new THREE.Group()
  station.name = 'Coaster Station'
  const stationPlatform = mesh(
    resources,
    new THREE.BoxGeometry(detailScale * 2.1, 0.24, detailScale * 1.1),
    stationMaterial,
  )
  stationPlatform.name = 'Coaster Station Platform'
  stationPlatform.position.y = 0.3
  station.add(stationPlatform)
  const canopy = mesh(
    resources,
    new THREE.BoxGeometry(detailScale * 1.85, detailScale * 0.12, detailScale * 0.78),
    stationRoofMaterial,
  )
  canopy.name = 'Coaster Station Canopy'
  canopy.position.y = detailScale * 1.15
  station.add(canopy)
  for (const x of [-0.76, 0.76]) {
    const column = mesh(
      resources,
      new THREE.BoxGeometry(detailScale * 0.12, detailScale * 1.65, detailScale * 0.12),
      supportMaterial,
    )
    column.position.set(x * detailScale, detailScale * 0.62, 0)
    station.add(column)
  }
  const stationSign = mesh(
    resources,
    new THREE.BoxGeometry(detailScale * 0.72, detailScale * 0.24, detailScale * 0.06),
    trainMaterial,
  )
  stationSign.name = 'Coaster Station Sign'
  stationSign.position.set(0, detailScale * 0.92, detailScale * 0.43)
  station.add(stationSign)
  // Queue railing along the platform's entrance edge (+Z, the platform's own
  // half-depth is detailScale * 0.55) so riders have something to queue behind.
  const queueRailing = new THREE.Group()
  queueRailing.name = 'Coaster Queue Railing'
  const queueRailingZ = detailScale * 0.55
  const queueRailingPostHeight = detailScale * 0.3
  for (const x of [-0.9, -0.45, 0, 0.45, 0.9]) {
    const post = mesh(
      resources,
      new THREE.CylinderGeometry(
        detailScale * 0.025,
        detailScale * 0.025,
        queueRailingPostHeight,
        6,
      ),
      wheelMaterial,
    )
    post.name = 'Coaster Queue Railing Post'
    post.position.set(x * detailScale, queueRailingPostHeight / 2, queueRailingZ)
    queueRailing.add(post)
  }
  const queueRailingTopRail = mesh(
    resources,
    new THREE.BoxGeometry(detailScale * 1.85, detailScale * 0.04, detailScale * 0.04),
    wheelMaterial,
  )
  queueRailingTopRail.name = 'Coaster Queue Railing Top Rail'
  queueRailingTopRail.position.set(0, queueRailingPostHeight, queueRailingZ)
  queueRailing.add(queueRailingTopRail)
  station.add(queueRailing)
  station.position.set(-detailScale * 1.8, 0, detailScale * 1.75)
  group.add(station)

  // A small warning/height-limit board and a standalone queue lane leading up
  // to the station, both anchored off the station's world position/half-depth
  // rather than fixed units so they stay in scale with the rest of the ride.
  const boardMaterial = material(resources, 0xf3ead3)
  const queueLine = new THREE.Group()
  queueLine.name = 'Coaster Queue Line'
  const queueBaseX = -detailScale * 1.8
  const queueApproachZ = detailScale * 1.75 + detailScale * 0.55
  const queuePostHeight = detailScale * 0.26
  const queueSegments: [number, number][] = [
    [detailScale * 0.35, detailScale * 0.65],
    [detailScale * 0.85, detailScale * 1.15],
  ]
  for (const [nearOffset, farOffset] of queueSegments) {
    for (const offset of [nearOffset, farOffset]) {
      const post = mesh(
        resources,
        new THREE.CylinderGeometry(detailScale * 0.025, detailScale * 0.025, queuePostHeight, 6),
        wheelMaterial,
      )
      post.name = 'Coaster Queue Line Post'
      post.position.set(queueBaseX, queuePostHeight / 2, queueApproachZ + offset)
      queueLine.add(post)
    }
    const bar = mesh(
      resources,
      new THREE.BoxGeometry(detailScale * 0.04, detailScale * 0.04, farOffset - nearOffset),
      wheelMaterial,
    )
    bar.name = 'Coaster Queue Line Rail'
    bar.position.set(
      queueBaseX,
      queuePostHeight * 0.82,
      queueApproachZ + (nearOffset + farOffset) / 2,
    )
    queueLine.add(bar)
  }
  group.add(queueLine)

  const trackSign = new THREE.Group()
  trackSign.name = 'Coaster Track Sign'
  const trackSignPostHeight = detailScale * 0.5
  const trackSignPost = mesh(
    resources,
    new THREE.CylinderGeometry(detailScale * 0.035, detailScale * 0.035, trackSignPostHeight, 6),
    wheelMaterial,
  )
  trackSignPost.name = 'Coaster Track Sign Post'
  trackSignPost.position.set(0, trackSignPostHeight / 2, 0)
  trackSign.add(trackSignPost)
  const trackSignBoard = mesh(
    resources,
    new THREE.BoxGeometry(detailScale * 0.42, detailScale * 0.28, detailScale * 0.04),
    boardMaterial,
  )
  trackSignBoard.name = 'Coaster Track Sign Board'
  trackSignBoard.position.set(0, trackSignPostHeight * 0.86, detailScale * 0.03)
  trackSign.add(trackSignBoard)
  trackSign.position.set(queueBaseX + detailScale * 0.55, 0, queueApproachZ + detailScale * 1.15)
  group.add(trackSign)

  const train = new THREE.Group()
  train.name = 'Coaster Train Animated Root'
  group.add(train)
  const carGeometry = new THREE.BoxGeometry(
    detailScale * 0.55,
    detailScale * 0.35,
    detailScale * 0.72,
  )
  const trainCars = new THREE.InstancedMesh(carGeometry, trainMaterial, 3)
  trainCars.name = 'Coaster Train Cars'
  trainCars.castShadow = true
  trainCars.receiveShadow = true
  resources.geometries.push(carGeometry)
  train.add(trainCars)
  const seatGeometry = new THREE.BoxGeometry(
    detailScale * 0.44,
    detailScale * 0.3,
    detailScale * 0.1,
  )
  const trainSeats = new THREE.InstancedMesh(seatGeometry, trainTrimMaterial, 3)
  trainSeats.name = 'Coaster Train Seat Backs'
  trainSeats.castShadow = true
  trainSeats.receiveShadow = true
  resources.geometries.push(seatGeometry)
  train.add(trainSeats)
  const wheelGeometry = new THREE.CylinderGeometry(
    detailScale * 0.11,
    detailScale * 0.11,
    detailScale * 0.08,
    6,
  )
  const trainWheels = new THREE.InstancedMesh(wheelGeometry, wheelMaterial, 6)
  trainWheels.name = 'Coaster Train Wheel Sets'
  trainWheels.castShadow = true
  trainWheels.receiveShadow = true
  resources.geometries.push(wheelGeometry)
  train.add(trainWheels)
  // Visible couplers bridging each adjacent pair of cars so the three-car
  // train reads as one connected unit rather than three separate boxcars.
  const couplerGeometry = new THREE.BoxGeometry(
    detailScale * 0.1,
    detailScale * 0.08,
    detailScale * 0.18,
  )
  const trainCouplers = new THREE.InstancedMesh(couplerGeometry, wheelMaterial, 2)
  trainCouplers.name = 'Coaster Train Couplers'
  trainCouplers.castShadow = true
  trainCouplers.receiveShadow = true
  resources.geometries.push(couplerGeometry)
  train.add(trainCouplers)
  for (let index = 0; index < 3; index += 1) {
    const carZ = index * detailScale * 0.55
    transform.position.set(0, detailScale * 0.2, carZ)
    transform.scale.set(1, 1, 1)
    transform.rotation.set(0, 0, 0)
    transform.updateMatrix()
    trainCars.setMatrixAt(index, transform.matrix)
    transform.position.set(0, detailScale * 0.5, carZ - detailScale * 0.19)
    transform.updateMatrix()
    trainSeats.setMatrixAt(index, transform.matrix)
    for (const x of [-1, 1]) {
      transform.position.set(x * detailScale * 0.31, detailScale * 0.1, carZ)
      transform.rotation.set(0, 0, Math.PI / 2)
      transform.updateMatrix()
      trainWheels.setMatrixAt(index * 2 + (x > 0 ? 1 : 0), transform.matrix)
    }
  }
  trainCars.instanceMatrix.needsUpdate = true
  trainSeats.instanceMatrix.needsUpdate = true
  trainWheels.instanceMatrix.needsUpdate = true
  for (let index = 0; index < 2; index += 1) {
    const couplerZ = (index + 0.5) * detailScale * 0.55
    transform.position.set(0, detailScale * 0.2, couplerZ)
    transform.scale.set(1, 1, 1)
    transform.rotation.set(0, 0, 0)
    transform.updateMatrix()
    trainCouplers.setMatrixAt(index, transform.matrix)
  }
  trainCouplers.instanceMatrix.needsUpdate = true
  const trainNose = mesh(
    resources,
    new THREE.ConeGeometry(detailScale * 0.29, detailScale * 0.48, 4),
    trainTrimMaterial,
  )
  trainNose.name = 'Coaster Train Lead Car Nose'
  trainNose.position.set(0, detailScale * 0.21, detailScale * 1.88)
  trainNose.rotation.x = Math.PI / 2
  train.add(trainNose)
  let progress = 0
  const forward = new THREE.Vector3()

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
