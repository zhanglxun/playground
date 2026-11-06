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
  sternWakeKit,
} from './freighterGeometry'
import { CONTAINER_COLORS, DECK_SLOTS, HULL_HALF_LENGTH } from './freighterShape'
import { MeshKit, toyMaterialParameters } from './meshKit'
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

export const CEREMONY_GLOW_CAPACITY = 64

interface Chunk {
  offset: number
  capacity: number
  base: Float32Array
  count: number
  /** 这一段现在的颜色键（换颜色、换玩具时重写顶点色）。 */
  key: string
  shown: boolean
}

class ChunkMesh {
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
  const wakes = [sternWakeKit(0), sternWakeKit(1)]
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
  const wakeChunk = chunks.add(Math.max(...wakes.map(vertices)))
  const bowChunk = chunks.add(vertices(bow))
  const boxChunks = Array.from({ length: BOX_SLOTS }, () => ({
    body: chunks.add(boxVertices),
    roof: chunks.add(roofVertices),
    foam: chunks.add(vertices(foam)),
  }))
  const clawChunk = chunks.add(vertices(claw))
  const markerChunk = chunks.add(vertices(marker))
  const bobberChunk = chunks.add(vertices(bobber))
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
      const anything = Boolean(freighter?.visible || cargo?.boxes.length || hook || float)
      mesh.visible = anything
      if (!freighter || !cargo || !anything) {
        lastPose = null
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
        if (ratio > 0.04) {
          chunks.setKit(wakeChunk, wakes[Math.floor(t * 2.5) % 2]!, `wake-${Math.floor(t * 2.5) % 2}`)
          const length = B.wakeLength * Math.min(1, ratio) * (1 + 0.04 * Math.sin(t * 1.7))
          const width = 4.6 + ratio * 2.2
          chunks.place(
            wakeChunk,
            new THREE.Matrix4().multiplyMatrices(
              ship,
              new THREE.Matrix4().makeTranslation(0, 0.05, -HULL_HALF_LENGTH + 0.6).scale(new THREE.Vector3(width, 1, length)),
            ),
          )
          const bowLength = 5 + 7 * Math.min(1, ratio)
          chunks.place(
            bowChunk,
            new THREE.Matrix4().multiplyMatrices(
              ship,
              new THREE.Matrix4()
                .makeTranslation(0, 0.06, HULL_HALF_LENGTH + 0.9)
                .scale(new THREE.Vector3(5 + ratio * 2, 1, bowLength)),
            ),
          )
        } else {
          chunks.place(wakeChunk, null)
          chunks.place(bowChunk, null)
        }
      } else {
        lastPose = null
        wakeSpeed = 0
        for (const index of [hullChunk, ...deckChunks, wakeChunk, bowChunk]) chunks.place(index, null)
      }

      // 水里的箱子：各漂各的（世界坐标），刚掉下来的先从甲板翻下去，沉的往下沉、冒泡。
      const scene = session.boxScene
      const pulled = scene && !scene.reveal ? scene.box : null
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
        const sink = box.sinking / B.sinkSeconds
        const bob = box === pulled ? 0.22 + Math.sin(t * 9) * 0.05 : 0.18 + Math.sin(t * 1.3 + phase) * 0.08
        const heading = box === pulled && scene ? Math.atan2(scene.side.x - box.x, scene.side.z - box.z) : yaw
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
