import * as THREE from 'three'
import { MeshKit, type V3 } from '../../coralArchipelago/blindBox/meshKit'

const CONTAINER_SIZE = [1.4, 1.4, 3] as const
const FOAM = '#f7fbfb'
/** Unit wake drawn in +z-forward coordinates; width/length and speed scale independently. */
export interface WakeSize {
  width: number
  length: number
  speed?: number
}
function scaleWake(kit: MeshKit, size?: WakeSize): MeshKit {
  if (!size) return kit
  const speed = Math.max(0, size.speed ?? 1)
  for (let i = 0; i < kit.positions.length; i += 3) {
    kit.positions[i] = kit.positions[i]! * size.width * speed
    kit.positions[i + 2] = kit.positions[i + 2]! * size.length * speed
  }
  return kit
}

/** 漂着的箱子底下一圈白浮沫（贴水面，不跟着箱子上下起伏）。 */
export function foamKit(size?: WakeSize): MeshKit {
  const kit = new MeshKit()
  const [width, , length] = CONTAINER_SIZE
  const rx = width / 2 + 0.55,
    rz = length / 2 + 0.55
  const segments = 14
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2,
      a1 = ((i + 1) / segments) * Math.PI * 2
    const ring = (a: number, grow: number): V3 => [
      Math.sin(a) * (rx * grow),
      0,
      Math.cos(a) * (rz * grow),
    ]
    kit.quad(ring(a0, 0.62), ring(a0, 1), ring(a1, 1), ring(a1, 0.62), i % 3 ? FOAM : '#dff1f2')
  }
  return scaleWake(kit, size)
}

/**
 * 船尾的白沫（第二轮）：单位长度的一条带子（局部 z 从 0 往后到 -1，半宽从 0.55 张到 1），
 * 中间碎成一块一块、两边是连着的浪边；`variant` 换一种碎法，隔一会儿换着画就像在翻滚。
 * 摆的时候按船速缩放长和宽，停下来就收成零。
 */
export function sternWakeKit(variant: number, size?: WakeSize): MeshKit {
  const kit = new MeshKit()
  const segments = 12
  const white = '#f7fbfb',
    aqua = '#d6f1f0',
    pale = '#bfe5e6'
  for (let i = 0; i < segments; i++) {
    const z0 = -i / segments,
      z1 = -(i + 1) / segments
    const w0 = 0.55 + 0.45 * (i / segments),
      w1 = 0.55 + 0.45 * ((i + 1) / segments)
    // 两边的浪边：一直连着，越往后越细。
    const edge0 = 0.22 * (1 - i / segments) + 0.05,
      edge1 = 0.22 * (1 - (i + 1) / segments) + 0.05
    for (const side of [1, -1]) {
      const a: V3 = [side * w0, 0, z0],
        b: V3 = [side * (w0 - edge0), 0, z0],
        c: V3 = [side * (w1 - edge1), 0, z1],
        d: V3 = [side * w1, 0, z1]
      if (side > 0) kit.quad(b, a, d, c, i % 2 ? white : aqua)
      else kit.quad(a, b, c, d, i % 2 ? white : aqua)
    }
    // 中间的碎沫：一块一块，有的格子空着（按 variant 错开）。
    const pieces = 3
    for (let k = 0; k < pieces; k++) {
      if ((i + k + variant) % 3 === 0) continue
      const x0 = -w0 * 0.7 + (k / pieces) * w0 * 1.4,
        x1 = -w0 * 0.7 + ((k + 0.75) / pieces) * w0 * 1.4
      const shrink = i / segments
      const zA = z0 - 0.01,
        zB = z1 + 0.02
      kit.quad(
        [x0 * (1 - shrink * 0.2), 0, zA],
        [x1 * (1 - shrink * 0.2), 0, zA],
        [x1, 0, zB],
        [x0, 0, zB],
        (k + i) % 2 ? pale : white,
      )
    }
  }
  return scaleWake(kit, size)
}

/** 船头劈开的浪（八字）：从船头往两侧斜后方张开的两道白浪；单位长度，按船速缩放。 */
export function bowWaveKit(size?: WakeSize): MeshKit {
  const kit = new MeshKit()
  const steps = 8
  for (const side of [1, -1]) {
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps,
        t1 = (i + 1) / steps
      const p = (t: number, out: number): V3 => [side * (0.15 + t * 0.55 + out), 0, -t]
      const thick0 = 0.12 * (1 - t0) + 0.03,
        thick1 = 0.12 * (1 - t1) + 0.03
      const color = i % 2 ? '#f7fbfb' : '#d6f1f0'
      if (side > 0) kit.quad(p(t0, 0), p(t0, thick0), p(t1, thick1), p(t1, 0), color)
      else kit.quad(p(t1, 0), p(t1, thick1), p(t0, thick0), p(t0, 0), color)
    }
  }
  return scaleWake(kit, size)
}

/**
 * 一小丛碎白沫（第三轮）：几片大小不一的小六边形，散在一小块水面上。货轮每航行一小段就在船尾
 * 和船舷边「留」下几丛，**留在世界坐标里不跟着船走**，慢慢散开变小、消失——这才是一条会拖尾
 * 的浪，不是粘在船尾的一块硬板。正反两面都画（不挑朝向）。
 */
export function foamPatchKit(variant: number, size?: WakeSize): MeshKit {
  const kit = new MeshKit()
  const noise = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
    return x - Math.floor(x)
  }
  const tints = [FOAM, '#e4f6f5', '#cdeceb']
  for (let i = 0; i < 5; i++) {
    const cx = (noise(variant * 13 + i * 3 + 1) - 0.5) * 1.9,
      cz = (noise(variant * 17 + i * 5 + 2) - 0.5) * 1.9
    const r = 0.32 + noise(variant * 19 + i * 7 + 3) * 0.42
    const color = tints[(i + variant) % tints.length]!
    const ring = (k: number): V3 => [
      cx + Math.sin((k * Math.PI) / 3) * r,
      0,
      cz + Math.cos((k * Math.PI) / 3) * r * 1.3,
    ]
    const centre: V3 = [cx, 0, cz]
    for (const [a, b, d] of [
      [0, 1, 2],
      [2, 3, 4],
      [4, 5, 6],
    ] as const) {
      kit.quad(centre, ring(a), ring(b), ring(d), color)
      kit.quad(centre, ring(d), ring(b), ring(a), color)
    }
  }
  return scaleWake(kit, size)
}

/**
 * 空投补给箱的降落伞（规划 1.16.0 H4）：原点在箱子中心。橙白相间的半球伞面（8 瓣、3 圈），
 * 四根吊绳从伞边拉到箱顶四个角。不透明、顶点色，和别的东西共用一种材质；
 * 落水后在水面上压扁（摆的时候把 y 缩小）。
 */
export function parachuteKit(): MeshKit {
  const kit = new MeshKit()
  const orange = '#f2762e',
    white = '#fbf5ea',
    rope = '#d8d2c4'
  const rings: readonly (readonly [number, number])[] = [
    [1.75, 2.55],
    [1.42, 3.15],
    [0.78, 3.62],
  ]
  const apex: V3 = [0, 3.8, 0]
  const segments = 8
  const at = (ring: number, i: number): V3 => {
    const [r, y] = rings[ring]!
    const a = (i / segments) * Math.PI * 2
    return [Math.cos(a) * r, y, Math.sin(a) * r]
  }
  for (let i = 0; i < segments; i++) {
    const color = i % 2 ? white : orange
    for (let ring = 0; ring < rings.length - 1; ring++) {
      kit.quad(at(ring, i), at(ring + 1, i), at(ring + 1, i + 1), at(ring, i + 1), color)
      // 伞面里面也要看得见（箱子在下面往上看）。
      kit.quad(at(ring, i + 1), at(ring + 1, i + 1), at(ring + 1, i), at(ring, i), color)
    }
    kit.tri(at(2, i), apex, at(2, i + 1), color)
    kit.tri(at(2, i + 1), apex, at(2, i), color)
  }
  // 吊绳：伞边每隔 2 瓣一根，落到箱顶的四个角（细长的双面四边形）。
  const corners: V3[] = [
    [0.6, 0.75, 1.3],
    [-0.6, 0.75, 1.3],
    [-0.6, 0.75, -1.3],
    [0.6, 0.75, -1.3],
  ]
  corners.forEach((corner, k) => {
    const top = at(0, k * 2 + 1)
    const w = 0.035
    kit.quad(
      [top[0] - w, top[1], top[2]],
      [corner[0] - w, corner[1], corner[2]],
      [corner[0] + w, corner[1], corner[2]],
      [top[0] + w, top[1], top[2]],
      rope,
    )
    kit.quad(
      [top[0] + w, top[1], top[2]],
      [corner[0] + w, corner[1], corner[2]],
      [corner[0] - w, corner[1], corner[2]],
      [top[0] - w, top[1], top[2]],
      rope,
    )
  })
  return kit
}

/**
 * 发射回收舱（规划 1.16.0 R3，§4.4 重做）：原点在舱底防热罩的上沿（漂在水上时正好压在水线）。
 *
 * 钝头圆锥返回舱：烧焦的深褐色防热大底（略微凸出水下）→ 防热罩边沿 → 下半截被烧成米灰色 →
 * 一圈橙红色回收标识环 → 白色锥身（两扇深蓝舷窗）→ 深色对接舱口 → 三只橙色扶正气囊、一根
 * 信标桅杆（顶上黄色灯头；闪光由柔光球画）。约 300 个三角面，顶点色。
 */
export const CAPSULE_TOP = 1.42
export const CAPSULE_BEACON: V3 = [0, 1.78, 0]

export function capsuleKit(): MeshKit {
  const k = new MeshKit()
  const sides = 10
  const ring = (
    y0: number,
    y1: number,
    rBottom: number,
    rTop: number,
    color: string,
    options: { cap?: string | null; bottomCap?: boolean } = {},
  ) =>
    k.cylinder([0, (y0 + y1) / 2, 0], rTop, rBottom, y1 - y0, sides, color, {
      cap: null,
      ...options,
    })
  // 防热大底（浅浅的碗）和边沿。
  ring(-0.26, 0, 0.55, 0.98, '#5b4033', { bottomCap: true })
  ring(0, 0.08, 0.98, 0.97, '#3b302a')
  // 舱身：烧焦的下半截 → 橙红环 → 白色锥身 → 深色舱口。
  ring(0.08, 0.5, 0.96, 0.82, '#b3a79c')
  ring(0.5, 0.58, 0.82, 0.785, '#e8452c')
  ring(0.58, 1.15, 0.785, 0.5, '#eef1f3')
  ring(1.15, 1.32, 0.5, 0.42, '#3a3e45')
  ring(1.32, CAPSULE_TOP, 0.3, 0.3, '#2d3036', { cap: '#8d949b' })
  // 两扇舷窗：贴着锥面（锥面朝上斜约 26°）。
  for (const a of [0.35, -0.35]) {
    k.group([Math.sin(a) * 0.69, 0.84, Math.cos(a) * 0.69], [0, a, 0], () =>
      k.box([0, 0, 0], [0.2, 0.16, 0.05], '#1b3a52', { rotation: [-0.45, 0, 0], skip: ['back'] }),
    )
  }
  // 三只扶正气囊（橙色小球），围着舱口。
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 3
    k.sphere([Math.sin(a) * 0.36, 1.4, Math.cos(a) * 0.36], [0.17, 0.15, 0.17], '#f28a1e', 3, 6)
  }
  // 信标桅杆和灯头。
  k.box([0, 1.58, 0], [0.04, 0.32, 0.04], '#8d949b', { skip: ['bottom'] })
  k.box([CAPSULE_BEACON[0], CAPSULE_BEACON[1], CAPSULE_BEACON[2]], [0.1, 0.08, 0.1], '#ffcf3a')
  return k
}

/** 回收舱主伞组里伞绳汇合的那一点（回收舱局部坐标）：下降时整组伞绕它摆、开伞时从它张开。 */
export const CAPSULE_RISER: V3 = [0, 2.3, 0]

/**
 * 回收舱的主伞组：**三顶**红白相间的伞（每顶 6 瓣、两圈 + 伞顶），朝外斜着撑开，伞绳汇到一点
 * 再一根吊带接到舱顶。原点同 `capsuleKit`。伞面双面（从下往上也看得见），不透明。
 */
export function capsuleChuteKit(): MeshKit {
  const k = new MeshKit()
  const red = '#e8452c',
    white = '#fbf5ea',
    rope = '#d8d2c4'
  const segments = 6
  const rings: readonly (readonly [number, number])[] = [
    [1.3, 0],
    [1.05, 0.48],
    [0.52, 0.8],
  ]
  const apexY = 0.9
  const local = (ringIndex: number, i: number): V3 => {
    const [r, y] = rings[ringIndex]!
    const a = (i / segments) * Math.PI * 2
    return [Math.cos(a) * r, y, Math.sin(a) * r]
  }
  const riser = new THREE.Vector3(...CAPSULE_RISER)
  const line = (a: THREE.Vector3, b: THREE.Vector3, w = 0.03) => {
    k.quad([a.x - w, a.y, a.z], [b.x - w, b.y, b.z], [b.x + w, b.y, b.z], [a.x + w, a.y, a.z], rope)
    k.quad([a.x + w, a.y, a.z], [b.x + w, b.y, b.z], [b.x - w, b.y, b.z], [a.x - w, a.y, a.z], rope)
  }
  for (let c = 0; c < 3; c++) {
    const yaw = (c / 3) * Math.PI * 2
    const centre = new THREE.Vector3(Math.sin(yaw) * 1.25, 5.3, Math.cos(yaw) * 1.25)
    const matrix = new THREE.Matrix4().compose(
      centre,
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.38, yaw, 0, 'YXZ')),
      new THREE.Vector3(1, 1, 1),
    )
    k.group([centre.x, centre.y, centre.z], [0, yaw, 0], () =>
      k.group([0, 0, 0], [0.38, 0, 0], () => {
        for (let i = 0; i < segments; i++) {
          const color = (i + c) % 2 ? white : red
          for (let ring = 0; ring < rings.length - 1; ring++) {
            k.quad(
              local(ring, i),
              local(ring + 1, i),
              local(ring + 1, i + 1),
              local(ring, i + 1),
              color,
            )
            k.quad(
              local(ring, i + 1),
              local(ring + 1, i + 1),
              local(ring + 1, i),
              local(ring, i),
              color,
            )
          }
          k.tri(local(2, i), [0, apexY, 0], local(2, i + 1), color)
          k.tri(local(2, i + 1), [0, apexY, 0], local(2, i), color)
        }
      }),
    )
    // 每顶伞两根伞绳（伞边对面两点）汇到一点。
    for (const i of [0, 3]) {
      const edge = new THREE.Vector3(...local(0, i)).applyMatrix4(matrix)
      line(edge, riser)
    }
  }
  // 汇合点到舱顶的吊带。
  line(riser, new THREE.Vector3(0, CAPSULE_TOP, 0), 0.04)
  return k
}
