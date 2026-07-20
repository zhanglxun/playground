import * as THREE from 'three'

import { WORLD_CONFIG } from '../config/worldConfig'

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

function createOperaHouse(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'Sydney Opera House'

  const podium = new THREE.Mesh(new THREE.BoxGeometry(15, 1.3, 8), sharedMaterials.concrete)
  podium.position.y = 0.65
  group.add(podium)

  const sails = [
    { x: -4.7, z: -0.4, scale: 1, tilt: -0.34 },
    { x: -0.5, z: 0.5, scale: 1.28, tilt: -0.27 },
    { x: 4.3, z: 0.9, scale: 0.9, tilt: -0.21 },
    { x: 2.1, z: -2.1, scale: 0.68, tilt: -0.3 },
  ]

  for (const sail of sails) {
    // A low-segment spherical wedge reads much closer to Utzon's shell geometry
    // than a cone while retaining the deliberately faceted art direction.
    const shell = new THREE.SphereGeometry(4.8, 8, 5, 0, Math.PI, 0, Math.PI * 0.58)
    const mesh = new THREE.Mesh(shell, sharedMaterials.operaShell)
    mesh.position.set(sail.x, 2.1 + 2.1 * sail.scale, sail.z)
    mesh.rotation.set(0, -0.16, sail.tilt)
    mesh.scale.set(0.48 * sail.scale, 1.5 * sail.scale, 0.34 * sail.scale)
    group.add(mesh)
  }

  group.position.set(-29, 0, -22)
  group.rotation.y = -0.2
  enableShadows(group)
  return group
}

function createHarbourBridge(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'Sydney Harbour Bridge'

  const deck = new THREE.Mesh(new THREE.BoxGeometry(38, 1.2, 4), sharedMaterials.darkSteel)
  deck.position.y = 5.8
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
    const height = archHeightAt(x) - 6.4
    const hanger = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, height, 5),
      sharedMaterials.darkSteel,
    )
    hanger.position.set(x, 6.4 + height / 2, 0)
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

  group.position.set(17, 0, -32)
  group.rotation.y = 0.08
  enableShadows(group)
  return group
}

function createSkyline(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'Sydney Skyline'
  const colors = [0x8aa6b3, 0xb3c7ce, 0x7694a3, 0xd2dee1, 0x6f8794]

  for (let index = 0; index < 34; index += 1) {
    const angle = (index / 34) * Math.PI * 1.65 + 0.65
    const radius = 58 + ((index * 17) % 25)
    const width = 3.3 + (index % 3) * 1.05
    const height = 7 + ((index * 11) % 22)
    const depth = 3.8 + (index % 2) * 1.4
    const material = new THREE.MeshStandardMaterial({
      color: colors[index % colors.length],
      roughness: 0.85,
    })
    const building = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
    building.position.set(
      -12 + Math.cos(angle) * radius,
      height / 2,
      -48 + Math.sin(angle) * radius * 0.42,
    )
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
  tower.position.set(-57, 0, -63)
  tower.add(shaft, observation, spire)
  group.add(tower)

  return group
}

function createTrees(): THREE.Group {
  const group = new THREE.Group()
  const positions: Array<readonly [number, number]> = []
  for (let index = 0; index < 38; index += 1) {
    const angle = (index / 38) * Math.PI * 2
    const radius = 35 + (index % 4) * 3.3
    positions.push([Math.cos(angle) * radius, Math.sin(angle) * radius])
  }

  positions.forEach(([x, z], index) => {
    const tree = new THREE.Group()
    const scale = 0.78 + (index % 5) * 0.07
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.48, 3.6 * scale, 6),
      sharedMaterials.trunk,
    )
    trunk.position.y = 1.8 * scale
    tree.position.set(x, 0, z)
    tree.add(trunk)
    if (index % 5 === 0) {
      for (let leafIndex = 0; leafIndex < 6; leafIndex += 1) {
        const angle = (leafIndex / 6) * Math.PI * 2
        const leaf = new THREE.Mesh(
          new THREE.ConeGeometry(0.62 * scale, 3.5 * scale, 4),
          sharedMaterials.foliage[(index + leafIndex) % sharedMaterials.foliage.length],
        )
        leaf.position.set(Math.cos(angle) * 1.2 * scale, 4.1 * scale, Math.sin(angle) * 1.2 * scale)
        leaf.rotation.set(0, -angle, Math.PI / 2)
        tree.add(leaf)
      }
    } else {
      const crown = new THREE.Mesh(
        new THREE.IcosahedronGeometry((1.65 + (index % 3) * 0.18) * scale, 0),
        sharedMaterials.foliage[index % sharedMaterials.foliage.length],
      )
      crown.position.y = 4.2 * scale
      tree.add(crown)
    }
    enableShadows(tree)
    group.add(tree)
  })

  return group
}

export interface SydneyWorld {
  root: THREE.Group
  animatedWater: THREE.Mesh
}

export function createSydneyWorld(): SydneyWorld {
  const root = new THREE.Group()
  root.name = 'Sydney World'

  const water = new THREE.Mesh(new THREE.PlaneGeometry(260, 220), sharedMaterials.water)
  water.rotation.x = -Math.PI / 2
  water.position.set(0, WORLD_CONFIG.waterLevel, -38)
  water.receiveShadow = true

  const island = new THREE.Mesh(new THREE.CylinderGeometry(52, 56, 1.4, 10), sharedMaterials.sand)
  island.position.y = -0.6
  island.receiveShadow = true

  const park = new THREE.Mesh(new THREE.CylinderGeometry(47, 49, 0.8, 10), sharedMaterials.grass)
  park.position.y = 0
  park.receiveShadow = true

  const path = new THREE.Mesh(
    new THREE.RingGeometry(26, 29, 10),
    new THREE.MeshStandardMaterial({ color: 0xf2c87d, roughness: 1 }),
  )
  path.rotation.x = -Math.PI / 2
  path.position.y = 0.42
  path.receiveShadow = true

  root.add(
    water,
    island,
    park,
    path,
    createTrees(),
    createSkyline(),
    createOperaHouse(),
    createHarbourBridge(),
  )
  return { root, animatedWater: water }
}
