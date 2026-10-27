import * as THREE from 'three'
import type { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { random } from '../coralCove/coveGeometry'
import {
  buildAnchorRocks,
  buildCoralPatch,
  buildCottage,
  buildGarden,
  buildGardenPlants,
  buildJetty,
  buildPalms,
  buildPalmTree,
  shrub,
} from '../coralCove/coveAssets'
import { buildCoveLookout } from '../coralCove/coveLookout'
import {
  GROUND_Y,
  archipelagoHeight,
  findIsland,
  shoreDistance,
  shorePoint,
  type ArchipelagoIsland,
  type ArchipelagoIslandId,
  type ArchipelagoLayout,
} from './archipelagoGeometry'
import { jettyFor } from './archipelagoJetties'

/**
 * 六座岛的布景（规划 §4.3、阶段 E）。
 *
 * **风格底线**：每一件都是珊瑚秘湾的原件（`coralCove/coveAssets.ts`、`coveLookout.ts`、
 * `shared/islandCottage.ts`），只改摆放，不改造型、比例和配色。建造岛上那一组小屋、
 * 花园、公告牌、铁锚礁、长椅、灯笼和门牌，相对位置照抄珊瑚秘湾主岛的地标数据，
 * 朝向也一样（两个主题的默认镜头同一方向）。
 *
 * 唯一的新东西是鸟岛的浮木与鸟巢、瞭望岛的旗杆、礁石滩的淡紫礁石：用的仍是同一套
 * 几何原语（柱、圆、礁石）和珊瑚秘湾调色板里的颜色，没有新几何、新材质。
 *
 * 摆放全部从高度场推导：岸线点、离岸距离、码头位置（`archipelagoJetties.ts`）。
 * 建造岛上布景压住的格子由 {@link archipelagoBuildFootprints} 标成不可建。
 */

const GRASS = [0x97bb42, 0xb4c958, 0x72a63b] as const
const DRIFTWOOD = [0xc4b589, 0xa9986b] as const
/** 珊瑚秘湾礁石色（`buildGarden` 的卵石、`buildAnchorRocks`）。 */
const ROCK = [0xb7b296, 0xa4a68e, 0xc4c0a1, 0xd0c7a7] as const
/** 礁石滩：珊瑚秘湾礁石色往珊瑚紫（`buildReef` 的 0x827fb1）偏一点。 */
const LILAC_ROCK = [0xaaa3b8, 0x9d97b0, 0xbdb5c6] as const

/** 珊瑚秘湾主岛的地标，相对花园原点（`cove-garden` 在 (-1, 0, 0)）。 */
const HOMESTEAD = {
  cottage: [-0.8, GROUND_Y, -2.4, -0.12],
  palms: [-2, 0, -3.5],
  board: [5.5, 0, 1.3],
  bench: [-2.7, 0, 4.9],
} as const
/** 整组布景的半径：花园外圈卵石 7.5，椰树最远的一棵约 7.8。 */
const HOMESTEAD_RADIUS = 8.3
/** 整组放在建造岛「镜头右手边」的外缘：离岸 11，外圈卵石正好落在沙滩坡顶。 */
const HOMESTEAD_DIRECTION = [0.82, -0.56] as const
const HOMESTEAD_INSET = 11

/** 沿世界方向从岛心往外走，到离岸 `inset`（陆地内为正）的那一点。 */
function inlandPoint(
  island: ArchipelagoIsland,
  direction: readonly [number, number],
  inset: number,
): [number, number] {
  const length = Math.hypot(direction[0], direction[1])
  const dx = direction[0] / length,
    dz = direction[1] / length
  let r = 0
  while (shoreDistance(island, island.center[0] + dx * r, island.center[1] + dz * r) < -inset)
    r += 0.05
  return [island.center[0] + dx * r, island.center[1] + dz * r]
}

/** 岸线的世界方向角 → 岛局部角（`shorePoint` 用的那个）。 */
function localAngle(island: ArchipelagoIsland, direction: readonly [number, number]): number {
  const c = Math.cos(island.rotation),
    s = Math.sin(island.rotation)
  const lx = direction[0] * c + direction[1] * s,
    lz = (-direction[0] * s + direction[1] * c) / island.aspect
  return Math.atan2(lz, lx)
}

/** 从岛心看这一点的世界方向角（椰树往外倒、浮木顺着岸）。 */
function outward(island: ArchipelagoIsland, x: number, z: number): number {
  return Math.atan2(z - island.center[1], x - island.center[0])
}

export interface PalmPlan {
  x: number
  z: number
  height: number
  /** 树干弯向：世界 xz 平面里的角度（`buildPalmTree` 的 `direction`）。 */
  direction: number
  bend: number
}

/** 建造岛岸边三丛椰树（避开入口那一侧和小屋那一侧）：每丛三棵，沿岸排开、往海里倒。 */
function buildIslandPalms(layout: ArchipelagoLayout): PalmPlan[] {
  const island = findIsland(layout, 'build')
  const clusters: readonly (readonly [number, number])[] = [
    [-0.82, 0.56],
    [-0.56, -0.82],
    [0.22, -0.97],
  ]
  const palms: PalmPlan[] = []
  clusters.forEach((direction, k) => {
    const angle = localAngle(island, direction)
    // 珊瑚秘湾主岛椰林前三棵的高度，沿岸错开、离岸深浅不一。
    ;[
      [-0.09, 2.4, 8.3],
      [0, 3.6, 7.2],
      [0.1, 2.2, 6.8],
    ].forEach(([da, inset, height], j) => {
      const [x, z] = shorePoint(island, angle + da! + random(k * 7 + j) * 0.03, -inset!)
      palms.push({
        x,
        z,
        height: height!,
        direction: outward(island, x, z) + (random(k * 13 + j) - 0.5) * 0.9,
        bend: 1.25,
      })
    })
  })
  return palms
}

export function homesteadCentre(layout: ArchipelagoLayout): [number, number] {
  return inlandPoint(findIsland(layout, 'build'), HOMESTEAD_DIRECTION, HOMESTEAD_INSET)
}

/**
 * 可建岛（建造岛、瞭望岛、礁石滩）上被布景压住、不能再建的范围（世界坐标的圆）。
 * 半径按珊瑚秘湾原件的占地估：小屋连台基约 3.2（按缩放），瞭望台 3.4，铁锚礁 2.6，
 * 花丛 1.6，树干和旗杆只圈杆子。
 */
export function archipelagoBuildFootprints(
  layout: ArchipelagoLayout,
): readonly { x: number; z: number; radius: number }[] {
  const [hx, hz] = homesteadCentre(layout)
  const footprints = [{ x: hx, z: hz, radius: HOMESTEAD_RADIUS }]
  // 只圈树干（同翡翠孤峰）：树冠可以悬在路和设施上方，树干不能被建穿。
  for (const palm of buildIslandPalms(layout))
    footprints.push({ x: palm.x, z: palm.z, radius: 0.7 })
  // 码头落在沙滩坡上的那一小段。
  const jetty = jettyFor(layout, 'build')!
  for (const along of [0, 1, 2])
    footprints.push({
      x: jetty.x + Math.sin(jetty.rotationY) * along,
      z: jetty.z + Math.cos(jetty.rotationY) * along,
      radius: 1.3,
    })
  const lookout = lookoutPlan(layout)
  const [cx, cz] = lookout.cottage
  footprints.push(
    { x: lookout.tower[0], z: lookout.tower[1], radius: 3.4 },
    { x: cx, z: cz, radius: 3.2 * 0.72 + 0.6 },
    { x: cx - 2.4, z: cz + 1.4, radius: 1.6 },
    { x: lookout.anchor[0], z: lookout.anchor[1], radius: 2.6 },
    { x: lookout.flag[0], z: lookout.flag[1], radius: 0.6 },
    ...lookout.palms.map((palm) => ({ x: palm.x, z: palm.z, radius: 0.7 })),
  )
  const reef = reefRocksPlan(layout)
  const [rx, rz] = reef.hut
  footprints.push(
    { x: rx, z: rz, radius: 3.2 * 0.7 + 0.6 },
    { x: rx + 2.6, z: rz + 1.2, radius: 1.6 },
    ...reef.palms.map((palm) => ({ x: palm.x, z: palm.z, radius: 0.7 })),
  )
  return footprints
}

type Builder = (ctx: LowPolyModelContext, group: THREE.Group, layout: ArchipelagoLayout) => void

/** 地标组里的局部坐标（组可能被编辑器挪过）。 */
function toLocal(group: THREE.Object3D, x: number, z: number): [number, number] {
  const point = group.worldToLocal(new THREE.Vector3(x, 0, z))
  return [point.x, point.z]
}

function child(
  group: THREE.Group,
  name: string,
  x: number,
  y: number,
  z: number,
  rotationY = 0,
  scale = 1,
): THREE.Group {
  const sub = new THREE.Group()
  sub.name = name
  const [lx, lz] = toLocal(group, x, z)
  sub.position.set(lx, y, lz)
  sub.rotation.y = rotationY
  sub.scale.setScalar(scale)
  group.add(sub)
  sub.updateMatrixWorld(true)
  return sub
}

function palm(ctx: LowPolyModelContext, group: THREE.Group, plan: PalmPlan, index: number) {
  const [x, z] = toLocal(group, plan.x, plan.z)
  ctx.onGround(x, z, () =>
    buildPalmTree(ctx, group, x, z, plan.height, plan.direction, index, plan.bend),
  )
}

/** 码头：根部和朝向来自 `archipelagoJetties.ts`，航行避障读的是同一份。 */
function jetty(ctx: LowPolyModelContext, group: THREE.Group, layout: ArchipelagoLayout) {
  const island = layout.islands.find((candidate) => `archipelago-${candidate.id}` === group.name)
  const plan = island && jettyFor(layout, island.id)
  if (!plan) return
  buildJetty(ctx, child(group, 'Jetty', plan.x, 0, plan.z, plan.rotationY), plan.variant)
}

/**
 * 珊瑚花环：沿岸外浅滩一道连续的弯月形珊瑚带，照珊瑚秘湾主岛三片珊瑚花园的排法
 * （`buildReef`：约 0.6 一簇、带中间往外鼓、深浅随机错开 ±0.95），五种剪影按序轮换。
 * 离岸 3～6：水深 1～2.2，正好是礁坪。
 *
 * 第一版按「每簇五个、簇间露白沙」撒在整圈岸外，和珊瑚秘湾并排一看全是零星的小点，
 * 读不成花环；同样的预算集中成一两道带子才像。一簇平均约 440 面，是布景里最贵的
 * 东西：六座岛合计约 130 簇（珊瑚秘湾全场 165 簇），整场压在 35 万面的预算里。
 */
function coralGarland(
  ctx: LowPolyModelContext,
  group: THREE.Group,
  island: ArchipelagoIsland,
  direction: readonly [number, number],
  patches: number,
  seed: number,
) {
  const centre = localAngle(island, direction)
  const step = 0.62 / island.radius
  for (let i = 0; i < patches; i++) {
    const t = i / Math.max(1, patches - 1)
    const angle = centre + (i - (patches - 1) / 2) * step + (random(i * 31 + seed) - 0.5) * step
    const offset = 3.4 + Math.sin(t * Math.PI) * 1.1 + (random(i * 13 + seed) - 0.5) * 1.9
    const [x, z] = toLocal(group, ...shorePoint(island, angle, offset))
    ctx.onGround(x, z, () => buildCoralPatch(ctx, group, x, z, i, seed), -0.7)
  }
}

/** 岛内随机一点（离岸至少 `inset`），确定性。 */
function scatter(
  island: ArchipelagoIsland,
  seed: number,
  inset: number,
  reach = 1,
): [number, number] {
  const angle = random(seed * 3.1) * Math.PI * 2
  const radius = island.radius * Math.sqrt(random(seed * 7.7)) * reach
  for (let shrink = 1; shrink > 0.05; shrink -= 0.08) {
    const lx = Math.cos(angle) * radius * shrink,
      lz = Math.sin(angle) * radius * shrink * island.aspect
    const c = Math.cos(island.rotation),
      s = Math.sin(island.rotation)
    const x = island.center[0] + lx * c - lz * s,
      z = island.center[1] + lx * s + lz * c
    if (shoreDistance(island, x, z) < -inset) return [x, z]
  }
  return [island.center[0], island.center[1]]
}

const buildIsland: Builder = (ctx, group, layout) => {
  const island = findIsland(layout, 'build')
  const [hx, hz] = homesteadCentre(layout)
  const home = child(group, 'Homestead', hx, 0, hz)
  const [, , , cottageRotation] = HOMESTEAD.cottage
  buildCottage(
    ctx,
    child(
      home,
      'Cottage',
      hx + HOMESTEAD.cottage[0],
      HOMESTEAD.cottage[1],
      hz + HOMESTEAD.cottage[2],
      cottageRotation,
    ),
  )
  buildPalms(ctx, child(home, 'Palms', hx + HOMESTEAD.palms[0], 0, hz + HOMESTEAD.palms[2]))
  buildGarden(ctx, home, ['CORAL ISLES', 'sail · fish · explore'])
  buildGardenPlants(
    ctx,
    child(home, 'Plants by the board', hx + HOMESTEAD.board[0], 0, hz + HOMESTEAD.board[2]),
    'board',
  )
  buildGardenPlants(
    ctx,
    child(home, 'Plants by the bench', hx + HOMESTEAD.bench[0], 0, hz + HOMESTEAD.bench[2]),
    'bench',
  )
  buildIslandPalms(layout).forEach((plan, i) => palm(ctx, group, plan, i))
  // 每丛椰树脚下一两丛灌木，和珊瑚秘湾副岛的林下一样稀。
  buildIslandPalms(layout).forEach((plan, i) => {
    if (i % 3 === 1) return
    const [x, z] = toLocal(group, plan.x + Math.cos(i) * 1.4, plan.z + Math.sin(i) * 1.4)
    ctx.onGround(x, z, () => shrub(ctx, group, x, z, 0.7 + random(i) * 0.4, i, 0))
  })
  jetty(ctx, group, layout)
  coralGarland(ctx, group, island, [-0.3, 1], 15, 12)
  coralGarland(ctx, group, island, [1, 0.35], 15, 14)
}

/** 椰冠岛：同一种椰树加密成穹顶——中间高、往外一圈圈矮下去，外圈往海里倒。 */
const buildPalmCrown: Builder = (ctx, group, layout) => {
  const island = findIsland(layout, 'palm-crown')
  const rings: readonly (readonly [number, number, number, number])[] = [
    // [离岸, 棵数, 高度, 弯度]
    [3, 8, 6, 1.7],
    [6.5, 6, 7.4, 1.1],
    [10, 3, 8.4, 0.6],
  ]
  let index = 0
  rings.forEach(([inset, count, height, bend], ring) => {
    for (let k = 0; k < count; k++) {
      const angle = (k / count) * Math.PI * 2 + ring * 0.45 + (random(index * 5) - 0.5) * 0.3
      const [x, z] = shorePoint(island, angle, -inset)
      palm(
        ctx,
        group,
        {
          x,
          z,
          height: height + (random(index * 9) - 0.5) * 0.9,
          direction: outward(island, x, z) + (random(index * 3) - 0.5) * 0.5,
          bend,
        },
        index++,
      )
    }
  })
  palm(
    ctx,
    group,
    { x: island.center[0], z: island.center[1], height: 9, direction: 0.4, bend: 0.4 },
    index,
  )
  for (let i = 0; i < 14; i++) {
    const [wx, wz] = shorePoint(island, i * 2.4, -(2.2 + random(i * 5) * 2))
    const [x, z] = toLocal(group, wx, wz)
    ctx.onGround(x, z, () => shrub(ctx, group, x, z, 0.6 + random(i * 3) * 0.5, i, 0))
  }
  jetty(ctx, group, layout)
  coralGarland(ctx, group, island, [0.4, 1], 20, 24)
}

/**
 * 鸟岛：荒。低矮草丛、裸岩、被冲上岸的浮木、几个鸟巢、两棵被同一阵风吹斜的椰树，
 * 没有任何建筑。空地留给成群的海鸟（阶段 F）。
 */
const buildBirdIsland: Builder = (ctx, group, layout) => {
  const island = findIsland(layout, 'bird')
  for (let i = 0; i < 46; i++) {
    const [wx, wz] = scatter(island, i + 1, 1.2)
    const [x, z] = toLocal(group, wx, wz)
    const scale = 0.35 + random(i * 11) * 0.3
    // 草丛：珊瑚秘湾海草的叶片，换成干草色、站起来。
    ctx.onGround(x, z, () => {
      for (let j = 0; j < 5; j++)
        ctx.add(
          group,
          ctx.shrubLeaf,
          GRASS[(i + j) % 3]!,
          [x + Math.cos(j * 2.4) * 0.12, 0, z + Math.sin(j * 2.4) * 0.12],
          [scale * 1.6, scale * 1.4, scale],
          [0, j * 2.4 + i, 0.9 + random(i + j) * 0.3],
          ctx.foliage,
        )
    })
  }
  for (let i = 0; i < 9; i++) {
    const [wx, wz] = scatter(island, i + 101, 2)
    const [x, z] = toLocal(group, wx, wz)
    ctx.onGround(x, z, () => shrub(ctx, group, x, z, 0.45 + random(i * 7) * 0.25, i + 3, 0))
  }
  // 裸岩：三五成堆，一半在岸上、一半在浅水里（海鸟落脚的地方）。
  for (let i = 0; i < 9; i++) {
    const [wx, wz] = shorePoint(island, i * 0.71 + random(i) * 0.4, i % 2 ? -1.5 : 1.2)
    const [x, z] = toLocal(group, wx, wz)
    ctx.onGround(x, z, () => {
      for (let j = 0; j < 3; j++) {
        const s = (1.1 - j * 0.3) * (0.8 + random(i * 3 + j) * 0.6)
        ctx.add(
          group,
          ctx.rock,
          ROCK[(i + j) % 4]!,
          [x + Math.cos(j * 2.2 + i) * j * 0.7, s * 0.4, z + Math.sin(j * 2.2 + i) * j * 0.7],
          [s, s * 0.8, s * 0.9],
          [i, i + j, 0.1],
        )
      }
    })
  }
  // 浮木：顺着岸线横躺在沙滩坡上，一根主干加一截短枝。
  for (let i = 0; i < 4; i++) {
    const angle = i * 1.65 + 0.4
    const [ax, az] = shorePoint(island, angle - 0.09, -0.9)
    const [bx, bz] = shorePoint(island, angle + 0.09, -1.1)
    const [x0, z0] = toLocal(group, ax, az)
    const [x1, z1] = toLocal(group, bx, bz)
    const cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2
    ctx.onGround(cx, cz, () => {
      ctx.beam(group, [x0, 0.12, z0], [x1, 0.16, z1], 0.15, DRIFTWOOD[i % 2]!)
      ctx.beam(
        group,
        [cx, 0.16, cz],
        [cx + (z1 - z0) * 0.25, 0.3, cz - (x1 - x0) * 0.25],
        0.06,
        DRIFTWOOD[(i + 1) % 2]!,
      )
    })
  }
  // 鸟巢：一圈短枝加两三颗蛋。
  for (let i = 0; i < 5; i++) {
    const [wx, wz] = scatter(island, i + 201, 2.5, 0.8)
    const [x, z] = toLocal(group, wx, wz)
    ctx.onGround(x, z, () => {
      for (let j = 0; j < 9; j++) {
        const a = (j / 9) * Math.PI * 2,
          b = a + 0.9
        ctx.beam(
          group,
          [x + Math.cos(a) * 0.32, 0.07, z + Math.sin(a) * 0.32],
          [x + Math.cos(b) * 0.32, 0.12, z + Math.sin(b) * 0.32],
          0.045,
          DRIFTWOOD[j % 2]!,
        )
      }
      for (let j = 0; j < 2 + (i % 2); j++)
        ctx.add(
          group,
          ctx.round,
          0xf0e6ce,
          [x + (j - 1) * 0.13, 0.1, z + (j % 2) * 0.08],
          [0.09, 0.11, 0.09],
        )
    })
  }
  // 同一阵风：两棵椰树都朝同一个方向弯，弯得比别处厉害。
  const downwind = 2.5
  ;[
    [0.4, -3.5, 5.6, 2.3],
    [3.6, -2.4, 4.7, 1.9],
  ].forEach(([angle, inset, height, bend], i) => {
    const [x, z] = shorePoint(island, angle!, inset!)
    palm(ctx, group, { x, z, height: height!, direction: downwind + i * 0.2, bend: bend! }, i + 40)
  })
  coralGarland(ctx, group, island, [0.3, 1], 14, 36)
}

/** 岛上朝某个世界方向、离岸 `inset` 的那一点。 */
function toward(
  island: ArchipelagoIsland,
  direction: readonly [number, number],
  inset: number,
  turn = 0,
): [number, number] {
  return shorePoint(island, localAngle(island, direction) + turn, -inset)
}

/** 珊瑚秘湾小屋的朝向（`cove-cottage` 的 rotationY）：正面三分之二侧对默认镜头。 */
const COTTAGE_FACING = -0.12

/**
 * 瞭望岛：瞭望台、一间缩小的小屋、旗杆、铁锚礁，只这一组建筑。
 * 镜头从 (+x, +z) 看过来：瞭望台和椰树站在后排，小屋在右前、铁锚礁在左前，
 * 谁也不挡谁（第一版小屋放在椰树后面，近景里整个被树冠盖住）。
 */
/**
 * 瞭望岛、礁石滩布景的位置：摆放（下面的 builder）和扣掉可建格
 * （`archipelagoBuildFootprints`）读同一份，两岛开放建造后不会一边挪了另一边没跟上。
 */
function lookoutPlan(layout: ArchipelagoLayout) {
  const island = findIsland(layout, 'lookout')
  const tower = toward(island, [-0.3, -1], 4)
  return {
    island,
    tower,
    cottage: toward(island, [1, 0.15], 5),
    anchor: toward(island, [-1, 0.4], 2),
    flag: [tower[0] + 2.3, tower[1] + 0.4] as [number, number],
    palms: (
      [
        [[0.8, -0.6], 3, 6.8],
        [[-0.85, -0.5], 3.2, 5.8],
        [[-1, 0.05], 2.6, 4.8],
      ] as const
    ).map(([direction, inset, height]) => {
      const [x, z] = toward(island, direction, inset)
      return { x, z, height, direction: outward(island, x, z), bend: 1.25 }
    }),
  }
}

function reefRocksPlan(layout: ArchipelagoLayout) {
  const island = findIsland(layout, 'reef-rocks')
  return {
    island,
    hut: toward(island, [0.55, 0.83], 5.5),
    palms: (
      [
        [[-0.2, -1], 6.4],
        [[0.8, -0.6], 5.2],
      ] as const
    ).map(([direction, height]) => {
      const [x, z] = toward(island, direction, 2.6)
      return { x, z, height, direction: outward(island, x, z), bend: 1.25 }
    }),
  }
}

const buildLookoutIsland: Builder = (ctx, group, layout) => {
  const plan = lookoutPlan(layout)
  const island = plan.island
  const [tx, tz] = plan.tower
  // 珊瑚秘湾瞭望塔的朝向（`cove-lookout` 的 rotationY）：楼梯朝镜头。
  buildCoveLookout(ctx, child(group, 'Lookout', tx, 0, tz, 0.028))
  const [cx, cz] = plan.cottage
  // 小屋不接地：坐在脚下四角里最低的那一点上，台基埋一点进土里，而不是悬空。
  const scale = 0.72
  let base = Infinity
  for (const [dx, dz] of [
    [-2, -2],
    [2, -2],
    [-2, 2.6],
    [2, 2.6],
  ])
    base = Math.min(base, archipelagoHeight(layout, cx + dx!, cz + dz!))
  buildCottage(ctx, child(group, 'Cottage', cx, base, cz, COTTAGE_FACING, scale))
  buildGardenPlants(ctx, child(group, 'Cottage plants', cx - 2.4, 0, cz + 1.4), 'bench')
  // 铁锚礁：`buildAnchorRocks` 画在自己局部的 (3.7, -5.2)。
  const [ax, az] = plan.anchor
  buildAnchorRocks(ctx, child(group, 'Anchor rocks', ax - 3.7, 0, az + 5.2))
  // 旗杆：深色木杆 + 小艇船旗同色的一面旗，立在瞭望台旁边。
  const [fx, fz] = toLocal(group, ...plan.flag)
  ctx.onGround(fx, fz, () => {
    ctx.beam(group, [fx, 0, fz], [fx, 4.6, fz], 0.06, 0x785039)
    ctx.add(group, ctx.round, 0xd4a866, [fx, 4.65, fz], [0.09, 0.09, 0.09])
    ctx.add(group, ctx.box, 0xe85d46, [fx + 0.45, 4.25, fz], [0.85, 0.48, 0.03])
  })
  plan.palms.forEach((plan, i) => palm(ctx, group, plan, i + 60))
  jetty(ctx, group, layout)
  coralGarland(ctx, group, island, [1, 0.3], 16, 48)
}

/**
 * 礁石滩：淡紫礁石三五成堆、半浸在浅水里，珊瑚最密；一间渔屋（珊瑚秘湾小屋缩小）。
 * 礁石只成三堆、离岸远近错开——第一版 13 堆按同一离岸距离绕满一圈，读成一道围墙。
 */
const buildReefRocks: Builder = (ctx, group, layout) => {
  const plan = reefRocksPlan(layout)
  const island = plan.island
  const piles: readonly (readonly [number, number])[] = [
    [-0.6, -0.8],
    [1, -0.1],
    [-0.45, 0.9],
  ]
  let i = 0
  for (const direction of piles)
    for (const [turn, offset] of [
      [-0.22, 1.8],
      [0.05, 3.6],
      [0.3, 2.4],
    ] as const) {
      const [wx, wz] = shorePoint(island, localAngle(island, direction) + turn, offset)
      const depth = -archipelagoHeight(layout, wx, wz)
      const [x, z] = toLocal(group, wx, wz)
      const seed = i++
      ctx.onGround(x, z, () => {
        for (let j = 0; j < 1 + (seed % 3); j++) {
          const s = (1.15 - j * 0.3) * (0.75 + random(seed * 5 + j) * 0.5)
          // 礁石露出水面 0.3～0.8，底落在海床上（礁石几何 y 从 -0.6 到 0.85）。
          const above = (0.3 + random(seed * 7 + j) * 0.5) * (1 - j * 0.3)
          const height = Math.max(s * 0.8, (depth + above) / 1.45)
          ctx.add(
            group,
            ctx.rock,
            LILAC_ROCK[(seed + j) % 3]!,
            [
              x + Math.cos(j * 2.3 + seed) * j * 0.9,
              depth + above - height * 0.85,
              z + Math.sin(j * 2.3 + seed) * j * 0.9,
            ],
            [s, height, s * 0.9],
            [0, seed + j, 0.08],
          )
        }
      })
    }
  const [hx, hz] = plan.hut
  buildCottage(ctx, child(group, 'Fisher hut', hx, GROUND_Y, hz, COTTAGE_FACING, 0.7))
  buildGardenPlants(ctx, child(group, 'Hut plants', hx + 2.6, 0, hz + 1.2), 'board')
  plan.palms.forEach((plan, k) => palm(ctx, group, plan, k + 70))
  jetty(ctx, group, layout)
  coralGarland(ctx, group, island, [0.5, 0.9], 22, 60)
  coralGarland(ctx, group, island, [1, -0.3], 22, 62)
}

/** 漂流沙洲：两棵形态各异的倒伏椰树（用户定过：最多两棵），一块礁石、两丛灌木。 */
const buildSandbar: Builder = (ctx, group, layout) => {
  const island = findIsland(layout, 'sandbar')
  // 一棵矮、几乎横着探向海面；一棵高、只微微弯向另一边——同一种树，两种姿态。
  const [ax, az] = shorePoint(island, 0.3, -2.6)
  palm(ctx, group, { x: ax, z: az, height: 4.4, direction: outward(island, ax, az), bend: 4 }, 80)
  const [bx, bz] = shorePoint(island, 3.5, -2.4)
  palm(
    ctx,
    group,
    { x: bx, z: bz, height: 6.2, direction: outward(island, bx, bz) + 1.4, bend: 0.9 },
    81,
  )
  for (let i = 0; i < 2; i++) {
    const [wx, wz] = shorePoint(island, 1.8 + i * 2.6, -2.8)
    const [x, z] = toLocal(group, wx, wz)
    ctx.onGround(x, z, () => shrub(ctx, group, x, z, 0.55 + i * 0.15, i + 9, 0))
  }
  const [rx, rz] = toLocal(group, ...shorePoint(island, 5.2, -0.6))
  ctx.onGround(rx, rz, () =>
    ctx.add(group, ctx.rock, ROCK[3], [rx, 0.3, rz], [0.8, 0.6, 0.7], [0.2, 1.1, 0]),
  )
  coralGarland(ctx, group, island, [0.6, 0.8], 10, 72)
}

const BUILDERS: Record<ArchipelagoIslandId, Builder> = {
  build: buildIsland,
  'palm-crown': buildPalmCrown,
  bird: buildBirdIsland,
  lookout: buildLookoutIsland,
  'reef-rocks': buildReefRocks,
  sandbar: buildSandbar,
}

/** 往岛的地标组里装布景；组名是 `archipelago-<岛 id>`。 */
export function buildIslandScenery(
  ctx: LowPolyModelContext,
  group: THREE.Group,
  layout: ArchipelagoLayout,
): boolean {
  const island = layout.islands.find((candidate) => `archipelago-${candidate.id}` === group.name)
  if (!island) return false
  group.updateMatrixWorld(true)
  BUILDERS[island.id](ctx, group, layout)
  // 子组只用来摆位置；零件全部并进岛这一组的批次，一座岛一套绘制。
  group.traverse((object) => ctx.absorb(object, group))
  return true
}

/**
 * 浮标与漂流瓶（珊瑚秘湾原件 `createCoveFloatingProps`）：三个浮标标出建造岛码头外、
 * 礁石滩和瞭望岛码头外的航道，漂流瓶在漂流沙洲外的浅水里。
 */
export function floatingPropOrigins(
  layout: ArchipelagoLayout,
): readonly (readonly [number, number, number])[] {
  const ahead = (id: ArchipelagoIslandId, forward: number, side: number) => {
    const plan = jettyFor(layout, id)!
    const s = Math.sin(plan.rotationY),
      c = Math.cos(plan.rotationY)
    return [plan.x + s * forward - c * side, 0, plan.z + c * forward + s * side] as const
  }
  const sandbar = findIsland(layout, 'sandbar')
  const [bx, bz] = shorePoint(sandbar, localAngle(sandbar, [0.6, 0.8]), 3.2)
  return [
    ahead('build', 13.5, -2.5),
    ahead('reef-rocks', 9, -2),
    ahead('lookout', 9, 2.5),
    [bx, -0.02, bz],
  ]
}
