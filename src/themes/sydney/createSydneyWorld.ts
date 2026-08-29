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
  deepShrub: new THREE.MeshStandardMaterial({ color: 0x397950, roughness: 1 }),
  dryGrass: new THREE.MeshStandardMaterial({ color: 0x91a95d, roughness: 1 }),
  rock: new THREE.MeshStandardMaterial({ color: 0x80786c, roughness: 0.98 }),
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

const sharedVegetationGeometries = {
  trunk: new THREE.CylinderGeometry(0.24, 0.46, 1, 6),
  palmTrunk: new THREE.CylinderGeometry(0.18, 0.38, 1, 6),
  canopy: new THREE.IcosahedronGeometry(1, 0),
  pineTier: new THREE.ConeGeometry(1, 1, 7),
  palmFrond: new THREE.ConeGeometry(0.6, 1, 4),
  shrub: new THREE.IcosahedronGeometry(1, 0),
  rock: new THREE.DodecahedronGeometry(1, 0),
  flower: new THREE.IcosahedronGeometry(1, 0),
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
  const trussBeamGeometry = new THREE.BoxGeometry(1, 1, 1)
  const trussBaseY = 2.05
  const trussStations = [-15, -10, -5, 0, 5, 10, 15]

  const addTrussBeam = (
    feature: 'truss-vertical' | 'truss-diagonal' | 'deck-girder' | 'safety-rail',
    start: THREE.Vector3,
    end: THREE.Vector3,
    thickness: number,
  ): void => {
    const span = end.clone().sub(start)
    const beam = new THREE.Mesh(trussBeamGeometry, sharedMaterials.darkSteel)
    beam.scale.set(span.length(), thickness, thickness)
    beam.position.copy(start).add(end).multiplyScalar(0.5)
    beam.rotation.z = Math.atan2(span.y, span.x)
    beam.userData.bridgeFeature = feature
    group.add(beam)
  }

  const deck = new THREE.Mesh(new THREE.BoxGeometry(38, 1.2, 4), sharedMaterials.darkSteel)
  deck.position.y = 1.2
  deck.userData.bridgeFeature = 'deck'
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
    const arch = new THREE.Mesh(
      new THREE.TubeGeometry(archCurve, 32, 0.55, 6, false),
      sharedMaterials.darkSteel,
    )
    arch.userData.bridgeFeature = 'arch-rib'
    group.add(arch)

    for (const x of trussStations) {
      addTrussBeam(
        'truss-vertical',
        new THREE.Vector3(x, trussBaseY, z),
        new THREE.Vector3(x, archHeightAt(x), z),
        0.22,
      )
    }
    for (let index = 0; index < trussStations.length - 1; index += 1) {
      const left = trussStations[index]!
      const right = trussStations[index + 1]!
      addTrussBeam(
        'truss-diagonal',
        new THREE.Vector3(left, trussBaseY, z),
        new THREE.Vector3(right, archHeightAt(right), z),
        0.2,
      )
      addTrussBeam(
        'truss-diagonal',
        new THREE.Vector3(left, archHeightAt(left), z),
        new THREE.Vector3(right, trussBaseY, z),
        0.2,
      )
    }
    addTrussBeam(
      'deck-girder',
      new THREE.Vector3(-19, trussBaseY, z),
      new THREE.Vector3(19, trussBaseY, z),
      0.28,
    )
    addTrussBeam(
      'safety-rail',
      new THREE.Vector3(-18.5, 2.52, z),
      new THREE.Vector3(18.5, 2.52, z),
      0.14,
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
    crossBeam.userData.bridgeFeature = 'cross-brace'
    group.add(crossBeam)
  }

  for (const x of [-15, -10, -5, 0, 5, 10, 15]) {
    for (const z of [-2.25, 2.25]) {
      addTrussBeam(
        'safety-rail',
        new THREE.Vector3(x, 1.95, z),
        new THREE.Vector3(x, 2.52, z),
        0.12,
      )
    }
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
  const facadeMaterials = [0x4f6170, 0x675964, 0x796451, 0x56616a, 0x8a7059].map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 }),
  )
  const crownMaterial = new THREE.MeshStandardMaterial({ color: 0x403f49, roughness: 0.82 })
  const windowMaterials = [0xffbd68, 0xffd392].map(
    (color) =>
      new THREE.MeshStandardMaterial({
        color,
        emissive: 0x8f4b1c,
        emissiveIntensity: 0.75,
        roughness: 0.58,
      }),
  )
  const unitBox = new THREE.BoxGeometry(1, 1, 1)
  const roofGeometry = new THREE.ConeGeometry(1, 1, 4)

  type SkylineInstance = {
    x: number
    y: number
    z: number
    scaleX: number
    scaleY: number
    scaleZ: number
    rotationY?: number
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
    instances.forEach(({ x, y, z, scaleX, scaleY, scaleZ, rotationY = 0 }, index) => {
      dummy.position.set(x, y, z)
      dummy.rotation.set(0, rotationY, 0)
      dummy.scale.set(scaleX, scaleY, scaleZ)
      dummy.updateMatrix()
      batch.setMatrixAt(index, dummy.matrix)
    })
    batch.name = `Sydney Skyline ${feature}`
    batch.castShadow = true
    batch.receiveShadow = true
    batch.instanceMatrix.needsUpdate = true
    batch.userData.skylineFeature = feature
    batch.userData.instanceCount = instances.length
    group.add(batch)
  }

  const facadeInstances = facadeMaterials.map((): SkylineInstance[] => [])
  const setbackInstances: SkylineInstance[] = []
  const crownInstances: SkylineInstance[] = []
  const windowInstances = windowMaterials.map((): SkylineInstance[] => [])
  const rows = [
    { z: -111, count: 22, startX: -82, spacing: 7.75, scale: 0.72, baseHeight: 7 },
    { z: -100, count: 24, startX: -88, spacing: 7.55, scale: 0.84, baseHeight: 8 },
    { z: -88, count: 21, startX: -82, spacing: 8.15, scale: 1, baseHeight: 9 },
  ]
  const plans: BuildingPlan[] = []

  rows.forEach((row, layer) => {
    for (let index = 0; index < row.count; index += 1) {
      const variation = index * 7 + layer * 5
      const width = row.scale * (4.2 + (variation % 4) * 0.72)
      const depth = row.scale * (4.5 + ((variation * 3) % 3) * 0.86)
      const height = row.baseHeight + ((variation * 3) % 15) + (variation % 11 === 0 ? 8 : 0)
      const hasSetback = height >= 21 && variation % 2 === 0
      const hasCrown = hasSetback || variation % 3 !== 1
      plans.push({
        x: row.startX + index * row.spacing + ((index % 3) - 1) * 0.38,
        z: row.z + (index % 2) * 0.7,
        width,
        height,
        depth,
        facadeIndex: variation % facadeMaterials.length,
        layer,
        hasSetback,
        hasCrown,
      })
    }
  })

  plans.forEach((plan, index) => {
    facadeInstances[plan.facadeIndex]!.push({
      x: plan.x,
      y: plan.height / 2,
      z: plan.z,
      scaleX: plan.width,
      scaleY: plan.height,
      scaleZ: plan.depth,
    })

    const setbackHeight = plan.hasSetback ? 2.7 : 0
    if (plan.hasSetback) {
      setbackInstances.push({
        x: plan.x,
        y: plan.height + setbackHeight / 2,
        z: plan.z,
        scaleX: plan.width * 0.64,
        scaleY: setbackHeight,
        scaleZ: plan.depth * 0.64,
      })
    }
    if (plan.hasCrown) {
      crownInstances.push({
        x: plan.x,
        y: plan.height + setbackHeight + 0.68,
        z: plan.z,
        scaleX: plan.width * (plan.hasSetback ? 0.38 : 0.52),
        scaleY: 1.35 + (index % 2) * 0.3,
        scaleZ: plan.depth * (plan.hasSetback ? 0.38 : 0.52),
        rotationY: Math.PI / 4,
      })
    }

    const bandCount = plan.height >= 15 ? 2 : 1
    for (let band = 0; band < bandCount; band += 1) {
      if ((index + band + plan.layer) % 4 === 0) continue
      windowInstances[(index + band) % windowMaterials.length]!.push({
        x: plan.x,
        y: plan.height * (0.36 + band * 0.29),
        z: plan.z + plan.depth / 2 + 0.055,
        scaleX: plan.width * 0.72,
        scaleY: 0.24,
        scaleZ: 0.11,
      })
    }
  })

  facadeInstances.forEach((instances, index) => {
    addInstancedBatch('facades', unitBox, facadeMaterials[index]!, instances)
  })
  addInstancedBatch('setbacks', unitBox, crownMaterial, setbackInstances)
  addInstancedBatch('crowns', roofGeometry, crownMaterial, crownInstances)
  windowInstances.forEach((instances, index) => {
    addInstancedBatch('window-bands', unitBox, windowMaterials[index]!, instances)
  })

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

interface PlantPlacement {
  x: number
  z: number
  scale: number
  rotation: number
}

function createVegetationBatch(
  geometry: THREE.BufferGeometry,
  material: THREE.MeshStandardMaterial,
  placements: readonly PlantPlacement[],
  layer: 'canopy' | 'understory' | 'promenade',
  plantKind?: SydneyPlantKind,
): THREE.InstancedMesh {
  const batch = new THREE.InstancedMesh(geometry, material, placements.length)
  const dummy = new THREE.Object3D()
  placements.forEach(({ x, z, scale, rotation }, index) => {
    dummy.position.set(x, 0, z)
    dummy.rotation.set(0, rotation, 0)
    dummy.scale.setScalar(scale)
    dummy.updateMatrix()
    batch.setMatrixAt(index, dummy.matrix)
  })
  batch.instanceMatrix.needsUpdate = true
  batch.castShadow = true
  batch.receiveShadow = true
  batch.userData.landscapeLayer = layer
  if (plantKind) batch.userData.plantKind = plantKind
  return batch
}

function createTrees(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'Sydney Layered Planting'
  const kinds: readonly SydneyPlantKind[] = ['eucalyptus', 'palm', 'norfolk-pine', 'bottlebrush']
  const treePlacements: Record<SydneyPlantKind, PlantPlacement[]> = {
    eucalyptus: [],
    palm: [],
    'norfolk-pine': [],
    bottlebrush: [],
  }

  // The outer ring gives the default elevated view a varied harbour-side silhouette.
  for (let index = 0; index < 60; index += 1) {
    const angle = (index / 60) * Math.PI * 2 + (index % 3) * 0.035
    const radius = 48 + (index % 5) * 2.35
    const kind = kinds[index % kinds.length]!
    treePlacements[kind].push({
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      scale: 0.72 + (index % 6) * 0.1,
      rotation: angle + (index % 4) * 0.22,
    })
  }

  const addTrunks = (
    placements: readonly PlantPlacement[],
    material: THREE.MeshStandardMaterial,
    plantKind: SydneyPlantKind,
    height: number,
    geometry = sharedVegetationGeometries.trunk,
  ): void => {
    group.add(
      createVegetationBatch(
        geometry,
        material,
        placements.map(({ x, z, scale, rotation }) => ({
          x,
          z,
          scale,
          rotation,
        })),
        'canopy',
        plantKind,
      ),
    )
    const trunks = group.children.at(-1) as THREE.InstancedMesh
    const dummy = new THREE.Object3D()
    placements.forEach(({ x, z, scale, rotation }, index) => {
      dummy.position.set(x, (height * scale) / 2, z)
      dummy.rotation.set(0, rotation, 0)
      dummy.scale.set(scale, height * scale, scale)
      dummy.updateMatrix()
      trunks.setMatrixAt(index, dummy.matrix)
    })
    trunks.instanceMatrix.needsUpdate = true
  }

  const eucalyptus = treePlacements.eucalyptus
  addTrunks(eucalyptus, sharedMaterials.paleTrunk, 'eucalyptus', 5.2)
  sharedMaterials.foliage.forEach((material, colorIndex) => {
    const crowns = eucalyptus
      .flatMap(({ x, z, scale, rotation }, treeIndex) =>
        [0, 1, 2].map((crownIndex) => {
          const angle = rotation + (crownIndex / 3) * Math.PI * 2
          return {
            x: x + Math.cos(angle) * 0.72 * scale,
            z: z + Math.sin(angle) * 0.6 * scale,
            scale: (1.28 + (treeIndex % 2) * 0.12) * scale,
            rotation: crownIndex * 0.45,
            y: 5.0 * scale + (crownIndex % 2) * 0.55 * scale,
          }
        }),
      )
      .filter((_, index) => index % sharedMaterials.foliage.length === colorIndex)
    const batch = createVegetationBatch(
      sharedVegetationGeometries.canopy,
      material,
      crowns.map(({ x, z, scale, rotation }) => ({ x, z, scale, rotation })),
      'canopy',
      'eucalyptus',
    )
    const dummy = new THREE.Object3D()
    crowns.forEach(({ x, z, scale, rotation, y }, index) => {
      dummy.position.set(x, y, z)
      dummy.rotation.set(0, rotation, 0)
      dummy.scale.set(scale * 1.2, scale * 0.72, scale)
      dummy.updateMatrix()
      batch.setMatrixAt(index, dummy.matrix)
    })
    batch.instanceMatrix.needsUpdate = true
    group.add(batch)
  })

  const pines = treePlacements['norfolk-pine']
  addTrunks(pines, sharedMaterials.trunk, 'norfolk-pine', 7.2)
  const pineTiers = pines.flatMap(({ x, z, scale, rotation }) =>
    Array.from({ length: 5 }, (_, tier) => ({
      x,
      z,
      scale: scale * (2.15 - tier * 0.27),
      rotation,
      y: (2.45 + tier * 1.12) * scale,
      height: 2.75 * scale,
    })),
  )
  const pineBatch = createVegetationBatch(
    sharedVegetationGeometries.pineTier,
    sharedMaterials.foliage[2]!,
    pineTiers.map(({ x, z, scale, rotation }) => ({ x, z, scale, rotation })),
    'canopy',
    'norfolk-pine',
  )
  const pineDummy = new THREE.Object3D()
  pineTiers.forEach(({ x, z, scale, rotation, y, height }, index) => {
    pineDummy.position.set(x, y, z)
    pineDummy.rotation.set(0, rotation, 0)
    pineDummy.scale.set(scale, height, scale)
    pineDummy.updateMatrix()
    pineBatch.setMatrixAt(index, pineDummy.matrix)
  })
  pineBatch.instanceMatrix.needsUpdate = true
  group.add(pineBatch)

  const palms = treePlacements.palm
  addTrunks(palms, sharedMaterials.trunk, 'palm', 6.1, sharedVegetationGeometries.palmTrunk)
  const palmFronds = palms.flatMap(({ x, z, scale, rotation }) =>
    Array.from({ length: 7 }, (_, leafIndex) => {
      const angle = rotation + (leafIndex / 7) * Math.PI * 2
      return {
        x: x + Math.cos(angle) * 1.08 * scale,
        z: z + Math.sin(angle) * 1.08 * scale,
        scale: 3.25 * scale,
        rotation: angle,
        y: 6.1 * scale + 0.15,
      }
    }),
  )
  const palmBatch = createVegetationBatch(
    sharedVegetationGeometries.palmFrond,
    sharedMaterials.foliage[1]!,
    palmFronds.map(({ x, z, scale, rotation }) => ({ x, z, scale, rotation })),
    'canopy',
    'palm',
  )
  const palmDummy = new THREE.Object3D()
  palmFronds.forEach(({ x, z, scale, rotation, y }, index) => {
    palmDummy.position.set(x, y, z)
    palmDummy.rotation.set(0, -rotation, Math.PI / 2)
    palmDummy.scale.set(scale * 0.95, scale, scale)
    palmDummy.updateMatrix()
    palmBatch.setMatrixAt(index, palmDummy.matrix)
  })
  palmBatch.instanceMatrix.needsUpdate = true
  group.add(palmBatch)

  const bottlebrushes = treePlacements.bottlebrush
  addTrunks(bottlebrushes, sharedMaterials.trunk, 'bottlebrush', 4.7)
  const bottlebrushCrowns = bottlebrushes.flatMap(({ x, z, scale, rotation }) =>
    Array.from({ length: 4 }, (_, crownIndex) => {
      const angle = rotation + (crownIndex / 4) * Math.PI * 2
      return {
        x: x + Math.cos(angle) * 0.62 * scale,
        z: z + Math.sin(angle) * 0.52 * scale,
        scale: 1.05 * scale,
        rotation,
        y: 4.7 * scale + (crownIndex % 2) * 0.4,
      }
    }),
  )
  const bottlebrushBatch = createVegetationBatch(
    sharedVegetationGeometries.canopy,
    sharedMaterials.shrub,
    bottlebrushCrowns.map(({ x, z, scale, rotation }) => ({ x, z, scale, rotation })),
    'understory',
    'bottlebrush',
  )
  const bottlebrushDummy = new THREE.Object3D()
  bottlebrushCrowns.forEach(({ x, z, scale, rotation, y }, index) => {
    bottlebrushDummy.position.set(x, y, z)
    bottlebrushDummy.rotation.set(0, rotation, 0)
    bottlebrushDummy.scale.set(scale * 1.2, scale * 0.9, scale)
    bottlebrushDummy.updateMatrix()
    bottlebrushBatch.setMatrixAt(index, bottlebrushDummy.matrix)
  })
  bottlebrushBatch.instanceMatrix.needsUpdate = true
  group.add(bottlebrushBatch)

  const flowerCrowns = bottlebrushCrowns.filter((_, index) => index % 2 === 0)
  const flowerBatch = createVegetationBatch(
    sharedVegetationGeometries.flower,
    sharedMaterials.bottlebrush,
    flowerCrowns.map(({ x, z, rotation }) => ({ x: x + 0.32, z: z + 0.2, scale: 0.3, rotation })),
    'understory',
    'bottlebrush',
  )
  const flowerDummy = new THREE.Object3D()
  flowerCrowns.forEach(({ x, z, rotation, y }, index) => {
    flowerDummy.position.set(x + 0.32, y + 0.42, z + 0.2)
    flowerDummy.rotation.set(0, rotation, 0)
    flowerDummy.scale.setScalar(0.3)
    flowerDummy.updateMatrix()
    flowerBatch.setMatrixAt(index, flowerDummy.matrix)
  })
  flowerBatch.instanceMatrix.needsUpdate = true
  group.add(flowerBatch)

  // Keep the playable grass clear: all low planting lives beyond the promenade.
  const promenadePlanting: PlantPlacement[] = []
  for (let index = 0; index < 24; index += 1) {
    const offset = -33 + index * 2.9
    promenadePlanting.push(
      {
        x: offset,
        z: -31.2 - (index % 3) * 0.7,
        scale: 0.58 + (index % 4) * 0.09,
        rotation: index * 0.7,
      },
      {
        x: offset,
        z: 31.2 + (index % 3) * 0.7,
        scale: 0.54 + (index % 5) * 0.07,
        rotation: index * 0.53,
      },
    )
  }
  for (let index = 0; index < 16; index += 1) {
    const offset = -19 + index * 2.55
    promenadePlanting.push(
      {
        x: -43.2 - (index % 2) * 0.75,
        z: offset,
        scale: 0.62 + (index % 3) * 0.08,
        rotation: index * 0.6,
      },
      {
        x: 43.2 + (index % 2) * 0.75,
        z: offset,
        scale: 0.56 + (index % 4) * 0.07,
        rotation: index * 0.5,
      },
    )
  }
  for (const [material, offset] of [
    [sharedMaterials.deepShrub, 0],
    [sharedMaterials.shrub, 1],
    [sharedMaterials.dryGrass, 2],
  ] as const) {
    const shrubs = promenadePlanting.filter((_, index) => index % 3 === offset)
    const shrubBatch = createVegetationBatch(
      sharedVegetationGeometries.shrub,
      material,
      shrubs,
      'promenade',
    )
    const shrubDummy = new THREE.Object3D()
    shrubs.forEach(({ x, z, scale, rotation }, index) => {
      shrubDummy.position.set(x, 0.65 * scale, z)
      shrubDummy.rotation.set(0, rotation, 0)
      shrubDummy.scale.set(scale * 1.35, scale * 0.78, scale)
      shrubDummy.updateMatrix()
      shrubBatch.setMatrixAt(index, shrubDummy.matrix)
    })
    shrubBatch.instanceMatrix.needsUpdate = true
    group.add(shrubBatch)
  }

  const rocks = promenadePlanting.filter((_, index) => index % 5 === 0)
  const rockBatch = createVegetationBatch(
    sharedVegetationGeometries.rock,
    sharedMaterials.rock,
    rocks.map(({ x, z, rotation }, index) => ({
      x: x + (index % 2 === 0 ? 1.15 : -1.15),
      z: z + 0.5,
      scale: 0.32 + (index % 3) * 0.11,
      rotation,
    })),
    'promenade',
  )
  const rockDummy = new THREE.Object3D()
  rocks.forEach(({ x, z, rotation }, index) => {
    const scale = 0.32 + (index % 3) * 0.11
    rockDummy.position.set(x + (index % 2 === 0 ? 1.15 : -1.15), scale * 0.65, z + 0.5)
    rockDummy.rotation.set(0.12 * (index % 2), rotation, 0.08)
    rockDummy.scale.set(scale * 1.2, scale * 0.82, scale)
    rockDummy.updateMatrix()
    rockBatch.setMatrixAt(index, rockDummy.matrix)
  })
  rockBatch.instanceMatrix.needsUpdate = true
  group.add(rockBatch)

  const promenadeFlowers = promenadePlanting.filter((_, index) => index % 7 === 0)
  const promenadeFlowerBatch = createVegetationBatch(
    sharedVegetationGeometries.flower,
    sharedMaterials.bottlebrush,
    promenadeFlowers.map(({ x, z, rotation }) => ({
      x: x + 0.35,
      z: z - 0.4,
      scale: 0.16,
      rotation,
    })),
    'promenade',
  )
  const promenadeFlowerDummy = new THREE.Object3D()
  promenadeFlowers.forEach(({ x, z, rotation }, index) => {
    promenadeFlowerDummy.position.set(x + 0.35, 0.52 + (index % 2) * 0.1, z - 0.4)
    promenadeFlowerDummy.rotation.set(0, rotation, 0)
    promenadeFlowerDummy.scale.setScalar(0.16)
    promenadeFlowerDummy.updateMatrix()
    promenadeFlowerBatch.setMatrixAt(index, promenadeFlowerDummy.matrix)
  })
  promenadeFlowerBatch.instanceMatrix.needsUpdate = true
  group.add(promenadeFlowerBatch)

  group.userData.isSwayGroup = true
  group.userData.usesInstancedPlanting = true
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
