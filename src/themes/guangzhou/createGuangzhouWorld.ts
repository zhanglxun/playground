import * as THREE from 'three'

import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'

const materials = {
  grass: new THREE.MeshStandardMaterial({ color: 0x78b967, roughness: 0.96 }),
  river: new THREE.MeshStandardMaterial({
    color: 0x38a8c8,
    roughness: 0.25,
    metalness: 0.08,
    transparent: true,
    opacity: 0.9,
  }),
  promenade: new THREE.MeshStandardMaterial({ color: 0xd8c89e, roughness: 0.9 }),
  tower: new THREE.MeshStandardMaterial({ color: 0xe9edf0, roughness: 0.36, metalness: 0.25 }),
  towerLight: new THREE.MeshStandardMaterial({
    color: 0xe76352,
    emissive: 0x7d1f1a,
    emissiveIntensity: 0.55,
    roughness: 0.4,
  }),
  glass: new THREE.MeshStandardMaterial({ color: 0x79b8ca, roughness: 0.3, metalness: 0.12 }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x76513b, roughness: 1 }),
  foliage: new THREE.MeshStandardMaterial({ color: 0x318d55, roughness: 0.95 }),
  kapok: new THREE.MeshStandardMaterial({ color: 0xe65443, roughness: 0.8 }),
  entrance: new THREE.MeshStandardMaterial({ color: 0xd84e3c, roughness: 0.65 }),
  bamboo: new THREE.MeshStandardMaterial({ color: 0x65a85b, roughness: 0.9 }),
  shrub: new THREE.MeshStandardMaterial({ color: 0x55a565, roughness: 1 }),
  asphalt: new THREE.MeshStandardMaterial({ color: 0x46515a, roughness: 0.94 }),
  roadMarking: new THREE.MeshStandardMaterial({ color: 0xf5d76e, roughness: 0.8 }),
  lamp: new THREE.MeshStandardMaterial({ color: 0x344b55, roughness: 0.58 }),
  lampGlow: new THREE.MeshStandardMaterial({
    color: 0xffe6a2,
    emissive: 0xffb545,
    emissiveIntensity: 0.7,
    roughness: 0.35,
  }),
  skylineFacadeDeep: new THREE.MeshStandardMaterial({ color: 0x4e6370, roughness: 0.9 }),
  skylineFacadeBlue: new THREE.MeshStandardMaterial({ color: 0x66828d, roughness: 0.9 }),
  skylineFacadeStone: new THREE.MeshStandardMaterial({ color: 0x7a7770, roughness: 0.9 }),
  skylineCrown: new THREE.MeshStandardMaterial({ color: 0x3b4852, roughness: 0.84 }),
  skylineWindow: new THREE.MeshStandardMaterial({
    color: 0xffbd70,
    emissive: 0x82431d,
    emissiveIntensity: 0.68,
    roughness: 0.58,
  }),
  skylineWindowSoft: new THREE.MeshStandardMaterial({
    color: 0xffd39a,
    emissive: 0x75401e,
    emissiveIntensity: 0.52,
    roughness: 0.62,
  }),
  dragonRed: new THREE.MeshStandardMaterial({ color: 0xd84432, roughness: 0.62 }),
  dragonGold: new THREE.MeshStandardMaterial({ color: 0xf2c64e, roughness: 0.58 }),
  sail: new THREE.MeshStandardMaterial({
    color: 0xfff6dc,
    side: THREE.DoubleSide,
    roughness: 0.72,
  }),
}

function register<T extends THREE.Object3D>(object: T, sceneElementId: string): T {
  object.userData.sceneElementId = sceneElementId
  return object
}

function enableShadows(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = child.userData.skipShadow !== true
      child.receiveShadow = true
    }
  })
}

function createBeamTransform(start: THREE.Vector3, end: THREE.Vector3): THREE.Matrix4 {
  const direction = end.clone().sub(start)
  const midpoint = start.clone().add(end).multiplyScalar(0.5)
  const rotation = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.clone().normalize(),
  )
  return new THREE.Matrix4().compose(
    midpoint,
    rotation,
    new THREE.Vector3(1, direction.length(), 1),
  )
}

function createCantonTower(definition: Readonly<WorldDefinition>): THREE.Group {
  const group = new THREE.Group()
  group.name = '广州塔'
  const height = 51
  const levels = 7
  const segments = 10
  const forwardTransforms: THREE.Matrix4[] = []
  const reverseTransforms: THREE.Matrix4[] = []
  const radiusAt = (y: number): number => {
    const normalized = y / height
    if (normalized < 0.56) return THREE.MathUtils.lerp(5.1, 2.05, normalized / 0.56)
    return THREE.MathUtils.lerp(2.05, 3.75, (normalized - 0.56) / 0.44)
  }

  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.75, height, 12),
    new THREE.MeshStandardMaterial({
      color: 0xb9d6df,
      transparent: true,
      opacity: 0.62,
      roughness: 0.28,
      metalness: 0.12,
    }),
  )
  core.position.y = height / 2
  group.add(core)

  for (let level = 0; level <= levels; level += 1) {
    const y = (level / levels) * height
    const radius = radiusAt(y)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.13, 4, 30), materials.tower)
    ring.rotation.x = Math.PI / 2
    ring.position.y = y
    ring.userData.skipShadow = true
    group.add(ring)
    if (level === levels) continue

    const nextY = ((level + 1) / levels) * height
    const nextRadius = radiusAt(nextY)
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = (segment / segments) * Math.PI * 2 + level * 0.18
      const nextAngle = angle + (Math.PI * 2) / segments + 0.32
      const reverseAngle = angle - (Math.PI * 2) / segments + 0.32
      const start = new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
      const forward = new THREE.Vector3(
        Math.cos(nextAngle) * nextRadius,
        nextY,
        Math.sin(nextAngle) * nextRadius,
      )
      const reverse = new THREE.Vector3(
        Math.cos(reverseAngle) * nextRadius,
        nextY,
        Math.sin(reverseAngle) * nextRadius,
      )
      forwardTransforms.push(createBeamTransform(start, forward))
      reverseTransforms.push(createBeamTransform(start, reverse))
    }
  }

  const forwardLattice = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.1, 0.1, 1, 5),
    materials.tower,
    forwardTransforms.length,
  )
  const reverseLattice = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.08, 0.08, 1, 5),
    materials.towerLight,
    reverseTransforms.length,
  )
  forwardTransforms.forEach((matrix, index) => forwardLattice.setMatrixAt(index, matrix))
  reverseTransforms.forEach((matrix, index) => reverseLattice.setMatrixAt(index, matrix))
  forwardLattice.instanceMatrix.needsUpdate = true
  reverseLattice.instanceMatrix.needsUpdate = true
  forwardLattice.userData.skipShadow = true
  reverseLattice.userData.skipShadow = true
  group.add(forwardLattice, reverseLattice)

  const observation = new THREE.Mesh(new THREE.SphereGeometry(4.25, 18, 10), materials.glass)
  observation.scale.y = 0.34
  observation.position.y = 52.5
  const deckRing = new THREE.Mesh(new THREE.TorusGeometry(4.1, 0.28, 6, 24), materials.towerLight)
  deckRing.rotation.x = Math.PI / 2
  deckRing.position.y = 52.5
  const antennaBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.85, 9, 8),
    materials.towerLight,
  )
  antennaBase.position.y = 58
  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.42, 17, 6),
    materials.towerLight,
  )
  antenna.position.y = 71
  group.add(observation, deckRing, antennaBase, antenna)
  return placeLandmark(group, definition, 'canton-tower')
}

function createSkyline(): THREE.Group {
  const group = register(new THREE.Group(), 'zhujiang-new-town-skyline')
  group.name = '珠江新城天际线'
  type SkylineInstance = {
    x: number
    y: number
    z: number
    scaleX: number
    scaleY: number
    scaleZ: number
  }
  type BuildingPlan = {
    x: number
    z: number
    width: number
    height: number
    depth: number
    facadeIndex: number
    layer: number
    hasSetback: boolean
    hasCrown: boolean
  }

  const addInstancedBatch = (
    feature: string,
    geometry: THREE.BufferGeometry,
    material: THREE.MeshStandardMaterial,
    instances: readonly SkylineInstance[],
  ): void => {
    if (instances.length === 0) return
    const batch = new THREE.InstancedMesh(geometry, material, instances.length)
    const dummy = new THREE.Object3D()
    instances.forEach(({ x, y, z, scaleX, scaleY, scaleZ }, index) => {
      dummy.position.set(x, y, z)
      dummy.scale.set(scaleX, scaleY, scaleZ)
      dummy.updateMatrix()
      batch.setMatrixAt(index, dummy.matrix)
    })
    batch.name = `Guangzhou Skyline ${feature}`
    batch.castShadow = true
    batch.receiveShadow = true
    batch.instanceMatrix.needsUpdate = true
    batch.userData.skylineFeature = feature
    batch.userData.instanceCount = instances.length
    group.add(batch)
  }

  const unitBox = new THREE.BoxGeometry(1, 1, 1)
  const roofGeometry = new THREE.ConeGeometry(1, 1, 4)
  const facadeMaterials = [
    materials.skylineFacadeDeep,
    materials.skylineFacadeBlue,
    materials.skylineFacadeStone,
  ]
  const facadeInstances = facadeMaterials.map((): SkylineInstance[] => [])
  const setbackInstances: SkylineInstance[] = []
  const crownInstances: SkylineInstance[] = []
  const windowInstances: SkylineInstance[][] = [[], []]
  const rows = [
    { z: -54, count: 18, startX: -48, spacing: 5.65, scale: 0.7, baseHeight: 7 },
    { z: -48, count: 20, startX: -52, spacing: 5.45, scale: 0.84, baseHeight: 10 },
    { z: -42, count: 17, startX: -47, spacing: 5.95, scale: 1, baseHeight: 13 },
  ]
  const plans: BuildingPlan[] = []

  rows.forEach((row, layer) => {
    for (let index = 0; index < row.count; index += 1) {
      const variation = index * 5 + layer * 7
      const width = row.scale * (3.6 + (variation % 4) * 0.66)
      const depth = row.scale * (3.8 + ((variation * 3) % 3) * 0.78)
      const height = row.baseHeight + ((variation * 3) % 16) + (variation % 9 === 0 ? 7 : 0)
      const hasSetback = height >= 22 && variation % 2 === 0
      const hasCrown = hasSetback || variation % 3 !== 1
      plans.push({
        x: row.startX + index * row.spacing + ((index % 3) - 1) * 0.3,
        z: row.z + (index % 2) * 0.6,
        width,
        height,
        depth,
        facadeIndex: (variation + layer) % facadeMaterials.length,
        layer,
        hasSetback,
        hasCrown,
      })
    }
  })

  plans.forEach((plan, index) => {
    facadeInstances[plan.facadeIndex]!.push({
      x: plan.x,
      y: plan.height / 2 - 0.2,
      z: plan.z,
      scaleX: plan.width,
      scaleY: plan.height,
      scaleZ: plan.depth,
    })
    if (plan.hasSetback) {
      const setbackHeight = 3.4 + (index % 3) * 0.65
      setbackInstances.push({
        x: plan.x + (index % 2 === 0 ? -0.12 : 0.12) * plan.width,
        y: plan.height - 0.2 + setbackHeight / 2,
        z: plan.z,
        scaleX: plan.width * 0.64,
        scaleY: setbackHeight,
        scaleZ: plan.depth * 0.64,
      })
    }
    if (plan.hasCrown) {
      const crownBase = plan.height + (plan.hasSetback ? 3.4 + (index % 3) * 0.65 : 0)
      crownInstances.push({
        x: plan.x,
        y: crownBase + 1.0 + (index % 2) * 0.18,
        z: plan.z,
        scaleX: plan.width * 0.42,
        scaleY: 2 + (index % 2) * 0.35,
        scaleZ: plan.depth * 0.42,
      })
    }
    if (plan.layer > 0 && index % 2 === 0) {
      const bandCount = plan.height > 22 ? 2 : 1
      for (let band = 0; band < bandCount; band += 1) {
        windowInstances[(index + band) % windowInstances.length]!.push({
          x: plan.x,
          y: plan.height * (0.42 + band * 0.24),
          z: plan.z + plan.depth / 2 + 0.035,
          scaleX: plan.width * 0.72,
          scaleY: 0.46,
          scaleZ: 0.09,
        })
      }
    }
  })

  facadeInstances.forEach((instances, index) =>
    addInstancedBatch(`facades-${index + 1}`, unitBox, facadeMaterials[index]!, instances),
  )
  addInstancedBatch('setbacks', unitBox, materials.skylineCrown, setbackInstances)
  addInstancedBatch('roof-crowns', roofGeometry, materials.skylineCrown, crownInstances)
  addInstancedBatch('warm-window-bands', unitBox, materials.skylineWindow, windowInstances[0]!)
  addInstancedBatch('soft-window-bands', unitBox, materials.skylineWindowSoft, windowInstances[1]!)
  return group
}

type LingnanPlantKind = 'banyan' | 'kapok' | 'palm' | 'bamboo'

function createLingnanTree(
  x: number,
  z: number,
  scale: number,
  kind: LingnanPlantKind,
): THREE.Group {
  const tree = new THREE.Group()
  tree.userData.plantKind = kind
  if (kind === 'bamboo') {
    for (let stem = 0; stem < 7; stem += 1) {
      const height = (3.8 + (stem % 3) * 0.65) * scale
      const bamboo = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1 * scale, 0.13 * scale, height, 6),
        materials.bamboo,
      )
      bamboo.position.set(((stem % 3) - 1) * 0.35 * scale, height / 2, (stem % 2) * 0.38)
      bamboo.rotation.z = ((stem % 3) - 1) * 0.06
      tree.add(bamboo)
    }
  } else {
    const trunkHeight = (kind === 'palm' ? 5.2 : kind === 'kapok' ? 4.8 : 3.5) * scale
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24 * scale, 0.48 * scale, trunkHeight, 7),
      materials.trunk,
    )
    trunk.position.y = trunkHeight / 2
    tree.add(trunk)

    if (kind === 'palm') {
      for (let leafIndex = 0; leafIndex < 7; leafIndex += 1) {
        const angle = (leafIndex / 7) * Math.PI * 2
        const leaf = new THREE.Mesh(
          new THREE.ConeGeometry(0.58 * scale, 3.6 * scale, 4),
          materials.foliage,
        )
        leaf.position.set(
          Math.cos(angle) * 1.15 * scale,
          trunkHeight + 0.15,
          Math.sin(angle) * 1.15 * scale,
        )
        leaf.rotation.set(0, -angle, Math.PI / 2)
        tree.add(leaf)
      }
    } else {
      const crownCount = kind === 'banyan' ? 4 : 2
      for (let crownIndex = 0; crownIndex < crownCount; crownIndex += 1) {
        const crown = new THREE.Mesh(
          new THREE.IcosahedronGeometry((kind === 'banyan' ? 1.55 : 1.35) * scale, 1),
          materials.foliage,
        )
        const angle = (crownIndex / crownCount) * Math.PI * 2
        crown.scale.set(kind === 'banyan' ? 1.3 : 0.9, 0.72, 1)
        crown.position.set(
          Math.cos(angle) * 0.75 * scale,
          trunkHeight + (crownIndex % 2) * 0.35,
          Math.sin(angle) * 0.55 * scale,
        )
        tree.add(crown)
        if (kind === 'kapok') {
          const flower = new THREE.Mesh(
            new THREE.IcosahedronGeometry(0.34 * scale, 0),
            materials.kapok,
          )
          flower.position.copy(crown.position).add(new THREE.Vector3(0.4, 0.5, 0.25))
          tree.add(flower)
        }
      }
    }
  }
  tree.position.set(x, 0.4, z)
  return tree
}

function createVegetation(): THREE.Group {
  const group = register(new THREE.Group(), 'lingnan-vegetation')
  group.name = '岭南园林绿化'
  const positions = [
    [-44, 27, 1.22, 'banyan'],
    [-38, 37, 0.86, 'kapok'],
    [-31, 31, 0.72, 'palm'],
    [-24, 42, 1.08, 'banyan'],
    [-15, 35, 0.78, 'bamboo'],
    [-7, 43, 0.92, 'kapok'],
    [8, 43, 0.72, 'palm'],
    [18, 38, 1.15, 'banyan'],
    [31, 42, 0.78, 'bamboo'],
    [40, 32, 1.02, 'kapok'],
    [45, 23, 0.88, 'palm'],
    [43, 8, 1.18, 'banyan'],
    [43, -4, 0.74, 'bamboo'],
    [-44, 8, 0.94, 'kapok'],
    [-43, -7, 0.78, 'palm'],
    [-40, -20, 1.1, 'banyan'],
    [-27, -20, 0.68, 'bamboo'],
    [-14, -20, 0.82, 'kapok'],
    [2, -20, 0.66, 'palm'],
    [14, -20, 0.96, 'banyan'],
    [39, -20, 0.72, 'kapok'],
  ] as const
  positions.forEach(([x, z, scale, kind]) => group.add(createLingnanTree(x, z, scale, kind)))

  for (let index = 0; index < 28; index += 1) {
    const shrub = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.45 + (index % 3) * 0.12, 0),
      index % 5 === 0 ? materials.kapok : materials.shrub,
    )
    const side = index % 2 === 0 ? -1 : 1
    shrub.position.set(-42 + (index % 14) * 6.3, 0.8, side < 0 ? -21.8 : 31.5)
    shrub.scale.y = 0.72
    group.add(shrub)
  }
  group.userData.isSwayGroup = true
  return group
}

function createRiversideLighting(): THREE.Group {
  const group = register(new THREE.Group(), 'guangzhou-riverside-lighting')
  group.name = '珠江步道路灯'
  const positions: Array<readonly [number, number, number]> = []
  for (const z of [-37.4, -22.6]) {
    for (let x = -44; x <= 44; x += 11) {
      positions.push([x, z, z < -30 ? 1 : -1])
    }
  }
  const poles = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.1, 0.15, 4.7, 6),
    materials.lamp,
    positions.length,
  )
  const arms = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.1, 0.12, 0.12),
    materials.lamp,
    positions.length,
  )
  const bulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.32, 7, 5),
    materials.lampGlow,
    positions.length,
  )
  bulbs.userData.isLampBulb = true
  const identity = new THREE.Quaternion()
  const unitScale = new THREE.Vector3(1, 1, 1)
  positions.forEach(([x, z, direction], index) => {
    poles.setMatrixAt(
      index,
      new THREE.Matrix4().compose(new THREE.Vector3(x, 2.75, z), identity, unitScale),
    )
    arms.setMatrixAt(
      index,
      new THREE.Matrix4().compose(
        new THREE.Vector3(x + direction * 0.45, 5.05, z),
        identity,
        unitScale,
      ),
    )
    bulbs.setMatrixAt(
      index,
      new THREE.Matrix4().compose(
        new THREE.Vector3(x + direction * 0.9, 4.9, z),
        identity,
        unitScale,
      ),
    )
  })
  for (const instances of [poles, arms, bulbs]) {
    instances.instanceMatrix.needsUpdate = true
    instances.userData.skipShadow = true
    group.add(instances)
  }
  return group
}

interface MovingWatercraft {
  root: THREE.Group
  speed: number
  phase: number
  baseZ: number
}

function createDragonBoat(color: THREE.Material, z: number, phase: number): MovingWatercraft {
  const root = new THREE.Group()
  root.userData.watercraftKind = 'dragon-boat'
  const hull = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.75, 1.7), color)
  hull.position.y = 0.45
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.86, 2.1, 6), materials.dragonGold)
  bow.rotation.z = -Math.PI / 2
  bow.position.set(5.1, 1.05, 0)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.72, 8, 6), materials.dragonRed)
  head.position.set(5.85, 1.45, 0)
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 4), materials.sail)
  eye.position.set(6.28, 1.62, -0.52)
  root.add(hull, bow, head, eye)
  const seatPositions = [-3, -1.8, -0.6, 0.6, 1.8, 3]
  const seats = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.34, 0.38, 1.3),
    materials.dragonGold,
    seatPositions.length,
  )
  const paddles = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.12, 0.1, 2.4),
    materials.tower,
    seatPositions.length * 2,
  )
  const unitScale = new THREE.Vector3(1, 1, 1)
  seatPositions.forEach((seat, seatIndex) => {
    seats.setMatrixAt(
      seatIndex,
      new THREE.Matrix4().compose(
        new THREE.Vector3(seat, 1.05, 0),
        new THREE.Quaternion(),
        unitScale,
      ),
    )
    ;[-1, 1].forEach((side, sideIndex) => {
      paddles.setMatrixAt(
        seatIndex * 2 + sideIndex,
        new THREE.Matrix4().compose(
          new THREE.Vector3(seat, 0.85, side * 1.15),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(side * 0.3, 0, 0)),
          unitScale,
        ),
      )
    })
  })
  seats.instanceMatrix.needsUpdate = true
  paddles.instanceMatrix.needsUpdate = true
  seats.userData.skipShadow = true
  paddles.userData.skipShadow = true
  root.add(seats, paddles)
  root.position.set(0, 0.05, z)
  return { root, speed: 2.4, phase, baseZ: z }
}

function createSailboat(z: number, phase: number): MovingWatercraft {
  const root = new THREE.Group()
  root.userData.watercraftKind = 'sailboat'
  const hull = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.65, 1.45), materials.tower)
  hull.position.y = 0.35
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.7, 6), materials.lamp)
  mast.position.y = 2.75
  const sailShape = new THREE.Shape()
  sailShape.moveTo(0, 0)
  sailShape.lineTo(0, 4)
  sailShape.lineTo(2.6, 0.35)
  sailShape.closePath()
  const sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape), materials.sail)
  sail.position.set(0.08, 0.75, 0)
  root.add(hull, mast, sail)
  root.position.set(0, 0.05, z)
  return { root, speed: 1.35, phase, baseZ: z }
}

function createPearlRiverWatercraft(): { root: THREE.Group; craft: MovingWatercraft[] } {
  const root = register(new THREE.Group(), 'pearl-river-watercraft')
  root.name = '珠江龙舟与帆船'
  const craft = [
    createDragonBoat(materials.dragonRed, -28.4, 0),
    createDragonBoat(materials.dragonGold, -31.5, 38),
    createSailboat(-32.6, 17),
    createSailboat(-27.3, 66),
  ]
  craft.forEach(({ root: boat }) => root.add(boat))
  return { root, craft }
}

function createEntrance(): THREE.Group {
  const group = register(new THREE.Group(), 'guangzhou-park-entrance')
  group.name = '岭南入口广场'
  const left = new THREE.Mesh(new THREE.BoxGeometry(1.2, 6, 1.2), materials.entrance)
  const right = left.clone()
  left.position.set(-4.2, 3, 0)
  right.position.set(4.2, 3, 0)
  const beam = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.2, 1.2), materials.entrance)
  beam.position.y = 5.5
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.8, 1.5, 4), materials.kapok)
  roof.rotation.y = Math.PI / 4
  roof.position.y = 6.8
  group.add(left, right, beam, roof)
  group.position.set(-1, 0.4, 39)
  return group
}

function createTraffic(): { root: THREE.Group; vehicles: THREE.Group[] } {
  const group = register(new THREE.Group(), 'guangzhou-outer-traffic')
  group.name = '广州城市道路与交通'
  const road = new THREE.Mesh(new THREE.BoxGeometry(106, 0.28, 8.5), materials.asphalt)
  road.position.set(0, 0.42, 48)
  group.add(road)
  const dashCount = 13
  const dashes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(4.2, 0.05, 0.18),
    materials.roadMarking,
    dashCount,
  )
  const crossings = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.48, 0.06, 6.7),
    materials.tower,
    7,
  )
  for (let index = 0; index < dashCount; index += 1) {
    dashes.setMatrixAt(index, new THREE.Matrix4().makeTranslation(-48 + index * 8, 0.59, 48))
  }
  for (let index = 0; index < 7; index += 1) {
    crossings.setMatrixAt(index, new THREE.Matrix4().makeTranslation(-5.8 + index * 0.8, 0.6, 48))
  }
  dashes.instanceMatrix.needsUpdate = true
  crossings.instanceMatrix.needsUpdate = true
  dashes.userData.skipShadow = true
  crossings.userData.skipShadow = true
  group.add(dashes, crossings)

  const vehicles: THREE.Group[] = []
  const colors = [0xf1b64b, 0x4a87bb, 0xd95043, 0xf4f1e8, 0x58a86a]
  for (let index = 0; index < 10; index += 1) {
    const vehicle = new THREE.Group()
    const isBus = index % 5 === 0
    vehicle.userData.speed = 3.8 + (index % 4) * 0.65
    vehicle.userData.direction = index % 2 === 0 ? 1 : -1
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(isBus ? 5.4 : 2.8, isBus ? 1.45 : 0.82, 1.45),
      new THREE.MeshStandardMaterial({ color: colors[index % colors.length], roughness: 0.68 }),
    )
    body.position.y = isBus ? 1.3 : 0.92
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(isBus ? 4.5 : 1.45, isBus ? 0.7 : 0.56, 1.25),
      materials.glass,
    )
    cabin.position.y = isBus ? 1.8 : 1.37
    vehicle.add(body, cabin)
    vehicle.position.set(-46 + index * 10.2, 0, 46.1 + (index % 2) * 3.8)
    vehicles.push(vehicle)
    group.add(vehicle)
  }
  return { root: group, vehicles }
}

export function createGuangzhouWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = 'Guangzhou Theme World'

  const southBank = new THREE.Mesh(new THREE.BoxGeometry(100, 0.8, 74), materials.grass)
  southBank.name = '珠江南岸乐园场地'
  southBank.position.set(0, definition.environment.groundSurfaceY - 0.4, 13)
  const northBank = new THREE.Mesh(new THREE.BoxGeometry(100, 0.8, 14), materials.grass)
  northBank.name = '珠江北岸'
  northBank.position.set(0, definition.environment.groundSurfaceY - 0.4, -43)
  const river = register(
    new THREE.Mesh(new THREE.BoxGeometry(106, 0.55, 12), materials.river),
    'pearl-river',
  )
  river.name = '珠江水域'
  river.position.set(0, definition.environment.waterLevel, -30)

  const promenades = register(new THREE.Group(), 'pearl-river-promenades')
  promenades.name = '珠江两岸步道'
  for (const z of [-36.8, -23.2]) {
    const path = new THREE.Mesh(new THREE.BoxGeometry(100, 0.25, 2.2), materials.promenade)
    path.position.set(0, definition.environment.groundSurfaceY + 0.1, z)
    promenades.add(path)
  }

  const tower = createCantonTower(definition)
  const skyline = createSkyline()
  const vegetation = createVegetation()
  const lighting = createRiversideLighting()
  const watercraft = createPearlRiverWatercraft()
  const entrance = createEntrance()
  const traffic = createTraffic()
  root.add(
    southBank,
    northBank,
    river,
    promenades,
    tower,
    skyline,
    vegetation,
    lighting,
    watercraft.root,
    entrance,
    traffic.root,
  )
  enableShadows(root)

  const seasonalMaterials: readonly THREE.MeshStandardMaterial[] = [
    materials.grass,
    materials.foliage,
    materials.shrub,
    materials.kapok,
  ]

  return {
    root,
    seasonalMaterials,
    update(elapsedGameSeconds) {
      river.material.opacity = 0.86 + Math.sin(elapsedGameSeconds * 0.55) * 0.04
      tower.rotation.y = Math.sin(elapsedGameSeconds * 0.05) * 0.015
      for (const [index, boat] of watercraft.craft.entries()) {
        boat.root.position.x =
          THREE.MathUtils.euclideanModulo(elapsedGameSeconds * boat.speed + boat.phase, 116) - 58
        boat.root.position.z = boat.baseZ + Math.sin(elapsedGameSeconds * 0.34 + index) * 0.24
        boat.root.position.y = 0.05 + Math.sin(elapsedGameSeconds * 1.1 + index) * 0.04
      }
      for (const vehicle of traffic.vehicles) {
        const direction = vehicle.userData.direction as number
        const speed = vehicle.userData.speed as number
        vehicle.position.x =
          THREE.MathUtils.euclideanModulo(
            elapsedGameSeconds * speed * direction + vehicle.id * 9 + 56,
            112,
          ) - 56
        vehicle.rotation.y = direction < 0 ? Math.PI : 0
      }
    },
    dispose() {
      root.removeFromParent()
      root.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose()
          if (!Object.values(materials).includes(child.material as never)) {
            const childMaterials = Array.isArray(child.material) ? child.material : [child.material]
            childMaterials.forEach((material) => material.dispose())
          }
        }
      })
      Object.values(materials).forEach((material) => material.dispose())
    },
  }
}
