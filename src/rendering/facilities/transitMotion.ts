import type { RideAnimation } from './facilityModels/facilityModelTypes'

/**
 * 金峰镜湖的两条交通线的运动（S3）：单向环线小火车与两段索道。
 *
 * 两者都写成"给定时间 → 每节车厢的位姿"的纯函数，交给共享的 `tickFacilityModel` 驱动
 * （设施模型注册表的规矩：动画用数据描述，不写自驱动闭包）。朝向约定同其它设施：
 * `heading = atan2(dx, dz)`，零朝 +Z，模型按车头朝 +Z 建。
 */

type RailLoop = Extract<RideAnimation, { kind: 'rail-loop' }>
type Ropeway = Extract<RideAnimation, { kind: 'aerial-ropeway' }>

export interface TransitPose {
  x: number
  y: number
  z: number
  heading: number
  visible: boolean
}

interface RailLayout {
  /** 每个折点的累计弧长。 */
  cumulative: number[]
  visibleLength: number
  loopLength: number
  station: number
  westPortal: number
  eastPortal: number
}

const layouts = new WeakMap<RailLoop, RailLayout>()

function railLayout(loop: RailLoop): RailLayout {
  let layout = layouts.get(loop)
  if (layout) return layout
  const cumulative = [0]
  for (let i = 1; i < loop.points.length; i++) {
    const a = loop.points[i - 1]!,
      b = loop.points[i]!
    cumulative.push(cumulative[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]))
  }
  const visibleLength = cumulative.at(-1)!
  layout = {
    cumulative,
    visibleLength,
    loopLength: visibleLength + loop.hiddenLength,
    station: cumulative[loop.station]!,
    westPortal: cumulative[loop.westPortal]!,
    eastPortal: cumulative[loop.eastPortal]!,
  }
  layouts.set(loop, layout)
  return layout
}

function pointAlong(loop: RailLoop, layout: RailLayout, s: number): [number, number, number] {
  const { cumulative } = layout
  const clamped = Math.min(Math.max(s, 0), layout.visibleLength)
  let i = 1
  while (i < cumulative.length - 1 && cumulative[i]! < clamped) i++
  const a = loop.points[i - 1]!,
    b = loop.points[i]!
  const span = cumulative[i]! - cumulative[i - 1]!
  const t = span > 0 ? (clamped - cumulative[i - 1]!) / span : 0
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

/**
 * 一趟的行驶距离：起步加速、匀速、进站减速，只在两头缓——不是每段各自缓入缓出
 * （翡翠孤峰飞行设施踩过的坑：每个折点都会停顿一下）。
 */
export function railTravelDistance(loop: RailLoop, phaseSeconds: number): number {
  const { loopLength } = railLayout(loop)
  if (phaseSeconds <= loop.dwellSeconds) return 0
  const travel = loop.cycleSeconds - loop.dwellSeconds
  const t = Math.min(phaseSeconds - loop.dwellSeconds, travel)
  const ramp = Math.min(6, travel * 0.15)
  const cruise = loopLength / (travel - ramp)
  if (t < ramp) return (0.5 * cruise * t * t) / ramp
  if (t < travel - ramp) return 0.5 * cruise * ramp + cruise * (t - ramp)
  const left = travel - t
  return loopLength - (0.5 * cruise * left * left) / ramp
}

/**
 * 第 `car` 节车厢（0 是车头）的位姿。环线坐标从月台起算：往东进尖峰隧道，山里暗线，
 * 再从巨墙隧道出来、过拱桥、回到月台。车厢在两个洞口往里 2.5 以外就不画。
 */
export function railLoopCarPose(loop: RailLoop, elapsedSeconds: number, car: number): TransitPose {
  const layout = railLayout(loop)
  const phase = ((elapsedSeconds % loop.cycleSeconds) + loop.cycleSeconds) % loop.cycleSeconds
  const u = railTravelDistance(loop, phase) - car * loop.carSpacing
  const wrapped = ((u % layout.loopLength) + layout.loopLength) % layout.loopLength
  let s = layout.station + wrapped
  const hiddenEnd = layout.visibleLength + loop.hiddenLength
  if (s > layout.visibleLength && s <= hiddenEnd) {
    // 山里：从东隧道尽头直线过渡到西隧道尽头，跟随镜头不会跳。
    const f = (s - layout.visibleLength) / loop.hiddenLength
    const a = loop.points.at(-1)!,
      b = loop.points[0]!
    return {
      x: a[0] + (b[0] - a[0]) * f,
      y: a[1] + (b[1] - a[1]) * f,
      z: a[2] + (b[2] - a[2]) * f,
      heading: Math.atan2(b[0] - a[0], b[2] - a[2]),
      visible: false,
    }
  }
  if (s > hiddenEnd) s -= hiddenEnd
  const [x, y, z] = pointAlong(loop, layout, s)
  const ahead = pointAlong(loop, layout, s + 0.6),
    behind = pointAlong(loop, layout, s - 0.6)
  return {
    x,
    y,
    z,
    heading: Math.atan2(ahead[0] - behind[0], ahead[2] - behind[2]),
    visible: s >= layout.westPortal - 2.5 && s <= layout.eastPortal + 2.5,
  }
}

/** 钢缆上一点：两端之间的直线减去抛物线垂度。 */
function cablePoint(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  f: number,
  sag: number,
  side: number,
): [number, number, number] {
  const dx = b[0] - a[0],
    dz = b[2] - a[2]
  const length = Math.hypot(dx, dz) || 1
  return [
    a[0] + dx * f + (-dz / length) * side,
    a[1] + (b[1] - a[1]) * f - sag * 4 * f * (1 - f),
    a[2] + dz * f + (dx / length) * side,
  ]
}

const ease = (t: number) => t * t * (3 - 2 * t)

/**
 * 索道车厢的位姿。`line` 为 `gondola`：第一段循环吊厢，上行走 +side 那根缆、下行走
 * −side 那根，绕一圈正好一个周期；为 `tram`：第二段两节往返大厢，一上一下交错，
 * 各在两头停靠 `tramDwellSeconds`，单程只在两头缓。
 */
export function ropewayCabinPose(
  ropeway: Ropeway,
  elapsedSeconds: number,
  line: 'gondola' | 'tram',
  index: number,
): TransitPose {
  const cycle = ropeway.cycleSeconds
  if (line === 'gondola') {
    const s = (((elapsedSeconds / cycle + index / ropeway.gondolaCount) % 1) + 1) % 1
    const up = s < 0.5
    const f = up ? s * 2 : 2 - s * 2
    const [x, y, z] = cablePoint(
      ropeway.valley,
      ropeway.shoulder,
      f,
      ropeway.gondolaSag,
      up ? ropeway.side : -ropeway.side,
    )
    const dx = ropeway.shoulder[0] - ropeway.valley[0],
      dz = ropeway.shoulder[2] - ropeway.valley[2]
    return { x, y, z, heading: Math.atan2(up ? dx : -dx, up ? dz : -dz), visible: true }
  }
  const half = cycle / 2
  const travel = half - ropeway.tramDwellSeconds
  const p = (((elapsedSeconds + index * half) % cycle) + cycle) % cycle
  let f: number
  if (p < ropeway.tramDwellSeconds) f = 0
  else if (p < half) f = ease((p - ropeway.tramDwellSeconds) / travel)
  else if (p < half + ropeway.tramDwellSeconds) f = 1
  else f = 1 - ease((p - half - ropeway.tramDwellSeconds) / travel)
  const [x, y, z] = cablePoint(
    ropeway.shoulder,
    ropeway.summit,
    f,
    ropeway.tramSag,
    index === 0 ? ropeway.side : -ropeway.side,
  )
  const dx = ropeway.summit[0] - ropeway.shoulder[0],
    dz = ropeway.summit[2] - ropeway.shoulder[2]
  return { x, y, z, heading: Math.atan2(dx, dz), visible: true }
}
