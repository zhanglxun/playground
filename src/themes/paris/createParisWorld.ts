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

function beamBetween(
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
  material: THREE.Material,
): THREE.Mesh {
  const direction = end.clone().sub(start)
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, direction.length(), 6),
    material,
  )
  beam.position.copy(start).add(end).multiplyScalar(0.5)
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())
  beam.castShadow = true
  return beam
}

function createLouvre(groundY: number): THREE.Group {
  const root = register(new THREE.Group(), 'louvre-palace')
  root.name = '卢浮宫左侧文化景观翼'
  root.position.set(-50, 0, 1)
  root.rotation.y = Math.PI / 2
  const limestone = 0xd8c8a8
  const roof = 0x52616a
  const gold = 0xb99146
  const wings = [
    { size: [31, 5.8, 6] as const, position: [0, groundY + 2.9, -6] as const },
    { size: [6, 5.8, 18] as const, position: [-15.5, groundY + 2.9, 0] as const },
    { size: [6, 5.8, 18] as const, position: [15.5, groundY + 2.9, 0] as const },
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
  for (const x of [-15.5, 0, 15.5]) {
    root.add(box([7.3, 7.1, 7.1], limestone, [x, groundY + 3.55, -6]))
    const pavilionRoof = new THREE.Mesh(
      new THREE.ConeGeometry(5.3, 3.25, 4),
      new THREE.MeshStandardMaterial({ color: roof, roughness: 0.7 }),
    )
    pavilionRoof.position.set(x, groundY + 8.7, -6)
    pavilionRoof.rotation.y = Math.PI / 4
    pavilionRoof.castShadow = true
    root.add(pavilionRoof)
    const finial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.22, 1.3, 6),
      new THREE.MeshStandardMaterial({ color: gold, metalness: 0.55 }),
    )
    finial.position.set(x, groundY + 10.8, -6)
    root.add(finial)
  }

  const windowMaterial = new THREE.MeshStandardMaterial({ color: 0x40596a, roughness: 0.35 })
  for (const z of [-2.9, -9.1]) {
    for (let x = -12; x <= 12; x += 3) {
      const window = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.45, 0.12), windowMaterial)
      window.position.set(x, groundY + 3.15, z)
      root.add(window)
    }
  }
  for (let index = 0; index < 7; index += 1)
    root.add(box([0.4, 2.7, 0.5], limestone, [-9 + index * 3, groundY + 1.35, -2.65]))
  return root
}

function createGlassPyramid(groundY: number): THREE.Group {
  const root = register(new THREE.Group(), 'louvre-glass-pyramid')
  root.name = '卢浮宫玻璃金字塔'
  root.position.set(-50, 0, 1)
  root.rotation.y = Math.PI / 2
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x9fd4df,
    transparent: true,
    opacity: 0.58,
    roughness: 0.08,
    metalness: 0.05,
    side: THREE.DoubleSide,
  })
  const pyramid = new THREE.Mesh(new THREE.ConeGeometry(5.2, 6.3, 4), glassMaterial)
  pyramid.position.set(0, groundY + 3.18, 7.3)
  pyramid.rotation.y = Math.PI / 4
  pyramid.castShadow = true
  root.add(pyramid)
  const frame = new THREE.LineSegments(
    new THREE.EdgesGeometry(pyramid.geometry),
    new THREE.LineBasicMaterial({ color: 0xe5f5f6 }),
  )
  frame.position.copy(pyramid.position)
  frame.rotation.copy(pyramid.rotation)
  root.add(frame)
  root.add(box([12, 0.2, 12], 0xd7cab1, [0, groundY + 0.1, 7.3]))
  for (const offsetX of [-8, 8]) {
    const small = new THREE.Mesh(new THREE.ConeGeometry(1.55, 1.9, 4), glassMaterial)
    small.position.set(offsetX, groundY + 1.05, 7.3)
    small.rotation.y = Math.PI / 4
    root.add(small)
  }
  return root
}

function createEiffelTower(groundY: number): THREE.Group {
  const root = register(new THREE.Group(), 'eiffel-tower-silhouette')
  root.name = '埃菲尔铁塔'
  root.position.set(65, groundY, 0)
  const iron = new THREE.MeshStandardMaterial({
    color: 0x4b423d,
    roughness: 0.62,
    metalness: 0.28,
  })
  const warmIron = new THREE.MeshStandardMaterial({
    color: 0x806343,
    emissive: 0x2b1708,
    emissiveIntensity: 0.22,
    roughness: 0.58,
  })

  const signs = [-1, 1] as const
  for (const xSign of signs) {
    for (const zSign of signs) {
      const base = new THREE.Vector3(xSign * 6, 0.4, zSign * 6)
      const first = new THREE.Vector3(xSign * 3.5, 9, zSign * 3.5)
      const second = new THREE.Vector3(xSign * 1.65, 19.5, zSign * 1.65)
      const crown = new THREE.Vector3(xSign * 0.72, 28, zSign * 0.72)
      root.add(
        beamBetween(base, first, 0.48, iron),
        beamBetween(first, second, 0.36, iron),
        beamBetween(second, crown, 0.25, iron),
      )
    }
  }

  for (const [height, width, thickness] of [
    [7.4, 10.4, 0.72],
    [17.1, 5.5, 0.58],
    [27.2, 2.65, 0.46],
  ] as const) {
    root.add(box([width, thickness, width], 0x5a4b42, [0, height, 0], 0.58))
  }

  for (const z of [-4.5, 4.5]) {
    root.add(
      beamBetween(new THREE.Vector3(-5.1, 2, z), new THREE.Vector3(5.1, 7.2, z), 0.12, warmIron),
      beamBetween(new THREE.Vector3(5.1, 2, z), new THREE.Vector3(-5.1, 7.2, z), 0.12, warmIron),
    )
  }
  for (const x of [-4.5, 4.5]) {
    root.add(
      beamBetween(new THREE.Vector3(x, 2, -5.1), new THREE.Vector3(x, 7.2, 5.1), 0.12, warmIron),
      beamBetween(new THREE.Vector3(x, 2, 5.1), new THREE.Vector3(x, 7.2, -5.1), 0.12, warmIron),
    )
  }

  const lowerArchMaterial = new THREE.MeshStandardMaterial({ color: 0x574941, roughness: 0.65 })
  for (const rotationY of [0, Math.PI / 2]) {
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(4.1, 0.24, 7, 22, Math.PI),
      lowerArchMaterial,
    )
    arch.position.y = 3.1
    arch.rotation.set(0, rotationY, 0)
    root.add(arch)
  }
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.78, 7.5, 4), iron)
  upper.position.y = 31
  upper.rotation.y = Math.PI / 4
  root.add(upper)
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.18, 5.5, 6), warmIron)
  spire.position.y = 37.3
  root.add(spire)
  return root
}

function createArcDeTriomphe(groundY: number): THREE.Group {
  const root = register(new THREE.Group(), 'arc-de-triomphe')
  root.name = '凯旋门与通车拱道'
  root.position.set(52, groundY, 26)
  const stone = 0xd7c5a4
  const shadowStone = 0xbca887
  root.add(
    box([5.2, 12, 4], stone, [-5.5, 6, 0]),
    box([5.2, 12, 4], stone, [5.5, 6, 0]),
    box([16.2, 4.6, 4], stone, [0, 12.5, 0]),
    box([17.2, 0.7, 4.8], shadowStone, [0, 15.05, 0]),
    box([17.8, 0.55, 5.1], stone, [0, 15.7, 0]),
  )
  const archMaterial = new THREE.MeshStandardMaterial({ color: shadowStone, roughness: 0.82 })
  for (const z of [-2.05, 2.05]) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.48, 8, 22, Math.PI), archMaterial)
    arch.position.set(0, 8.2, z)
    root.add(arch)
  }
  const reliefMaterial = new THREE.MeshStandardMaterial({ color: 0xc5b18e, roughness: 0.9 })
  for (const x of [-5.5, 5.5]) {
    for (const z of [-2.08, 2.08]) {
      const relief = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.1, 0.2), reliefMaterial)
      relief.position.set(x, 7.3, z)
      root.add(relief)
    }
  }
  root.add(box([11.8, 0.28, 7.2], 0xc4b292, [0, 0.24, 0]))
  return root
}

function createBridge(x: number, groundY: number): THREE.Group {
  const bridge = new THREE.Group()
  bridge.position.x = x
  bridge.add(box([8.2, 0.75, 15], 0xbfae91, [0, groundY + 1.15, -38]))
  for (const side of [-4.25, 4.25])
    bridge.add(box([0.25, 1.15, 15], 0x6d6258, [side, groundY + 2, -38]))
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
  for (let x = -68; x <= 68; x += 6) positions.push([x, -28], [x, -48])
  for (let z = -20; z <= 48; z += 7) positions.push([-65, z], [47, z])
  for (const z of [-19, -11, -3, 5, 13, 21]) positions.push([-57, z], [-63, z])
  for (const z of [-5, 5, 15, 37, 47]) positions.push([46, z], [70, z])
  const trunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.22, 0.34, 3.3, 7),
    new THREE.MeshStandardMaterial({ color: 0x6f4d39, roughness: 1 }),
    positions.length,
  )
  const crownMaterial = new THREE.MeshStandardMaterial({ color: 0x557e4c, roughness: 0.95 })
  const crown = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1.55, 1),
    crownMaterial,
    positions.length,
  )
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion()
  const crownColors = [0x4f7b49, 0x5e884f, 0x477344, 0x6b9257]
  positions.forEach(([x, z], index) => {
    const isFormalLouvreRow = x >= -58 && x <= -32 && z >= -22 && z <= 24
    const jitterAmount = isFormalLouvreRow ? 0.16 : 0.72
    const jitterX = ((((index * 37) % 13) - 6) / 6) * jitterAmount
    const jitterZ = ((((index * 53) % 11) - 5) / 5) * jitterAmount
    const positionX = x + jitterX
    const positionZ = z + jitterZ
    const treeRotation = ((index * 29) % 17) * 0.13
    rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), treeRotation)
    matrix.compose(
      new THREE.Vector3(positionX, groundY + 1.65, positionZ),
      rotation,
      new THREE.Vector3(0.92 + (index % 3) * 0.05, 0.9 + (index % 2) * 0.08, 0.92),
    )
    trunk.setMatrixAt(index, matrix)
    matrix.compose(
      new THREE.Vector3(positionX, groundY + 4.15 + (index % 3) * 0.12, positionZ),
      rotation,
      new THREE.Vector3(index % 2 ? 0.78 : 0.94, 1.18 + (index % 4) * 0.1, index % 3 ? 0.84 : 1),
    )
    crown.setMatrixAt(index, matrix)
    crown.setColorAt(index, new THREE.Color(crownColors[index % crownColors.length]!))
  })
  trunk.instanceMatrix.needsUpdate = true
  crown.instanceMatrix.needsUpdate = true
  if (crown.instanceColor) crown.instanceColor.needsUpdate = true
  trunk.castShadow = true
  crown.castShadow = true
  root.add(trunk, crown)
  return { root, crownMaterial }
}

function createLandmarkGardens(groundY: number): THREE.Group {
  const root = register(new THREE.Group(), 'paris-landmark-gardens')
  const green = new THREE.MeshStandardMaterial({ color: 0x477a46, roughness: 0.95 })
  const flowerColors = [0x9b304b, 0xe1b34b, 0xf0dfc1]
  for (const [x, z] of [
    [-63, -15],
    [-63, 15],
    [-57, -15],
    [-57, 15],
    [45, -7],
    [70, -7],
    [45, 39],
    [60, 39],
  ] as const) {
    const shrub = new THREE.Mesh(new THREE.SphereGeometry(1.05, 8, 6), green)
    shrub.scale.y = 0.85
    shrub.position.set(x, groundY + 0.9, z)
    shrub.castShadow = true
    root.add(shrub)
  }
  for (let index = 0; index < 12; index += 1) {
    const flowerbed = box([2.4, 0.36, 1.2], flowerColors[index % flowerColors.length]!, [
      -57 + (index % 3) * 8,
      groundY + 0.25,
      -20 + Math.floor(index / 3) * 12,
    ])
    root.add(flowerbed)
  }
  return root
}

function createSkyline(groundY: number): THREE.Group {
  const root = register(new THREE.Group(), 'paris-city-skyline')
  const colors = [0xcab99a, 0xd8c7aa, 0xbfae91, 0xe1d4bd]
  const buildings = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }),
    30,
  )
  const roofs = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.72, 1.8, 4),
    new THREE.MeshStandardMaterial({ color: 0x667178, roughness: 0.8 }),
    30,
  )
  const matrix = new THREE.Matrix4()
  const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4)
  for (let index = 0; index < 30; index += 1) {
    const width = 4 + (index % 4) * 1.2
    const height = 4.5 + (index % 5) * 1.15
    const x = -82 + index * 5.6
    const z = -61 - (index % 2) * 3
    matrix.compose(
      new THREE.Vector3(x, groundY + height / 2, z),
      new THREE.Quaternion(),
      new THREE.Vector3(width, height, 5.8),
    )
    buildings.setMatrixAt(index, matrix)
    buildings.setColorAt(index, new THREE.Color(colors[index % colors.length]!))
    matrix.compose(
      new THREE.Vector3(x, groundY + height + 0.9, z),
      rotation,
      new THREE.Vector3(width, 1, width),
    )
    roofs.setMatrixAt(index, matrix)
  }
  buildings.castShadow = true
  buildings.receiveShadow = true
  roofs.castShadow = true
  buildings.instanceMatrix.needsUpdate = true
  roofs.instanceMatrix.needsUpdate = true
  if (buildings.instanceColor) buildings.instanceColor.needsUpdate = true
  root.add(buildings, roofs)
  return root
}

function createCar(color: number): THREE.Group {
  const car = new THREE.Group()
  car.add(box([2.3, 0.62, 1.18], color, [0, 0.52, 0]))
  car.add(box([1.15, 0.52, 1.02], 0xa9c3ca, [-0.15, 1.02, 0], 0.35))
  const wheelMaterial = new THREE.MeshStandardMaterial({ color: 0x25282a, roughness: 0.9 })
  for (const x of [-0.72, 0.72]) {
    for (const z of [-0.62, 0.62]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 8), wheelMaterial)
      wheel.rotation.x = Math.PI / 2
      wheel.position.set(x, 0.28, z)
      car.add(wheel)
    }
  }
  return car
}

function createSeineBoat(index: number): THREE.Group {
  const boat = new THREE.Group()
  boat.name =
    index % 3 === 0 ? '塞纳河双层观光船' : index % 3 === 1 ? '塞纳河游览船' : '塞纳河通勤船'
  const lengths = [9.2, 7.4, 6.4, 8.6, 7, 9.8]
  const widths = [2.65, 2.25, 2, 2.5, 2.15, 2.8]
  const hullColors = [0x8f2639, 0xf0eadc, 0x245f82, 0xd7c9ad, 0x315f50, 0x7f2737]
  const length = lengths[index % lengths.length]!
  const width = widths[index % widths.length]!
  const hullMaterial = new THREE.MeshStandardMaterial({
    color: hullColors[index % hullColors.length]!,
    roughness: 0.62,
  })
  const hull = new THREE.Mesh(new THREE.BoxGeometry(length, 0.72, width), hullMaterial)
  hull.position.y = 0.3
  hull.castShadow = true
  boat.add(hull)
  const bow = new THREE.Mesh(new THREE.ConeGeometry(width * 0.71, length * 0.24, 4), hullMaterial)
  bow.rotation.z = -Math.PI / 2
  bow.rotation.x = Math.PI / 4
  bow.position.set(length * 0.58, 0.3, 0)
  bow.castShadow = true
  boat.add(bow)

  const cabinLength = length * (index % 3 === 0 ? 0.58 : 0.46)
  boat.add(
    box([cabinLength, 0.95, width * 0.78], 0xeee7d7, [-length * 0.08, 1.08, 0], 0.72),
    box([cabinLength * 0.86, 0.42, width * 0.82], 0x79a9bc, [-length * 0.04, 1.18, 0], 0.3),
    box([length * 0.8, 0.14, width * 0.9], 0xd8c69f, [-length * 0.05, 1.62, 0]),
  )

  if (index % 3 === 0) {
    boat.add(
      box([length * 0.52, 0.18, width * 0.78], 0xc8b48e, [-length * 0.1, 2.28, 0]),
      box([0.12, 0.75, 0.12], 0x5f5a51, [-length * 0.32, 1.96, -width * 0.32]),
      box([0.12, 0.75, 0.12], 0x5f5a51, [length * 0.12, 1.96, -width * 0.32]),
      box([0.12, 0.75, 0.12], 0x5f5a51, [-length * 0.32, 1.96, width * 0.32]),
      box([0.12, 0.75, 0.12], 0x5f5a51, [length * 0.12, 1.96, width * 0.32]),
    )
  } else {
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 1.7, 7),
      new THREE.MeshStandardMaterial({ color: 0x4e514e, roughness: 0.7 }),
    )
    mast.position.set(-length * 0.24, 2.35, 0)
    boat.add(mast)
  }

  const lifebuoyMaterial = new THREE.MeshStandardMaterial({ color: 0xe66c3d, roughness: 0.7 })
  for (const side of [-1, 1]) {
    const lifebuoy = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.07, 6, 12), lifebuoyMaterial)
    lifebuoy.position.set(length * 0.08, 1.05, side * (width * 0.52))
    lifebuoy.rotation.x = Math.PI / 2
    boat.add(lifebuoy)
  }
  boat.userData.direction = index % 2 === 0 ? 1 : -1
  boat.rotation.y = boat.userData.direction < 0 ? Math.PI : 0
  return boat
}

export function createParisWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = 'Paris Theme World'
  const groundY = definition.environment.groundSurfaceY
  const mapWidth = definition.mapGrid.width * definition.mapGrid.cellSize
  const mapDepth = definition.mapGrid.height * definition.mapGrid.cellSize
  const groundCenterX = definition.mapGrid.originWorldX + mapWidth / 2
  const groundCenterZ = definition.mapGrid.originWorldZ + mapDepth / 2
  const waterSurfaceY = groundY + 0.1
  const lawn = box([mapWidth, 0.8, mapDepth], 0x83b970, [
    groundCenterX,
    groundY - 0.4,
    groundCenterZ,
  ])
  lawn.name = 'Expanded Main Park Ground'

  const riverMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x3186b2,
    roughness: 0.24,
    metalness: 0.05,
    transparent: true,
    opacity: 0.96,
    depthWrite: true,
  })
  const riverbed = new THREE.Mesh(
    new THREE.BoxGeometry(mapWidth + 6, 0.18, 12.8),
    new THREE.MeshStandardMaterial({ color: 0x24698d, roughness: 0.72 }),
  )
  riverbed.name = 'Seine Blue Riverbed'
  riverbed.position.set(0, waterSurfaceY - 0.2, -38)
  const river = register(
    new THREE.Mesh(new THREE.BoxGeometry(mapWidth + 6, 0.38, 13), riverMaterial),
    'seine-river',
  )
  river.position.set(0, waterSurfaceY, -38)
  river.receiveShadow = true

  const banks = register(new THREE.Group(), 'seine-riverbanks')
  banks.add(
    box([mapWidth + 3, 1.5, 1.6], 0xb8a98f, [0, groundY - 0.28, -30.7]),
    box([mapWidth + 3, 1.5, 1.6], 0xb8a98f, [0, groundY - 0.28, -45.3]),
    box([mapWidth + 3, 0.16, 3.3], 0xd0c1a6, [0, groundY + 0.1, -28.4]),
    box([mapWidth + 3, 0.16, 3.3], 0xd0c1a6, [0, groundY + 0.1, -47.6]),
  )

  const promenade = register(new THREE.Group(), 'paris-art-promenade')
  promenade.add(
    box([mapWidth - 3, 0.14, 2.7], 0xd6c9b0, [0, groundY + 0.08, -26.1]),
    box([mapWidth - 3, 0.14, 2.7], 0xd6c9b0, [0, groundY + 0.08, -49.9]),
  )

  const bridges = register(new THREE.Group(), 'paris-bridges')
  bridges.add(createBridge(-8, groundY), createBridge(27, groundY))

  const plaza = box([24, 0.16, 43], 0xd8ccb7, [-50, groundY + 0.08, 1])
  plaza.name = 'Louvre Cultural Wing Courtyard'
  const louvre = createLouvre(groundY)
  const pyramid = createGlassPyramid(groundY)
  const eiffel = createEiffelTower(groundY)
  const arc = createArcDeTriomphe(groundY)
  const { root: trees, crownMaterial: treeCrownMaterial } = createTreeInstances(groundY)
  const gardens = createLandmarkGardens(groundY)
  const skyline = createSkyline(groundY)

  const avenues = register(new THREE.Group(), 'paris-city-avenues')
  avenues.add(
    box([8, 0.12, 80], 0x5a6163, [52, groundY + 0.07, 18]),
    box([28, 0.12, 8], 0x5a6163, [52, groundY + 0.07, 26]),
    box([mapWidth + 2, 0.12, 7], 0x5a6163, [0, groundY + 0.07, -52]),
  )
  const roadMarkingMaterial = new THREE.MeshStandardMaterial({ color: 0xe9ddad, roughness: 0.9 })
  for (let z = -18; z <= 52; z += 5) {
    const marking = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 2.2), roadMarkingMaterial)
    marking.position.set(52, groundY + 0.15, z)
    avenues.add(marking)
  }

  const roundabout = new THREE.Mesh(
    new THREE.RingGeometry(10.5, 13.2, 40),
    new THREE.MeshStandardMaterial({
      color: 0x686d6c,
      roughness: 0.94,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  )
  roundabout.rotation.x = -Math.PI / 2
  roundabout.position.set(52, groundY + 0.2, 26)
  roundabout.renderOrder = 3
  avenues.add(roundabout)
  const island = new THREE.Mesh(
    new THREE.CircleGeometry(10.4, 40),
    new THREE.MeshStandardMaterial({
      color: 0x638d55,
      roughness: 0.95,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  )
  island.rotation.x = -Math.PI / 2
  island.position.set(52, groundY + 0.18, 26)
  island.renderOrder = 2
  avenues.add(island)

  const entrance = register(new THREE.Group(), 'paris-park-entrance')
  entrance.position.set(-1, groundY, 39)
  entrance.add(
    box([0.7, 4.2, 0.7], 0xd3c19e, [-3.2, 2.1, 0]),
    box([0.7, 4.2, 0.7], 0xd3c19e, [3.2, 2.1, 0]),
    box([7, 0.65, 0.8], 0xb58f51, [0, 4.15, 0]),
    box([4.8, 1.2, 0.35], 0x6d2235, [0, 4.25, 0]),
  )

  const traffic = register(new THREE.Group(), 'paris-road-traffic')
  const avenueCars: THREE.Group[] = []
  const arcCars: THREE.Group[] = []
  const colors = [0x7a2336, 0x324f68, 0xe0b144, 0xe7e0d1, 0x436d52]
  for (let index = 0; index < 10; index += 1) {
    const car = createCar(colors[index % colors.length]!)
    car.position.set(-67 + index * 14, groundY, -52)
    traffic.add(car)
    avenueCars.push(car)
  }
  for (let index = 0; index < 5; index += 1) {
    const car = createCar(colors[(index + 2) % colors.length]!)
    car.rotation.y = Math.PI / 2
    car.position.set(52, groundY, -12 + index * 15)
    traffic.add(car)
    arcCars.push(car)
  }

  const boats = register(new THREE.Group(), 'seine-boats')
  const boatItems: THREE.Group[] = []
  for (let index = 0; index < 6; index += 1) {
    const boat = createSeineBoat(index)
    boat.position.set(-66 + index * 26, waterSurfaceY + 0.28, index % 2 ? -40.6 : -35.5)
    boats.add(boat)
    boatItems.push(boat)
  }

  const lamps = register(new THREE.Group(), 'paris-iron-lamps')
  const lampMaterial = new THREE.MeshStandardMaterial({ color: 0x344039 })
  const lightMaterial = new THREE.MeshStandardMaterial({
    color: 0xffd791,
    emissive: 0x5c3510,
    emissiveIntensity: 1,
  })
  const lampPositions: Array<[number, number]> = []
  for (let x = -67; x <= 67; x += 8) lampPositions.push([x, -28.1], [x, -47.9])
  for (let z = -12; z <= 48; z += 8) lampPositions.push([46, z], [58, z])
  for (const [x, z] of lampPositions) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 3.25, 8), lampMaterial)
    pole.position.set(x, groundY + 1.62, z)
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), lightMaterial)
    light.userData.isLampBulb = true
    light.position.set(x, groundY + 3.23, z)
    lamps.add(pole, light)
  }

  root.add(
    lawn,
    riverbed,
    river,
    banks,
    promenade,
    bridges,
    plaza,
    louvre,
    pyramid,
    eiffel,
    arc,
    skyline,
    trees,
    gardens,
    avenues,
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
      riverMaterial.opacity = 0.93 + Math.sin(elapsedGameSeconds * 0.7) * 0.025
      avenueCars.forEach((car, index) => {
        car.position.x = ((elapsedGameSeconds * (1.6 + index * 0.05) + index * 18 + 74) % 154) - 77
      })
      arcCars.forEach((car, index) => {
        car.position.z = ((elapsedGameSeconds * (1.15 + index * 0.06) + index * 17 + 42) % 86) - 25
        car.position.x = 52 + (index % 2 ? 1.45 : -1.45)
      })
      boatItems.forEach((boat, index) => {
        const direction = boat.userData.direction as number
        const wrappedX = ((elapsedGameSeconds * (0.72 + index * 0.07) + index * 27 + 78) % 160) - 80
        boat.position.x = direction > 0 ? wrappedX : -wrappedX
        boat.position.y = waterSurfaceY + 0.28 + Math.sin(elapsedGameSeconds * 1.3 + index) * 0.07
      })
    },
    dispose() {
      root.removeFromParent()
    },
  }
}
