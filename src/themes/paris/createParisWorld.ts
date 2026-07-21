import * as THREE from 'three'

import type { WorldDefinition, WorldRuntime } from '../types'

const register = <T extends THREE.Object3D>(object: T, id: string): T => {
  object.userData.sceneElementId = id
  return object
}

function box(
  size: readonly [number, number, number],
  color: number,
  position: readonly [number, number, number],
  roughness = 0.82,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshStandardMaterial({ color, roughness }),
  )
  mesh.position.set(...position)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function createLouvre(groundY: number): THREE.Group {
  const root = register(new THREE.Group(), 'louvre-palace')
  root.name = '卢浮宫建筑群'
  const limestone = 0xd8c8a8
  const roof = 0x52616a
  const gold = 0xb99146
  const wings = [
    { size: [31, 5.8, 6] as const, position: [-24, groundY + 2.9, -20] as const },
    { size: [6, 5.8, 18] as const, position: [-39.5, groundY + 2.9, -14] as const },
    { size: [6, 5.8, 18] as const, position: [-8.5, groundY + 2.9, -14] as const },
  ]
  for (const wing of wings) {
    root.add(box(wing.size, limestone, wing.position))
    const roofMesh = box(
      [wing.size[0] + 0.8, 1.15, wing.size[2] + 0.8],
      roof,
      [wing.position[0], groundY + 6.25, wing.position[2]],
      0.62,
    )
    roofMesh.scale.y = 0.72
    root.add(roofMesh)
  }
  const pavilionPositions = [
    [-39.5, -20],
    [-24, -20],
    [-8.5, -20],
  ] as const
  for (const [x, z] of pavilionPositions) {
    const pavilion = box([7.3, 7.1, 7.1], limestone, [x, groundY + 3.55, z])
    root.add(pavilion)
    const pavilionRoof = new THREE.Mesh(
      new THREE.ConeGeometry(5.3, 3.25, 4),
      new THREE.MeshStandardMaterial({ color: roof, roughness: 0.7 }),
    )
    pavilionRoof.position.set(x, groundY + 8.7, z)
    pavilionRoof.rotation.y = Math.PI / 4
    pavilionRoof.castShadow = true
    root.add(pavilionRoof)
    const finial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.22, 1.3, 6),
      new THREE.MeshStandardMaterial({ color: gold, metalness: 0.55 }),
    )
    finial.position.set(x, groundY + 10.8, z)
    root.add(finial)
  }

  const windowMaterial = new THREE.MeshStandardMaterial({ color: 0x40596a, roughness: 0.35 })
  for (const z of [-16.9, -23.1]) {
    for (let x = -36; x <= -12; x += 3) {
      const window = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.45, 0.12), windowMaterial)
      window.position.set(x, groundY + 3.15, z)
      root.add(window)
    }
  }
  const arches = new THREE.Group()
  for (let index = 0; index < 7; index += 1) {
    const column = box([0.4, 2.7, 0.5], limestone, [-33 + index * 3, groundY + 1.35, -16.65])
    arches.add(column)
  }
  root.add(arches)
  return root
}

function createGlassPyramid(groundY: number): THREE.Group {
  const root = register(new THREE.Group(), 'louvre-glass-pyramid')
  root.name = '卢浮宫玻璃金字塔'
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x9fd4df,
    transparent: true,
    opacity: 0.55,
    roughness: 0.08,
    metalness: 0.05,
    side: THREE.DoubleSide,
  })
  const pyramid = new THREE.Mesh(new THREE.ConeGeometry(5.2, 6.3, 4), glassMaterial)
  pyramid.position.set(-24, groundY + 3.18, -7.1)
  pyramid.rotation.y = Math.PI / 4
  pyramid.castShadow = true
  root.add(pyramid)
  const frame = new THREE.LineSegments(
    new THREE.EdgesGeometry(pyramid.geometry),
    new THREE.LineBasicMaterial({ color: 0xd9eef1 }),
  )
  frame.position.copy(pyramid.position)
  frame.rotation.copy(pyramid.rotation)
  root.add(frame)
  const base = box([12, 0.2, 12], 0xd7cab1, [-24, groundY + 0.1, -7.1])
  root.add(base)
  for (const offsetX of [-8, 8]) {
    const small = new THREE.Mesh(new THREE.ConeGeometry(1.55, 1.9, 4), glassMaterial)
    small.position.set(-24 + offsetX, groundY + 1.05, -7.1)
    small.rotation.y = Math.PI / 4
    root.add(small)
  }
  return root
}

function createEiffelTower(groundY: number): THREE.Group {
  const root = register(new THREE.Group(), 'eiffel-tower-silhouette')
  root.name = '远景埃菲尔铁塔'
  const iron = new THREE.MeshStandardMaterial({ color: 0x5d5048, roughness: 0.72 })
  root.position.set(24, groundY, -50)
  root.scale.setScalar(0.9)
  const legPositions = [
    [-4.5, -4.5],
    [4.5, -4.5],
    [-4.5, 4.5],
    [4.5, 4.5],
  ] as const
  for (const [x, z] of legPositions) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.85, 18, 0.85), iron)
    leg.position.set(x * 0.48, 9, z * 0.48)
    leg.rotation.z = -Math.sign(x) * 0.18
    leg.rotation.x = Math.sign(z) * 0.18
    leg.castShadow = true
    root.add(leg)
  }
  for (const [height, width] of [
    [4.2, 8.7],
    [10.2, 5.8],
    [16.2, 3.25],
  ] as const) {
    root.add(box([width, 0.7, width], 0x5d5048, [0, height, 0], 0.68))
  }
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 1.7, 12, 4), iron)
  upper.position.y = 22.2
  upper.rotation.y = Math.PI / 4
  root.add(upper)
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.22, 5.2, 6), iron)
  spire.position.y = 30.5
  root.add(spire)
  return root
}

function createBridge(x: number, groundY: number): THREE.Group {
  const bridge = new THREE.Group()
  bridge.position.x = x
  bridge.add(box([8.2, 0.75, 15], 0xbfae91, [0, groundY + 1.15, -35]))
  for (const side of [-4.25, 4.25]) {
    bridge.add(box([0.25, 1.15, 15], 0x6d6258, [side, groundY + 2, -35]))
  }
  for (const z of [-40.5, -35, -29.5]) {
    for (const side of [-4.25, 4.25]) {
      const lamp = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.14, 3, 8),
        new THREE.MeshStandardMaterial({ color: 0x38433d }),
      )
      lamp.position.set(side, groundY + 3.1, z)
      bridge.add(lamp)
    }
  }
  return bridge
}

interface TreeInstances {
  root: THREE.Group
  /** Shared foliage material for the crown InstancedMesh covering the entire street-tree
   * field (~40+ tree positions via per-instance transforms) — a genuine season-tintable
   * material, unlike the brown trunk material which should stay untinted. */
  crownMaterial: THREE.MeshStandardMaterial
}

function createTreeInstances(groundY: number): TreeInstances {
  const root = register(new THREE.Group(), 'paris-street-trees')
  // Not tagged isSwayGroup: trees here are batched via InstancedMesh (trunk + crown),
  // so WindSwayController would rotate each entire batch as one rigid body around the
  // group origin instead of giving individual trees a subtle lean, producing a visible
  // whole-field sweep and trunk/crown misalignment. See task-9-report.md follow-up.
  const positions: Array<[number, number]> = []
  for (let x = -45; x <= 45; x += 6) {
    positions.push([x, -26], [x, -45])
  }
  for (let z = -2; z <= 32; z += 7) positions.push([-44, z], [44, z])
  const trunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.22, 0.34, 3.15, 7),
    new THREE.MeshStandardMaterial({ color: 0x6f4d39, roughness: 1 }),
    positions.length,
  )
  const crownMaterial = new THREE.MeshStandardMaterial({ color: 0x557e4c, roughness: 0.95 })
  const crown = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1.5, 1),
    crownMaterial,
    positions.length,
  )
  const matrix = new THREE.Matrix4()
  positions.forEach(([x, z], index) => {
    matrix.makeTranslation(x, groundY + 1.58, z)
    trunk.setMatrixAt(index, matrix)
    matrix.compose(
      new THREE.Vector3(x, groundY + 4.1, z),
      new THREE.Quaternion(),
      new THREE.Vector3(index % 2 ? 0.78 : 0.92, 1.35, index % 3 ? 0.82 : 0.98),
    )
    crown.setMatrixAt(index, matrix)
  })
  trunk.castShadow = true
  crown.castShadow = true
  root.add(trunk, crown)
  return { root, crownMaterial }
}

function createSkyline(groundY: number): THREE.Group {
  const root = register(new THREE.Group(), 'paris-city-skyline')
  const colors = [0xcab99a, 0xd8c7aa, 0xbfae91, 0xe1d4bd]
  for (let index = 0; index < 24; index += 1) {
    const width = 4 + (index % 4) * 1.2
    const height = 4.5 + (index % 5) * 1.15
    const building = box([width, height, 5.8], colors[index % colors.length]!, [
      -57 + index * 5,
      groundY + height / 2,
      -55 - (index % 2) * 3,
    ])
    root.add(building)
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(width * 0.72, 1.8, 4),
      new THREE.MeshStandardMaterial({ color: 0x667178, roughness: 0.8 }),
    )
    roof.position.set(building.position.x, groundY + height + 0.9, building.position.z)
    roof.rotation.y = Math.PI / 4
    root.add(roof)
  }
  return root
}

export function createParisWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = 'Paris Theme World'
  const groundY = definition.environment.groundSurfaceY
  const lawn = box([100, 0.8, 100], 0x83b970, [0, groundY - 0.4, 0])
  lawn.name = 'Main Park Ground'

  const riverMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x547f99,
    roughness: 0.2,
    metalness: 0.05,
    transparent: true,
    opacity: 0.92,
  })
  const river = register(
    new THREE.Mesh(new THREE.BoxGeometry(106, 0.38, 13), riverMaterial),
    'seine-river',
  )
  river.position.set(0, definition.environment.waterLevel, -35)
  river.receiveShadow = true

  const banks = register(new THREE.Group(), 'seine-riverbanks')
  banks.add(
    box([103, 1.5, 1.6], 0xb8a98f, [0, groundY - 0.28, -27.7]),
    box([103, 1.5, 1.6], 0xb8a98f, [0, groundY - 0.28, -42.3]),
    box([103, 0.16, 3.3], 0xd0c1a6, [0, groundY + 0.1, -25.4]),
    box([103, 0.16, 3.3], 0xd0c1a6, [0, groundY + 0.1, -44.6]),
  )

  const promenade = register(new THREE.Group(), 'paris-art-promenade')
  promenade.add(
    box([99, 0.14, 2.7], 0xd6c9b0, [0, groundY + 0.08, -23.1]),
    box([99, 0.14, 2.7], 0xd6c9b0, [0, groundY + 0.08, -46.9]),
  )

  const bridges = register(new THREE.Group(), 'paris-bridges')
  bridges.add(createBridge(-2, groundY), createBridge(31, groundY))

  const plaza = box([43, 0.16, 27], 0xd8ccb7, [-24, groundY + 0.08, -8.5])
  plaza.name = 'Louvre Courtyard'
  const louvre = createLouvre(groundY)
  const pyramid = createGlassPyramid(groundY)
  const eiffel = createEiffelTower(groundY)
  const { root: trees, crownMaterial: treeCrownMaterial } = createTreeInstances(groundY)
  const skyline = createSkyline(groundY)

  const entrance = register(new THREE.Group(), 'paris-park-entrance')
  entrance.position.set(-1, groundY, 39)
  entrance.add(
    box([0.7, 4.2, 0.7], 0xd3c19e, [-3.2, 2.1, 0]),
    box([0.7, 4.2, 0.7], 0xd3c19e, [3.2, 2.1, 0]),
    box([7, 0.65, 0.8], 0xb58f51, [0, 4.15, 0]),
  )
  const sign = box([4.8, 1.2, 0.35], 0x6d2235, [0, 4.25, 0])
  entrance.add(sign)

  const traffic = register(new THREE.Group(), 'paris-road-traffic')
  const cars: THREE.Group[] = []
  for (let index = 0; index < 7; index += 1) {
    const car = new THREE.Group()
    car.add(box([2.2, 0.65, 1.15], index % 2 ? 0x7a2336 : 0x324f68, [0, 0.58, 0]))
    car.position.set(-45 + index * 14, groundY, -49.3)
    traffic.add(car)
    cars.push(car)
  }

  const boats = register(new THREE.Group(), 'seine-boats')
  const boatItems: THREE.Group[] = []
  for (let index = 0; index < 4; index += 1) {
    const boat = new THREE.Group()
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.75, 1.7),
      new THREE.MeshStandardMaterial({ color: index % 2 ? 0xf4eee0 : 0x7d2737 }),
    )
    hull.position.y = 0.25
    const cabin = box([2.1, 0.9, 1.25], 0xe8ddc7, [0, 1, 0])
    boat.add(hull, cabin)
    boat.position.set(-40 + index * 25, definition.environment.waterLevel + 0.25, -35)
    boats.add(boat)
    boatItems.push(boat)
  }

  const lamps = register(new THREE.Group(), 'paris-iron-lamps')
  for (let x = -43; x <= 43; x += 8) {
    for (const z of [-25.1, -44.9]) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.13, 3.25, 8),
        new THREE.MeshStandardMaterial({ color: 0x344039 }),
      )
      pole.position.set(x, groundY + 1.62, z)
      const light = new THREE.Mesh(
        new THREE.SphereGeometry(0.25, 8, 6),
        new THREE.MeshStandardMaterial({
          color: 0xffd791,
          emissive: 0x5c3510,
          emissiveIntensity: 1,
        }),
      )
      light.userData.isLampBulb = true
      light.position.set(x, groundY + 3.23, z)
      lamps.add(pole, light)
    }
  }

  root.add(
    lawn,
    river,
    banks,
    promenade,
    bridges,
    plaza,
    louvre,
    pyramid,
    eiffel,
    skyline,
    trees,
    entrance,
    traffic,
    boats,
    lamps,
  )

  // Paris has no module-scope shared vegetation material like Sydney/Guangzhou: most
  // meshes (riverbanks, entrance, etc.) get a fresh `new THREE.MeshStandardMaterial(...)`
  // from the local `box()` helper or inline construction. The main lawn ground material
  // and the street-tree crown InstancedMesh material (shared foliage color across the
  // whole tree field) are both genuinely reusable and exposed here for season tinting.
  // The trunk material is intentionally excluded (brown bark tone, not seasonal foliage),
  // matching the Sydney/Guangzhou convention.
  const seasonalMaterials: readonly THREE.MeshStandardMaterial[] =
    lawn.material instanceof THREE.MeshStandardMaterial
      ? [lawn.material, treeCrownMaterial]
      : [treeCrownMaterial]

  return {
    root,
    seasonalMaterials,
    update(elapsedGameSeconds: number) {
      riverMaterial.opacity = 0.88 + Math.sin(elapsedGameSeconds * 0.7) * 0.04
      cars.forEach((car, index) => {
        car.position.x = ((elapsedGameSeconds * (1.3 + index * 0.07) + index * 17 + 50) % 112) - 56
      })
      boatItems.forEach((boat, index) => {
        boat.position.x =
          ((elapsedGameSeconds * (0.75 + index * 0.08) + index * 29 + 55) % 118) - 59
        boat.position.y =
          definition.environment.waterLevel +
          0.28 +
          Math.sin(elapsedGameSeconds * 1.3 + index) * 0.08
      })
    },
    dispose() {
      root.removeFromParent()
    },
  }
}
