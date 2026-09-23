import * as THREE from 'three'

export const random = (seed: number): number => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return value - Math.floor(value)
}

export function shoreRadius(angle: number): number {
  return 9.2 + 0.7 * Math.sin(angle * 3 + 0.5) + 0.4 * Math.cos(angle * 5 - 1)
}

export const COVE_ISLANDS = [
  { id: 'main', center: [0, 0], scale: Math.sqrt(1.3), rotation: 0 },
  { id: 'secondary', center: [-34, -25], scale: Math.sqrt(1.04), rotation: 0.65 },
] as const
export type CoveIsland = (typeof COVE_ISLANDS)[number]

export function shorePoint(angle: number, island: CoveIsland, offset = 0): [number, number] {
  const radius = shoreRadius(angle) * island.scale + offset
  const x = Math.cos(angle) * radius
  const z = Math.sin(angle) * radius * 0.88
  return [
    island.center[0] + x * Math.cos(island.rotation) - z * Math.sin(island.rotation),
    island.center[1] + x * Math.sin(island.rotation) + z * Math.cos(island.rotation),
  ]
}

export function islandSurfaceHeight(x: number, z: number, island: CoveIsland): number {
  const dx = x - island.center[0],
    dz = z - island.center[1]
  x = (dx * Math.cos(island.rotation) + dz * Math.sin(island.rotation)) / island.scale
  z = (-dx * Math.sin(island.rotation) + dz * Math.cos(island.rotation)) / island.scale
  const r = Math.hypot(x, z / 0.88)
  const edge = shoreRadius(Math.atan2(z / 0.88, x))
  const d = r - edge
  if (d < -3) return 1.35
  if (d < 0) return 1.35 * Math.sin(((-d / 3) * Math.PI) / 2)
  return -Math.min(5.8, d * 0.28 + d * d * 0.012)
}

export function islandHeight(x: number, z: number): number {
  const raw = Math.max(...COVE_ISLANDS.map((island) => islandSurfaceHeight(x, z, island)))
  if (raw >= -0.7) return raw
  // A shared irregular lagoon shelf joins the islands underwater, without moving either shore.
  const t = THREE.MathUtils.clamp((x * -34 + z * -25) / (34 * 34 + 25 * 25), 0, 1)
  const lateral = Math.hypot(x + 34 * t, z + 25 * t)
  const shelf =
    -2.1 -
    3.7 * THREE.MathUtils.smoothstep(lateral, 4, 24) +
    0.18 * Math.sin(x * 0.19 + z * 0.11) * Math.cos(z * 0.23)
  const blended = Math.max(raw, shelf)
  return THREE.MathUtils.lerp(raw, blended, THREE.MathUtils.smoothstep(-raw, 0.7, 1.6))
}

export type { Vec3 } from '../shared/lowPolyModelContext'
export { leafGeometry } from '../shared/lowPolyModelContext'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'

/**
 * 珊瑚秘湾的装配上下文：通用实现在 `themes/shared/lowPolyModelContext.ts`，这里只把
 * 高度采样绑到本主题的 {@link islandHeight}。调用方的 API 一点没变。
 */
export class CoveModelContext extends LowPolyModelContext {
  constructor() {
    super(islandHeight)
  }
}
