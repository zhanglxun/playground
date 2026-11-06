import * as THREE from 'three'
import type { LowPolyModelContext } from '../../shared/lowPolyModelContext'
import type { BoxTier } from '../../shared/boatFishing'
import type { FishingSession } from '../fishing/fishingSession'
import { boxWorldPosition } from '../fishing/fishingVisuals'
import { BLIND_BOX_TUNING as B } from './blindBoxRules'
import { containerKits, foamKit, freighterHullKit } from './freighterGeometry'
import {
  CONTAINER_COLORS,
  CONTAINER_SIZE,
  DECK_SLOTS,
  HULL_HALF_WIDTH,
  WATER_SLOTS,
} from './freighterShape'
import { MeshKit, toyMaterialParameters } from './meshKit'
import { BOX_EGGS, TOYS, toyById } from './toyCatalog'
import { TOY_WORLD_SCALE, eggKit, toyKit } from './toyModels'

/**
 * 货轮、集装箱、开箱仪式的画面（规划 1.15.0 F1、B2）。
 *
 * **整艘货轮 + 所有集装箱 + 开出来的玩具 = 一张网格、一次绘制、一种材质**：渲染预算只剩
 * 两三次绘制（N0，§13.1），所以不用实例化批次，而是把船体、甲板上的 12 只库存、水里的浮箱
 * （箱体 / 箱顶 / 浮沫各一段）、正在开的那只、飘出来的玩具都排进同一个顶点缓冲，各占一段；
 * 每帧只重写动的那几段（浮箱起伏、掉箱、拉箱、弹盖、玩具转圈），看不见的段写成零（退化三角形）。
 * 顶点色 + 平面着色，不需要法线。
 *
 * 光柱和彩色细圆点（粒子）不在这里画：交给水下光晕那一批（`reefLife.ts` 的柔光球），不多一次绘制。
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

/** 光柱的颜色 = 稀有度（规划 §3.5）：空箱灰白、普通白、稀有蓝紫、隐藏款金。 */
export const BEAM_COLORS: Record<BoxTier, string> = {
  empty: '#c9d6de',
  common: '#ffffff',
  rare: '#8f6bff',
  hidden: '#ffcf3a',
}
const SPARK_COLORS: Record<BoxTier, readonly string[]> = {
  empty: ['#bfe9ff', '#ffffff'],
  common: ['#ffffff', '#ffe58a'],
  rare: ['#a98bff', '#7fd6ff', '#ffffff'],
  hidden: ['#ffd84a', '#fff2b0', '#ff9a3a', '#ffffff'],
}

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
  // 玩具那一段按最大的那件留位置（46 件玩具 + 6 种彩蛋，建一次）。
  const toyCapacity = Math.max(...TOYS.map((toy) => vertices(toyKit(toy))), ...BOX_EGGS.map((egg) => vertices(eggKit(egg))))
  const hullChunk = chunks.add(vertices(hullKit))
  const deckChunks = DECK_SLOTS.map(() => chunks.add(boxVertices + roofVertices))
  /** 水里的浮箱位：箱体、箱顶、浮沫各一段。 */
  const floatChunks = WATER_SLOTS.map(() => ({
    body: chunks.add(boxVertices),
    roof: chunks.add(roofVertices),
    foam: chunks.add(vertices(foam)),
  }))
  /** 正在开的那只（钩住 → 拉到船边 → 开盖），单独一套，不占浮箱位（那个位置可能马上又掉一只下来）。 */
  const opened = { body: chunks.add(boxVertices), roof: chunks.add(roofVertices), foam: chunks.add(vertices(foam)) }
  const toyChunk = chunks.add(toyCapacity)
  chunks.build()
  ctx.geometry(chunks.geometry)
  const mesh = new THREE.Mesh(chunks.geometry, material)
  mesh.name = 'Freighter · hull, containers, toy'
  mesh.frustumCulled = false
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.visible = false
  mesh.matrixAutoUpdate = false
  root.add(mesh)

  const identity = new THREE.Matrix4()
  chunks.setKit(hullChunk, hullKit, 'hull')
  chunks.place(hullChunk, identity)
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
  for (const slot of floatChunks) chunks.setKit(slot.foam, foam, 'foam')
  chunks.setKit(opened.foam, foam, 'foam')
  const toyKits = new Map<string, MeshKit>()
  const toyKitFor = (id: string): MeshKit => {
    let kit = toyKits.get(id)
    if (!kit) {
      const toy = toyById(id)
      const egg = BOX_EGGS.find((one) => one.id === id)
      kit = toy ? toyKit(toy) : egg ? eggKit(egg) : new MeshKit()
      toyKits.set(id, kit)
    }
    return kit
  }

  const ship = new THREE.Matrix4()
  const inverse = new THREE.Matrix4()
  const world = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const quaternion = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const scale = new THREE.Vector3(1, 1, 1)
  const hinge = new THREE.Matrix4()
  const glows: GlowPoint[] = []
  let deckShown = -1
  const [, boxHeight, boxLength] = CONTAINER_SIZE

  const compose = (x: number, y: number, z: number, rx: number, ry: number, rz: number, s = 1) => {
    position.set(x, y, z)
    quaternion.setFromEuler(euler.set(rx, ry, rz, 'XYZ'))
    scale.setScalar(s)
    return new THREE.Matrix4().compose(position, quaternion, scale)
  }
  /** 世界变换 → 货轮网格的局部（整张网格挂在货轮的位姿上）。 */
  const toShip = (matrix: THREE.Matrix4) => world.multiplyMatrices(inverse, matrix)

  function placeBox(
    parts: { body: number; roof: number; foam: number },
    color: string,
    body: THREE.Matrix4 | null,
    lidOpen = 0,
    foamAt: THREE.Matrix4 | null = null,
  ) {
    const kits = kitsFor(color)
    chunks.setKit(parts.body, kits.body, color)
    chunks.setKit(parts.roof, kits.roof, color)
    chunks.place(parts.body, body)
    if (body && lidOpen > 0) {
      // 箱顶绕门那一头的上沿掀开。
      hinge
        .makeTranslation(0, boxHeight / 2, -boxLength / 2)
        .multiply(new THREE.Matrix4().makeRotationX(-lidOpen))
        .multiply(new THREE.Matrix4().makeTranslation(0, -boxHeight / 2, boxLength / 2))
      chunks.place(parts.roof, new THREE.Matrix4().multiplyMatrices(body, hinge))
    } else chunks.place(parts.roof, body)
    chunks.place(parts.foam, foamAt)
  }

  return {
    mesh,
    /** 光柱、粒子、掉箱溅起的水花（这一帧），交给水下光晕批次。 */
    glows: () => glows as readonly GlowPoint[],
    update(t: number) {
      glows.length = 0
      const freighter = session.freighter
      if (!freighter?.visible) {
        mesh.visible = false
        return
      }
      mesh.visible = true
      const pose = freighter.pose
      // 大船慢慢地晃：起伏小、横摇慢。
      position.set(pose.x, Math.sin(t * 0.6) * 0.06, pose.z)
      quaternion.setFromEuler(euler.set(Math.sin(t * 0.45) * 0.008, pose.heading, Math.sin(t * 0.37) * 0.014, 'YXZ'))
      scale.setScalar(1)
      ship.compose(position, quaternion, scale)
      mesh.matrix.copy(ship)
      mesh.matrixWorld.copy(ship)
      if (mesh.parent) mesh.matrixWorld.premultiply(mesh.parent.matrixWorld)
      inverse.copy(ship).invert()

      // 甲板库存：还有几只就画几只（从上层开始少）。
      const cargo = freighter.cargo
      if (cargo.deck !== deckShown) {
        DECK_SLOTS.forEach((slot, i) =>
          chunks.place(deckChunks[i]!, i < cargo.deck ? compose(slot.x, slot.y, slot.z, 0, 0, 0) : null),
        )
        deckShown = cargo.deck
      }

      const scene = session.boxScene
      const pulling = scene && !scene.reveal ? scene.box : null
      // 水里的浮箱：在浮箱位上起伏；刚从甲板掉下来的先滑出船舷、再落水。
      floatChunks.forEach((parts, slotIndex) => {
        const box = cargo.boxes.find((one) => one.slot === slotIndex && one !== pulling)
        if (!box) {
          placeBox(parts, CONTAINER_COLORS[0], null)
          return
        }
        const slot = WATER_SLOTS[slotIndex]!
        const phase = box.id * 1.7
        if (box.deckSlot !== null && box.age < B.dropSeconds) {
          const deck = DECK_SLOTS[box.deckSlot]!
          const k = box.age / B.dropSeconds
          const side = Math.sign(slot.x) || 1
          const edge = side * (HULL_HALF_WIDTH + 0.9)
          let x: number, y: number, z: number, roll: number
          if (k < 0.35) {
            // 滑向船舷。
            const s = k / 0.35
            x = deck.x + (edge - deck.x) * s * s
            y = deck.y
            z = deck.z
            roll = 0
          } else {
            // 翻下去、落水。
            const s = (k - 0.35) / 0.65
            x = edge + (slot.x - edge) * s
            z = deck.z + (slot.z - deck.z) * s
            y = deck.y + 0.6 * Math.sin(Math.PI * s * 0.5) - (deck.y + 0.4) * s * s
            roll = side * s * 0.9
          }
          placeBox(parts, box.color, compose(x, y, z, 0, 0, -roll), 0, null)
        } else {
          const bob = 0.18 + Math.sin(t * 1.3 + phase) * 0.08
          placeBox(
            parts,
            box.color,
            compose(slot.x, bob, slot.z, Math.sin(t * 0.9 + phase) * 0.05, 0.3 * Math.sin(phase), Math.sin(t * 1.1 + phase) * 0.06),
            0,
            compose(slot.x, 0.05, slot.z, 0, 0.3 * Math.sin(phase), 0),
          )
          // 刚落水：一圈白色水花（细圆点）。
          if (box.deckSlot !== null && box.age < B.dropSeconds + 0.8) {
            const s = (box.age - B.dropSeconds) / 0.8
            const at = new THREE.Vector3(slot.x, 0.1, slot.z).applyMatrix4(ship)
            for (let i = 0; i < 12; i++) {
              const a = (i / 12) * Math.PI * 2
              const r = 1.2 + s * 1.8
              glows.push({
                x: at.x + Math.cos(a) * r,
                y: 0.15 + Math.sin(Math.PI * s) * 0.9 * hash(i),
                z: at.z + Math.sin(a) * r,
                color: '#ffffff',
                size: 0.09 * (1 - s * 0.6),
              })
            }
          }
        }
      })

      // 正在开的那只：钩住时还漂着，收杆拉到船边，抖三下，弹盖，光柱，玩具飘出来。
      if (scene) {
        const at = boxWorldPosition(session, scene)
        const boat = scene.anchor
        const yaw = Math.atan2(at.x - boat.x, at.z - boat.z) + Math.PI / 2
        const stages = B.stages
        let y = 0.18 + Math.sin(t * 1.3) * 0.06,
          shakeX = 0,
          shakeZ = 0,
          lid = 0
        if (scene.stage === 'pull') y = 0.18 + Math.sin(t * 9) * 0.04
        if (scene.stage === 'shake') {
          // 咚、咚、咚：三下，一下比一下大。
          const k = scene.elapsed / stages.shake
          const beat = Math.floor(k * 3)
          const within = k * 3 - beat
          const strength = (0.08 + beat * 0.05) * Math.sin(Math.PI * within)
          shakeZ = strength * (beat % 2 ? -1 : 1)
          y += strength * 1.2
          shakeX = strength * 0.5
        }
        if (scene.stage === 'pop') lid = Math.min(1, scene.elapsed / (stages.pop * 0.6)) * 1.9
        if (scene.stage === 'reveal' || scene.stage === 'card') lid = 1.9
        world.makeRotationFromEuler(euler.set(shakeX, yaw, shakeZ))
        world.setPosition(at.x, y, at.z)
        const boxWorld = world.clone()
        placeBox(
          opened,
          scene.box.color,
          toShip(boxWorld).clone(),
          lid,
          toShip(new THREE.Matrix4().makeRotationY(yaw).setPosition(at.x, 0.05, at.z)).clone(),
        )
        const reveal = scene.reveal
        // 光柱和细圆点：从弹盖开始，到卡片出来一秒后淡掉。
        const since =
          scene.stage === 'pop'
            ? scene.elapsed
            : scene.stage === 'reveal'
              ? stages.pop + scene.elapsed
              : scene.stage === 'card'
                ? stages.pop + stages.reveal + scene.elapsed
                : -1
        if (reveal && since >= 0) {
          const fade = Math.min(1, since / 0.3) * Math.max(0, 1 - Math.max(0, since - stages.pop - stages.reveal - 0.6) / 0.8)
          if (fade > 0) {
            const beam = BEAM_COLORS[reveal.tier]
            for (let i = 0; i < 6; i++)
              glows.push({
                x: at.x,
                y: 1.4 + i * 1.35,
                z: at.z,
                color: beam,
                size: (0.75 - i * 0.07) * fade * (1 + 0.08 * Math.sin(t * 6 + i)),
                stretch: 2.2,
              })
            const sparks = SPARK_COLORS[reveal.tier]
            const count = reveal.tier === 'hidden' ? 40 : reveal.tier === 'rare' ? 32 : 24
            for (let i = 0; i < count; i++) {
              const life = (since * 0.7 + hash(i)) % 1
              const a = hash(i + 50) * Math.PI * 2
              const speed = 0.8 + hash(i + 90) * 1.6
              glows.push({
                x: at.x + Math.cos(a) * speed * life * 1.6,
                y: 1 + life * (3.2 + hash(i + 7) * 2) - life * life * 2.2,
                z: at.z + Math.sin(a) * speed * life * 1.6,
                color: sparks[i % sparks.length]!,
                size: 0.085 * fade * (1 - life * 0.5),
              })
            }
          }
        }
        // 玩具飘出来、慢慢转；卡片阶段悬在箱子上方。
        if (reveal && (scene.stage === 'reveal' || scene.stage === 'card')) {
          const k = scene.stage === 'reveal' ? Math.min(1, scene.elapsed / stages.reveal) : 1
          const ease = 1 - (1 - k) ** 3
          chunks.setKit(toyChunk, toyKitFor(reveal.id), reveal.id)
          world.makeRotationY(t * 1.6)
          world.scale(new THREE.Vector3().setScalar(TOY_WORLD_SCALE * (0.3 + 0.7 * ease)))
          world.setPosition(at.x, 1.1 + ease * 1.6 + Math.sin(t * 2) * 0.08, at.z)
          chunks.place(toyChunk, toShip(world.clone()).clone())
        } else chunks.place(toyChunk, null)
      } else {
        placeBox(opened, CONTAINER_COLORS[0], null)
        chunks.place(toyChunk, null)
      }
      chunks.flush()
    },
    /** 测试用：整张网格的顶点数、各段的容量。 */
    get vertexCount() {
      return chunks.vertexCount
    },
    /** 测试用：船体、甲板库存可见的那几段。 */
    deckVisible: () => deckChunks.map((index) => chunks.chunks[index]!.shown),
    toyShown: () => chunks.chunks[toyChunk]!.shown,
  }
}
