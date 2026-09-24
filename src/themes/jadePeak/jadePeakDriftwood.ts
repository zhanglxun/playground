import * as THREE from 'three'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { placeLandmark } from '../shared/landmarkPlacement'
import type { WorldDefinition } from '../types'

/**
 * 漂白枯木。上一版读成"削了皮的胡萝卜"，原因逐条：
 *
 * - 主干是一根**直的、均匀收细**的管子，枝是细长直棍——没有一处"被海浪折腾过"的痕迹；
 * - 两端是**平封口**，像锯出来的；
 * - 整根**浮在沙面上**，没有一点埋进去；
 * - 奶油色压在奶油色沙上，全景就剩一道白线。
 *
 * 这一版：主干沿长度弯、有瘤节、截面不圆；大的一根带**翻起的根盘**（海滩枯木最有辨识度
 * 的剪影）；枝一律是**折断的短茬**；断口是参差的木刺，露出新鲜的浅木色；下半截埋进沙里，
 * 贴沙处染沙色；主色是偏冷的银灰（和暖沙拉开色相），顺纹理方向有深色纵纹。
 */

type Tube = {
  points: THREE.Vector3[]
  radii: number[]
  seed: number
  /** 起点端：`splinter` 折断的木刺，`cap` 平一点的老断面（被磨圆），`none` 接在别的管子里。 */
  start: 'splinter' | 'cap' | 'none'
  end: 'splinter' | 'cap'
}

const SIDES = 7

const SILVER = new THREE.Color(0xa8a194)
const BLEACH = new THREE.Color(0xdcd6ca)
const UNDERSIDE = new THREE.Color(0x7b7468)
const GRAIN = new THREE.Color(0x6f685c)
const FRESH = new THREE.Color(0xe2d3b4)
const SAND_STAIN = new THREE.Color(0xc9b58e)

function hash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

class WoodBuilder {
  readonly positions: number[] = []
  readonly colors: number[] = []
  readonly indices: number[] = []

  private push(point: THREE.Vector3, color: THREE.Color): number {
    this.positions.push(point.x, point.y, point.z)
    this.colors.push(color.r, color.g, color.b)
    return this.positions.length / 3 - 1
  }

  private shade(point: THREE.Vector3, radialUp: number, side: number, seed: number): THREE.Color {
    const color = SILVER.clone()
    // 顶面晒白、底面发暗：光照之外再给一道固有色的明暗，远看才有体积。
    color.lerp(radialUp > 0 ? BLEACH : UNDERSIDE, Math.abs(radialUp) * 0.55)
    // 纵纹：只由"第几条边"决定，所以沿整根长度连成一条线，而不是一圈一圈的环。
    if (hash(side * 7.13 + seed) > 0.5) color.lerp(GRAIN, 0.6)
    if (point.y < 0.14) color.lerp(SAND_STAIN, 0.55)
    return color
  }

  tube({ points, radii, seed, start, end }: Tube): void {
    const first = this.positions.length / 3
    const frames: { tangent: THREE.Vector3; side: THREE.Vector3; up: THREE.Vector3 }[] = []
    points.forEach((point, ring) => {
      const before = points[Math.max(0, ring - 1)]!
      const after = points[Math.min(points.length - 1, ring + 1)]!
      const tangent = after.clone().sub(before).normalize()
      const reference =
        Math.abs(tangent.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)
      const side = reference.clone().cross(tangent).normalize()
      const up = tangent.clone().cross(side).normalize()
      frames.push({ tangent, side, up })
      for (let i = 0; i < SIDES; i++) {
        const angle = (i / SIDES) * Math.PI * 2 + seed
        // 截面不圆：被磨出的棱 + 略扁。
        const wobble =
          1 +
          0.16 * Math.sin(i * 2.3 + ring * 1.7 + seed * 3.1) +
          0.08 * Math.sin(i * 5.1 - ring * 2.9)
        const radial = side
          .clone()
          .multiplyScalar(Math.cos(angle))
          .addScaledVector(up, Math.sin(angle) * 0.86)
        const vertex = point.clone().addScaledVector(radial, radii[ring]! * wobble)
        this.push(vertex, this.shade(vertex, radial.y, i, seed))
      }
      if (ring)
        for (let i = 0; i < SIDES; i++) {
          const a = first + (ring - 1) * SIDES + i
          const b = first + (ring - 1) * SIDES + ((i + 1) % SIDES)
          const c = first + ring * SIDES + i
          const d = first + ring * SIDES + ((i + 1) % SIDES)
          this.indices.push(a, b, c, b, d, c)
        }
    })
    if (start !== 'none') this.closeEnd(first, points[0]!, frames[0]!, radii[0]!, -1, start, seed)
    this.closeEnd(
      first + (points.length - 1) * SIDES,
      points[points.length - 1]!,
      frames[frames.length - 1]!,
      radii[radii.length - 1]!,
      1,
      end,
      seed + 5,
    )
  }

  /**
   * 断口。`splinter` 在末环外再起一圈**长短不一**的木刺，尖端汇到一个偏心点——
   * 读成折断而不是锯断；`cap` 是被海水磨圆的老断面，只微微鼓出。
   */
  private closeEnd(
    ringStart: number,
    centre: THREE.Vector3,
    frame: { tangent: THREE.Vector3; side: THREE.Vector3; up: THREE.Vector3 },
    radius: number,
    direction: 1 | -1,
    kind: 'splinter' | 'cap',
    seed: number,
  ): void {
    const outward = frame.tangent.clone().multiplyScalar(direction)
    const flip = direction < 0
    let rim = ringStart
    if (kind === 'splinter') {
      const spikes = this.positions.length / 3
      for (let i = 0; i < SIDES; i++) {
        const angle = (i / SIDES) * Math.PI * 2 + seed
        const radial = frame.side
          .clone()
          .multiplyScalar(Math.cos(angle))
          .addScaledVector(frame.up, Math.sin(angle) * 0.86)
        const reach = radius * (0.35 + hash(seed * 3 + i) * 1.3)
        const vertex = centre
          .clone()
          .addScaledVector(radial, radius * (0.45 + hash(seed + i * 1.9) * 0.3))
          .addScaledVector(outward, reach)
        this.push(vertex, FRESH.clone().lerp(SILVER, hash(seed + i) * 0.5))
      }
      for (let i = 0; i < SIDES; i++) {
        const a = ringStart + i,
          b = ringStart + ((i + 1) % SIDES),
          c = spikes + i,
          d = spikes + ((i + 1) % SIDES)
        if (flip) this.indices.push(a, c, b, b, c, d)
        else this.indices.push(a, b, c, b, d, c)
      }
      rim = spikes
    }
    const tip = centre
      .clone()
      .addScaledVector(outward, radius * (kind === 'splinter' ? 0.9 : 0.18))
      .addScaledVector(frame.side, kind === 'splinter' ? radius * 0.3 : 0)
    const centreIndex = this.push(tip, FRESH)
    for (let i = 0; i < SIDES; i++) {
      const a = rim + i,
        b = rim + ((i + 1) % SIDES)
      if (flip) this.indices.push(centreIndex, a, b)
      else this.indices.push(centreIndex, b, a)
    }
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    return geometry
  }
}

/** 沿长度的主干：弯曲、瘤节、下半截埋进沙里。`t` 从粗端（0）到细端（1）。 */
function trunkPath(
  length: number,
  base: number,
  taper: number,
  bend: number,
  seed: number,
  rootLift = 0,
) {
  const rings = 12
  const points: THREE.Vector3[] = []
  const radii: number[] = []
  for (let k = 0; k < rings; k++) {
    const t = k / (rings - 1)
    // 粗端外扩成根颈；两个瘤节让剪影凹凸，不再是一根光滑的香肠。
    const flare = rootLift > 0 ? 1 + 0.4 * Math.exp(-((t / 0.08) ** 2)) : 1
    const burl =
      flare +
      0.16 * Math.exp(-(((t - 0.28 - hash(seed) * 0.1) / 0.07) ** 2)) +
      0.1 * Math.exp(-(((t - 0.63) / 0.05) ** 2))
    const radius = base * (1 - taper * t) * burl
    radii.push(radius)
    points.push(
      new THREE.Vector3(
        (t - 0.5) * length,
        // 中心压在半径的 45%：一小半埋进沙里。根盘那头被根顶起来一点。
        radius * 0.45 + rootLift * (1 - t) ** 3,
        Math.sin(t * Math.PI * 1.15 + seed) * bend - Math.sin(seed) * bend,
      ),
    )
  }
  return { points, radii }
}

function pointOnPath(points: THREE.Vector3[], t: number): THREE.Vector3 {
  const f = t * (points.length - 1)
  const i = Math.min(points.length - 2, Math.floor(f))
  return points[i]!.clone().lerp(points[i + 1]!, f - i)
}

/** 一根弯枝：从 `from` 沿 `direction` 伸出，向下垂 `sag`。 */
function limb(
  from: THREE.Vector3,
  direction: THREE.Vector3,
  length: number,
  radius: number,
  sag: number,
  seed: number,
  end: 'splinter' | 'cap' = 'splinter',
): Tube {
  const points: THREE.Vector3[] = []
  const radii: number[] = []
  const d = direction.clone().normalize()
  for (let k = 0; k < 4; k++) {
    const t = k / 3
    const p = from.clone().addScaledVector(d, length * t)
    p.y -= sag * t * t
    p.x += Math.sin(seed + t * 3) * length * 0.06
    points.push(p)
    radii.push(radius * (1 - 0.55 * t))
  }
  return { points, radii, seed, start: 'none', end }
}

function uprootedTrunk(): THREE.BufferGeometry {
  const wood = new WoodBuilder()
  const seed = 1.3
  const { points, radii } = trunkPath(8.4, 0.74, 0.62, 0.55, seed, 0.35)
  wood.tube({ points, radii, seed, start: 'cap', end: 'splinter' })
  // 根盘：五条粗细长短都不一样的根，间隔不均、各自拧着，两条是断茬。
  // 均匀张开的一圈细根读成"手掌"或"皇冠"，上一轮就是这样。
  const root = points[0]!
  const roots: [phi: number, length: number, radius: number, curl: number][] = [
    [-1.7, 1.5, 0.3, 0.5],
    [-0.75, 0.55, 0.34, 0],
    [0.15, 1.9, 0.28, -0.6],
    [0.7, 0.7, 0.26, 0.2],
    [1.75, 1.3, 0.3, 0.7],
  ]
  roots.forEach(([phi, length, radius, curl], i) => {
    const direction = new THREE.Vector3(-0.7, Math.cos(phi), Math.sin(phi) + curl * 0.3)
    wood.tube(
      limb(
        root.clone().addScaledVector(direction.clone().normalize(), 0.3),
        direction,
        length,
        radius,
        Math.cos(phi) > 0 ? -0.35 - curl * 0.2 : 0.3,
        seed + i * 3.3,
        length < 0.8 ? 'cap' : 'splinter',
      ),
    )
  })
  wood.tube(
    limb(pointOnPath(points, 0.46), new THREE.Vector3(0.35, 0.8, 0.5), 1.05, 0.2, 0.05, 4.1),
  )
  wood.tube(
    limb(pointOnPath(points, 0.72), new THREE.Vector3(0.4, 0.45, -0.8), 0.75, 0.14, 0.02, 6.7),
  )
  return wood.build()
}

function forkedLog(): THREE.BufferGeometry {
  const wood = new WoodBuilder()
  const seed = 2.4
  const { points, radii } = trunkPath(6.6, 0.56, 0.55, 0.4, seed)
  wood.tube({ points, radii, seed, start: 'splinter', end: 'splinter' })
  // 一根长分叉几乎平躺在沙上，末端再分一小茬。
  const forkStart = pointOnPath(points, 0.52)
  // Y 形分叉：分枝和主干夹角只有 ~30°，顺着主干方向走。垂直伸出去的枝配上主干
  // 就是一架"飞机"——上一轮的教训。
  const fork = limb(forkStart, new THREE.Vector3(0.9, 0.12, 0.5), 3.0, 0.3, 0.25, 8.2)
  wood.tube(fork)
  wood.tube(limb(fork.points[2]!, new THREE.Vector3(0.5, 0.75, 0.3), 0.45, 0.1, 0, 9.6, 'cap'))
  wood.tube(
    limb(pointOnPath(points, 0.24), new THREE.Vector3(-0.1, 0.9, -0.3), 0.4, 0.17, 0, 5.2, 'cap'),
  )
  return wood.build()
}

function bleachedLimb(): THREE.BufferGeometry {
  const wood = new WoodBuilder()
  const seed = 0.7
  const { points, radii } = trunkPath(5.2, 0.4, 0.5, 0.85, seed)
  wood.tube({ points, radii, seed, start: 'cap', end: 'splinter' })
  wood.tube(
    limb(pointOnPath(points, 0.58), new THREE.Vector3(0.5, 0.6, 0.55), 0.6, 0.13, 0.03, 3.9),
  )
  wood.tube(
    limb(pointOnPath(points, 0.34), new THREE.Vector3(0.2, 0.7, -0.6), 0.35, 0.12, 0, 4.4, 'cap'),
  )
  return wood.build()
}

export function buildJadeDriftwood(
  ctx: LowPolyModelContext,
  root: THREE.Group,
  definition: Readonly<WorldDefinition>,
): void {
  const material = ctx.material(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 1,
      // 平面着色：刻面读成被磨出的棱，和岩石同一种低多边形语言；平滑着色是塑料香肠。
      flatShading: true,
    }),
  )

  ;[uprootedTrunk, forkedLog, bleachedLimb].forEach((build, index) => {
    const asset = new THREE.Group()
    asset.name = `沙滩漂流木 ${index + 1}`
    placeLandmark(asset, definition, `jade-driftwood-${index + 1}`)
    root.add(asset)

    const geometry = ctx.geometry(build())
    ctx.onGround(0, 0, () => {
      ctx.add(asset, geometry, 0xffffff, [0, 0, 0], [1, 1, 1], [0, 0, 0], material)
    })
  })
}
