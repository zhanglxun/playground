import * as THREE from 'three'

import type { WorldDefinition, WorldRuntime } from '../types'
import { createOperaHouseModel, type OperaHouseModel } from './opera/createOperaHouseModel'

const sharedMaterials = {
  grass: new THREE.MeshStandardMaterial({ color: 0x8dcc78, roughness: 0.95 }),
  sand: new THREE.MeshStandardMaterial({ color: 0xf2d28c, roughness: 1 }),
  water: new THREE.MeshStandardMaterial({
    color: 0x3caed1,
    roughness: 0.28,
    metalness: 0.08,
    transparent: true,
    opacity: 0.88,
  }),
  concrete: new THREE.MeshStandardMaterial({ color: 0xd9e2e5, roughness: 0.8 }),
  darkSteel: new THREE.MeshStandardMaterial({ color: 0x324d5c, roughness: 0.55 }),
  operaShell: new THREE.MeshStandardMaterial({ color: 0xfffbdf, roughness: 0.6 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x79a9ba, roughness: 0.45, metalness: 0.08 }),
  sandstone: new THREE.MeshStandardMaterial({ color: 0xb8aa8c, roughness: 0.9 }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x8a5a3b, roughness: 1 }),
  paleTrunk: new THREE.MeshStandardMaterial({ color: 0xc4b49b, roughness: 1 }),
  bottlebrush: new THREE.MeshStandardMaterial({ color: 0xd95143, roughness: 0.86 }),
  shrub: new THREE.MeshStandardMaterial({ color: 0x60a766, roughness: 1 }),
  lamp: new THREE.MeshStandardMaterial({
    color: 0x263f4c,
    emissive: 0x07121a,
    emissiveIntensity: 0.16,
    metalness: 0.62,
    roughness: 0.38,
  }),
  lampShade: new THREE.MeshStandardMaterial({
    color: 0x1b2e38,
    emissive: 0x08131a,
    emissiveIntensity: 0.1,
    metalness: 0.72,
    roughness: 0.3,
  }),
  lampGlow: new THREE.MeshStandardMaterial({
    color: 0xffffdc,
    emissive: 0xffad42,
    emissiveIntensity: 1.9,
    roughness: 0.22,
  }),
  lampReflector: new THREE.MeshStandardMaterial({
    color: 0xffd99b,
    emissive: 0xff963b,
    emissiveIntensity: 0.95,
    roughness: 0.28,
  }),
  foliage: [0x3c9a5f, 0x50ad68, 0x2f8858].map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.95 }),
  ),
}

function enableShadows(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true
      child.receiveShadow = true
    }
  })
}

function registerSceneElement<T extends THREE.Object3D>(element: T, sceneElementId: string): T {
  element.userData.sceneElementId = sceneElementId
  return element
}

// The refined, procedural Opera House (img2threejs methodology) is authored at a
// ~50-unit preview scale; this shrinks it to sit alongside the 38-unit bridge and
// the park without overpowering them — footprint ≈ 19 × 12, apex ≈ 8.5 tall.
const OPERA_SCALE = 0.38

function createOperaHouse(): OperaHouseModel {
  const model = createOperaHouseModel({ scale: OPERA_SCALE })
  model.group.position.set(-38, 0, -36)
  model.group.rotation.y = 0.18
  registerSceneElement(model.group, 'sydney-opera-house')
  return model
}

function createHarbourBridge(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'Sydney Harbour Bridge'

  const deck = new THREE.Mesh(new THREE.BoxGeometry(38, 1.2, 4), sharedMaterials.darkSteel)
  deck.position.y = 1.2
  group.add(deck)

  const archHeightAt = (x: number): number => 6 + 13 * (1 - (Math.abs(x) / 19) ** 1.7)
  for (const z of [-2.25, 2.25]) {
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-19, 6, z),
      new THREE.Vector3(-10, 15, z),
      new THREE.Vector3(0, 19, z),
      new THREE.Vector3(10, 15, z),
      new THREE.Vector3(19, 6, z),
    ])
    group.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(archCurve, 32, 0.55, 6, false),
        sharedMaterials.darkSteel,
      ),
    )
  }

  for (let x = -15; x <= 15; x += 5) {
    const height = archHeightAt(x) - 1.9
    const hanger = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, height, 5),
      sharedMaterials.darkSteel,
    )
    hanger.position.set(x, 1.9 + height / 2, 0)
    group.add(hanger)

    const crossBeam = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.32, 5),
      sharedMaterials.darkSteel,
    )
    crossBeam.position.set(x, archHeightAt(x), 0)
    group.add(crossBeam)
  }

  for (const x of [-17, 17]) {
    for (const z of [-2.4, 2.4]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(3.2, 9.5, 3.2), sharedMaterials.concrete)
      tower.position.set(x, 5, z)
      group.add(tower)
      const cap = new THREE.Mesh(new THREE.ConeGeometry(2.35, 1.8, 4), sharedMaterials.sandstone)
      cap.position.set(x, 10.65, z)
      cap.rotation.y = Math.PI / 4
      group.add(cap)
    }
  }

  group.position.set(24, 0, -62)
  enableShadows(group)
  return registerSceneElement(group, 'sydney-harbour-bridge')
}

function createSkyline(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'Sydney Skyline'
  const colors = [0x8aa6b3, 0xb3c7ce, 0x7694a3, 0xd2dee1, 0x6f8794]

  for (let index = 0; index < 34; index += 1) {
    const width = 3.3 + (index % 3) * 1.05
    const height = 7 + ((index * 11) % 22)
    const depth = 3.8 + (index % 2) * 1.4
    const material = new THREE.MeshStandardMaterial({
      color: colors[index % colors.length],
      roughness: 0.85,
    })
    const building = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
    building.position.set(-76 + (index % 17) * 9.5, height / 2, -82 - Math.floor(index / 17) * 9)
    building.castShadow = true
    building.receiveShadow = true
    group.add(building)
  }

  // A compact Sydney Tower silhouette anchors the otherwise abstract skyline.
  const tower = new THREE.Group()
  tower.name = 'Sydney Tower'
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 1.1, 28, 8),
    sharedMaterials.concrete,
  )
  shaft.position.y = 14
  const observation = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 3.5, 3.2, 12),
    sharedMaterials.sandstone,
  )
  observation.position.y = 28
  const spire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.3, 10, 6),
    sharedMaterials.darkSteel,
  )
  spire.position.y = 34.5
  tower.position.set(45, 0, -35)
  tower.add(shaft, observation, spire)
  registerSceneElement(tower, 'sydney-tower')
  group.add(tower)

  return registerSceneElement(group, 'sydney-skyline')
}

type SydneyPlantKind = 'eucalyptus' | 'palm' | 'norfolk-pine' | 'bottlebrush'

function createSydneyPlant(
  x: number,
  z: number,
  scale: number,
  kind: SydneyPlantKind,
  materialIndex: number,
): THREE.Group {
  const tree = new THREE.Group()
  tree.userData.plantKind = kind
  const foliage = sharedMaterials.foliage[materialIndex % sharedMaterials.foliage.length]
  const trunkHeight = (kind === 'norfolk-pine' ? 6.2 : kind === 'palm' ? 5.2 : 4.2) * scale
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2 * scale, 0.42 * scale, trunkHeight, 6),
    kind === 'eucalyptus' ? sharedMaterials.paleTrunk : sharedMaterials.trunk,
  )
  trunk.position.y = trunkHeight / 2
  tree.add(trunk)

  if (kind === 'palm') {
    for (let leafIndex = 0; leafIndex < 7; leafIndex += 1) {
      const angle = (leafIndex / 7) * Math.PI * 2
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.58 * scale, 3.6 * scale, 4), foliage)
      leaf.position.set(
        Math.cos(angle) * 1.25 * scale,
        trunkHeight + 0.12,
        Math.sin(angle) * 1.25 * scale,
      )
      leaf.rotation.set(0, -angle, Math.PI / 2)
      tree.add(leaf)
    }
  } else if (kind === 'norfolk-pine') {
    for (let tier = 0; tier < 5; tier += 1) {
      const crown = new THREE.Mesh(
        new THREE.ConeGeometry((2.1 - tier * 0.28) * scale, 2.6 * scale, 7),
        foliage,
      )
      crown.position.y = 2.4 * scale + tier * 1.08 * scale
      tree.add(crown)
    }
  } else {
    const crownCount = kind === 'eucalyptus' ? 3 : 4
    for (let crownIndex = 0; crownIndex < crownCount; crownIndex += 1) {
      const angle = (crownIndex / crownCount) * Math.PI * 2
      const crown = new THREE.Mesh(
        new THREE.IcosahedronGeometry((kind === 'eucalyptus' ? 1.35 : 1.15) * scale, 0),
        foliage,
      )
      crown.scale.set(1.15, kind === 'eucalyptus' ? 0.72 : 0.9, 0.92)
      crown.position.set(
        Math.cos(angle) * 0.65 * scale,
        trunkHeight + (crownIndex % 2) * 0.45,
        Math.sin(angle) * 0.55 * scale,
      )
      tree.add(crown)
      if (kind === 'bottlebrush') {
        const flowers = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.29 * scale, 0),
          sharedMaterials.bottlebrush,
        )
        flowers.position.copy(crown.position).add(new THREE.Vector3(0.35, 0.35, 0.2))
        tree.add(flowers)
      }
    }
  }
  tree.position.set(x, 0, z)
  enableShadows(tree)
  return tree
}

function createTrees(): THREE.Group {
  const group = new THREE.Group()
  const kinds: SydneyPlantKind[] = ['eucalyptus', 'palm', 'norfolk-pine', 'bottlebrush']
  for (let index = 0; index < 52; index += 1) {
    const angle = (index / 52) * Math.PI * 2 + (index % 3) * 0.025
    const radius = 44 + (index % 5) * 2.65
    const x = Math.cos(angle) * radius
    const z = Math.sin(angle) * radius
    const scale = 0.62 + (index % 7) * 0.085
    group.add(createSydneyPlant(x, z, scale, kinds[index % kinds.length]!, index))
  }

  for (let index = 0; index < 36; index += 1) {
    const shrub = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.42 + (index % 4) * 0.11, 0),
      index % 6 === 0 ? sharedMaterials.bottlebrush : sharedMaterials.shrub,
    )
    const edge = index % 4
    const offset = -38 + (index % 9) * 9.5
    shrub.position.set(
      edge < 2 ? offset : edge === 2 ? -40 : 40,
      0.72,
      edge < 2 ? (edge === 0 ? -28.5 : 28.5) : offset * 0.72,
    )
    shrub.scale.y = 0.72
    group.add(shrub)
  }

  group.userData.isSwayGroup = true
  return registerSceneElement(group, 'sydney-vegetation')
}

function createParkLighting(): THREE.Group {
  const group = registerSceneElement(new THREE.Group(), 'sydney-park-lighting')
  group.name = 'Sydney Park Promenade Lighting'
  const lampPositions: Array<readonly [number, number]> = []
  for (let x = -34; x <= 34; x += 11.3) {
    lampPositions.push([x, -27], [x, 27])
  }
  for (let z = -17; z <= 17; z += 11.3) {
    lampPositions.push([-38, z], [38, z])
  }
  for (const [x, z] of lampPositions) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 4.8, 6), sharedMaterials.lamp)
    pole.position.set(x, 2.85, z)
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.58, 0.26, 8),
      sharedMaterials.lampShade,
    )
    shade.position.set(x, 5.18, z)
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.32, 8), sharedMaterials.lampShade)
    cap.position.set(x, 5.47, z)
    const reflector = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.46, 0.1, 8),
      sharedMaterials.lampReflector,
    )
    reflector.userData.isStreetlightGlowSurface = true
    reflector.position.set(x, 5.02, z)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 6), sharedMaterials.lampGlow)
    bulb.userData.isLampBulb = true
    bulb.position.set(x, 4.9, z)
    group.add(pole, shade, cap, reflector, bulb)
  }
  return group
}

interface HarbourTraffic {
  root: THREE.Group
  vehicles: THREE.Group[]
}

function createHarbourTraffic(): HarbourTraffic {
  const root = new THREE.Group()
  root.name = 'Harbour Perimeter Traffic'
  const asphalt = new THREE.MeshStandardMaterial({ color: 0x4c5962, roughness: 0.95 })
  const marking = new THREE.MeshStandardMaterial({ color: 0xf7d76d, roughness: 0.8 })
  const addRoadSegment = (width: number, x: number, y = 0.1, rotationZ = 0): void => {
    const road = new THREE.Mesh(new THREE.BoxGeometry(width, 0.25, 7), asphalt)
    road.position.set(x, y, -62)
    road.rotation.z = rotationZ
    const centreLine = new THREE.Mesh(new THREE.BoxGeometry(width, 0.05, 0.18), marking)
    centreLine.position.set(x, y + 0.15, -62)
    centreLine.rotation.z = rotationZ
    root.add(road, centreLine)
  }
  addRoadSegment(62, -34)
  addRoadSegment(8, 1, 1, 0.19)
  addRoadSegment(8, 47, 1, -0.19)
  addRoadSegment(14, 58)

  const vehicles: THREE.Group[] = []
  const colors = [0xe85d4a, 0x4f86d9, 0xf2c94c, 0xf4f1e8, 0x52a66f]
  for (let index = 0; index < 8; index += 1) {
    const vehicle = new THREE.Group()
    vehicle.userData.speed = 4.5 + (index % 3) * 1.2
    vehicle.userData.direction = index % 2 === 0 ? 1 : -1
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(index % 4 === 0 ? 3.4 : 2.4, 0.85, 1.35),
      new THREE.MeshStandardMaterial({
        color: colors[index % colors.length],
        roughness: 0.65,
      }),
    )
    body.position.y = 0.72
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(index % 4 === 0 ? 1.8 : 1.25, 0.62, 1.15),
      sharedMaterials.glass,
    )
    cabin.position.set(index % 4 === 0 ? -0.3 : 0, 1.38, 0)
    vehicle.add(body, cabin)
    vehicle.position.set(-55 + index * 15, 0.22, -60.3 - (index % 2) * 3.4)
    enableShadows(vehicle)
    vehicles.push(vehicle)
    root.add(vehicle)
  }
  return { root: registerSceneElement(root, 'harbour-traffic'), vehicles }
}

export function createSydneyWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = 'Sydney World'

  const water = new THREE.Mesh(new THREE.PlaneGeometry(260, 220), sharedMaterials.water)
  registerSceneElement(water, 'sydney-harbour-water')
  water.rotation.x = -Math.PI / 2
  water.position.set(0, definition.environment.waterLevel, -38)
  water.receiveShadow = true

  const island = new THREE.Mesh(new THREE.BoxGeometry(104, 1.4, 92), sharedMaterials.sand)
  island.position.y = -0.6
  island.receiveShadow = true

  const park = new THREE.Mesh(new THREE.BoxGeometry(96, 0.8, 84), sharedMaterials.grass)
  park.position.y = 0
  park.receiveShadow = true

  const pathMaterial = new THREE.MeshStandardMaterial({ color: 0xf2c87d, roughness: 1 })
  const path = new THREE.Group()
  path.name = 'Park Promenade'
  registerSceneElement(path, 'harbour-promenade')
  const promenadeParts = [
    { width: 80, depth: 4, x: 0, z: -27 },
    { width: 80, depth: 4, x: 0, z: 27 },
    { width: 4, depth: 58, x: -38, z: 0 },
    { width: 4, depth: 58, x: 38, z: 0 },
    { width: 4, depth: 12, x: -38, z: -33 },
  ]
  for (const part of promenadeParts) {
    const segment = new THREE.Mesh(
      new THREE.BoxGeometry(part.width, 0.12, part.depth),
      pathMaterial,
    )
    segment.position.set(part.x, 0.48, part.z)
    segment.receiveShadow = true
    path.add(segment)
  }

  const traffic = createHarbourTraffic()
  const opera = createOperaHouse()
  root.add(
    water,
    island,
    park,
    path,
    createParkLighting(),
    createTrees(),
    createSkyline(),
    opera.group,
    createHarbourBridge(),
    traffic.root,
  )
  const seasonalMaterials: readonly THREE.MeshStandardMaterial[] = [
    sharedMaterials.grass,
    sharedMaterials.shrub,
    ...sharedMaterials.foliage,
  ]

  return {
    root,
    seasonalMaterials,
    update(elapsedGameSeconds) {
      if (water.material instanceof THREE.MeshStandardMaterial) {
        water.material.opacity = 0.84 + Math.sin(elapsedGameSeconds * 0.7) * 0.035
      }
      for (const vehicle of traffic.vehicles) {
        const direction = vehicle.userData.direction as number
        const speed = vehicle.userData.speed as number
        vehicle.position.x =
          THREE.MathUtils.euclideanModulo(
            elapsedGameSeconds * speed * direction + vehicle.id * 13 + 65,
            130,
          ) - 65
        const x = vehicle.position.x
        vehicle.position.y =
          x >= 5 && x <= 43
            ? 1.8
            : x > -3 && x < 5
              ? 0.22 + ((x + 3) / 8) * 1.58
              : x > 43 && x < 51
                ? 1.8 - ((x - 43) / 8) * 1.58
                : 0.22
        vehicle.rotation.y = direction < 0 ? Math.PI : 0
      }
    },
    dispose() {
      opera.dispose()
      root.removeFromParent()
    },
  }
}
