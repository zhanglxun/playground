import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

import { TerraceField, TERRACE_STEP_HEIGHT } from '../shared/terraceTerrain'
import { createTerracedTerrain } from '../shared/terraceTerrainGeometry'
import { placeLandmark } from '../shared/landmarkPlacement'
import { createRedRockButteGeometry } from './redRockButteModel'
import {
  CELL_SIZE,
  MAP_HEIGHT,
  MAP_WIDTH,
  ORIGIN_WORLD_X,
  ORIGIN_WORLD_Z,
  RED_ROCK_TERRAIN_REGIONS,
  cellCenter,
} from './redRockCanyonTerrain'
import type { WorldDefinition, WorldRuntime } from '../types'

/** Scene art only: the original TerraceField remains the gameplay occupancy contract. */
const STRATA = {
  bandHeight: 1,
  colors: [0xbc7558, 0xbf7a5c, 0xc18163, 0xb76c51, 0xb96e53, 0xc48b6d, 0xc48b6d, 0xbe7c5f],
}
const SURFACES: Record<number, number> = {
  [-2]: 0xa67e73,
  [-1]: 0xc2937b,
  0: 0xdfb999,
  1: 0xc38969,
  3: 0xc47c58,
  4: 0xc47c58,
}
function hash(index: number, salt: number): number {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453
  return value - Math.floor(value)
}

/** Tileable, low-contrast sediment variation. World UVs keep all plates seamless. */
function sandTexture(): THREE.DataTexture {
  const size = 128,
    data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2,
        v = (y / size) * Math.PI * 2
      const shade =
        237 +
        7 * Math.sin(u + 0.8 * Math.sin(v)) * Math.cos(v * 2) +
        3 * Math.sin(4 * u - 3 * v) +
        hash(x + y * size, 7) * 4
      const offset = (x + y * size) * 4
      data[offset] = shade
      data[offset + 1] = shade - 2
      data[offset + 2] = shade - 4
      data[offset + 3] = 255
    }
  const texture = new THREE.DataTexture(data, size, size)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(0.018, 0.018)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

export function createRedRockCanyonWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '红岩峡谷世界'
  const groundY = definition.environment.groundSurfaceY
  const regions = definition.terrain?.regions ?? RED_ROCK_TERRAIN_REGIONS
  const field = new TerraceField(MAP_WIDTH, MAP_HEIGHT, regions, {
    minIslandCells: 3,
    baseLevel: definition.terrain?.baseLevel ?? 0,
  })
  const texture = sandTexture()
  const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 1, ...extra })
  const plain = mat(SURFACES[0]!, { map: texture })
  const cliff = mat(0xffffff, { vertexColors: true, flatShading: true })
  const waterMat = mat(0x73a5a7, {
    roughness: 0.3,
    metalness: 0.05,
    transparent: true,
    opacity: 0.9,
  })
  const bankMat = mat(0xd7bb99, { map: texture })
  const scrubMat = mat(0x7d8054, { flatShading: true })
  const grassMat = mat(0xb4a16b, { side: THREE.DoubleSide })
  const woodMat = mat(0x796854)
  const rubbleMat = mat(0xb78268, { flatShading: true })
  const archMat = mat(0xc87753, { flatShading: true })
  const materials = new Set<THREE.Material>([
    plain,
    cliff,
    waterMat,
    bankMat,
    scrubMat,
    grassMat,
    woodMat,
    rubbleMat,
    archMat,
  ])
  const add = (object: THREE.Object3D, id: string, name: string) => {
    object.name = name
    object.userData.sceneElementId = id
    root.add(object)
    return object
  }

  // Replace only paired elliptical landmark regions. Other edited shapes retain
  // their faithful terrace geometry instead of silently disappearing.
  const pairs = regions
    .filter((r) => r.id.endsWith('-apron') && r.shape.kind === 'ellipse')
    .map((apron) => ({
      apron,
      peak: regions.find((r) => r.group === apron.group && r.id !== apron.id),
    }))
    .filter(
      (pair) =>
        pair.peak?.shape.kind === 'ellipse' &&
        pair.apron.level > 0 &&
        pair.peak.level > pair.apron.level,
    )
  const replaced = new Set(pairs.flatMap(({ apron, peak }) => [apron.id, peak!.id]))
  const visualField = new TerraceField(
    MAP_WIDTH,
    MAP_HEIGHT,
    regions.map((r) => (replaced.has(r.id) ? { ...r, level: 0 } : r)),
    { minIslandCells: 3, baseLevel: definition.terrain?.baseLevel ?? 0 },
  )
  const surfaces = new Map<number, THREE.MeshStandardMaterial>([[0, plain]])
  const terrain = createTerracedTerrain({
    field: visualField,
    cellSize: CELL_SIZE,
    originWorldX: ORIGIN_WORLD_X,
    originWorldZ: ORIGIN_WORLD_Z,
    groundSurfaceY: groundY,
    cliffMaterial: cliff,
    strata: STRATA,
    surfaceMaterialFor(level) {
      if (!surfaces.has(level)) {
        const material = mat(SURFACES[level] ?? SURFACES[0]!, { map: texture })
        surfaces.set(level, material)
        materials.add(material)
      }
      return surfaces.get(level)!
    },
  })
  pairs.forEach(({ apron, peak }, index) => {
    if (apron.shape.kind !== 'ellipse' || peak?.shape.kind !== 'ellipse') return
    const base = apron.shape,
      top = peak.shape
    const center = cellCenter(base.cx, base.cy),
      capCenter = cellCenter(top.cx, top.cy)
    const rx = Math.max(0.2, base.rx - 0.8) * CELL_SIZE,
      rz = Math.max(0.2, base.ry - 0.8) * CELL_SIZE
    const angle = base.rotation ?? 0
    const dx = capCenter.x - center.x,
      dz = capCenter.z - center.z
    const offsetX = dx * Math.cos(angle) + dz * Math.sin(angle)
    const offsetZ = -dx * Math.sin(angle) + dz * Math.cos(angle)
    const group = new THREE.Group()
    group.name = `${apron.name?.split(' · ')[0]} · 风蚀岩体`
    group.userData.butteGroup = apron.group
    group.position.set(center.x, groundY, center.z)
    group.rotation.y = -angle
    const height = peak.level * TERRACE_STEP_HEIGHT
    const body = new THREE.Mesh(
      createRedRockButteGeometry(rx, rz, height, index * 3 + 1, {
        crownX: (Math.max(0.1, top.rx - 0.65) * CELL_SIZE) / rx,
        crownZ: (Math.max(0.1, top.ry - 0.65) * CELL_SIZE) / rz,
        offsetX,
        offsetZ,
        rotation: (top.rotation ?? 0) - angle,
      }),
      cliff,
    )
    body.castShadow = body.receiveShadow = true
    group.add(body)
    if (apron.group !== 'merrick-butte') {
      const sign = apron.group === 'west-mitten' ? 1 : -1
      const thumb = new THREE.Mesh(
        createRedRockButteGeometry(
          rx * 0.16,
          rz * 0.21,
          height * (sign > 0 ? 0.83 : 0.72),
          4 + index,
        ),
        cliff,
      )
      thumb.position.set(sign * rx * 0.65, 0, rz * 0.07)
      thumb.castShadow = thumb.receiveShadow = true
      group.add(thumb)
    }
    terrain.add(group)
  })
  add(terrain, 'red-rock-terraces', '红岩地貌')

  // The outer ground is a ring, never a plate filling the recessed canyon.
  const outer = new THREE.Group()
  const reach = 360,
    halfX = (MAP_WIDTH * CELL_SIZE) / 2,
    halfZ = (MAP_HEIGHT * CELL_SIZE) / 2
  const bands = [
    [-reach, reach, -reach, -halfZ],
    [-reach, reach, halfZ, reach],
    [-reach, -halfX, -halfZ, halfZ],
    [halfX, reach, -halfZ, halfZ],
  ]
  for (const [x0, x1, z0, z1] of bands as [number, number, number, number][]) {
    const geometry = new THREE.PlaneGeometry(
      x1 - x0,
      z1 - z0,
      Math.ceil((x1 - x0) / 12),
      Math.ceil((z1 - z0) / 12),
    )
    geometry.rotateX(-Math.PI / 2)
    geometry.translate((x0 + x1) / 2, groundY, (z0 + z1) / 2)
    const p = geometry.getAttribute('position'),
      uv = geometry.getAttribute('uv')
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), -p.getZ(i))
    const mesh = new THREE.Mesh(geometry, plain)
    mesh.receiveShadow = true
    outer.add(mesh)
  }
  add(outer, 'red-rock-outer-desert', '外围沙原')

  const river = new THREE.Group(),
    waterParts: THREE.BufferGeometry[] = [],
    bankParts: THREE.BufferGeometry[] = []
  const riverY = groundY - 2 * TERRACE_STEP_HEIGHT
  for (let y = 0; y < MAP_HEIGHT; y++) {
    let first = -1,
      last = -1
    for (let x = 0; x < MAP_WIDTH; x++)
      if (field.levelAt(x, y) === -2 && (first < 0 || x - first <= 1)) {
        if (first < 0) first = x
        last = x
      }
    if (first < 0) continue
    const width = (last - first + 1) * CELL_SIZE,
      center = cellCenter((first + last) / 2, y)
    const water = new THREE.PlaneGeometry(width, CELL_SIZE)
    water.rotateX(-Math.PI / 2)
    water.translate(center.x, riverY + 0.06, center.z)
    waterParts.push(water)
    const sand = new THREE.PlaneGeometry(
      width + CELL_SIZE * (0.75 + 0.2 * Math.sin(y * 0.53)),
      CELL_SIZE,
    )
    sand.rotateX(-Math.PI / 2)
    sand.translate(center.x, riverY + 0.02, center.z)
    const p = sand.getAttribute('position'),
      uv = sand.getAttribute('uv')
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), -p.getZ(i))
    bankParts.push(sand)
  }
  function merged(parts: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material)
    parts.forEach((p) => p.dispose())
    mesh.receiveShadow = true
    return mesh
  }
  if (waterParts.length) river.add(merged(waterParts, waterMat), merged(bankParts, bankMat))
  add(river, 'red-rock-river', '峡谷河')

  // One continuous, asymmetric sandstone arch; no masonry blocks or pedestals.
  const outline = new THREE.Shape()
  const points = [
    [-6.8, -0.15],
    [-6.3, 3],
    [-5.3, 6.5],
    [-3.2, 9.5],
    [-0.8, 10.4],
    [1.5, 9.8],
    [3.6, 8.1],
    [4.8, 5.1],
    [6.4, 0],
    [4.3, -0.15],
    [3.1, 3.3],
    [2.1, 5.8],
    [0.5, 7.3],
    [-1, 7.6],
    [-2.7, 6.2],
    [-3.8, 3.4],
    [-4.6, 0],
  ]
  points.forEach(([x, y], i) => (i ? outline.lineTo(x!, y!) : outline.moveTo(x!, y!)))
  outline.closePath()
  const archGeo = new THREE.ExtrudeGeometry(outline, {
    depth: 2.35,
    bevelEnabled: true,
    bevelThickness: 0.2,
    bevelSize: 0.18,
    bevelSegments: 1,
    steps: 1,
  })
  archGeo.translate(0, 0, -1.175)
  const arch = new THREE.Group(),
    archMesh = new THREE.Mesh(archGeo, archMat)
  archMesh.castShadow = archMesh.receiveShadow = true
  arch.add(archMesh)
  for (const side of [-1, 1]) {
    const foot = new THREE.Mesh(
      createRedRockButteGeometry(1.15, 1.45, side < 0 ? 2.9 : 1.8, side + 8, {
        crownX: 0.45,
        crownZ: 0.6,
      }),
      cliff,
    )
    foot.position.set(side * 5.35, 0, 0)
    foot.castShadow = foot.receiveShadow = true
    arch.add(foot)
  }
  arch.name = '风蚀岩拱'
  root.add(placeLandmark(arch, definition, 'red-rock-arch'))

  // Broken skyline: two depth layers, uneven spacing and distinct silhouettes.
  const horizon = new THREE.Group()
  const [px, , pz] = definition.camera.initialPosition,
    [tx, , tz] = definition.camera.initialTarget
  const length = Math.hypot(tx - px, tz - pz) || 1,
    away = { x: (tx - px) / length, z: (tz - pz) / length },
    right = { x: -away.z, z: away.x }
  for (let layer = 0; layer < 2; layer++) {
    const horizonMat = mat(layer ? 0xc7c2d2 : 0xffffff, { vertexColors: true, flatShading: true })
    materials.add(horizonMat)
    for (let i = 0; i < 6; i++) {
      const seed = i + layer * 31
      const rx = 9 + hash(seed, 23) * 12,
        rz = 7 + hash(seed, 31) * 7,
        height = 3.5 + hash(seed, 29) * 5.5
      const mesa = new THREE.Mesh(
        createRedRockButteGeometry(rx, rz, height, seed, {
          crownX: 0.68,
          crownZ: 0.62,
          mesa: true,
        }),
        horizonMat,
      )
      const t = (i - 2.5) * 66 + (hash(seed, 17) - 0.5) * 18,
        push = 150 + layer * 92 + hash(seed, 37) * 22
      mesa.position.set(away.x * push + right.x * t, groundY - 0.2, away.z * push + right.z * t)
      mesa.rotation.y = hash(seed, 41) * Math.PI
      horizon.add(mesa)
    }
  }
  add(horizon, 'red-rock-horizon-mesas', '远景台地')

  // Different plants share instanced geometry. Bushes have separated twig tufts,
  // grasses have tapered blades; neither reads as a solid green pebble.
  const bushParts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5
    const tuft = new THREE.IcosahedronGeometry(0.22, 0)
    tuft.scale(1, 0.8, 0.7)
    tuft.translate(Math.cos(a) * 0.27, 0.28 + hash(i, 1) * 0.15, Math.sin(a) * 0.27)
    bushParts.push(tuft)
  }
  const bushGeometry = mergeGeometries(bushParts)
  bushParts.forEach((p) => p.dispose())
  const grassPositions: number[] = []
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      w = 0.035,
      h = 0.35 + hash(i, 77) * 0.36
    const x = Math.cos(a) * 0.13,
      z = Math.sin(a) * 0.13
    grassPositions.push(x - w, 0, z, x + w, 0, z, x + Math.cos(a) * 0.19, h, z + Math.sin(a) * 0.19)
  }
  const grassGeometry = new THREE.BufferGeometry()
  grassGeometry.setAttribute('position', new THREE.Float32BufferAttribute(grassPositions, 3))
  grassGeometry.computeVertexNormals()
  const rockGeometry = new THREE.DodecahedronGeometry(0.38, 0)
  const woodParts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 4; i++) {
    const branch = new THREE.CylinderGeometry(0.025, 0.065, i ? 0.8 : 1.6, 4)
    branch.rotateZ(i ? (i % 2 ? 0.8 : -0.9) : 0.12)
    branch.translate(i ? (i % 2 ? -0.23 : 0.23) : 0, i ? 0.8 + i * 0.13 : 0.7, 0)
    woodParts.push(branch)
  }
  const woodGeometry = mergeGeometries(woodParts)
  woodParts.forEach((p) => p.dispose())
  type Spot = { x: number; y: number; z: number; scale: number; seed: number; kind: number }
  const inner: Spot[] = [],
    outside: Spot[] = []
  terrain.updateMatrixWorld(true)
  const ray = new THREE.Raycaster(),
    down = new THREE.Vector3(0, -1, 0)
  let index = 0
  for (let y = 0; y < MAP_HEIGHT; y++)
    for (let x = 0; x < MAP_WIDTH; x++) {
      const level = field.levelAt(x, y)
      if (level !== 1 && level !== -1) continue
      index++
      const center = cellCenter(x, y),
        cluster = (Math.sin(center.x * 0.38) + Math.cos(center.z * 0.31) + 2) / 4
      if (hash(index, 1) > 0.14 + cluster * 0.24) continue
      const wx = center.x + (hash(index, 5) - 0.5) * 0.9,
        wz = center.z + (hash(index, 7) - 0.5) * 0.9
      ray.set(new THREE.Vector3(wx, 40, wz), down)
      const hit = ray.intersectObject(terrain, true)[0]
      if (!hit) continue
      inner.push({
        x: wx,
        y: hit.point.y,
        z: wz,
        scale: 0.7 + hash(index, 9) * 0.7,
        seed: index,
        kind: hash(index, 19) < 0.36 ? 0 : hash(index, 23) < 0.7 ? 1 : 2,
      })
    }
  for (let z = -260; z < 260; z += 4)
    for (let x = -260; x < 260; x += 4) {
      index++
      const wx = x + (hash(index, 51) - 0.5) * 5,
        wz = z + (hash(index, 53) - 0.5) * 5
      // Leave a full plant radius clear of the gameplay grid after jitter.
      if (Math.abs(wx) < halfX + 2 && Math.abs(wz) < halfZ + 2) continue
      const distance = Math.max(Math.abs(wx) - halfX, Math.abs(wz) - halfZ)
      const cluster = (Math.sin(wx * 0.13 + Math.sin(wz * 0.08)) + Math.cos(wz * 0.17) + 2) / 4
      if (hash(index, 57) > Math.max(0.025, 0.62 - distance / 430) * Math.pow(cluster, 2)) continue
      const kind = hash(index, 61) < 0.45 ? 0 : hash(index, 67) < 0.65 ? 1 : 2
      outside.push({
        x: wx,
        y: groundY,
        z: wz,
        scale: 0.65 + hash(index, 59) * 1.05,
        seed: index,
        kind,
      })
      // Nearby companions turn selected locations into small colonies, with open desert between.
      if (cluster > 0.7)
        outside.push({
          x: wx + 0.9,
          y: groundY,
          z: wz + 0.5,
          scale: 0.55,
          seed: index + 99,
          kind: 1,
        })
    }
  function dressing(spots: Spot[]): THREE.Group {
    const group = new THREE.Group(),
      matrix = new THREE.Matrix4(),
      quaternion = new THREE.Quaternion(),
      scale = new THREE.Vector3()
    const geometries = [bushGeometry, grassGeometry, rockGeometry, woodGeometry],
      mats = [scrubMat, grassMat, rubbleMat, woodMat]
    const snags = spots
      .filter((s) => s.kind === 0 && hash(s.seed, 97) < 0.035)
      .map((s) => ({ ...s, kind: 3, scale: s.scale * 1.2 }))
    const all = [...spots, ...snags]
    for (let kind = 0; kind < 4; kind++) {
      const selected = all.filter((s) => s.kind === kind)
      if (!selected.length) continue
      const mesh = new THREE.InstancedMesh(geometries[kind]!, mats[kind]!, selected.length)
      mesh.castShadow = kind !== 1
      mesh.receiveShadow = true
      selected.forEach((s, i) => {
        quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash(s.seed, 83) * Math.PI * 2)
        scale.set(s.scale, s.scale * (kind === 2 ? 0.6 : 1), s.scale)
        matrix.compose(
          new THREE.Vector3(s.x, s.y + (kind === 2 ? 0.16 * s.scale : 0), s.z),
          quaternion,
          scale,
        )
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(
          i,
          new THREE.Color(kind === 0 ? 0xb5b895 : kind === 1 ? 0xe3d5a5 : 0xffffff).multiplyScalar(
            0.88 + hash(s.seed, 89) * 0.2,
          ),
        )
      })
      group.add(mesh)
    }
    return group
  }
  add(dressing(inner), 'red-rock-scrub', '沟岸与坡脚植被')
  add(dressing(outside), 'red-rock-outer-desert-dressing', '荒漠植被群落')

  return {
    root,
    update(seconds) {
      waterMat.opacity = 0.88 + Math.sin(seconds * 0.6) * 0.025
    },
    dispose() {
      const geometries = new Set<THREE.BufferGeometry>([
        bushGeometry,
        grassGeometry,
        rockGeometry,
        woodGeometry,
      ])
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) geometries.add(o.geometry)
      })
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      texture.dispose()
      root.removeFromParent()
    },
  }
}
