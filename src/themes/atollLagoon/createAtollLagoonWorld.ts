import * as THREE from 'three'

import type { WorldDefinition, WorldRuntime } from '../types'
import { placeLandmark } from '../shared/landmarkPlacement'
import {
  ATOLL,
  CELL_SIZE,
  CORAL_PATCHES,
  MAP_HEIGHT,
  MAP_WIDTH,
  cellCenter,
  coralPatchSpans,
  islandSpans,
} from './atollLagoonTerrain'

/**
 * 热带环礁乐园的世界场景 —— **批次 A（灰盒）+ B（海面海岸样板）**。
 *
 * 全部几何都从 `atollLagoonTerrain.ts` 推导，不另写一份轮廓：M12 §2.1 要求"逻辑
 * 地形与视觉海岸线同源，禁止只改模型、不改网格"。岛体、沙滩环、浅海环都是同一份
 * `islandSpans()` 逐层外扩得到的。
 *
 * 见 docs/planning/milestones/M12-环岛礁湖乐园场景规划.md §4、§8。
 */

const COLORS = {
  deep: 0x166a9a,
  lagoon: 0x40c9c2,
  shallow: 0x89e4c9,
  foam: 0xf7fff7,
  sand: 0xf2e2b8,
  grass: 0x7fc98a,
  slope: 0x6ba874,
  rock: 0x9a9284,
  coral: [0xd96ba0, 0xe89a4f, 0xc06fd9, 0x59c9c2],
  timber: 0xa9764a,
  hotel: 0xf4efe4,
  lightBand: 0xd94f45,
} as const

/** 平面着色是全项目的美术语言：低多边形棱面而不是平滑渐变。 */
function flat(color: number, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.92, ...extra })
}

/** 把逐行区间向外扩 `cells` 格，用来在岛体外面套沙滩环与浅海环。 */
function expandSpans(
  spans: readonly { y: number; minX: number; maxX: number }[],
  cells: number,
): { y: number; minX: number; maxX: number }[] {
  const byRow = new Map<number, { y: number; minX: number; maxX: number }>()
  for (const span of spans) {
    for (let offset = -cells; offset <= cells; offset += 1) {
      const y = span.y + offset
      if (y < 0 || y >= MAP_HEIGHT) continue
      const grown = { y, minX: span.minX - cells, maxX: span.maxX + cells }
      const existing = byRow.get(y)
      if (!existing) byRow.set(y, grown)
      else {
        existing.minX = Math.min(existing.minX, grown.minX)
        existing.maxX = Math.max(existing.maxX, grown.maxX)
      }
    }
  }
  return [...byRow.values()].sort((a, b) => a.y - b.y)
}

/**
 * 把逐行区间铺成一层平板。
 *
 * 每行一个 `BoxGeometry` 再合并到一个 `THREE.Group`——网格强制的两单位台阶会被
 * 外层的沙滩环和浅海环盖住，这是新西兰海岸线用过的同一套办法。
 */
function createPlate(
  spans: readonly { y: number; minX: number; maxX: number }[],
  y: number,
  thickness: number,
  material: THREE.Material,
): THREE.Group {
  const group = new THREE.Group()
  const geometry = new THREE.BoxGeometry(1, 1, 1)
  for (const span of spans) {
    const width = (span.maxX - span.minX + 1) * CELL_SIZE
    const start = cellCenter(span.minX, span.y)
    const end = cellCenter(span.maxX, span.y)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.scale.set(width, thickness, CELL_SIZE)
    mesh.position.set((start.x + end.x) / 2, y - thickness / 2, start.z)
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

/**
 * 海面：一张大平面，顶点上叠三层不同频率/方向的正弦位移 + 平面着色。
 *
 * **刻意不用 `three/examples/jsm/objects/Water`**：那个实现内部持一个
 * `WebGLRenderTarget` 并在 `onBeforeRender` 里再跑一遍 `renderer.render()`，每帧
 * 多一整趟场景渲染，而且是写实水面风格，与本项目低多边形平面着色的调性冲突。
 * 正弦位移的成本只有每帧写一次顶点缓冲，波峰自然形成棱面。见 M12 §4.1。
 */
function createOcean(
  color: number,
  size: number,
  segments: number,
  y: number,
  opacity: number,
  shape: 'square' | 'disc' = 'square',
) {
  // 礁湖必须是圆盘：方形平面的直边会读成"一块贴上去的色片"，而不是环礁的浅水区。
  const geometry =
    shape === 'disc'
      ? new THREE.CircleGeometry(size / 2, segments * 2, segments)
      : new THREE.PlaneGeometry(size, size, segments, segments)
  geometry.rotateX(-Math.PI / 2)
  const material = flat(color, { transparent: true, opacity, roughness: 0.34, metalness: 0.05 })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = y
  const position = geometry.getAttribute('position') as THREE.BufferAttribute
  const baseX = new Float32Array(position.count)
  const baseZ = new Float32Array(position.count)
  for (let i = 0; i < position.count; i += 1) {
    baseX[i] = position.getX(i)
    baseZ[i] = position.getZ(i)
  }
  return {
    mesh,
    update(elapsed: number) {
      for (let i = 0; i < position.count; i += 1) {
        const x = baseX[i]!
        const z = baseZ[i]!
        const wave =
          Math.sin(x * 0.055 + elapsed * 0.55) * 0.34 +
          Math.sin(z * 0.041 - elapsed * 0.42) * 0.26 +
          Math.sin((x + z) * 0.088 + elapsed * 0.83) * 0.13
        position.setY(i, wave)
      }
      position.needsUpdate = true
      geometry.computeVertexNormals()
    },
  }
}

/** 环岛浪花：一圈环形几何体，不走深度贴图混合（M12 §4.1）。 */
function createFoamRing(
  y: number,
  spans: readonly { y: number; minX: number; maxX: number }[],
): THREE.Mesh {
  // 半径从实际岛形推导，而不是用平均半径——海岸线有 ±3.4 格扰动，用平均值会让
  // 浪花环在凸出的岸段被岛体埋掉（第一版就是这样，西侧只剩一段弧）。
  let maxRadius = 0
  for (const span of spans) {
    for (const x of [span.minX, span.maxX]) {
      maxRadius = Math.max(
        maxRadius,
        Math.hypot(x + 0.5 - ATOLL.center.x, span.y + 0.5 - ATOLL.center.y),
      )
    }
  }
  const outer = (maxRadius + 1.4) * CELL_SIZE
  const geometry = new THREE.RingGeometry(outer - 2.4, outer + 1.6, 96, 1)
  geometry.rotateX(-Math.PI / 2)
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color: COLORS.foam,
      transparent: true,
      opacity: 0.5,
      roughness: 1,
      depthWrite: false,
    }),
  )
  mesh.position.y = y
  mesh.renderOrder = 1
  return mesh
}

/**
 * 珊瑚小岛与礁石的**岛体**。
 *
 * 第一版只画了水面上的珊瑚锥，五处保护区在画面上读成"撒了点碎渣"而不是岛礁
 * （M12 §1 要求的第五个视觉层次「远处零星岛礁」因此不成立）。这里按同一份
 * `classifyCell` 的保护区格子给它们铺礁岩 + 沙帽，露出水面。
 */
function createIslets(groundSurfaceY: number, waterLevel: number): THREE.Group {
  const group = new THREE.Group()
  group.name = 'Coral Islets'
  const rock = flat(COLORS.rock)
  const sand = flat(COLORS.sand)
  for (const [index, spans] of coralPatchSpans().entries()) {
    if (spans.length === 0) continue
    // 大的礁盘（北侧珊瑚小岛）露出水面更多，小潮池只是刚刚破水。
    const lift = spans.length > 8 ? 1.9 : 0.85
    group.add(createPlate(spans, waterLevel + lift, lift + 1.1, rock))
    // 沙帽只盖内圈，让边缘留出一圈礁岩，避免读成"一块白饼"
    const inner = spans
      .filter((span) => span.maxX - span.minX > 2)
      .map((span) => ({ y: span.y, minX: span.minX + 1, maxX: span.maxX - 1 }))
    if (inner.length > 2 && index === 0) {
      group.add(createPlate(inner, waterLevel + lift + 0.3, 0.4, sand))
    }
  }
  return group
}

/** 珊瑚礁：礁湖里的保护区，四色低多边形簇，实例化。 */
function createCoral(waterLevel: number): THREE.Group {
  const group = new THREE.Group()
  group.name = 'Coral Patches'
  const geometry = new THREE.ConeGeometry(0.6, 1.8, 5)
  for (const [index, color] of COLORS.coral.entries()) {
    const dummies: THREE.Matrix4[] = []
    for (const [patchIndex, patch] of CORAL_PATCHES.entries()) {
      const count = Math.round(patch.radius * 5)
      for (let i = 0; i < count; i += 1) {
        const seed = i * 7 + patchIndex * 31 + index * 101
        if (seed % COLORS.coral.length !== index) continue
        const angle = (seed % 360) * 0.0174 * 7
        const distance = (((seed * 13) % 100) / 100) * patch.radius
        const world = cellCenter(
          patch.x + Math.cos(angle) * distance,
          patch.y + Math.sin(angle) * distance,
        )
        const scale = 0.7 + (((seed * 17) % 60) / 100) * 1.1
        const matrix = new THREE.Matrix4()
        matrix.compose(
          new THREE.Vector3(world.x, waterLevel + 0.3 * scale, world.z),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle),
          new THREE.Vector3(scale, scale * 1.3, scale),
        )
        dummies.push(matrix)
      }
    }
    if (dummies.length === 0) continue
    const mesh = new THREE.InstancedMesh(geometry, flat(color, { roughness: 0.7 }), dummies.length)
    dummies.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    mesh.instanceMatrix.needsUpdate = true
    group.add(mesh)
  }
  return group
}

function box(
  size: readonly [number, number, number],
  color: number,
  at: readonly [number, number, number],
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), flat(color))
  mesh.position.set(...at)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** 灰盒地标：形体和体量正确即可，精细建模在批次 C。 */
function createJetty(definition: Readonly<WorldDefinition>): THREE.Group {
  const root = placeLandmark(new THREE.Group(), definition, 'atoll-entrance-jetty')
  root.name = '海湾入口码头'
  root.add(box([14, 0.6, 5], COLORS.timber, [0, 0.3, 0]))
  for (const x of [-5, 5]) {
    root.add(box([1, 5, 1], COLORS.timber, [x, 2.5, 0]))
    root.add(box([1, 1, 5.6], COLORS.timber, [x, 5.2, 0]))
  }
  root.add(box([12, 1.1, 0.9], COLORS.foam, [0, 5.9, 0]))
  return root
}

function createLighthouse(definition: Readonly<WorldDefinition>): {
  root: THREE.Group
  beam: THREE.Group
} {
  const root = placeLandmark(new THREE.Group(), definition, 'atoll-reef-lighthouse')
  root.name = '礁湖灯塔'
  root.add(box([7, 1.6, 7], COLORS.rock, [0, 0.8, 0]))
  for (let i = 0; i < 5; i += 1) {
    const radius = 2.3 - i * 0.28
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(radius - 0.28, radius, 3, 10),
      flat(i % 2 === 0 ? COLORS.foam : COLORS.lightBand),
    )
    band.position.y = 2.4 + i * 3
    band.castShadow = true
    root.add(band)
  }
  const lantern = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 1.5, 2.2, 10),
    flat(0xfff0bf, { emissive: 0xffb347, emissiveIntensity: 1.3, roughness: 0.28 }),
  )
  lantern.position.y = 18.6
  root.add(lantern)
  const beam = new THREE.Group()
  beam.position.y = 18.6
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(3.4, 26, 4, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xffe6a8,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  )
  cone.rotation.z = Math.PI / 2
  cone.position.x = 13
  beam.add(cone)
  root.add(beam)
  return { root, beam }
}

function createHotel(definition: Readonly<WorldDefinition>): THREE.Group {
  const root = placeLandmark(new THREE.Group(), definition, 'atoll-island-hotel')
  root.name = '海岛度假酒店'
  root.add(box([22, 4, 12], COLORS.hotel, [0, 2, 0]))
  root.add(box([18, 3.4, 10], COLORS.hotel, [0, 5.7, -0.6]))
  root.add(box([12, 3, 8], COLORS.hotel, [-2, 8.9, -1]))
  root.add(box([24, 0.5, 14], COLORS.timber, [0, 0.25, 1]))
  // 泳池露台
  root.add(box([7, 0.4, 4], COLORS.lagoon, [7, 0.6, 4]))
  return root
}

function createBoardwalk(definition: Readonly<WorldDefinition>): THREE.Group {
  const root = placeLandmark(new THREE.Group(), definition, 'atoll-snorkel-boardwalk')
  root.name = '观景木栈道'
  for (let i = 0; i < 9; i += 1) {
    root.add(box([4.2, 0.4, 3], COLORS.timber, [-i * 4, 0.6, i * 0.7]))
    if (i % 2 === 0) root.add(box([0.5, 1.8, 0.5], COLORS.timber, [-i * 4, -0.2, i * 0.7]))
  }
  root.add(box([5, 0.5, 5], COLORS.timber, [-36, 0.6, 6]))
  return root
}

export function createAtollLagoonWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = 'Atoll Lagoon World'
  const { groundSurfaceY, waterLevel } = definition.environment
  const worldSpan = MAP_WIDTH * CELL_SIZE

  // 三层水色（M12 §4.1）：外海最低最深，礁湖抬高一点、更亮更透。
  // 外海要铺满整个视锥：视高 200、斜俯视时画面对角远超地图本身，铺小了四角会露出
  // 天空底色（第一版就是这样）。
  const deepSea = createOcean(COLORS.deep, worldSpan * 5, 64, waterLevel - 0.35, 0.95)
  const lagoon = createOcean(
    COLORS.lagoon,
    ATOLL.lagoonRadius * 2 * CELL_SIZE,
    28,
    waterLevel + 0.1,
    0.72,
    'disc',
  )

  const spans = islandSpans()
  const shallowRing = createPlate(
    expandSpans(spans, 3),
    waterLevel + 0.34,
    0.5,
    flat(COLORS.shallow, { transparent: true, opacity: 0.75 }),
  )
  const beach = createPlate(expandSpans(spans, 1), groundSurfaceY + 0.02, 1.5, flat(COLORS.sand))
  const island = createPlate(spans, groundSurfaceY + 0.08, 2.2, flat(COLORS.grass))

  // 北坡：抬高的不可建造地貌。它必须落在 `background` 格上——放置逻辑锚定单一
  // 常量高度，可建造格之上不能有起伏（M12 §4.2）。
  const slope = new THREE.Group()
  slope.name = 'North Slope'
  for (const span of spans) {
    if (span.y > 31) continue
    const lift = 1.2 + (31 - span.y) * 0.55
    const width = (span.maxX - span.minX + 1) * CELL_SIZE
    const start = cellCenter(span.minX, span.y)
    const end = cellCenter(span.maxX, span.y)
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, lift, CELL_SIZE), flat(COLORS.slope))
    mesh.position.set((start.x + end.x) / 2, groundSurfaceY + lift / 2, start.z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    slope.add(mesh)
  }

  const foam = createFoamRing(waterLevel + 0.42, spans)
  const islets = createIslets(groundSurfaceY, waterLevel)
  const coral = createCoral(waterLevel)
  const jetty = createJetty(definition)
  const lighthouse = createLighthouse(definition)
  const hotel = createHotel(definition)
  const boardwalk = createBoardwalk(definition)

  const register = (object: THREE.Object3D, id: string) => {
    object.userData.sceneElementId = id
    return object
  }
  register(deepSea.mesh, 'atoll-open-ocean')
  register(lagoon.mesh, 'atoll-lagoon-water')
  register(beach, 'atoll-beaches')
  register(coral, 'atoll-coral-reefs')
  register(islets, 'atoll-coral-islets')
  register(slope, 'atoll-north-slope')
  register(foam, 'atoll-surf-line')

  root.add(
    deepSea.mesh,
    lagoon.mesh,
    shallowRing,
    beach,
    island,
    slope,
    foam,
    islets,
    coral,
    jetty,
    lighthouse.root,
    hotel,
    boardwalk,
  )

  return {
    root,
    seasonalMaterials: [],
    update(elapsedGameSeconds) {
      deepSea.update(elapsedGameSeconds)
      lagoon.update(elapsedGameSeconds * 1.35)
      lighthouse.beam.rotation.y = elapsedGameSeconds * 0.4
    },
    dispose() {
      root.removeFromParent()
    },
  }
}
