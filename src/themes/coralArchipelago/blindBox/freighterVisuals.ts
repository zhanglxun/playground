import * as THREE from 'three'
import type { LowPolyModelContext } from '../../shared/lowPolyModelContext'
import type { FishingSession } from '../fishing/fishingSession'
import { BLIND_BOX_TUNING as B } from './blindBoxRules'
import {
  bowWaveKit,
  containerKits,
  foamKit,
  freighterHullKit,
  grappleHeadKit,
  markerKit,
  foamPatchKit,
  parachuteKit,
} from './freighterGeometry'
import {
  CONTAINER_COLORS,
  DECK_SLOTS,
  HULL_HALF_LENGTH,
  HULL_HALF_WIDTH,
  shipToWorld,
} from './freighterShape'
import { MeshKit, toyMaterialParameters } from './meshKit'
import { getHeliKits } from '../rigHeli/heliModel'
import { rocketKit } from '../launchPad/launchGeometry'
import { launchGlows, rocketMatrix } from '../launchPad/launchEffects'
import { CAPSULE_BEACON, CAPSULE_RISER, capsuleChuteKit, capsuleKit } from './freighterGeometry'
import { bobberGeometry } from '../fishing/fishingVisuals'

/**
 * 货轮、落水的集装箱、船头波和船尾白沫、抓钩铁爪、捞箱高亮箭头的画面（规划 1.15.0 F1、第二轮）。
 *
 * **全部 = 一张网格、一次绘制、一种材质**：渲染预算只剩两三次绘制（N0，§13.1），所以不用实例化
 * 批次，而是把它们排进同一个顶点缓冲，各占一段；网格放在世界原点，每段按世界变换重写（船在动、
 * 箱子各漂各的），看不见的段写成零（退化三角形）。顶点色 + 平面着色，不需要法线。
 *
 * 落水溅起的水花、沉箱冒的气泡是细圆点，交给水下光晕那一批（`reefLife.ts` 的柔光球），不多一次
 * 绘制。开箱仪式在屏幕中央的覆盖层里（`BoxCeremony.tsx`），不在世界里。
 */

/** 光晕点（交给 `reefLife` 的柔光球批次）：`stretch` 把球竖着拉长成光柱的一段。 */
export interface GlowPoint {
  x: number
  y: number
  z: number
  color: string
  size: number
  stretch?: number
}

/**
 * 柔光球批次里留给这张网格的点数：开箱仪式 / 水花 / 气泡 + 一整场发射（`LAUNCH_GLOW_MAX`，约 330）。
 * 只是实例数，不多一次绘制。
 */
export const CEREMONY_GLOW_CAPACITY = 448

interface Chunk {
  offset: number
  capacity: number
  base: Float32Array
  count: number
  /** 这一段现在的颜色键（换颜色、换玩具时重写顶点色）。 */
  key: string
  shown: boolean
}

export class ChunkMesh {
  readonly chunks: Chunk[] = []
  readonly geometry = new THREE.BufferGeometry()
  private positions!: Float32Array
  private colors!: Float32Array
  private readonly v = new THREE.Vector3()
  private dirtyFrom = Infinity
  private dirtyTo = -Infinity
  private colorDirty = false

  add(capacity: number): number {
    this.chunks.push({ offset: 0, capacity, base: new Float32Array(0), count: 0, key: '', shown: false })
    return this.chunks.length - 1
  }

  build(): void {
    let offset = 0
    for (const chunk of this.chunks) {
      chunk.offset = offset
      offset += chunk.capacity
    }
    this.positions = new Float32Array(offset * 3)
    this.colors = new Float32Array(offset * 3)
    const position = new THREE.BufferAttribute(this.positions, 3)
    position.setUsage(THREE.DynamicDrawUsage)
    this.geometry.setAttribute('position', position)
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3))
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6)
  }

  get vertexCount(): number {
    return this.positions.length / 3
  }

  /** 换这一段的几何（`kit` 的顶点数不能超过容量）。 */
  setKit(index: number, kit: MeshKit, key: string): void {
    const chunk = this.chunks[index]!
    if (chunk.key === key) return
    // 换几何之前，先把这一段上一次摆的位置清掉。否则（这一段原来是一只蓝箱子，现在没有箱子、
    // 被换成默认颜色的空段）`place(null)` 看到「没显示」就直接返回，上一只箱子的顶点还留在缓冲里，
    // 变成一只永远不消失、也钩不到的「幽灵箱子」。
    if (chunk.shown) {
      const from = chunk.offset * 3
      this.positions.fill(0, from, from + chunk.capacity * 3)
      this.dirtyFrom = Math.min(this.dirtyFrom, from)
      this.dirtyTo = Math.max(this.dirtyTo, from + chunk.capacity * 3)
    }
    const count = kit.positions.length / 3
    if (count > chunk.capacity) throw new Error(`货轮网格：第 ${index} 段放不下 ${count} 个顶点`)
    chunk.key = key
    chunk.base = new Float32Array(kit.positions)
    chunk.count = count
    this.colors.fill(0, chunk.offset * 3, (chunk.offset + chunk.capacity) * 3)
    this.colors.set(kit.colors, chunk.offset * 3)
    this.colorDirty = true
    chunk.shown = false
  }

  /** 按 `matrix` 摆好这一段；`null` 收起来（写成零）。 */
  place(index: number, matrix: THREE.Matrix4 | null): void {
    const chunk = this.chunks[index]!
    const start = chunk.offset * 3
    if (!matrix) {
      if (!chunk.shown) return
      this.positions.fill(0, start, start + chunk.capacity * 3)
      chunk.shown = false
    } else {
      for (let i = 0; i < chunk.count; i++) {
        this.v.fromArray(chunk.base, i * 3).applyMatrix4(matrix)
        this.positions[start + i * 3] = this.v.x
        this.positions[start + i * 3 + 1] = this.v.y
        this.positions[start + i * 3 + 2] = this.v.z
      }
      if (!chunk.shown) this.positions.fill(0, start + chunk.count * 3, start + chunk.capacity * 3)
      chunk.shown = true
    }
    this.dirtyFrom = Math.min(this.dirtyFrom, start)
    this.dirtyTo = Math.max(this.dirtyTo, start + chunk.capacity * 3)
  }

  flush(): void {
    const position = this.geometry.getAttribute('position') as THREE.BufferAttribute
    if (this.dirtyTo > this.dirtyFrom) {
      position.clearUpdateRanges()
      position.addUpdateRange(this.dirtyFrom, this.dirtyTo - this.dirtyFrom)
      position.needsUpdate = true
    }
    this.dirtyFrom = Infinity
    this.dirtyTo = -Infinity
    if (this.colorDirty) {
      this.geometry.getAttribute('color').needsUpdate = true
      this.colorDirty = false
    }
  }
}

const vertices = (kit: MeshKit) => kit.positions.length / 3

/** 一段一段的网格摆好以后的三角面数（看得见的部分），测试和预算用。 */
export function freighterTriangleBudget() {
  const hull = freighterHullKit().triangles
  const sample = containerKits(CONTAINER_COLORS[0])
  const box = sample.body.triangles + sample.roof.triangles
  return { hull, box, foam: foamKit().triangles }
}

/** 一个确定的伪随机（粒子的方向），免得每帧都抽随机数。 */
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** 同时画的浮箱段数：水里最多 `floatCap` 只，加上正在沉的、正被拖着的。 */
const BOX_SLOTS = 8

/** 同时留在水面上的白沫丛数、每丛能活几秒、每航行多远留一批。 */
const TRAIL = 72
const TRAIL_LIFE = 13
const TRAIL_SPACING = 1.1

const AXES = {
  x: new THREE.Vector3(1, 0, 0),
  y: new THREE.Vector3(0, 1, 0),
  z: new THREE.Vector3(0, 0, 1),
} as const

/** 空投箱带伞下降到第 `age` 秒的位置：匀速往下，水平从放下的地方飘到落点，轻轻左右摆。 */
function airdropFall(box: {
  id: number
  x: number
  z: number
  age: number
  descent?: { from: { x: number; y: number; z: number }; seconds: number }
}) {
  const d = box.descent!
  const k = Math.min(1, box.age / d.seconds)
  const ease = k * k * (3 - 2 * k)
  return {
    x: d.from.x + (box.x - d.from.x) * ease,
    z: d.from.z + (box.z - d.from.z) * ease,
    y: d.from.y + (0.25 - d.from.y) * k,
    sway: Math.sin(box.age * 1.9 + box.id) * 0.12 * (1 - k * 0.7),
  }
}

/** 回收舱下降的节奏：前 `CAPSULE_DROGUE` 段时间只有减速伞，快速下坠掉 `CAPSULE_DROGUE_DROP` 的高度。 */
const CAPSULE_DROGUE = 0.22
const CAPSULE_DROGUE_DROP = 0.4
/** 主伞从收拢到张满用的时间占比，以及张开那一下的回弹。 */
const CAPSULE_INFLATE = 0.09
const CAPSULE_SWING = 0.17

const capsuleScratch = {
  pivot: new THREE.Vector3(),
  quaternion: new THREE.Quaternion(),
  euler: new THREE.Euler(),
  scale: new THREE.Vector3(),
  back: new THREE.Matrix4(),
}

/**
 * 回收舱带伞下降到第 `age` 秒的摆放（舱体、主伞组各一个矩阵）：
 * - 高度：减速伞阶段先快速下坠（越来越快），主伞张开那一刻猛地减速，之后匀速飘下，最后落到水线。
 * - 主伞：减速伞阶段收拢成细细一束，随后在 `CAPSULE_INFLATE` 里张满（带一点回弹）。
 * - 摆动：整组绕伞绳汇合点摆（舱体是摆锤，伞面摆得小、方向相反）；开伞那一下摆得最大，之后慢慢收敛；
 *   整组缓慢自转。
 */
function capsuleFall(box: {
  id: number
  x: number
  z: number
  age: number
  descent?: { from: { x: number; y: number; z: number }; seconds: number }
}) {
  const d = box.descent!
  const k = Math.min(1, box.age / d.seconds)
  const height =
    k < CAPSULE_DROGUE
      ? CAPSULE_DROGUE_DROP * Math.pow(k / CAPSULE_DROGUE, 1.6)
      : CAPSULE_DROGUE_DROP + (1 - CAPSULE_DROGUE_DROP) * ((k - CAPSULE_DROGUE) / (1 - CAPSULE_DROGUE))
  const ease = k * k * (3 - 2 * k)
  const x = d.from.x + (box.x - d.from.x) * ease,
    z = d.from.z + (box.z - d.from.z) * ease,
    y = d.from.y + (0.02 - d.from.y) * height
  const opened = Math.max(0, Math.min(1, (k - CAPSULE_DROGUE) / CAPSULE_INFLATE))
  const inflate = opened * opened * (3 - 2 * opened) + 0.12 * Math.sin(Math.PI * Math.min(1, opened * 1.6)) * (opened < 1 ? 1 : 0)
  const sinceOpen = Math.max(0, box.age - CAPSULE_DROGUE * d.seconds)
  const swing =
    k < CAPSULE_DROGUE
      ? 0.05 * Math.sin(box.age * 5 + box.id)
      : CAPSULE_SWING * (0.45 + 0.55 * Math.exp(-sinceOpen * 0.5)) * Math.sin(sinceOpen * 2.2 + box.id) * (1 - k * 0.5)
  const yaw = box.id * 1.3 + box.age * 0.25
  const riser = CAPSULE_RISER
  const assemble = (tilt: number, spread: number, stretch: number) => {
    const s = capsuleScratch
    s.pivot.set(x + riser[0], y + riser[1], z + riser[2])
    s.quaternion.setFromEuler(s.euler.set(tilt, yaw, tilt * 0.6, 'YXZ'))
    s.scale.set(spread, stretch, spread)
    s.back.makeTranslation(-riser[0], -riser[1], -riser[2])
    return new THREE.Matrix4().compose(s.pivot, s.quaternion, s.scale).multiply(s.back)
  }
  return {
    capsule: assemble(swing, 1, 1),
    // 减速伞阶段：主伞收拢成一束（横向很窄、竖向略短）；张开后满幅。
    chute: assemble(-swing * 0.35, 0.14 + 0.86 * inflate, 0.6 + 0.4 * Math.min(1, inflate)),
  }
}

export function createFreighterVisuals(
  ctx: LowPolyModelContext,
  root: THREE.Object3D,
  session: FishingSession,
) {
  const material = ctx.material(new THREE.MeshStandardMaterial(toyMaterialParameters))
  const chunks = new ChunkMesh()
  const hullKit = freighterHullKit()
  const sample = containerKits(CONTAINER_COLORS[0])
  const boxVertices = vertices(sample.body)
  const roofVertices = vertices(sample.roof)
  const foam = foamKit()
  const patches = [0, 1, 2, 3].map((v) => foamPatchKit(v))
  const bow = bowWaveKit()
  const claw = grappleHeadKit()
  const marker = markerKit()
  // 浮标（规划 1.15.0 第二轮）：钓鱼的浮标也画在这张网格里，省掉它自己的一次绘制。
  const bobber = new MeshKit()
  {
    const geometry = bobberGeometry()
    bobber.positions.push(...(geometry.getAttribute('position').array as Float32Array))
    bobber.colors.push(...(geometry.getAttribute('color').array as Float32Array))
    geometry.dispose()
  }
  const hullChunk = chunks.add(vertices(hullKit))
  const deckChunks = DECK_SLOTS.map(() => chunks.add(boxVertices + roofVertices))
  // 尾浪：留在水面上的一丛丛碎白沫，各占一段，轮流使用（最老的先被顶掉）。
  const trailChunks = Array.from({ length: TRAIL }, () => chunks.add(Math.max(...patches.map(vertices))))
  const bowChunk = chunks.add(vertices(bow))
  const boxChunks = Array.from({ length: BOX_SLOTS }, () => ({
    body: chunks.add(boxVertices),
    roof: chunks.add(roofVertices),
    foam: chunks.add(vertices(foam)),
  }))
  const clawChunk = chunks.add(vertices(claw))
  const markerChunk = chunks.add(vertices(marker))
  const bobberChunk = chunks.add(vertices(bobber))
  // 钻井平台的直升机（机身、两副旋翼）和空投箱的降落伞：并进同一张网格，不多绘制（规划 1.16.0）。
  const heliKits = getHeliKits()
  const heliBodyChunk = chunks.add(vertices(heliKits.body))
  const heliMainChunk = chunks.add(vertices(heliKits.main.kit))
  const heliTailChunk = chunks.add(vertices(heliKits.tail.kit))
  const rocket = rocketKit()
  const rocketChunk = chunks.add(vertices(rocket))
  const chute = parachuteKit()
  // 降落伞段：空投箱用单顶伞，回收舱用三顶的主伞组（按这一帧挂的是谁换几何）。
  const capsuleChute = capsuleChuteKit()
  const chuteChunks = [0, 1].map(() => chunks.add(Math.max(vertices(chute), vertices(capsuleChute))))
  // 回收舱的舱体（规划 1.16.0 §4.4）：不再用白箱子，单独两段（同一时间水里最多一两只）。
  const capsule = capsuleKit()
  const capsuleChunks = [0, 1].map(() => chunks.add(vertices(capsule)))
  chunks.build()
  ctx.geometry(chunks.geometry)
  const mesh = new THREE.Mesh(chunks.geometry, material)
  mesh.name = 'Freighter · hull, containers, toy'
  mesh.frustumCulled = false
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.visible = false
  root.add(mesh)

  chunks.setKit(hullChunk, hullKit, 'hull')
  chunks.setKit(bowChunk, bow, 'bow')
  chunks.setKit(clawChunk, claw, 'claw')
  chunks.setKit(markerChunk, marker, 'marker')
  chunks.setKit(bobberChunk, bobber, 'bobber')
  chunks.setKit(heliBodyChunk, heliKits.body, 'heli-body')
  chunks.setKit(heliMainChunk, heliKits.main.kit, 'heli-main')
  chunks.setKit(heliTailChunk, heliKits.tail.kit, 'heli-tail')
  for (const index of chuteChunks) chunks.setKit(index, chute, 'chute')
  for (const index of capsuleChunks) chunks.setKit(index, capsule, 'capsule')
  chunks.setKit(rocketChunk, rocket, 'rocket')
  const kitsByColor = new Map<string, ReturnType<typeof containerKits>>()
  const kitsFor = (color: string) => {
    let kits = kitsByColor.get(color)
    if (!kits) kitsByColor.set(color, (kits = containerKits(color)))
    return kits
  }
  const deckKits = new Map<string, MeshKit>()
  const deckKitFor = (color: string) => {
    let kit = deckKits.get(color)
    if (!kit) {
      kit = new MeshKit()
      kit.append(kitsFor(color).body)
      kit.append(kitsFor(color).roof)
      deckKits.set(color, kit)
    }
    return kit
  }
  DECK_SLOTS.forEach((slot, i) => {
    const color = CONTAINER_COLORS[slot.color]!
    chunks.setKit(deckChunks[i]!, deckKitFor(color), color)
  })
  for (const parts of boxChunks) chunks.setKit(parts.foam, foam, 'foam')

  const ship = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const quaternion = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const scale = new THREE.Vector3(1, 1, 1)
  const glows: GlowPoint[] = []
  let lastPose: { x: number; z: number } | null = null
  let lastTime = 0
  /** 平滑过的航速（单位/秒）：船头波、船尾白沫的大小跟着它，停下来慢慢收掉。 */
  let wakeSpeed = 0
  let mainAngle = 0
  let tailAngle = 0
  let trailTravel = 0
  let trailNext = 0
  let trailCount = 0
  const trail = Array.from({ length: TRAIL }, (_, index) => ({
    index,
    on: false,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    yaw: 0,
    size: 1,
    age: 0,
  }))

  const compose = (x: number, y: number, z: number, rx: number, ry: number, rz: number, s = 1) => {
    position.set(x, y, z)
    quaternion.setFromEuler(euler.set(rx, ry, rz, 'YXZ'))
    scale.setScalar(s)
    return new THREE.Matrix4().compose(position, quaternion, scale)
  }

  function placeBox(
    parts: (typeof boxChunks)[number],
    color: string,
    body: THREE.Matrix4 | null,
    foamAt: THREE.Matrix4 | null = null,
  ) {
    const kits = kitsFor(color)
    chunks.setKit(parts.body, kits.body, color)
    chunks.setKit(parts.roof, kits.roof, color)
    chunks.place(parts.body, body)
    chunks.place(parts.roof, body)
    chunks.place(parts.foam, foamAt)
  }

  return {
    mesh,
    /** 落水的水花、沉箱的气泡（这一帧），交给水下光晕批次。 */
    glows: () => glows as readonly GlowPoint[],
    /**
     * @param hook 抓钩铁爪此刻在世界里的位置（`fishingVisuals` 算好的）；不在捞箱时为 null。
     */
    update(
      t: number,
      hook: { x: number; y: number; z: number } | null = null,
      float: { x: number; y: number; z: number } | null = null,
    ) {
      glows.length = 0
      const freighter = session.freighter
      const cargo = freighter?.cargo
      chunks.place(bobberChunk, float ? compose(float.x, float.y, float.z, 0, 0, 0) : null)
      const heli = session.rigHeli
      const launch = session.launchPad
      const anything = Boolean(
        freighter?.visible || cargo?.boxes.length || hook || float || heli?.visible || launch?.visible,
      )
      mesh.visible = anything
      if (!freighter || !cargo || !anything) {
        lastPose = null
        // 什么都不画的时候，把留在水面上的白沫也清掉（下次回来不会冒出旧的）。
        for (const slot of trail)
          if (slot.on) {
            slot.on = false
            chunks.place(trailChunks[slot.index]!, null)
          }
        chunks.flush()
        return
      }
      const dt = Math.min(0.2, Math.max(0, t - lastTime))
      lastTime = t

      if (freighter.visible) {
        const pose = freighter.pose
        // 大船慢慢地晃：起伏小、横摇慢。
        position.set(pose.x, Math.sin(t * 0.6) * 0.06, pose.z)
        quaternion.setFromEuler(euler.set(Math.sin(t * 0.45) * 0.008, pose.heading, Math.sin(t * 0.37) * 0.014, 'YXZ'))
        scale.setScalar(1)
        ship.compose(position, quaternion, scale)
        chunks.place(hullChunk, ship)
        DECK_SLOTS.forEach((slot, i) =>
          chunks.place(
            deckChunks[i]!,
            i < cargo.deck ? new THREE.Matrix4().multiplyMatrices(ship, compose(slot.x, slot.y, slot.z, 0, 0, 0)) : null,
          ),
        )
        // 船头波、船尾白沫：按真实航速（这一帧走了多远）平滑，停下来慢慢收掉。
        const moved = lastPose && dt > 0 ? Math.hypot(pose.x - lastPose.x, pose.z - lastPose.z) / dt : 0
        lastPose = { x: pose.x, z: pose.z }
        if (dt > 0) wakeSpeed += (Math.min(moved, freighter.cruiseSpeed * 3) - wakeSpeed) * (1 - Math.exp(-dt * 1.5))
        const ratio = Math.min(1.6, wakeSpeed / Math.max(0.01, freighter.cruiseSpeed))
        // 尾浪：每航行一小段，在船尾两侧和船舷边「留」下几丛碎白沫，留在世界坐标里，
        // 慢慢散开、缩小、消失；船停了就不再留，已经留下的自己散完。
        trailTravel += moved * dt
        if (ratio > 0.12 && trailTravel >= TRAIL_SPACING) {
          trailTravel = 0
          const strength = Math.min(1, ratio)
          const spawn = (lx: number, lz: number, size: number, outward: number) => {
            const at = shipToWorld(pose, lx, lz)
            const slot = trail[trailNext]!
            trailNext = (trailNext + 1) % TRAIL
            slot.x = at.x
            slot.z = at.z
            slot.size = size * (0.6 + 0.5 * strength)
            slot.yaw = hash(trailCount * 3.1) * Math.PI * 2
            slot.age = 0
            slot.vx = Math.sin(pose.heading + Math.PI / 2) * outward
            slot.vz = Math.cos(pose.heading + Math.PI / 2) * outward
            slot.on = true
            chunks.setKit(trailChunks[slot.index]!, patches[trailCount % patches.length]!, `patch-${trailCount % patches.length}`)
            trailCount++
          }
          // 船尾螺旋桨搅出来的（宽、多）和船舷两侧刮出来的（窄、向外散）。
          spawn(-1.4, -HULL_HALF_LENGTH + 0.2, 1.15, -0.18)
          spawn(1.4, -HULL_HALF_LENGTH + 0.2, 1.15, 0.18)
          spawn((hash(trailCount) - 0.5) * 1.2, -HULL_HALF_LENGTH - 1.2, 1.4, 0)
          spawn(-HULL_HALF_WIDTH - 0.4, HULL_HALF_LENGTH * 0.45, 0.8, -0.3)
          spawn(HULL_HALF_WIDTH + 0.4, HULL_HALF_LENGTH * 0.45, 0.8, 0.3)
        }
        const bowPulse = 1 + 0.06 * Math.sin(t * 2.3)
        if (ratio > 0.04) {
          const bowLength = 5 + 7 * Math.min(1, ratio)
          chunks.place(
            bowChunk,
            new THREE.Matrix4().multiplyMatrices(
              ship,
              new THREE.Matrix4()
                .makeTranslation(0, 0.06, HULL_HALF_LENGTH + 0.9)
                .scale(new THREE.Vector3((5 + ratio * 2) * bowPulse, 1, bowLength)),
            ),
          )
        } else {
          chunks.place(bowChunk, null)
        }
      } else {
        lastPose = null
        wakeSpeed = 0
        for (const index of [hullChunk, ...deckChunks, bowChunk]) chunks.place(index, null)
      }

      // 留在水面上的白沫：每丛慢慢散开、缩小，到寿命就收掉（船开走、停下、驶离以后也照常散完）。
      for (const slot of trail) {
        if (!slot.on) continue
        slot.age += dt
        const u = slot.age / TRAIL_LIFE
        if (u >= 1) {
          slot.on = false
          chunks.place(trailChunks[slot.index]!, null)
          continue
        }
        slot.x += slot.vx * dt
        slot.z += slot.vz * dt
        const scale = slot.size * (0.55 + 1.1 * Math.sqrt(u)) * (1 - u * u)
        chunks.place(
          trailChunks[slot.index]!,
          compose(slot.x, 0.04 + (slot.index % 6) * 0.004, slot.z, 0, slot.yaw + slot.age * 0.1, 0, scale),
        )
      }

      // 水里的箱子：各漂各的（世界坐标），刚掉下来的先从甲板翻下去，沉的往下沉、冒泡。
      const scene = session.boxScene
      const pulled = scene && !scene.reveal ? scene.box : null
      /** 这一帧回收舱的摆放（舱体段按顺序用）。 */
      const capsules: THREE.Matrix4[] = []
      boxChunks.forEach((parts, index) => {
        const box = cargo.boxes[index]
        if (!box) {
          placeBox(parts, CONTAINER_COLORS[0], null)
          return
        }
        const phase = box.id * 1.7
        const yaw = box.id * 1.3
        if (box.dropFrom && box.deckSlot !== null && box.age < B.dropSeconds) {
          const k = box.age / B.dropSeconds
          const from = box.dropFrom
          const x = from.x + (box.x - from.x) * k
          const z = from.z + (box.z - from.z) * k
          const y = from.y + 0.8 * Math.sin(Math.PI * Math.min(1, k * 1.4) * 0.5) - (from.y + 0.6) * k * k
          placeBox(parts, box.color, compose(x, y, z, k * 0.9, yaw * k, k * 1.2))
          return
        }
        if (box.descent && box.age < box.descent.seconds) {
          if (box.capsule) {
            // 回收舱：先减速伞下快速下坠，再三顶主伞张开，舱体吊在伞下来回摆（见 `capsuleFall`）。
            placeBox(parts, box.color, null)
            capsules.push(capsuleFall(box).capsule)
            return
          }
          const fall = airdropFall(box)
          placeBox(parts, box.color, compose(fall.x, fall.y, fall.z, fall.sway, yaw, fall.sway * 0.7))
          return
        }
        const sink = box.sinking / B.sinkSeconds
        const bob = box === pulled ? 0.22 + Math.sin(t * 9) * 0.05 : 0.18 + Math.sin(t * 1.3 + phase) * 0.08
        const heading = box === pulled && scene ? Math.atan2(scene.side.x - box.x, scene.side.z - box.z) : yaw
        if (box.capsule) {
          // 漂着的回收舱：防热大底压在水线下，晃得比箱子慢；信标一闪一闪，周围一圈绿色海水染色剂。
          const roll = Math.sin(t * 0.8 + phase) * 0.07 + sink * 0.6
          const pitch = Math.sin(t * 1.05 + phase) * 0.06
          capsules.push(compose(box.x, bob - 0.2 - sink * 1.8, box.z, roll, heading + t * 0.05, pitch))
          placeBox(parts, box.color, null, sink > 0.5 ? null : compose(box.x, 0.05, box.z, 0, heading, 0, 0.8))
          if (sink === 0) {
            const beacon = new THREE.Vector3(...CAPSULE_BEACON).applyMatrix4(capsules[capsules.length - 1]!)
            const blink = (t * 1.1 + phase) % 1
            if (blink < 0.12 || (blink > 0.22 && blink < 0.3))
              glows.push({ x: beacon.x, y: beacon.y, z: beacon.z, color: session.conditions.night ? '#ff4a3a' : '#ffffff', size: 0.22 })
            const dye = Math.min(1, box.age / 40)
            for (let i = 0; i < 12; i++) {
              const a = (i / 12) * Math.PI * 2 + hash(i + box.id) * 0.4
              const r = 1.5 + dye * 2.2 + hash(i * 3 + box.id) * 0.8
              glows.push({ x: box.x + Math.cos(a) * r, y: 0.08, z: box.z + Math.sin(a) * r, color: '#5ee8a0', size: 0.11 * (0.6 + 0.4 * dye) })
            }
          }
        } else
          placeBox(
            parts,
            box.color,
            compose(box.x, bob - sink * 1.6, box.z, Math.sin(t * 0.9 + phase) * 0.05 + sink * 0.5, heading, Math.sin(t * 1.1 + phase) * 0.06),
            sink > 0.5 ? null : compose(box.x, 0.05, box.z, 0, heading, 0),
          )
        // 刚落水：一圈白色水花（细圆点）。
        if (box.deckSlot !== null && box.age < B.dropSeconds + 0.8) {
          const s = (box.age - B.dropSeconds) / 0.8
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2
            const r = 1.2 + s * 1.8
            glows.push({
              x: box.x + Math.cos(a) * r,
              y: 0.15 + Math.sin(Math.PI * s) * 0.9 * hash(i),
              z: box.z + Math.sin(a) * r,
              color: '#ffffff',
              size: 0.09 * (1 - s * 0.6),
            })
          }
        }
        // 空投箱落水：一圈水花（比货轮箱子的大一点）。
        if (box.descent) {
          const s = (box.age - box.descent.seconds) / 0.9
          if (s >= 0 && s < 1)
            for (let i = 0; i < 16; i++) {
              const a = (i / 16) * Math.PI * 2
              const r = 0.8 + s * 2.4
              glows.push({
                x: box.x + Math.cos(a) * r,
                y: 0.15 + Math.sin(Math.PI * s) * 1.1 * hash(i + 5),
                z: box.z + Math.sin(a) * r,
                color: '#ffffff',
                size: 0.1 * (1 - s * 0.6),
              })
            }
        }
        // 沉下去：冒一串细细的气泡。
        if (box.sinking > 0)
          for (let i = 0; i < 8; i++) {
            const life = (box.sinking * 1.5 + hash(i + box.id)) % 1
            glows.push({
              x: box.x + (hash(i + 3) - 0.5) * 2.2,
              y: 0.05 + life * 0.6,
              z: box.z + (hash(i + 9) - 0.5) * 1.2,
              color: '#e6fbff',
              size: 0.07 * (1 - life * 0.5),
            })
          }
      })

      capsuleChunks.forEach((chunk, index) => chunks.place(chunk, capsules[index] ?? null))

      // 降落伞：下降时撑开在箱子上方；落水后盖在水面上慢慢瘪下去、消失。
      const airdrops = cargo.boxes.filter((box) => box.airdrop && box.descent)
      chuteChunks.forEach((chunk, index) => {
        const box = airdrops[index]
        if (!box || !box.descent) {
          chunks.place(chunk, null)
          return
        }
        if (box.capsule) chunks.setKit(chunk, capsuleChute, 'capsule-chute')
        else chunks.setKit(chunk, chute, 'chute')
        if (box.age < box.descent.seconds) {
          if (box.capsule) {
            chunks.place(chunk, capsuleFall(box).chute)
            return
          }
          const fall = airdropFall(box)
          chunks.place(chunk, compose(fall.x, fall.y, fall.z, fall.sway, box.id * 1.3, fall.sway * 0.7))
          return
        }
        const gone = (box.age - box.descent.seconds) / B.chuteCollapseSeconds
        if (gone >= 1 || box.sinking > 0) {
          chunks.place(chunk, null)
          return
        }
        // 瘪下去：压扁、铺开、贴在水面上，往箱子旁边飘一点。
        const flat = 1 - gone
        chunks.place(
          chunk,
          new THREE.Matrix4().compose(
            new THREE.Vector3(box.x + 0.8 + gone * 1.2, 0.08, box.z + 0.3),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, box.id * 1.3 + gone, 0)),
            new THREE.Vector3(1 + gone * 0.5, 0.1 * flat + 0.02, 1 + gone * 0.5),
          ),
        )
        // 伞面是以箱子中心为原点画的（伞在上方 2.5～3.8）：压扁以后要把它放回水面。
        // （y 缩到 0.1 以内，伞面离水面不到 0.4。）
      })

      // 钻井平台的直升机：机身按位置 / 航向 / 侧倾摆，两副旋翼绕自己的轴转；夜里信标闪、尾灯频闪。
      if (heli?.visible) {
        const state = heli.state
        const body = compose(state.position.x, state.position.y, state.position.z, 0, state.heading, state.bank)
        chunks.place(heliBodyChunk, body)
        mainAngle = (mainAngle + heliKits.main.speed * state.rotor * dt) % (Math.PI * 2)
        tailAngle = (tailAngle + heliKits.tail.speed * state.rotor * dt) % (Math.PI * 2)
        const spin = (rotor: typeof heliKits.main, angle: number) =>
          new THREE.Matrix4().multiplyMatrices(
            body,
            new THREE.Matrix4().compose(
              new THREE.Vector3(...rotor.pivot),
              new THREE.Quaternion().setFromAxisAngle(AXES[rotor.axis], angle),
              new THREE.Vector3(1, 1, 1),
            ),
          )
        chunks.place(heliMainChunk, spin(heliKits.main, mainAngle))
        chunks.place(heliTailChunk, spin(heliKits.tail, tailAngle))
        if (state.rotor > 0.05 && session.conditions.night) {
          if (Math.sin(t * 6) > 0)
            glows.push({ x: state.position.x, y: state.position.y + 0.55, z: state.position.z, color: '#ff4a3a', size: 0.5 })
          if ((t * 0.9) % 1 < 0.12) {
            const tail = new THREE.Vector3(0, 0.5, -1.7).applyMatrix4(body)
            glows.push({ x: tail.x, y: tail.y, z: tail.z, color: '#ffffff', size: 0.4 })
          }
        }
      } else {
        chunks.place(heliBodyChunk, null)
        chunks.place(heliMainChunk, null)
        chunks.place(heliTailChunk, null)
      }

      // 海上发射台的火箭（规划 1.16.0 §4.4）：先严格垂直、先慢后快地离座，几秒后才慢慢倾向下游；
      // 尾焰、冲击波环、地面水汽、烟柱、倒计时的警示圈都是细圆点（`launchEffects.ts`，走柔光球批次）。
      if (launch?.visible) {
        chunks.place(rocketChunk, launch.rocketVisible ? rocketMatrix(launch, t) : null)
        launchGlows(launch, t, glows)
      } else {
        chunks.place(rocketChunk, null)
      }

      // 抓钩的铁爪：在绳子那头（飞行中、钩着箱子时）。
      chunks.place(clawChunk, hook ? compose(hook.x, hook.y - 0.3, hook.z, Math.PI, t * 2, 0, 1.5) : null)
      // 圈里能捞的那只：头顶一个上下跳的金色小箭头。
      const target = session.highlightedBox
      chunks.place(markerChunk, target ? compose(target.x, 2.4 + Math.sin(t * 4) * 0.25, target.z, 0, t * 1.5, 0, 1.3) : null)
      chunks.flush()
    },
    /** 测试用：整张网格的顶点数。 */
    get vertexCount() {
      return chunks.vertexCount
    },
    /** 测试用：甲板库存可见的那几段。 */
    deckVisible: () => deckChunks.map((index) => chunks.chunks[index]!.shown),
    /** 测试用：第 i 段浮箱此刻在世界里的中心（没画为 null）。 */
    boxShown: (index: number) => chunks.chunks[boxChunks[index]!.body]!.shown,
  }
}
