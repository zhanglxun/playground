import * as THREE from 'three'

import type { WorldDefinition } from '../types'
import { buildPalmTree, shrub } from '../coralCove/coveAssets'
import { flowerGeometry } from '../shared/islandCottage'
import { placeLandmark } from '../shared/landmarkPlacement'
import { createLighthouseBeam } from '../shared/lighthouseBeam'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { seedUnit } from '../shared/proceduralMath'
import { blossomTreeGeometry, lighthouseGeometries } from './polyforkModels'
import { fogFromSurface } from './waterFog'
import { DEEP_SEA } from './whaleBody'
import type { WhaleActing } from './whaleDirector'
import { TREE_KINDS, bloomDensity, isleTrees, type TreeKind } from './whaleIsleGround'
import { VillageBuffer } from './villageModels'
import { createWhaleSteam } from './whaleSteam'
import { LIGHTHOUSE, facingCove, inVillage, spotToWorld } from './whaleIsleLayout'
import { isleHeight, isleHeightAt, ridgeWeight, shoreDistance } from './whaleIsleTerrain'
import { WHALE_SCALE, planToWorld } from './whaleShape'
import { createWhaleVillage } from './whaleVillage'

const PALMS: readonly (readonly [number, number, number, number])[] = [
  // s, n, 高, 弯向
  [-44, 23, 9.4, 1.9],
  [-40.5, 25, 7.6, 1.3],
  [-21, 37.5, 8.6, 1.7],
  [38, 34, 9.2, 1.2],
  [41.5, 31, 7.4, 2],
]

/** 各种树缩到和樱花同一个尺子上；叶色往主题的草绿收一收。 */
const TREE_SIZE: Record<Exclude<TreeKind, 'blossom'>, [number, number, number]> = {
  oak: [0.72, 0.68, 0.76],
  shade: [0.58, 0.56, 0.58],
  pine: [0.74, 0.68, 0.74],
  treeFern: [0.62, 0.5, 0.62],
}
const TREE_PAINT: Partial<Record<TreeKind, readonly [number, number]>> = {
  oak: [0x70b058, 0x9cc455],
  shade: [0x488048, 0x4d9468],
  pine: [0x488040, 0x357a5c],
}

/** 航行时从旁边掠过的礁岛：让"岛在走"有参照。 */
const PASSING: readonly { x: number; z: number; size: number; seed: number }[] = [
  { x: 430, z: -150, size: 13, seed: 3 },
  { x: 760, z: 190, size: 9, seed: 11 },
  { x: 1080, z: -205, size: 16, seed: 23 },
]
const PASSING_LOOP = 1500

/** 路过的礁岛：中间圆、四周一圈沙，水下慢慢淡进深海。`t` 是离中心的相对半径。 */
function passingHeight(t: number, angle: number, size: number, seed: number): number {
  const edge = 1 + 0.16 * Math.sin(angle * 2 + seed) + 0.09 * Math.sin(angle * 5 + seed * 2)
  const u = t / edge
  if (u < 0.62) return size * (0.1 + 0.34 * (0.5 + 0.5 * Math.cos((u / 0.62) * Math.PI)))
  if (u < 1) return size * 0.1 * (1 - (u - 0.62) / 0.38)
  return -size * 1.5 * Math.pow(u - 1, 1.5)
}

function passingIsletGeometry(size: number, seed: number): THREE.BufferGeometry {
  const rings = 26,
    spokes = 48
  const position: number[] = [],
    colour: number[] = [],
    index: number[] = []
  const tint = new THREE.Color()
  const [grass, sand, shallow, deep] = [0x7fb25c, 0xf0dcaa, 0x63cbb6, DEEP_SEA].map(
    (hex) => new THREE.Color(hex),
  )
  for (let i = 0; i <= rings; i++)
    for (let j = 0; j <= spokes; j++) {
      const t = (i / rings) * 2,
        a = (j / spokes) * Math.PI * 2
      const h = passingHeight(t, a, size, seed)
      position.push(Math.cos(a) * t * size, h, Math.sin(a) * t * size)
      tint
        .copy(sand!)
        .lerp(grass!, THREE.MathUtils.smoothstep(h, size * 0.09, size * 0.14))
        .lerp(shallow!, THREE.MathUtils.smoothstep(-h, 0, 1.4))
        .lerp(deep!, THREE.MathUtils.smoothstep(-h, 1.4, size * 0.6))
      colour.push(tint.r, tint.g, tint.b)
      if (i < rings && j < spokes) {
        const b = i * (spokes + 1) + j,
          c = b + spokes + 1
        index.push(b, b + 1, c, b + 1, c + 1, c)
      }
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  const n = g.getAttribute('normal')
  for (let i = 0; i < n.count; i++)
    if (g.getAttribute('position').getY(i) < -1.5) n.setXYZ(i, 0, 1, 0)
  return g
}

export interface IsleScenery {
  group: THREE.Group
  update(acting: Readonly<WhaleActing>, time: number, night: number): void
  dispose(): void
}

export function createIsleScenery(definition: Readonly<WorldDefinition>): IsleScenery {
  const group = new THREE.Group()
  group.name = '岛上布景'
  const ctx = new LowPolyModelContext(isleHeightAt)
  ctx.glow.color.setHex(0xfff3da)
  ctx.glow.emissive.setHex(0xffc878)
  ctx.glow.emissiveIntensity = 2.2
  const own: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(item: T): T => {
    own.push(item)
    return item
  }
  const smooth = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))
  smooth.onBeforeCompile = (shader) =>
    fogFromSurface(shader, '(modelMatrix * vec4(transformed, 1.)).y')
  smooth.customProgramCacheKey = () => 'whale-passing-islet-v1'
  const baked = keep(
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true }),
  )

  // —— 树 ——
  const trees = isleTrees()
  const treeGeometry = Object.fromEntries(
    TREE_KINDS.map((kind) => {
      if (kind === 'blossom') return [kind, keep(blossomTreeGeometry())]
      const buffer = new VillageBuffer()
      buffer.add(kind, new THREE.Matrix4().makeScale(...TREE_SIZE[kind]), TREE_PAINT[kind])
      return [kind, keep(buffer.build())]
    }),
  ) as Record<TreeKind, THREE.BufferGeometry>
  const matrix = new THREE.Matrix4()
  for (const [k, kind] of TREE_KINDS.entries()) {
    const spots = trees.filter((tree) => tree.kind === kind)
    const mesh = keep(new THREE.InstancedMesh(treeGeometry[kind], baked, spots.length))
    mesh.name = `林坡 · ${kind}`
    spots.forEach((tree, i) => {
      const [x, , z] = spotToWorld(tree.s, tree.n)
      const tilt = (seedUnit(i * 7.7 + k) - 0.5) * 0.12
      matrix.compose(
        new THREE.Vector3(x, isleHeight(tree.s, tree.n) - 0.25, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, tree.yaw, -tilt)),
        new THREE.Vector3(1, 0.94 + seedUnit(i * 3.3) * 0.2, 1).multiplyScalar(tree.scale * 1.12),
      )
      mesh.setMatrixAt(i, matrix)
      const light = 0.92 + seedUnit(i * 5.9 + k) * 0.14
      mesh.setColorAt(i, new THREE.Color(light, light, light))
    })
    mesh.castShadow = mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    group.add(mesh)
  }

  const village = createWhaleVillage(ctx, group)
  const steam = createWhaleSteam()
  group.add(steam.group)

  // —— 沙滩椰树、林缘灌木、花 ——
  for (const [i, [s, n, height, bend]] of PALMS.entries()) {
    const [x, z] = planToWorld(s, n)
    ctx.onGround(x, z, () => buildPalmTree(ctx, group, x, z, height, bend, i, 2.1))
  }
  for (let i = 0, placed = 0; i < 400 && placed < 52; i++) {
    const s = -58 + seedUnit(i * 3.9) * 112,
      n = -13 + seedUnit(i * 6.7) * 6
    const w = ridgeWeight(s, n)
    if (w < 0.01 || w > 0.3 || shoreDistance(s, n) < 7) continue
    if (inVillage(s, n)) continue
    if (Math.hypot(LIGHTHOUSE.s - s, LIGHTHOUSE.n - n) < LIGHTHOUSE.radius / WHALE_SCALE) continue
    placed++
    const [x, z] = planToWorld(s, n)
    ctx.onGround(x, z, () => shrub(ctx, group, x, z, 1 + seedUnit(i) * 0.6, i, 0))
  }
  const bloom = flowerGeometry(ctx)
  for (let i = 0, placed = 0; i < 9000 && placed < 760; i++) {
    const s = -58 + seedUnit(i * 1.31) * 116,
      n = -10 + seedUnit(i * 2.17 + 4) * 46
    if (shoreDistance(s, n) < 11.5 || ridgeWeight(s, n) > 0.12 || inVillage(s, n)) continue
    if (seedUnit(i * 5.3) > bloomDensity(s, n) * 0.8) continue
    placed++
    const [x, z] = planToWorld(s, n)
    const size = 0.75 + seedUnit(i * 7.1) * 0.7
    ctx.add(
      group,
      bloom,
      [0xf7bfd0, 0xfdf3e4, 0xf29bb6, 0xf6d98a][Math.floor(seedUnit(i * 9.3) * 4)]!,
      [x, isleHeight(s, n) + 0.12, z],
      [size, size, size],
      [0.16, i, 0.1],
      ctx.foliage,
    )
  }

  // —— 灯塔 ——
  const tower = placeLandmark(new THREE.Group(), definition, 'whale-isle-lighthouse')
  tower.name = '船头灯塔'
  tower.rotation.y = facingCove(LIGHTHOUSE.s)
  tower.scale.setScalar(LIGHTHOUSE.scale)
  const light = lighthouseGeometries()
  const glassMaterial = keep(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      emissive: 0xffd08a,
      emissiveIntensity: 0,
      transparent: true,
      opacity: 0.55,
      roughness: 0.2,
    }),
  )
  for (const [geometry, material] of [
    [light.body, baked],
    [light.door, baked],
    [light.glass, glassMaterial],
  ] as const) {
    const mesh = new THREE.Mesh(keep(geometry), material)
    mesh.castShadow = material === baked
    mesh.receiveShadow = true
    tower.add(mesh)
  }
  const beamMaterial = keep(
    new THREE.MeshBasicMaterial({
      color: 0xffe2a6,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  )
  // 圆锥是空心壳：正对镜头的中线亮、两侧擦边处淡到零，看着才是一束光而不是一片塑料。
  beamMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = ('varying vec3 vBeam;\n' + shader.vertexShader).replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvBeam=normalMatrix*normal;',
    )
    shader.fragmentShader = ('varying vec3 vBeam;\n' + shader.fragmentShader).replace(
      '#include <color_fragment>',
      '#include <color_fragment>\ndiffuseColor.a*=pow(abs(normalize(vBeam).z),2.6)*1.7;',
    )
  }
  beamMaterial.customProgramCacheKey = () => 'whale-beam-v1'
  light.glass.computeBoundingBox()
  const lampY = light.glass.boundingBox!.getCenter(new THREE.Vector3()).y
  const beam = createLighthouseBeam({
    material: beamMaterial,
    length: 46,
    farRadius: 4.2,
    originHeight: lampY,
    groundY: 0,
    radialSegments: 20,
  })
  beam.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const cone = keep(node.geometry as THREE.BufferGeometry)
    // 光柱越远越淡，到头正好为零（加法混合，黑色即透明），不留一个切口。
    const p = cone.getAttribute('position')
    const fade = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) fade.fill(p.getY(i) > 0 ? 1 : 0, i * 3, i * 3 + 3)
    cone.setAttribute('color', new THREE.BufferAttribute(fade, 3))
  })
  beam.position.y = lampY
  tower.add(beam)
  group.add(tower)

  // —— 路过的礁岛 ——
  const passing = PASSING.map(({ x, z, size, seed }) => {
    const islet = new THREE.Group()
    islet.name = '路过的礁岛'
    group.add(islet)
    const land = new THREE.Mesh(keep(passingIsletGeometry(size, seed)), smooth)
    land.receiveShadow = land.castShadow = true
    islet.add(land)
    const grove = new VillageBuffer()
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4 + seed,
        r = size * 0.32 * seedUnit(seed + i * 9)
      const kind = (['oak', 'shade', 'pine'] as const)[i % 3]!
      matrix
        .makeRotationY(a)
        .scale(new THREE.Vector3(...TREE_SIZE[kind]).multiplyScalar(1.35))
        .setPosition(Math.cos(a) * r, passingHeight(r / size, a, size, seed) - 0.2, Math.sin(a) * r)
      grove.add(kind, matrix, TREE_PAINT[kind])
    }
    const wood = new THREE.Mesh(keep(grove.build()), baked)
    wood.castShadow = wood.receiveShadow = true
    islet.add(wood)
    return { islet, x, z }
  })
  ctx.flush()
  group.traverse((node) => {
    if (node instanceof THREE.InstancedMesh && node.material === ctx.glow)
      node.userData.isLampBulb = true
  })

  return {
    group,
    update(acting, time, night) {
      village.update(acting, time, night)
      steam.update(acting, time, night)
      for (const { islet, x, z } of passing) {
        // 从 +x 远处来，往 -x 去；转一圈后从远处重新出现（两头都在画面外）。
        const wrapped = THREE.MathUtils.euclideanModulo(x + 460 - acting.travel, PASSING_LOOP) - 460
        const far = THREE.MathUtils.smoothstep(Math.abs(wrapped), 400, 460)
        islet.position.set(wrapped, -far * 40, z)
        islet.visible = far < 1
      }
      glassMaterial.emissiveIntensity = night * 3
      beamMaterial.opacity = night * 0.13
      beam.visible = night > 0.02
      beam.rotation.y = time * 0.32
      ctx.glow.emissiveIntensity = 0.5 + night * 2.2
    },
    dispose() {
      village.dispose()
      steam.dispose()
      own.forEach((item) => item.dispose())
      ctx.dispose()
    },
  }
}
