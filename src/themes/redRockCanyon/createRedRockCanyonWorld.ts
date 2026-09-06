import * as THREE from 'three'

import { TERRACE_STEP_HEIGHT } from '../shared/terraceTerrain'
import { createTerracedTerrain } from '../shared/terraceTerrainGeometry'
import { placeLandmark } from '../shared/landmarkPlacement'
import {
  CELL_SIZE,
  MAP_HEIGHT,
  MAP_WIDTH,
  ORIGIN_WORLD_X,
  ORIGIN_WORLD_Z,
  RED_ROCK_TERRAIN_FIELD,
  cellCenter,
  isRiverCell,
} from './redRockCanyonTerrain'
import type { WorldDefinition, WorldRuntime } from '../types'

/**
 * 红岩峡谷的世界几何。
 *
 * 美术锚点是**纪念碑谷那张照片**，不是羚羊谷那张：羚羊谷的波浪岩壁靠体积光和极窄
 * 景深，本技术栈（`MeshStandardMaterial` + 正交相机 + 无后处理）到不了；纪念碑谷的
 * 红土平原 + 远景孤峰 + 横向层理色带则完全在能力范围内，而且正交相机反倒帮忙——
 * 孤峰的剪影会很干净。这条取舍在立项时已当面说明。
 *
 * 地貌本身不在这里：它是 `redRockCanyonTerrain.ts` 的层号，由
 * `createTerracedTerrain()` 生成台面与崖面。这个文件只负责给它上色，再加上河、
 * 岩拱、灌木和远景。
 */

const CANYON_LEVELS = { riverbed: -2, bench: -1, plain: 0, apron: 1 } as const

/**
 * 每层台面的颜色。
 *
 * ## 调色的依据（第一版被判"太深、整片一个色"之后重做）
 *
 * 抄的是埃及主题的**结构**而不是它的色相：那边沙子本身很浅（0xe8ce96 / 0xdcbc7e，
 * 高明度、中饱和），深色只留给极少量的阴影石，画面的对比全靠补色点缀——绿植、
 * 青绿的尼罗河、孔雀蓝彩绘、粉莲花。第一版红岩把平原、裙摆、峰体、崖面全挤在
 * 0x94452d~0xc06a45 这条又深又饱和的窄带里，于是既闷又分不出层次。
 *
 * 现在按**明度**排开，让玩家看得最多的平原最亮：
 *
 * | 层 | 是什么 | 为什么是这个明度 |
 * | --- | --- | --- |
 * | `0` | 平原（主建设面） | **最亮，而且是浅沙不是红土**——见下 |
 * | `+1` | 裙摆 | 中 |
 * | `+3`/`+4` | 峰顶 | 略深，把孤峰从平原上「拔」出来 |
 * | `-1`/`-2` | 峡谷台阶与河床 | 偏冷偏深，暗示它在阴影里 |
 *
 * 峡谷那两层是**偏冷**而不是单纯压暗：正午的峡谷底本来就由天光而非直射日光照亮，
 * 单纯压暗只会脏，往灰紫偏一点才读得出「背光」。
 *
 * ## 为什么主建设面是浅沙而不是红土
 *
 * 第二版把 0 层调成了浅一档的红（0xd08a63），画面还是「一族红色从脚下铺到天边」。
 * 埃及给了答案：它的可建区是一整块**浅色沙垫**，周围沙丘反而更深，重色（绿洲的绿、
 * 尼罗河的青）全留给景物，于是玩家一眼看得出哪块地是自己的，眼睛也有地方休息。
 *
 * 红岩照这个结构走：**红岩是景，玩家脚下是浅沙。** 纪念碑谷那张照片本来也是这样——
 * 前景平原是浅沙色，红只集中在孤峰上。
 */
const SURFACE_COLORS: Readonly<Record<number, number>> = {
  [-2]: 0xa9765c,
  [-1]: 0xb98466,
  0: 0xdcb595,
  1: 0xc27a52,
  3: 0xb26a46,
  4: 0xa96343,
}

/**
 * 崖面的层理色带。
 *
 * 四色循环、每条 1 世界单位——`TERRACE_STEP_HEIGHT` 是 4，能整除，所以谷沿（4 单位）
 * 与孤峰（12/16 单位）上的同一条岩层在绝对高度上对得齐。改成不能整除的数值，拐角处
 * 的层理就会错开。
 *
 * **四条里必须有一条是真的浅色。** 第一版四条都落在中深区间，崖面糊成一片深红、
 * 层理等于没画——层理是靠明暗差读出来的，不是靠色相差。
 */
const STRATA = {
  bandHeight: 1,
  colors: [0xc07c55, 0xdba97f, 0xa96444, 0xcb8f63],
} as const

function surfaceColorFor(level: number): number {
  return SURFACE_COLORS[level] ?? SURFACE_COLORS[0]!
}

interface RedRockMaterials {
  surfaces: Map<number, THREE.MeshStandardMaterial>
  /** 0 层平原。 */
  plain: THREE.MeshStandardMaterial
  /**
   * 外围沙原。比图内平原**深一档**，不是共用同一份。
   *
   * 共用是第一版的做法（「接缝不能有色差」），结果从脚下到天边都是同一块橙色。
   * 现在照埃及的结构走：那边的可建区是一整块**浅色沙垫**（0xe8ce96），周围沙丘反而
   * 更深（0xd8b06c），于是玩家一眼就看得出「这块地是我的」，而重色全留给景物。
   * 红岩同理——红岩是景，玩家脚下是浅沙。接缝落在地图边界上，被外圈那道不可建的
   * 留白和一圈灌丛盖着。
   */
  outerPlain: THREE.MeshStandardMaterial
  cliff: THREE.MeshStandardMaterial
  water: THREE.MeshStandardMaterial
  wetSand: THREE.MeshStandardMaterial
  scrub: THREE.MeshStandardMaterial
  deadWood: THREE.MeshStandardMaterial
  rubble: THREE.MeshStandardMaterial
  archRock: THREE.MeshStandardMaterial
  horizon: THREE.MeshStandardMaterial
  horizonBase: THREE.MeshStandardMaterial
}

function createMaterials(): RedRockMaterials {
  const plain = new THREE.MeshStandardMaterial({ color: surfaceColorFor(0), roughness: 1 })
  return {
    surfaces: new Map([[0, plain]]),
    plain,
    outerPlain: new THREE.MeshStandardMaterial({ color: 0xc9906c, roughness: 1 }),
    cliff: new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.95,
    }),
    water: new THREE.MeshStandardMaterial({
      // 河是这张图上唯一的冷色，也是唯一的补色。压深了就只剩一条黑缝；抬亮之后它
      // 才真的在给一片暖红降火——埃及靠青绿的尼罗河做的是同一件事。
      color: 0x6fa8ae,
      roughness: 0.25,
      metalness: 0.05,
      transparent: true,
      opacity: 0.86,
    }),
    // 干河滩是全图最亮的一块。红岩国家公园的河谷底本来就是浅色卵石滩，这条浅色顺着
    // 河蜿蜒，是把「这里有条河」读出来的主要线索。
    wetSand: new THREE.MeshStandardMaterial({ color: 0xe0cbaa, roughness: 1 }),
    // 鼠尾草绿。灌木是画面上仅有的绿，压暗了就是一堆黑点；抬到接近平原的明度、
    // 保持低饱和，它才像干旱灌丛而不是草坪。
    scrub: new THREE.MeshStandardMaterial({ color: 0x8a9b62, flatShading: true, roughness: 0.9 }),
    deadWood: new THREE.MeshStandardMaterial({ color: 0xa8937a, flatShading: true }),
    // 碎石。把大片红土打散靠的是灌丛 + 碎石这两样密而小的东西，靠明度差起作用。
    //
    // 曾经还有第三样「浅色沙斑」——贴在地上的浅色矩形片。**已删除**：硬边的旋转矩形
    // 在低多边形风格里怎么调都像满地纸片，而不像风吹出来的沙。要做地表色斑只能走
    // 顶点色或贴图，不能靠贴一堆片。
    rubble: new THREE.MeshStandardMaterial({ color: 0xb88163, flatShading: true, roughness: 1 }),
    archRock: new THREE.MeshStandardMaterial({
      color: 0xc47b50,
      flatShading: true,
      roughness: 0.9,
    }),
    /**
     * 远景台地——**大气透视**，整套配色里最要紧的一条。
     *
     * 远处的岩体不该是「同样的红、只是小一点」，而应该被空气洗成偏冷的淡灰紫。
     * 第一版用 0x8f6a5c（比近处还深的棕），于是远景压在前景上、整张图糊成一团。
     * 第二版矫枉过正推到 0xc3aaa6，红色被抽干，远处成了几块灰水泥。现在保留一点红
     * 相、只把饱和度洗掉一半——被空气洗淡的红岩还是红岩，不会变成水泥。
     */
    horizon: new THREE.MeshStandardMaterial({ color: 0xc99a86, flatShading: true, roughness: 1 }),
    // 远景台地的基座比峰体再淡一档：越靠近地面的部分被空气洗得越厉害。
    horizonBase: new THREE.MeshStandardMaterial({
      color: 0xd3a894,
      flatShading: true,
      roughness: 1,
    }),
  }
}

/** 确定性伪随机：布景不能靠 `Math.random()`，否则每次进场都换一张图。 */
function hash(index: number, salt: number): number {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453
  return value - Math.floor(value)
}

function createTerrain(groundY: number, materials: RedRockMaterials): THREE.Group {
  const group = createTerracedTerrain({
    field: RED_ROCK_TERRAIN_FIELD,
    cellSize: CELL_SIZE,
    originWorldX: ORIGIN_WORLD_X,
    originWorldZ: ORIGIN_WORLD_Z,
    groundSurfaceY: groundY,
    surfaceMaterialFor: (level) => {
      let material = materials.surfaces.get(level)
      if (!material) {
        material = new THREE.MeshStandardMaterial({
          color: surfaceColorFor(level),
          roughness: 1,
        })
        materials.surfaces.set(level, material)
      }
      return material
    },
    cliffMaterial: materials.cliff,
    strata: STRATA,
  })
  group.name = '红岩地貌'
  return group
}

/**
 * 河。
 *
 * 水面与湿河滩都**抬在河床台面之上**，各差几厘米。两条约束一起满足：
 * - 不能与河床共面——正交相机下两个精确共面的面会打架成一条闪烁带（环礁的
 *   `groundSurfaceY` 事故就是这么来的）；
 * - 也不能压在河床**下面**。第一版就是往下压了 0.12，于是整条河被河床盖住，画面里
 *   一滴水都没有，而单元测试照样全绿——"存在但看不见"只有截图能抓。
 */
function createRiver(groundY: number, materials: RedRockMaterials): THREE.Group {
  const group = new THREE.Group()
  group.name = '峡谷河'
  const riverY = groundY + CANYON_LEVELS.riverbed * TERRACE_STEP_HEIGHT

  const cells: Array<{ x: number; y: number }> = []
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) if (isRiverCell(x, y)) cells.push({ x, y })
  }
  if (cells.length === 0) return group

  // 逐行合并成长条：一格一个 quad 在 56 行上就是几百个，而河是连续的。
  const strips: Array<{ y: number; minX: number; maxX: number }> = []
  for (const cell of cells) {
    const last = strips[strips.length - 1]
    if (last && last.y === cell.y && last.maxX + 1 === cell.x) last.maxX = cell.x
    else strips.push({ y: cell.y, minX: cell.x, maxX: cell.x })
  }

  const water = new THREE.Group()
  for (const strip of strips) {
    const width = (strip.maxX - strip.minX + 1) * CELL_SIZE
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, CELL_SIZE), materials.water)
    plane.rotation.x = -Math.PI / 2
    const center = cellCenter((strip.minX + strip.maxX) / 2, strip.y)
    plane.position.set(center.x, riverY + 0.06, center.z)
    plane.receiveShadow = true
    water.add(plane)
    // 湿河滩：夹在河床与水面之间，从水两侧探出半格，专门吃掉水陆的硬边。
    //
    // z 方向严格取一格宽。第一版取 1.2 格想让接缝柔一点，结果相邻两行的河滩在同一
    // 高度上**互相重叠**——正交相机下这就是一条闪烁带。要柔化只能在 x 方向做。
    const sand = new THREE.Mesh(
      new THREE.PlaneGeometry(width + CELL_SIZE, CELL_SIZE),
      materials.wetSand,
    )
    sand.rotation.x = -Math.PI / 2
    sand.position.set(center.x, riverY + 0.02, center.z)
    sand.receiveShadow = true
    water.add(sand)
  }
  group.add(water)
  return group
}

/**
 * 岩拱——首屏用来认出这个主题的核心地标。
 *
 * 三座孤峰是地形（层号）而不是可摆放对象，所以核心地标另立一个：拱门是红岩国家公园
 * 最容易一眼认出的形状，而且它是单体、能进 `WorldDefinition.landmarks` 的单一真相。
 *
 * 拱圈由沿半椭圆排布的短段拼成，段与段之间留一点角度差 —— 一条光滑的管子看着像塑料，
 * 分段 + `flatShading` 才有砂岩被风蚀出来的棱面。
 */
function createArch(
  definition: Readonly<WorldDefinition>,
  materials: RedRockMaterials,
): THREE.Group {
  const group = new THREE.Group()
  group.name = '风蚀岩拱'

  const spanHalf = 5.5
  const height = 9
  const segments = 14
  for (let i = 0; i < segments; i += 1) {
    const from = (i / segments) * Math.PI
    const to = ((i + 1) / segments) * Math.PI
    const mid = (from + to) / 2
    // 拱圈越靠顶越薄：拱脚粗、拱心细，是砂岩拱真实的受力形状。
    const thickness = 2.6 - 1.1 * Math.sin(mid)
    const ax = -Math.cos(from) * spanHalf
    const ay = Math.sin(from) * height
    const bx = -Math.cos(to) * spanHalf
    const by = Math.sin(to) * height
    const length = Math.hypot(bx - ax, by - ay) * 1.08
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(length, thickness, thickness * 1.4),
      materials.archRock,
    )
    block.position.set((ax + bx) / 2, (ay + by) / 2, 0)
    block.rotation.z = Math.atan2(by - ay, bx - ax)
    block.rotation.y = (hash(i, 3) - 0.5) * 0.18
    block.castShadow = true
    block.receiveShadow = true
    group.add(block)
  }

  // 两条拱脚：把拱圈坐进地里，否则拱脚悬在地面上一截。
  for (const side of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.4, 3.8), materials.archRock)
    foot.position.set(side * spanHalf, 0.6, 0)
    foot.castShadow = true
    foot.receiveShadow = true
    group.add(foot)
  }

  return placeLandmark(group, definition, 'red-rock-arch')
}

/**
 * 沙漠灌木与枯木。
 *
 * **只种在不可建的层上**（裙摆 +1 与峡谷台阶 −1）。种在可建格上会和玩家盖的设施
 * 抢位置——新西兰踩过这个：植被和建造区重叠时，玩家一放东西就穿模。
 */
function createScrub(groundY: number, materials: RedRockMaterials): THREE.Group {
  const group = new THREE.Group()
  group.name = '沙漠灌丛'

  const spots: Array<{ x: number; z: number; y: number; scale: number }> = []
  let index = 0
  for (let y = 0; y < MAP_HEIGHT; y += 1) {
    for (let x = 0; x < MAP_WIDTH; x += 1) {
      const level = RED_ROCK_TERRAIN_FIELD.levelAt(x, y)
      if (level !== CANYON_LEVELS.apron && level !== CANYON_LEVELS.bench) continue
      index += 1
      if (hash(index, 1) > 0.14) continue
      const center = cellCenter(x, y)
      spots.push({
        x: center.x + (hash(index, 5) - 0.5) * CELL_SIZE,
        z: center.z + (hash(index, 7) - 0.5) * CELL_SIZE,
        y: groundY + level * TERRACE_STEP_HEIGHT,
        scale: 0.7 + hash(index, 9) * 0.8,
      })
    }
  }
  if (spots.length === 0) return group

  // 灌木是一颗压扁的低面球：沙漠灌丛的轮廓本来就是团状的，多面体反而更假。
  const bushes = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.62, 0),
    materials.scrub,
    spots.length,
  )
  bushes.castShadow = true
  const matrix = new THREE.Matrix4()
  const quaternion = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  spots.forEach((spot, i) => {
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash(i, 11) * Math.PI * 2)
    scale.set(spot.scale, spot.scale * 0.62, spot.scale)
    matrix.compose(new THREE.Vector3(spot.x, spot.y + 0.3 * spot.scale, spot.z), quaternion, scale)
    bushes.setMatrixAt(i, matrix)
  })
  bushes.instanceMatrix.needsUpdate = true
  group.add(bushes)

  // 枯木：数量少得多，只为在灌丛里打破"一片同样的团"。
  const snags = spots.filter((_, i) => hash(i, 13) > 0.9)
  if (snags.length > 0) {
    const trunks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.08, 0.16, 1, 5),
      materials.deadWood,
      snags.length,
    )
    trunks.castShadow = true
    snags.forEach((spot, i) => {
      const tall = 1.6 + hash(i, 17) * 1.4
      quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), (hash(i, 19) - 0.5) * 0.3)
      scale.set(1, tall, 1)
      matrix.compose(new THREE.Vector3(spot.x, spot.y + tall / 2, spot.z), quaternion, scale)
      trunks.setMatrixAt(i, matrix)
    })
    trunks.instanceMatrix.needsUpdate = true
    group.add(trunks)
  }

  return group
}

/**
 * 外围沙原——**一圈，不是一整块**。
 *
 * 第一版没有它，整张地图从游戏镜头看去是一块悬在天上的板，四边直接切断。补它的思路
 * 抄环礁的 `createOuterOcean()`，但**必须做成环而不是铺满**：铺满的话它会从峡谷底下
 * 穿出来——峡谷在 −1/−2 层，一张压在 0 层稍下方的大板正好填满那道沟。做成环就完全
 * 不重叠，接缝是共边而不是共面，也就没有闪烁。
 */
function createOuterDesert(groundY: number, materials: RedRockMaterials): THREE.Group {
  const group = new THREE.Group()
  group.name = '外围沙原'
  const halfX = (MAP_WIDTH * CELL_SIZE) / 2
  const halfZ = (MAP_HEIGHT * CELL_SIZE) / 2
  const reach = 190

  const bands: Array<[minX: number, maxX: number, minZ: number, maxZ: number]> = [
    [-reach, reach, -reach, -halfZ],
    [-reach, reach, halfZ, reach],
    [-reach, -halfX, -halfZ, halfZ],
    [halfX, reach, -halfZ, halfZ],
  ]
  for (const [minX, maxX, minZ, maxZ] of bands) {
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX, maxZ - minZ), materials.plain)
    plate.rotation.x = -Math.PI / 2
    plate.position.set((minX + maxX) / 2, groundY, (minZ + maxZ) / 2)
    plate.receiveShadow = true
    group.add(plate)
  }
  return group
}

/**
 * 外围沙原上的点缀——灌丛、碎石、浅色沙斑。
 *
 * ## 为什么这一块最要紧
 *
 * 默认机位（正交、仰角约 34°、视高 88）下**地面铺满整个画面**，而图内平原必须留给
 * 玩家盖东西，不能种任何东西。于是屏幕上大半的面积是图外那圈沙原——第一版它是一整块
 * 纯色板，「整个地图颜色太深、整片一个色」的观感主要就是它贡献的。
 *
 * 参考照片里打散这片红土的正是漫山遍野的鼠尾草丛、碎石和浅色沙沟。它们全在图外，
 * 不占一格可建地，也不参与任何放置逻辑。
 *
 * 密度**近密远疏**：近处要有细节撑住画面，远处要留白给远景台地和雾。
 */
function createOuterDressing(groundY: number, materials: RedRockMaterials): THREE.Group {
  const group = new THREE.Group()
  group.name = '外围沙原点缀'
  const halfX = (MAP_WIDTH * CELL_SIZE) / 2
  const halfZ = (MAP_HEIGHT * CELL_SIZE) / 2
  const reach = 190
  const step = 5

  const bushes: Array<{ x: number; z: number; scale: number }> = []
  const rocks: Array<{ x: number; z: number; scale: number; rotation: number }> = []

  let index = 0
  for (let z = -reach; z < reach; z += step) {
    for (let x = -reach; x < reach; x += step) {
      // 图内交给地形，这里只管环
      if (x > -halfX && x < halfX && z > -halfZ && z < halfZ) continue
      index += 1
      const jitterX = x + (hash(index, 51) - 0.5) * step * 1.6
      const jitterZ = z + (hash(index, 53) - 0.5) * step * 1.6
      // 近密远疏：离地图边缘越远，落选概率越高。
      const distance = Math.max(Math.abs(jitterX) - halfX, Math.abs(jitterZ) - halfZ)
      const density = Math.max(0.06, 0.55 - (distance / (reach - halfZ)) * 0.5)
      const roll = hash(index, 57)
      if (roll < density * 0.62) {
        bushes.push({ x: jitterX, z: jitterZ, scale: 0.6 + hash(index, 59) * 0.9 })
      } else if (roll < density) {
        rocks.push({
          x: jitterX,
          z: jitterZ,
          scale: 0.8 + hash(index, 61) * 1.6,
          rotation: hash(index, 67) * Math.PI,
        })
      }
    }
  }

  const matrix = new THREE.Matrix4()
  const quaternion = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)

  if (bushes.length > 0) {
    const mesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.62, 0),
      materials.scrub,
      bushes.length,
    )
    mesh.castShadow = true
    bushes.forEach((spot, i) => {
      quaternion.setFromAxisAngle(up, hash(i, 83) * Math.PI * 2)
      scale.set(spot.scale, spot.scale * 0.6, spot.scale)
      matrix.compose(
        new THREE.Vector3(spot.x, groundY + 0.3 * spot.scale, spot.z),
        quaternion,
        scale,
      )
      mesh.setMatrixAt(i, matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    group.add(mesh)
  }

  if (rocks.length > 0) {
    const mesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.5, 0),
      materials.rubble,
      rocks.length,
    )
    mesh.castShadow = true
    rocks.forEach((spot, i) => {
      quaternion.setFromAxisAngle(up, spot.rotation)
      scale.set(spot.scale, spot.scale * 0.55, spot.scale * 0.85)
      matrix.compose(
        new THREE.Vector3(spot.x, groundY + 0.12 * spot.scale, spot.z),
        quaternion,
        scale,
      )
      mesh.setMatrixAt(i, matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    group.add(mesh)
  }

  return group
}

/**
 * 远景台地——**在地图之外**。
 *
 * 参考照片里地平线上永远还有一层更远的岩体。把它们放在网格外，既拿到那层纵深，又
 * 不占任何可建格，也不参与遮挡计算（被它们挡住的是图外）。
 */
function createHorizonMesas(
  definition: Readonly<WorldDefinition>,
  groundY: number,
  materials: RedRockMaterials,
): THREE.Group {
  const group = new THREE.Group()
  group.name = '远景台地'

  // 沿**相机的横向**排开，不是沿世界的北缘。
  //
  // 正交相机是斜着看的：默认机位在 (+x, +z) 看向原点，于是「远离镜头」的水平方向是
  // (−x, −z) 的对角线，而不是 −z。前三版都按世界北缘一字排开，结果整排里只有一块
  // 落进画面、还卡在右上角被裁成一堵墙。这里从主题相机自己的朝向解出「远离」与
  // 「向右」两个水平向量，台地就真的连成一条横贯画面上沿的地平线。
  const [px, , pz] = definition.camera.initialPosition
  const [tx, , tz] = definition.camera.initialTarget
  const length = Math.hypot(tx - px, tz - pz) || 1
  const away = { x: (tx - px) / length, z: (tz - pz) / length }
  const right = { x: -away.z, z: away.x }
  // 距离是解出来的，不是试出来的：正交视高 88（半高 44 世界单位），默认仰角约 34°，
  // 水平距离 d 在屏幕上抬起约 d·sin34° ≈ 0.56d。d=118 抬起 66，整排被推出画面；
  // d=72 抬起 40，整排挤在画面上沿抢戏。d=95 抬起约 53，只有台地的上半截露在画面
  // 顶边——远景本来就该只露一截。
  const distance = 95

  const count = 15
  for (let i = 0; i < count; i += 1) {
    // 每座都是**两级台阶**（宽矮的基座 + 窄高的峰体），和图内孤峰同一个造型语言。
    // 前几版是单个光板方盒，不管调多大多远都读成房子而不是岩石——远景要靠剪影认，
    // 一个立方体的剪影就是立方体。
    const baseWidth = 16 + hash(i, 23) * 20
    const baseDepth = 12 + hash(i, 31) * 12
    const baseHeight = 3 + hash(i, 43) * 2.5
    const capHeight = 5 + hash(i, 29) * 6

    const mesa = new THREE.Group()
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(baseWidth, baseHeight, baseDepth),
      materials.horizonBase,
    )
    base.position.y = baseHeight / 2
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(baseWidth * 0.62, capHeight, baseDepth * 0.66),
      materials.horizon,
    )
    cap.position.set(
      (hash(i, 47) - 0.5) * baseWidth * 0.18,
      baseHeight + capHeight / 2,
      (hash(i, 49) - 0.5) * baseDepth * 0.18,
    )
    mesa.add(base, cap)

    // 横向铺满一整屏还多，纵深上再各自错开一点，免得排成一条直尺。
    const t = ((i + 0.5) / count - 0.5) * 320
    const push = distance + (hash(i, 37) - 0.5) * 40
    // 坐进沙原里一点，免得远处出现一条悬空的底边。
    mesa.position.set(away.x * push + right.x * t, groundY - 1.2, away.z * push + right.z * t)
    mesa.rotation.y = (hash(i, 41) - 0.5) * 0.5
    group.add(mesa)
  }
  return group
}

export function createRedRockCanyonWorld(definition: Readonly<WorldDefinition>): WorldRuntime {
  const root = new THREE.Group()
  root.name = '红岩峡谷世界'
  const groundY = definition.environment.groundSurfaceY
  const materials = createMaterials()

  const outerDesert = createOuterDesert(groundY, materials)
  const outerDressing = createOuterDressing(groundY, materials)
  const terrain = createTerrain(groundY, materials)
  const river = createRiver(groundY, materials)
  const arch = createArch(definition, materials)
  const scrub = createScrub(groundY, materials)
  const horizon = createHorizonMesas(definition, groundY, materials)

  const register = (object: THREE.Object3D, id: string) => {
    object.userData.sceneElementId = id
    return object
  }
  register(outerDesert, 'red-rock-outer-desert')
  register(outerDressing, 'red-rock-outer-desert-dressing')
  register(terrain, 'red-rock-terraces')
  register(river, 'red-rock-river')
  register(scrub, 'red-rock-scrub')
  register(horizon, 'red-rock-horizon-mesas')

  root.add(outerDesert, outerDressing, terrain, river, arch, scrub, horizon)

  return {
    root,
    update(elapsedGameSeconds) {
      // 河面的微反光。整条河共用一个材质，所以这是一次赋值而不是逐段更新。
      materials.water.opacity = 0.84 + Math.sin(elapsedGameSeconds * 0.6) * 0.04
    },
    dispose() {
      root.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.InstancedMesh) {
          object.geometry.dispose()
        }
      })
      // `plain` 已经在 `surfaces` 里（0 层），不要再 dispose 一次。
      for (const material of materials.surfaces.values()) material.dispose()
      materials.outerPlain.dispose()
      materials.rubble.dispose()
      materials.cliff.dispose()
      materials.water.dispose()
      materials.wetSand.dispose()
      materials.scrub.dispose()
      materials.deadWood.dispose()
      materials.archRock.dispose()
      materials.horizon.dispose()
      materials.horizonBase.dispose()
      root.removeFromParent()
    },
  }
}
