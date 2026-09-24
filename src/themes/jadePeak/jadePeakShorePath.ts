import * as THREE from 'three'
import type { WorldDefinition } from '../types'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { COTTAGE_PATH_START, jadeBoardwalkPoints, jadeStonePathPoints } from './jadePeakFootprints'
import { jadePeakHeight } from './jadePeakTerrain'

/**
 * 小舍—入口—浮桥的步行动线（场景美术；游客不走，占的格子由 `jadeLivingFootprints` 保护）。
 *
 * - **木栈道**：入口格 → 浮桥登岸牌坊。立柱和纵梁都用方木（`box`），与浮桥同批次，不多占绘制次数。
 *   斜切下滩坡，桥面从海岸带地面线性降到浮桥桥面
 *   （1.15），但任何一处都不低于"沙面 + 0.12"——滩坡上段几乎是平的，纯线性会插进沙里。
 *   入口和浮桥都不随编辑器移动，所以栈道一次建好。
 * - **火山黑石踏步**：小舍庭院石阶尽头 → 入口旁。小舍是可移动地标，踏步**跟着小舍重算**，
 *   只有小舍的变换变了才重写矩阵（和水屋支桥同一做法）。
 */

const PIER_FLOOR = 1.15
const DECK = [0xb8844c, 0xc99759, 0xa86f3e, 0xd0a46a]
const POST = 0x70472e
const BASALT = [0x4b4845, 0x57524d, 0x3f3d3b, 0x625c55]
const STONE_CAPACITY = 64

function hash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

function buildBoardwalk(
  ctx: LowPolyModelContext,
  root: THREE.Group,
  definition: Readonly<WorldDefinition>,
) {
  const points = jadeBoardwalkPoints(definition.entrance)
  const lengths = [0]
  for (let i = 1; i < points.length; i++)
    lengths.push(lengths[i - 1]! + points[i]!.distanceTo(points[i - 1]!))
  const total = lengths[lengths.length - 1]!
  const startDeck = jadePeakHeight(points[0]!.x, points[0]!.y) + 0.12
  let nextPost = 0
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!
    const before = points[Math.max(0, i - 1)]!,
      after = points[Math.min(points.length - 1, i + 1)]!
    const forward = after.clone().sub(before).normalize()
    const across = new THREE.Vector2(-forward.y, forward.x)
    const yaw = Math.atan2(-forward.y, forward.x)
    const t = lengths[i]! / total
    const ground = jadePeakHeight(p.x, p.y)
    const deck = Math.max(THREE.MathUtils.lerp(startDeck, PIER_FLOOR, t), ground + 0.12)
    // 横铺的木板：长轴沿 across，所以 box 的局部 X 转到 across 方向，局部 Z 沿行进方向。
    ctx.add(
      root,
      ctx.box,
      DECK[i % DECK.length]!,
      [p.x, deck, p.y],
      [0.27, 0.09, 2.2 + (hash(i) - 0.5) * 0.12],
      [0, yaw, (hash(i + 7) - 0.5) * 0.03],
    )
    if (lengths[i]! >= nextPost) {
      nextPost += 2.4
      for (const side of [-1, 1]) {
        const q = p.clone().addScaledVector(across, side * 1.05)
        const foot = jadePeakHeight(q.x, q.y) - 0.3
        // 桩从沙里伸出来托住桥面，再高出桥面一截当护栏柱。
        ctx.beam(root, [q.x, foot, q.y], [q.x, deck + 0.55, q.y], 0.14, POST, ctx.box)
      }
    }
  }
  // 两条纵梁把木板连成一整条，不然俯视读成一排漂着的木条。
  for (const side of [-1, 1]) {
    for (let i = 0; i < points.length - 1; i += 3) {
      const a = points[i]!,
        b = points[Math.min(points.length - 1, i + 3)]!
      const ta = lengths[i]! / total,
        tb = lengths[Math.min(points.length - 1, i + 3)]! / total
      const across = new THREE.Vector2(-(b.y - a.y), b.x - a.x).normalize()
      const pa = a.clone().addScaledVector(across, side * 0.78)
      const pb = b.clone().addScaledVector(across, side * 0.78)
      const ya =
        Math.max(THREE.MathUtils.lerp(startDeck, PIER_FLOOR, ta), jadePeakHeight(a.x, a.y) + 0.12) -
        0.1
      const yb =
        Math.max(THREE.MathUtils.lerp(startDeck, PIER_FLOOR, tb), jadePeakHeight(b.x, b.y) + 0.12) -
        0.1
      ctx.beam(root, [pa.x, ya, pa.y], [pb.x, yb, pb.y], 0.12, POST, ctx.box)
    }
  }
}

function createStones(ctx: LowPolyModelContext, root: THREE.Group) {
  const stones = new THREE.InstancedMesh(ctx.rock, ctx.solid, STONE_CAPACITY)
  stones.name = '小舍石径 · 火山黑石踏步'
  stones.castShadow = false
  stones.receiveShadow = true
  stones.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const color = new THREE.Color()
  for (let i = 0; i < STONE_CAPACITY; i++)
    stones.setColorAt(i, color.setHex(BASALT[Math.floor(hash(i * 3.1) * BASALT.length)]!))
  root.add(stones)
  return stones
}

export function buildJadeShorePath(
  ctx: LowPolyModelContext,
  root: THREE.Group,
  cottage: THREE.Object3D,
  definition: Readonly<WorldDefinition>,
): () => void {
  buildBoardwalk(ctx, root, definition)
  const stones = createStones(ctx, root)
  const matrix = new THREE.Matrix4()
  const start = new THREE.Vector3()
  let signature = ''

  return () => {
    cottage.updateWorldMatrix(true, false)
    const next = cottage.matrixWorld.elements.join(',')
    if (next === signature) return
    signature = next
    start.set(COTTAGE_PATH_START[0], 0, COTTAGE_PATH_START[1])
    cottage.localToWorld(start)
    const points = jadeStonePathPoints(new THREE.Vector2(start.x, start.z), definition.entrance)
    let count = 0
    let travelled = 0
    let nextStone = 0.3
    for (let i = 1; i < points.length && count < STONE_CAPACITY; i++) {
      const a = points[i - 1]!,
        b = points[i]!
      const segment = b.distanceTo(a)
      while (nextStone <= travelled + segment && count < STONE_CAPACITY) {
        const p = a.clone().lerp(b, (nextStone - travelled) / segment)
        const across = new THREE.Vector2(-(b.y - a.y), b.x - a.x).normalize()
        p.addScaledVector(across, (count % 2 ? 1 : -1) * 0.22 + (hash(count + 11) - 0.5) * 0.12)
        const size = 0.46 + hash(count + 5) * 0.18
        matrix.compose(
          new THREE.Vector3(p.x, jadePeakHeight(p.x, p.y) + 0.03, p.y),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, hash(count + 2) * Math.PI, 0)),
          new THREE.Vector3(size, 0.09, size * (0.75 + hash(count + 9) * 0.2)),
        )
        stones.setMatrixAt(count++, matrix)
        nextStone += 0.82
      }
      travelled += segment
    }
    stones.count = count
    stones.instanceMatrix.needsUpdate = true
    stones.computeBoundingSphere()
  }
}
