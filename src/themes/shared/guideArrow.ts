import type { FishingGuide, FishingView } from './boatFishing'

/**
 * 寻宝指路（规划 1.14.0 N2）：把「目标在世界里的位置」变成小艇浮层上一个箭头和远近四档。
 * 孩子不用读纸条——箭头指哪儿开到哪儿，越近提示音越密。
 *
 * 箭头按**画面**方向画（不是船头方向）：镜头转了也对。画面右是 (rightX, rightZ)，
 * 画面上是 (-rightZ, rightX)。
 */
export type GuideBand = 'far' | 'near' | 'close' | 'here'

export interface GuideArrow {
  id: string
  kind: FishingGuide['kind']
  label: string
  emoji: string
  /** 箭头角度（度）：0 指向画面右，顺时针增加（CSS `rotate` 直接用）。取整到 5 度，免得每帧都变。 */
  angle: number
  band: GuideBand
  /** 离目标多远（世界单位，取整到 5，免得每帧都变）。 */
  meters: number
}

/** 远近各档的距离（世界单位）。 */
export const GUIDE_BANDS = { near: 60, close: 22, here: 9 } as const

/** 各档的提示音间隔（秒）；远处不响。 */
export const GUIDE_PING_SECONDS: Record<GuideBand, number | null> = {
  far: null,
  near: 2.6,
  close: 1.1,
  here: 0.55,
}

export function guideBand(distance: number): GuideBand {
  if (distance < GUIDE_BANDS.here) return 'here'
  if (distance < GUIDE_BANDS.close) return 'close'
  if (distance < GUIDE_BANDS.near) return 'near'
  return 'far'
}

export function guideArrow(
  guide: FishingGuide,
  pose: { x: number; z: number },
  view: FishingView,
): GuideArrow {
  const dx = guide.x - pose.x,
    dz = guide.z - pose.z
  // 画面坐标：x 向右，y 向下（所以画面上方的世界向量 y 取负）。
  const sx = dx * view.rightX + dz * view.rightZ,
    sy = dx * view.rightZ - dz * view.rightX
  const degrees = (Math.atan2(sy, sx) * 180) / Math.PI
  return {
    id: guide.id,
    kind: guide.kind,
    label: guide.label,
    emoji: guide.emoji,
    angle: (Math.round(degrees / 5) * 5 + 360) % 360,
    band: guideBand(Math.hypot(dx, dz)),
    meters: Math.round(Math.hypot(dx, dz) / 5) * 5,
  }
}

export const sameGuide = (a: GuideArrow | null, b: GuideArrow | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.id === b.id &&
    a.angle === b.angle &&
    a.band === b.band &&
    a.meters === b.meters &&
    a.label === b.label)
