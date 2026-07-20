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

  const sailGeometry = new THREE.ConeGeometry(3.25, 8, 4, 1, false, Math.PI / 4)
  const sails = [
    { x: -4.3, scale: 1 },
    { x: 0, scale: 1.28 },
    { x: 4.3, scale: 0.9 },
  ]

  for (const sail of sails) {
    const mesh = new THREE.Mesh(sailGeometry, sharedMaterials.operaShell)
    mesh.position.set(sail.x, 4.4 * sail.scale, 0)
    mesh.rotation.set(0, Math.PI / 4, Math.PI / 2)
    mesh.scale.setScalar(sail.scale)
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

  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-19, 6, 0),
    new THREE.Vector3(-10, 15, 0),
    new THREE.Vector3(0, 19, 0),
    new THREE.Vector3(10, 15, 0),
    new THREE.Vector3(19, 6, 0),
  ])
  const arch = new THREE.Mesh(
    new THREE.TubeGeometry(archCurve, 36, 0.8, 6, false),
    sharedMaterials.darkSteel,
  )
  group.add(arch)

  for (const x of [-17, 17]) {
    for (const z of [-2.4, 2.4]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(3.2, 9.5, 3.2), sharedMaterials.concrete)
      tower.position.set(x, 5, z)
      group.add(tower)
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

  for (let index = 0; index < 24; index += 1) {
    const width = 3.5 + (index % 3) * 1.2
    const height = 7 + ((index * 7) % 15)
    const depth = 4 + (index % 2) * 1.5
    const material = new THREE.MeshStandardMaterial({
      color: colors[index % colors.length],
      roughness: 0.85,
    })
    const building = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
    building.position.set(-48 + index * 4.5, height / 2, -58 - (index % 4) * 3)
    building.castShadow = true
    building.receiveShadow = true
    group.add(building)
  }

  return group
}

function createTrees(): THREE.Group {
  const group = new THREE.Group()
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x8a5a3b, roughness: 1 })
  const leafMaterials = [0x3c9a5f, 0x50ad68, 0x2f8858].map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.95 }),
  )

  const positions = [
    [-34, -10],
    [-25, 15],
    [-12, 31],
    [4, 34],
    [19, 27],
    [32, 13],
    [35, -7],
    [25, -20],
    [8, -30],
    [-12, -31],
    [-29, -24],
  ] as const

  positions.forEach(([x, z], index) => {
    const tree = new THREE.Group()
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.48, 3.2, 6), trunkMaterial)
    trunk.position.y = 1.6
    const crown = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.8 + (index % 3) * 0.2, 0),
      leafMaterials[index % leafMaterials.length],
    )
    crown.position.y = 4.15
    tree.position.set(x, 0, z)
    tree.add(trunk, crown)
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
