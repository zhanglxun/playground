import * as THREE from 'three'
import type { GlowPoint } from '../../coralArchipelago/blindBox/freighterVisuals'
const LAUNCH_SCALE = 0.8
const LAUNCH_WARNING_RADIUS = 26
import type { LaunchPad } from '../../coralArchipelago/launchPad/launchSequence'

/** Structural input: callers supply trajectory data without inheriting the coral launch controller. */
export type NavalLaunchState = Pick<
  LaunchPad,
  | 'site'
  | 'downrange'
  | 'shake'
  | 'rocketDownrange'
  | 'mountY'
  | 'rocketRise'
  | 'tilt'
  | 'rocketGrow'
  | 'visible'
  | 'phase'
  | 'countdown'
  | 'thrust'
  | 'sinceIgnition'
  | 'sinceLiftoff'
  | 'flightAt'
  | 'timeAtLength'
>

/**
 * 发射的演出（规划 1.16.0 §4.4）：火箭每帧的摆放，和点火 / 升空的全部粒子。
 *
 * 粒子**全是细圆点**（约 4px，走水下柔光球那一批，不多一次绘制）：不拉长、不做光晕片，靠数量撑密度。
 * - 尾焰：多层（白芯 → 淡黄 → 橙 → 红外焰），长短跟推力走、每帧闪动；在发射座上时被台面挡住、
 *   往四周摊开；升空后越高越长越胖（空气稀薄，羽流膨胀），离座后还有三颗马赫环亮点。
 * - 地面：点火、离座各一圈贴着海面往外推的冲击波环；从台面和海面翻滚出去的水汽 / 烟团，慢慢升高、
 *   变大、被风吹走、十几秒后散掉。
 * - 烟柱：按**路程**均匀地沿升空轨迹留点（越高越稀），每颗点在它被留下的地方膨胀、被风吹、渐散；
 *   刚留下的那几颗被尾焰照成暖色。
 * - 倒计时：水面一圈琥珀色警示点（越到最后闪得越快），箭体级间段冒出低温推进剂的白色排气。
 *
 * 纯函数（读 `LaunchPad` 的只读状态 + 时间），测试可以直接数点、量位置。
 */

/** 可调参数。尺寸都是世界单位（柔光球半径）；`dot` ≈ 4px。 */
export const LAUNCH_FX = {
  /** 基本点径。 */
  dot: 0.13,
  /** 尾焰点数、满推力时在发射座上的长度、羽流半径；升空后长度 / 半径最多再放大多少倍、在多高时放大完。 */
  flameDots: 72,
  flameLength: 3.4,
  flameRadius: 0.42,
  flameGrowth: 0.9,
  flameGrowthHeight: 60,
  /** 地面水汽 / 烟团：点数、喷出来的时间窗（点火后几秒内）、每颗活多久、往外推的最快速度。 */
  groundDots: 96,
  groundWindow: 6.5,
  groundLife: 16,
  groundSpeed: 11,
  /** 冲击波环：每圈点数、几秒扩散完、最大半径。 */
  shockDots: 40,
  shockSeconds: 1.4,
  shockRadius: 24,
  /** 烟柱：相邻两颗之间的路程（起点间距 + 每升高一个单位再加多少）、最多几颗、每颗活多久。 */
  trailSpacing: 0.55,
  trailSpacingGrowth: 0.016,
  trailMaxLength: 170,
  trailLife: 18,
  /** 风（单位 / 秒，世界坐标）：烟往这边飘。朝 (+x, +z)，和默认镜头的视线垂直，看得出飘。 */
  wind: { x: 0.5, z: 0.5 },
  /** 倒计时：警示圈点数、级间段排气点数。 */
  warnDots: 48,
  ventDots: 10,
  /** 箭体抖动的最大幅度（世界单位，只抖位置）。 */
  shakeAmplitude: 0.045,
} as const

/**
 * 一帧最多推多少个点（容量守门用；粒子批次的容量要比它大）：倒计时 / 点火时是警示圈 + 排气 + 尾焰 +
 * 地面烟 + 一圈冲击波；升空后是尾焰 + 马赫环 + 地面烟 + 一圈冲击波 + 烟柱（最多 120 颗）。
 */
export const LAUNCH_GLOW_MAX = Math.max(
  LAUNCH_FX.warnDots +
    LAUNCH_FX.ventDots +
    LAUNCH_FX.flameDots +
    LAUNCH_FX.groundDots +
    LAUNCH_FX.shockDots,
  LAUNCH_FX.flameDots + 3 + LAUNCH_FX.groundDots + LAUNCH_FX.shockDots + 120,
)

/** 一个确定的伪随机（粒子的方向、大小），免得每帧都抽随机数。 */
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** 烟柱沿路程留点的位置（预先算好；越高越稀）。 */
const TRAIL_STOPS: readonly number[] = (() => {
  const stops: number[] = []
  for (
    let s = 0.4;
    s < LAUNCH_FX.trailMaxLength && stops.length < 120;
    s += LAUNCH_FX.trailSpacing + LAUNCH_FX.trailSpacingGrowth * s
  )
    stops.push(s)
  return stops
})()

const scratch = {
  axis: new THREE.Vector3(),
  quaternion: new THREE.Quaternion(),
  position: new THREE.Vector3(),
  scale: new THREE.Vector3(),
}

/** 下游方向的水平单位向量（x = sin, z = cos）。 */
const downDirection = (pad: NavalLaunchState) => ({
  x: Math.sin(pad.downrange),
  z: Math.cos(pad.downrange),
})

/**
 * 火箭这一帧的世界变换（原点 = 喷口底部中心）：沿轨迹的位置、朝下游的倾角（离座后前几秒严格为 0）、
 * 点火 / 刚离座时只抖位置的细小震动、装填时「立起来」的竖向缩放。
 */
export function rocketMatrix(
  pad: NavalLaunchState,
  t: number,
  out = new THREE.Matrix4(),
): THREE.Matrix4 {
  const down = downDirection(pad)
  const shake = pad.shake * LAUNCH_FX.shakeAmplitude
  scratch.position.set(
    pad.site.x + down.x * pad.rocketDownrange + (Math.sin(t * 61) + 0.5 * Math.sin(t * 97)) * shake,
    pad.mountY + pad.rocketRise,
    pad.site.z + down.z * pad.rocketDownrange + (Math.cos(t * 53) + 0.5 * Math.sin(t * 83)) * shake,
  )
  // 绕 (cos d, 0, -sin d) 转 tilt：箭头朝下游 (sin d, 0, cos d) 倒。
  scratch.axis.set(Math.cos(pad.downrange), 0, -Math.sin(pad.downrange))
  scratch.quaternion.setFromAxisAngle(scratch.axis, pad.tilt)
  scratch.scale.set(LAUNCH_SCALE, LAUNCH_SCALE * pad.rocketGrow, LAUNCH_SCALE)
  return out.compose(scratch.position, scratch.quaternion, scratch.scale)
}

/** 把这一帧发射的全部细圆点推进 `out`。 */
export function launchGlows(
  pad: NavalLaunchState,
  t: number,
  out: GlowPoint[],
  options?: { scale?: number; maxParticles?: number },
): void {
  const start = out.length
  if (!pad.visible) return
  const fx = LAUNCH_FX
  const site = pad.site
  const mountY = pad.mountY
  const down = downDirection(pad)
  const frame = Math.floor(t * 24)
  const rocket = rocketMatrix(pad, t)
  const e = rocket.elements
  // 箭体的朝上方向（单位向量）和两条垂直方向。
  const upLength = Math.hypot(e[4]!, e[5]!, e[6]!) || 1
  const ux = e[4]! / upLength,
    uy = e[5]! / upLength,
    uz = e[6]! / upLength
  const nozzle = { x: e[12]!, y: e[13]!, z: e[14]! }
  // 两条和箭体垂直的方向：倾斜的转轴（水平、垂直于下游）本身就和箭体垂直；第二条 = 箭体 × 转轴。
  const px = Math.cos(pad.downrange),
    py = 0,
    pz = -Math.sin(pad.downrange)
  const qx = uy * pz - uz * py,
    qy = uz * px - ux * pz,
    qz = ux * py - uy * px

  // 倒计时：水面一圈琥珀色警示点，越到最后闪得越快。
  if (pad.phase === 'countdown' || pad.phase === 'ignition') {
    const left = pad.countdown ?? 0
    const rate = left > 10 ? 1 : left > 4 ? 2 : 4
    if (Math.floor(t * rate * 2) % 2 === 0)
      for (let i = 0; i < fx.warnDots; i++) {
        const a = (i / fx.warnDots) * Math.PI * 2
        out.push({
          x: site.x + Math.cos(a) * LAUNCH_WARNING_RADIUS,
          y: 0.12,
          z: site.z + Math.sin(a) * LAUNCH_WARNING_RADIUS,
          color: '#ffb347',
          size: 0.16,
        })
      }
    // 级间段冒出来的低温排气：往下风、往下沉，一阵一阵。
    const ventY = 7.6 * LAUNCH_SCALE
    for (let j = 0; j < fx.ventDots; j++) {
      const a = ((t + j * 0.16) % 1.6) / 1.6
      const side = j % 2 ? 1 : -1
      out.push({
        x: nozzle.x + ux * ventY + (fx.wind.x * 1.6 + px * side * 0.6) * a + px * side * 0.6,
        y: nozzle.y + uy * ventY - a * 1.1,
        z: nozzle.z + uz * ventY + (fx.wind.z * 1.6 + pz * side * 0.6) * a + pz * side * 0.6,
        color: '#f4f8fb',
        size: fx.dot * (0.7 + 0.6 * a) * (1 - a * 0.5),
      })
    }
  }

  // 尾焰。
  const thrust = pad.thrust
  if (thrust > 0) {
    const altitude = Math.min(1, pad.rocketRise / fx.flameGrowthHeight)
    const flicker = 0.9 + 0.2 * hash(frame * 3.3)
    const length =
      fx.flameLength * (0.35 + 0.65 * thrust) * (1 + fx.flameGrowth * altitude) * flicker
    const radius = fx.flameRadius * (0.7 + 0.3 * thrust) * (1 + 1.2 * altitude)
    // 发射座台面（火焰在这里被挡住、往四周摊开；中间有导流槽，让它先往下钻一点）。
    const floor = mountY - 0.35
    for (let j = 0; j < fx.flameDots; j++) {
      const u = Math.min(
        1,
        Math.pow(hash(j * 1.37 + 0.1), 1.25) + (hash(j + frame * 7.1) - 0.5) * 0.08,
      )
      const along = Math.max(0, u) * length
      const q = Math.sqrt(hash(j + 0.5))
      const angle = hash(j + 0.9) * Math.PI * 2 + frame * 0.7
      const r =
        radius * (0.55 + 0.9 * Math.sqrt(Math.max(0, u))) * Math.pow(1 - Math.max(0, u), 0.8) * q
      const ca = Math.cos(angle),
        sa = Math.sin(angle)
      let x = nozzle.x - ux * along + (px * ca + qx * sa) * r
      let y = nozzle.y - uy * along + (py * ca + qy * sa) * r
      let z = nozzle.z - uz * along + (pz * ca + qz * sa) * r
      if (y < floor) {
        // 打到台面：压在台面上，多出来的长度往外摊。
        const spill = (floor - y) * 1.4
        y = floor + hash(j + frame) * 0.25
        x += ca * spill
        z += sa * spill
      }
      const heat = (1 - u) * (1 - 0.55 * q) + 0.1 * hash(j + frame)
      out.push({
        x,
        y,
        z,
        color:
          heat > 0.72
            ? '#fffdf0'
            : heat > 0.52
              ? '#ffe27a'
              : heat > 0.34
                ? '#ffab3d'
                : heat > 0.18
                  ? '#ff6f24'
                  : '#e2401c',
        size: fx.dot * (1.15 - 0.4 * u) * (0.85 + 0.3 * hash(j + frame * 1.3)),
      })
    }
    // 马赫环：离座以后羽流中轴上三颗更亮的点。
    if (pad.phase === 'ascent' && pad.rocketRise > 3)
      for (const k of [0.28, 0.46, 0.62])
        out.push({
          x: nozzle.x - ux * length * k,
          y: nozzle.y - uy * length * k,
          z: nozzle.z - uz * length * k,
          color: '#fff6d0',
          size: fx.dot * 1.1,
        })
  }

  // 冲击波环：点火、离座各一圈，贴着海面往外推。
  const sinceIgnition = pad.sinceIgnition
  const sinceLiftoff = pad.sinceLiftoff
  for (const age of [sinceIgnition, sinceLiftoff]) {
    if (age === null || age < 0 || age >= fx.shockSeconds) continue
    const u = age / fx.shockSeconds
    const r = 2 + (fx.shockRadius - 2) * (1 - (1 - u) * (1 - u))
    for (let i = 0; i < fx.shockDots; i++) {
      const a = (i / fx.shockDots) * Math.PI * 2 + hash(i) * 0.1
      out.push({
        x: site.x + Math.cos(a) * r,
        y: 0.14 + hash(i + 3) * 0.2 * (1 - u),
        z: site.z + Math.sin(a) * r,
        color: '#ffffff',
        size: fx.dot * 1.1 * (1 - u * 0.8),
      })
    }
  }

  // 地面的水汽 / 烟团：点火后 `groundWindow` 秒里陆续喷出来，往外推、慢慢升高、变大、被风吹走。
  if (sinceIgnition !== null) {
    for (let j = 0; j < fx.groundDots; j++) {
      const age = sinceIgnition - (j / fx.groundDots) * fx.groundWindow
      const life = fx.groundLife + hash(j * 3.9) * 3
      if (age < 0 || age > life) continue
      const angle = hash(j * 2.3) * Math.PI * 2
      const speed = fx.groundSpeed * (0.35 + 0.65 * hash(j * 5.1))
      const r = 1.2 + speed * 1.6 * (1 - Math.exp(-age / 1.6))
      // 三分之一是海面上被烧开的水汽（从发射台底下冒出来），其余是台面上翻滚出去的烟。
      const sea = j % 3 === 0
      const lift = (0.5 + 2.2 * hash(j * 7.7)) * (1 - Math.exp(-age / 2.5)) + age * 0.12
      const fade = age > life - 3 ? (life - age) / 3 : 1
      out.push({
        x: site.x + Math.cos(angle) * (r + (sea ? 1.5 : 0)) + fx.wind.x * age,
        y: (sea ? 0.3 : mountY - 0.3) + lift,
        z: site.z + Math.sin(angle) * (r + (sea ? 1.5 : 0)) + fx.wind.z * age,
        color:
          age < 0.35 ? '#ffb25c' : j % 3 === 1 ? '#eef1f4' : j % 3 === 2 ? '#d9dee3' : '#ffffff',
        size: fx.dot * (0.9 + 0.9 * Math.min(1, age / 4)) * Math.max(0, fade),
      })
    }
  }

  // 烟柱：沿走过的路线按路程留点，每颗在它被留下的地方膨胀、被风吹、渐散。
  if (sinceLiftoff !== null) {
    const travelled = pad.flightAt(sinceLiftoff).length
    for (let k = 0; k < TRAIL_STOPS.length; k++) {
      const s = TRAIL_STOPS[k]!
      if (s > travelled) break
      const when = pad.timeAtLength(s)
      const age = sinceLiftoff - when
      const life = fx.trailLife + hash(k * 4.1) * 4
      if (age < 0 || age > life) continue
      const at = pad.flightAt(when)
      const spread = 0.25 + 0.16 * age
      const fade = age > life - 4 ? (life - age) / 4 : 1
      out.push({
        x: site.x + down.x * at.down + fx.wind.x * age + (hash(k) - 0.5) * spread,
        y: mountY + at.rise + (hash(k + 3) - 0.5) * spread * 0.6,
        z: site.z + down.z * at.down + fx.wind.z * age + (hash(k + 5) - 0.5) * spread,
        color: age < 0.3 ? '#ffd08a' : age < 0.8 ? '#f3e6d6' : k % 3 ? '#f1f3f5' : '#dde2e6',
        size: Math.min(fx.dot * 1.9, fx.dot * (0.85 + 0.08 * age)) * Math.max(0, fade),
      })
    }
  }
  if (options) {
    const scale = options.scale ?? 1
    const max = Math.max(0, Math.floor(options.maxParticles ?? Infinity))
    out.length = Math.min(out.length, start + max)
    if (scale !== 1)
      for (let i = start; i < out.length; i++) {
        const p = out[i]!
        p.x = pad.site.x + (p.x - pad.site.x) * scale
        p.y = pad.mountY + (p.y - pad.mountY) * scale
        p.z = pad.site.z + (p.z - pad.site.z) * scale
        p.size *= scale
      }
  }
}
