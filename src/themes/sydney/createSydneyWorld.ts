import * as THREE from 'three'

import type { WorldDefinition, WorldRuntime } from '../types'
import { createLighthouseBeam } from '../shared/lighthouseBeam'
import { placeLandmark } from '../shared/landmarkPlacement'
import {
  BOARDWALK_RAILING_LENGTH,
  createInstancedBoardwalkRailing,
  type BoardwalkRailingPlacement,
} from './harbourKit/harbourKitModels'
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
  // P1.5 colourful grove: three muted seasonal accent crowns — kept close in
  // value to the existing greens so a handful of them read as accents rather
  // than tipping the park into candy-saturated colour.
  blossomPink: new THREE.MeshStandardMaterial({ color: 0xe4a3c1, roughness: 0.88 }),
  autumnYellow: new THREE.MeshStandardMaterial({ color: 0xd9b054, roughness: 0.88 }),
  autumnOrange: new THREE.MeshStandardMaterial({ color: 0xc97a44, roughness: 0.88 }),
  flowerWhite: new THREE.MeshStandardMaterial({ color: 0xf1ede0, roughness: 0.82 }),
  spireConifer: new THREE.MeshStandardMaterial({ color: 0x2f5f45, roughness: 0.92 }),
  groundCover: new THREE.MeshStandardMaterial({ color: 0x7fa15c, roughness: 1 }),
  // Lighthouse-only materials: banded masonry, gallery ironwork, the
  // emissive lantern room and a cheap translucent stand-in for a light beam
  // — no extra real-time light or shadow-casting geometry.
  lighthouseBandLight: new THREE.MeshStandardMaterial({ color: 0xf2ede0, roughness: 0.78 }),
  lighthouseBandDark: new THREE.MeshStandardMaterial({ color: 0xb8493c, roughness: 0.7 }),
  lighthouseIronwork: new THREE.MeshStandardMaterial({
    color: 0x3a4148,
    roughness: 0.5,
    metalness: 0.4,
  }),
  lighthouseLantern: new THREE.MeshStandardMaterial({
    color: 0xfff0bf,
    emissive: 0xffb347,
    emissiveIntensity: 1.3,
    roughness: 0.28,
    transparent: true,
    opacity: 0.92,
  }),
  lighthouseRoof: new THREE.MeshStandardMaterial({
    color: 0x2b3238,
    roughness: 0.6,
    metalness: 0.3,
  }),
  lighthouseBeam: new THREE.MeshStandardMaterial({
    color: 0xfff6d8,
    emissive: 0xffdf9b,
    emissiveIntensity: 0.7,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  }),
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

// The silhouette-only Opera House is authored at a 50-unit preview scale;
// keep its park footprint at 19 × 12, with the apex about 7.4 units tall.
const OPERA_SCALE = 0.38

function createOperaHouse(definition: Readonly<WorldDefinition>): OperaHouseModel {
  const model = createOperaHouseModel({ scale: OPERA_SCALE })
  placeLandmark(model.group, definition, 'sydney-opera-house')
  return model
}

function createHarbourBridge(definition: Readonly<WorldDefinition>): THREE.Group {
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

  enableShadows(group)
  return placeLandmark(group, definition, 'sydney-harbour-bridge')
}

function createSkyline(definition: Readonly<WorldDefinition>): THREE.Group {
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
  tower.add(shaft, observation, spire)
  placeLandmark(tower, definition, 'sydney-tower')
  group.add(tower)

  return registerSceneElement(group, 'sydney-skyline')
}

/**
 * P1.5 coastal background landmark: a small headland lighthouse east of
 * Sydney Tower, well outside the buildable grid (`buildableHalfWidth: 48`
 * puts the playable edge at world x ±48; this sits at x 68) so it never
 * takes a cell or changes the entrance/economy logic — it is pure backdrop.
 *
 * Kept deliberately short (~13 world units to the finial, versus Sydney
 * Tower's 34.5-unit spire) so it reads as scenery behind the player's own
 * Ferris wheel and observation tower rather than competing with them.
 */
function createLighthouse(waterLevel: number, definition: Readonly<WorldDefinition>): THREE.Group {
  const group = new THREE.Group()
  group.name = 'Sydney Coastal Lighthouse'

  // The rock outcrop the tower stands on.
  const outcrop = new THREE.Mesh(new THREE.DodecahedronGeometry(3, 0), sharedMaterials.rock)
  outcrop.scale.set(1.3, 0.5, 1.1)
  outcrop.position.y = 0.55
  group.add(outcrop)

  // Segmented, tapering body: alternating light/dark bands narrowing toward
  // the gallery — the classic striped lighthouse silhouette, built from the
  // same tapered-cylinder approach as every other tower in this file.
  const bands = [
    {
      height: 3.2,
      radiusBottom: 2,
      radiusTop: 1.76,
      material: sharedMaterials.lighthouseBandLight,
    },
    {
      height: 3,
      radiusBottom: 1.76,
      radiusTop: 1.52,
      material: sharedMaterials.lighthouseBandDark,
    },
    {
      height: 2.8,
      radiusBottom: 1.52,
      radiusTop: 1.28,
      material: sharedMaterials.lighthouseBandLight,
    },
    {
      height: 2.4,
      radiusBottom: 1.28,
      radiusTop: 1.05,
      material: sharedMaterials.lighthouseBandDark,
    },
  ]
  let shaftTop = 1.3
  for (const band of bands) {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(band.radiusTop, band.radiusBottom, band.height, 10),
      band.material,
    )
    shaft.position.y = shaftTop + band.height / 2
    group.add(shaft)
    shaftTop += band.height
  }

  // Observation gallery: a ring platform and an open-topped railing band.
  const galleryFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(1.45, 1.45, 0.2, 12),
    sharedMaterials.lighthouseIronwork,
  )
  galleryFloor.position.y = shaftTop + 0.1
  group.add(galleryFloor)
  const railing = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 1.4, 0.5, 12, 1, true),
    sharedMaterials.lighthouseIronwork,
  )
  railing.position.y = shaftTop + 0.45
  group.add(railing)
  shaftTop += 0.7

  // Lantern room: the glazed, emissive drum that holds the light.
  const lantern = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 1.5, 10),
    sharedMaterials.lighthouseLantern,
  )
  lantern.userData.isLighthouseLantern = true
  lantern.position.y = shaftTop + 0.75
  group.add(lantern)
  const lanternFrame = new THREE.Mesh(
    new THREE.CylinderGeometry(1.06, 1.06, 0.14, 10),
    sharedMaterials.lighthouseIronwork,
  )
  lanternFrame.position.y = shaftTop + 1.57
  group.add(lanternFrame)
  shaftTop += 1.5

  // Domed roof cap and finial.
  const dome = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.2, 10), sharedMaterials.lighthouseRoof)
  dome.position.y = shaftTop + 0.8
  group.add(dome)
  const finial = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 8, 6),
    sharedMaterials.lighthouseIronwork,
  )
  finial.position.y = shaftTop + 1.45
  group.add(finial)

  // Low-cost light beam via the shared builder (see `lighthouseBeam.ts`) —
  // long and fanned out enough to visibly sweep across the harbour and reach
  // the shoreline/promenade. The lighthouse sits at world x=68, well past
  // the buildable island's edge (half-width 48), so a beam short enough to
  // fit in local coordinates by eye used to read as cut off in mid-water
  // before it reached anything.
  const beamOriginHeight = shaftTop + 0.05
  const beam = createLighthouseBeam({
    material: sharedMaterials.lighthouseBeam,
    length: 70,
    farRadius: 6,
    originHeight: beamOriginHeight,
    groundY: waterLevel,
  })
  beam.position.y = beamOriginHeight
  beam.userData.isLighthouseBeam = true
  group.add(beam)

  enableShadows(group)
  // `enableShadows` unconditionally turns shadows on for every mesh it
  // walks, overriding the beam's own `castShadow = false` — a thin
  // translucent cone casting a solid shadow reads as a dark blade in the
  // air, not a beam of light.
  beam.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return
    child.castShadow = false
    child.receiveShadow = false
  })
  // East headland, well past the buildable grid and clear of the tower,
  // bridge and skyline — see the note above.
  return placeLandmark(group, definition, 'sydney-lighthouse')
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
    // This ring palm otherwise grows through the Opera House at (-38, -36).
    // Move the whole placement west of the podium, including its spreading fronds.
    const besideOpera = index === 37
    treePlacements[kind].push({
      x: besideOpera ? -54 : Math.cos(angle) * radius,
      z: besideOpera ? -36 : Math.sin(angle) * radius,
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

type GroveTreeColor = 'blossom-pink' | 'autumn-yellow' | 'autumn-orange'

interface GroveTreePlacement extends PlantPlacement {
  color: GroveTreeColor
}

/**
 * P1.5 multi-colour tree library: round-crown blossom/autumn trees in three
 * accent colours (the "圆冠阔叶树" silhouette carrying the 粉花/黄叶/橙叶
 * variants), a spire-conifer windbreak, and a low shrub / flower-ball /
 * ground-cover / rock layer — all six silhouette layers from the plan.
 *
 * Placed in four distinct bands (promenade edge, building forecourt, coast
 * headland, background windbreak) rather than scattered evenly, so it reads
 * as road/building-edge/coast/far layering instead of one more ring of trees
 * on top of `createTrees()`'s existing ring. Kept as its own scene element
 * (not folded into `sydney-vegetation`) so the existing four-species
 * inventory check in `sydneyTheme.test.ts` stays exact.
 */
function createColourfulGrove(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'Sydney Colourful Grove'

  const colors: readonly GroveTreeColor[] = ['blossom-pink', 'autumn-yellow', 'autumn-orange']
  const groveCanopyMaterial: Record<GroveTreeColor, THREE.MeshStandardMaterial> = {
    'blossom-pink': sharedMaterials.blossomPink,
    'autumn-yellow': sharedMaterials.autumnYellow,
    'autumn-orange': sharedMaterials.autumnOrange,
  }

  // --- Mid layer: round-crown colour trees along the promenade edge and the
  // Opera House / Sydney Tower forecourts. ---
  const trees: GroveTreePlacement[] = []
  const addTreeLine = (points: ReadonlyArray<readonly [number, number]>, seed: number): void => {
    points.forEach(([x, z], index) => {
      trees.push({
        x,
        z,
        scale: 0.76 + ((index + seed) % 4) * 0.09,
        rotation: (index * 0.83 + seed) % (Math.PI * 2),
        color: colors[(index + seed) % colors.length]!,
      })
    })
  }
  // Promenade accent line: fills the gap between the park path (z ±27) and
  // the outer ring in `createTrees()` (radius 48+), a band neither layer
  // already covers.
  for (let index = 0; index < 14; index += 1) {
    const offset = -30 + index * 4.6
    addTreeLine([[offset, -34.5]], index)
    addTreeLine([[offset, 34.5]], index + 1)
  }
  // Opera House forecourt edge (south of the house's own footprint).
  addTreeLine(
    [
      [-30, -22],
      [-26, -20],
      [-48, -26],
      [-52, -20],
    ],
    0,
  )
  // Sydney Tower base edge (clear of its protected 3×3 cell zone).
  addTreeLine(
    [
      [40, -28],
      [50, -30],
      [41, -42],
      [51, -40],
    ],
    1,
  )
  // Lighthouse headland (coast layer, around the lighthouse at (68, 0, -5)).
  addTreeLine(
    [
      [63, -2],
      [66, 3],
      [61, 6],
      [64, -9],
    ],
    2,
  )

  const trunkBatch = createVegetationBatch(
    sharedVegetationGeometries.trunk,
    sharedMaterials.trunk,
    trees,
    'canopy',
  )
  const trunkDummy = new THREE.Object3D()
  trees.forEach(({ x, z, scale, rotation }, index) => {
    trunkDummy.position.set(x, 2.1 * scale, z)
    trunkDummy.rotation.set(0, rotation, 0)
    trunkDummy.scale.set(scale, 4.2 * scale, scale)
    trunkDummy.updateMatrix()
    trunkBatch.setMatrixAt(index, trunkDummy.matrix)
  })
  trunkBatch.instanceMatrix.needsUpdate = true
  group.add(trunkBatch)

  colors.forEach((color) => {
    const batchTrees = trees.filter((tree) => tree.color === color)
    const canopyBatch = createVegetationBatch(
      sharedVegetationGeometries.canopy,
      groveCanopyMaterial[color],
      batchTrees,
      'canopy',
    )
    const dummy = new THREE.Object3D()
    batchTrees.forEach(({ x, z, scale, rotation }, index) => {
      dummy.position.set(x, 4.6 * scale, z)
      dummy.rotation.set(0, rotation, 0)
      dummy.scale.set(scale * 1.35, scale * 1.05, scale * 1.35)
      dummy.updateMatrix()
      canopyBatch.setMatrixAt(index, dummy.matrix)
    })
    canopyBatch.instanceMatrix.needsUpdate = true
    group.add(canopyBatch)
  })

  // --- High/background layer: spire conifers forming a windbreak between the
  // park's outer ring and the skyline (z -88 to -111), a gap neither existing
  // layer plants into. ---
  const spires: PlantPlacement[] = []
  for (let index = 0; index < 18; index += 1) {
    spires.push({
      x: -78 + index * 9.2 + (index % 3) * 1.4,
      z: -76 - (index % 2) * 3.2,
      scale: 0.85 + (index % 5) * 0.1,
      rotation: index * 0.6,
    })
  }
  const spireTrunkBatch = createVegetationBatch(
    sharedVegetationGeometries.trunk,
    sharedMaterials.trunk,
    spires,
    'canopy',
  )
  const spireTrunkDummy = new THREE.Object3D()
  spires.forEach(({ x, z, scale, rotation }, index) => {
    spireTrunkDummy.position.set(x, 1.3 * scale, z)
    spireTrunkDummy.rotation.set(0, rotation, 0)
    spireTrunkDummy.scale.set(scale * 0.8, 2.6 * scale, scale * 0.8)
    spireTrunkDummy.updateMatrix()
    spireTrunkBatch.setMatrixAt(index, spireTrunkDummy.matrix)
  })
  spireTrunkBatch.instanceMatrix.needsUpdate = true
  group.add(spireTrunkBatch)

  const spireCanopyBatch = createVegetationBatch(
    sharedVegetationGeometries.pineTier,
    sharedMaterials.spireConifer,
    spires,
    'canopy',
  )
  const spireCanopyDummy = new THREE.Object3D()
  spires.forEach(({ x, z, scale, rotation }, index) => {
    spireCanopyDummy.position.set(x, 6.2 * scale, z)
    spireCanopyDummy.rotation.set(0, rotation, 0)
    spireCanopyDummy.scale.set(scale * 1.3, scale * 7.2, scale * 1.3)
    spireCanopyDummy.updateMatrix()
    spireCanopyBatch.setMatrixAt(index, spireCanopyDummy.matrix)
  })
  spireCanopyBatch.instanceMatrix.needsUpdate = true
  group.add(spireCanopyBatch)

  // --- Low layer: shrubs, flower balls, ground cover and rock, clustered at
  // the lighthouse headland and the two building forecourts. ---
  const lowClusterCentres: ReadonlyArray<readonly [number, number]> = [
    [64, 0],
    [-32, -26],
    [45, -32],
  ]
  const shrubs: PlantPlacement[] = []
  const flowerBalls: PlantPlacement[] = []
  const groundCover: PlantPlacement[] = []
  const rocks: PlantPlacement[] = []
  lowClusterCentres.forEach(([cx, cz], clusterIndex) => {
    for (let index = 0; index < 6; index += 1) {
      const angle = (index / 6) * Math.PI * 2 + clusterIndex
      shrubs.push({
        x: cx + Math.cos(angle) * 2.6,
        z: cz + Math.sin(angle) * 2.2,
        scale: 0.4 + (index % 3) * 0.08,
        rotation: angle,
      })
    }
    for (let index = 0; index < 4; index += 1) {
      const angle = (index / 4) * Math.PI * 2 + clusterIndex * 0.6
      flowerBalls.push({
        x: cx + Math.cos(angle) * 1.5,
        z: cz + Math.sin(angle) * 1.3,
        scale: 0.2,
        rotation: angle,
      })
    }
    for (let index = 0; index < 5; index += 1) {
      const angle = (index / 5) * Math.PI * 2 + clusterIndex * 0.3
      groundCover.push({
        x: cx + Math.cos(angle) * 3.4,
        z: cz + Math.sin(angle) * 2.9,
        scale: 0.5 + (index % 2) * 0.15,
        rotation: angle,
      })
    }
    rocks.push(
      { x: cx + 1.8, z: cz - 1.4, scale: 0.5, rotation: clusterIndex },
      { x: cx - 2.1, z: cz + 1.1, scale: 0.36, rotation: clusterIndex + 1 },
    )
  })

  const shrubBatch = createVegetationBatch(
    sharedVegetationGeometries.shrub,
    sharedMaterials.shrub,
    shrubs,
    'understory',
  )
  const shrubDummy = new THREE.Object3D()
  shrubs.forEach(({ x, z, scale, rotation }, index) => {
    shrubDummy.position.set(x, 0.55 * scale, z)
    shrubDummy.rotation.set(0, rotation, 0)
    shrubDummy.scale.set(scale * 1.3, scale * 0.85, scale)
    shrubDummy.updateMatrix()
    shrubBatch.setMatrixAt(index, shrubDummy.matrix)
  })
  shrubBatch.instanceMatrix.needsUpdate = true
  group.add(shrubBatch)

  const flowerBallMaterials = [
    sharedMaterials.blossomPink,
    sharedMaterials.autumnYellow,
    sharedMaterials.flowerWhite,
  ]
  flowerBallMaterials.forEach((material, colorIndex) => {
    const balls = flowerBalls.filter(
      (_, index) => index % flowerBallMaterials.length === colorIndex,
    )
    const batch = createVegetationBatch(
      sharedVegetationGeometries.flower,
      material,
      balls,
      'understory',
    )
    const dummy = new THREE.Object3D()
    balls.forEach(({ x, z, scale, rotation }, index) => {
      dummy.position.set(x, 0.32, z)
      dummy.rotation.set(0, rotation, 0)
      dummy.scale.setScalar(scale)
      dummy.updateMatrix()
      batch.setMatrixAt(index, dummy.matrix)
    })
    batch.instanceMatrix.needsUpdate = true
    group.add(batch)
  })

  const groundCoverBatch = createVegetationBatch(
    sharedVegetationGeometries.shrub,
    sharedMaterials.groundCover,
    groundCover,
    'understory',
  )
  const groundCoverDummy = new THREE.Object3D()
  groundCover.forEach(({ x, z, scale, rotation }, index) => {
    groundCoverDummy.position.set(x, 0.1 * scale, z)
    groundCoverDummy.rotation.set(0, rotation, 0)
    groundCoverDummy.scale.set(scale * 1.6, scale * 0.28, scale * 1.4)
    groundCoverDummy.updateMatrix()
    groundCoverBatch.setMatrixAt(index, groundCoverDummy.matrix)
  })
  groundCoverBatch.instanceMatrix.needsUpdate = true
  group.add(groundCoverBatch)

  const rockBatch = createVegetationBatch(
    sharedVegetationGeometries.rock,
    sharedMaterials.rock,
    rocks,
    'understory',
  )
  const rockDummy = new THREE.Object3D()
  rocks.forEach(({ x, z, scale, rotation }, index) => {
    rockDummy.position.set(x, scale * 0.6, z)
    rockDummy.rotation.set(0.1, rotation, 0.06)
    rockDummy.scale.set(scale * 1.2, scale * 0.8, scale)
    rockDummy.updateMatrix()
    rockBatch.setMatrixAt(index, rockDummy.matrix)
  })
  rockBatch.instanceMatrix.needsUpdate = true
  group.add(rockBatch)

  group.userData.isSwayGroup = true
  return registerSceneElement(group, 'sydney-colourful-grove')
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

const ISLAND_WIDTH = 104
const ISLAND_HEIGHT = 1.4
const ISLAND_DEPTH = 92
const ISLAND_CENTER_Y = -0.6
const PARK_WIDTH = 96
const WATERFRONT_RAILING_EDGE_INSET = 0.8

/**
 * 沿岛北侧临水沙滩圈（面向海港水面、歌剧院与海港大桥）摆放连续木栈道护栏。
 *
 * - 只沿北岸（z = -45.2，x ∈ [-48, +48]，24 段 × 4.0 = 96 单位）连续铺设，位于可建造草地
 *   （|z|≤42）之外、沙滩顶面（y = 0.1）之上且距临水边（z = -46）留 0.8 单位安全退距；
 *   同时避开歌剧院底座（z ≥ -43.75）与北侧外环树干。
 * - 不在东西两侧沙滩圈加护栏：东西两侧 x ≈ ±50..52 已有外环植被与多色树群的树干占位，
 *   在不移动既有植被的约束下，铺设连续护栏会与树干穿插。
 */
function buildNorthWaterfrontRailingPlacements(
  sandTopY: number,
  islandNorthZ: number,
): BoardwalkRailingPlacement[] {
  const segmentCount = Math.floor(PARK_WIDTH / BOARDWALK_RAILING_LENGTH)
  const startX = -(segmentCount * BOARDWALK_RAILING_LENGTH) / 2 + BOARDWALK_RAILING_LENGTH / 2
  const z = islandNorthZ + WATERFRONT_RAILING_EDGE_INSET
  return Array.from({ length: segmentCount }, (_, index) => ({
    x: startX + index * BOARDWALK_RAILING_LENGTH,
    y: sandTopY,
    z,
    rotationY: 0,
  }))
}

export function createSydneyWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = 'Sydney World'

  const water = new THREE.Mesh(new THREE.PlaneGeometry(260, 220), sharedMaterials.water)
  registerSceneElement(water, 'sydney-harbour-water')
  water.rotation.x = -Math.PI / 2
  water.position.set(0, definition.environment.waterLevel, -38)
  water.receiveShadow = true

  const island = new THREE.Mesh(
    new THREE.BoxGeometry(ISLAND_WIDTH, ISLAND_HEIGHT, ISLAND_DEPTH),
    sharedMaterials.sand,
  )
  island.name = 'Sydney Sand Island'
  island.position.y = ISLAND_CENTER_Y
  island.receiveShadow = true

  const sandTopY = island.position.y + ISLAND_HEIGHT / 2
  const islandNorthZ = -ISLAND_DEPTH / 2
  const waterfrontRailing = createInstancedBoardwalkRailing(
    buildNorthWaterfrontRailingPlacements(sandTopY, islandNorthZ),
  )
  registerSceneElement(waterfrontRailing.group, 'sydney-harbour-railing')

  const park = new THREE.Mesh(new THREE.BoxGeometry(PARK_WIDTH, 0.8, 84), sharedMaterials.grass)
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
  const opera = createOperaHouse(definition)
  const lighthouse = createLighthouse(definition.environment.waterLevel, definition)
  root.add(
    water,
    island,
    park,
    path,
    waterfrontRailing.group,
    createParkLighting(),
    createTrees(),
    createColourfulGrove(),
    createSkyline(definition),
    opera.group,
    createHarbourBridge(definition),
    traffic.root,
    lighthouse,
  )
  const lighthouseBeam = lighthouse.getObjectByProperty('name', 'Lighthouse Beam') as THREE.Group
  const lighthouseLantern = lighthouse.children.find(
    (child) => child.userData.isLighthouseLantern === true,
  ) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined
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

      // Lighthouse: a slow sweeping beam and a gentle lantern breathe — both
      // driven by the emissive material alone, no added light or shadow cost.
      if (lighthouseBeam) lighthouseBeam.rotation.y = elapsedGameSeconds * 0.35
      if (lighthouseLantern) {
        lighthouseLantern.material.emissiveIntensity =
          1.15 + Math.sin(elapsedGameSeconds * 0.9) * 0.25
      }
    },
    dispose() {
      waterfrontRailing.dispose()
      opera.dispose()
      root.removeFromParent()
    },
  }
}
