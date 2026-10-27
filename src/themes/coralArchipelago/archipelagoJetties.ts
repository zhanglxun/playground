import {
  archipelagoHeight,
  findIsland,
  type ArchipelagoIslandId,
  type ArchipelagoLayout,
} from './archipelagoGeometry'

/**
 * 码头与泊位的布局：都从高度场推导，不手写坐标。
 *
 * 每座岛有一个泊位方向（自岛心往外的射线）。带码头的岛，码头架在这条射线**旁边**
 * 一条平行线上，船停在码头侧面、船头朝外——和珊瑚秘湾小艇停在码头边一样。
 * 航行（避障）、钓点（不把涟漪圈放在码头上）、建造格（码头落地那几格不可建）、
 * 画面（`archipelagoScenery.ts`）都读这一份数据。
 */

/** 每座岛的泊位朝向（世界坐标方向）与名字：朝着航道或默认镜头那一侧。 */
export const BERTH_SIDES: readonly [ArchipelagoIslandId, string, readonly [number, number]][] = [
  ['build', '建造岛码头', [0.57, 0.82]],
  ['palm-crown', '椰冠岛', [1, 0.25]],
  ['bird', '鸟岛', [-0.35, 1]],
  ['lookout', '瞭望岛', [0.65, 0.75]],
  ['reef-rocks', '礁石滩', [-1, 0.1]],
  ['sandbar', '漂流沙洲', [0.8, 0.6]],
]

/**
 * 建造岛是珊瑚秘湾全长码头（T 形平台、四盏灯），椰冠岛、瞭望岛、礁石滩是只有前段
 * 栈桥的短码头；鸟岛（荒岛）和漂流沙洲没有码头。
 */
const JETTY_VARIANTS: Partial<Record<ArchipelagoIslandId, JettyVariant>> = {
  build: 'full',
  'palm-crown': 'stub',
  lookout: 'stub',
  'reef-rocks': 'stub',
}

export type JettyVariant = 'full' | 'stub'

export interface ArchipelagoJetty {
  islandId: ArchipelagoIslandId
  variant: JettyVariant
  /** 码头根部（局部原点）的世界坐标。 */
  x: number
  z: number
  /** 局部 +z（伸向海里）对应的世界方向角：`rotation.y`。 */
  rotationY: number
}

/** 码头中线离泊位射线的侧向距离：船宽 1.05 + 码头半宽 1.1 + 一点余量。 */
const JETTY_LATERAL = 2.6
/** 码头根部落在沙滩坡这么高的地方：甲板高 0.78，从沙里伸出来。 */
const JETTY_ROOT_HEIGHT = 0.7

/**
 * 码头甲板的局部范围（`coveAssets.ts` 的 `buildJetty`）：栈桥段 x ±0.95、z 到 7.1，
 * 全长版再加一个 x ±1.775、z 7.04～9.795 的 T 形平台；短栈桥只到 z 5.15。
 * 栏柱在 x ±1，这里按 ±1.1 算。
 */
const JETTY_RECTS: Record<JettyVariant, readonly (readonly [number, number, number])[]> = {
  full: [
    [1.1, -0.11, 7.1],
    [1.9, 7.04, 9.8],
  ],
  stub: [[1.1, -0.11, 5.15]],
}

const cache = new WeakMap<ArchipelagoLayout, ArchipelagoJetty[]>()

export function berthDirection(id: ArchipelagoIslandId): readonly [number, number] {
  const side = BERTH_SIDES.find(([candidate]) => candidate === id)!
  const length = Math.hypot(side[2][0], side[2][1])
  return [side[2][0] / length, side[2][1] / length]
}

export function archipelagoJetties(layout: ArchipelagoLayout): readonly ArchipelagoJetty[] {
  const cached = cache.get(layout)
  if (cached) return cached
  const jetties: ArchipelagoJetty[] = []
  for (const [islandId, variant] of Object.entries(JETTY_VARIANTS) as [
    ArchipelagoIslandId,
    JettyVariant,
  ][]) {
    const island = findIsland(layout, islandId)
    const [dx, dz] = berthDirection(islandId)
    // 射线左侧（从岛心往外看）的平行线；沿它往外走到沙滩坡上的根部高度。
    const ox = island.center[0] - dz * JETTY_LATERAL,
      oz = island.center[1] + dx * JETTY_LATERAL
    let r = 0
    while (archipelagoHeight(layout, ox + dx * r, oz + dz * r) > JETTY_ROOT_HEIGHT) r += 0.05
    jetties.push({
      islandId,
      variant,
      x: ox + dx * r,
      z: oz + dz * r,
      rotationY: Math.atan2(dx, dz),
    })
  }
  cache.set(layout, jetties)
  return jetties
}

/** 世界坐标 → 码头局部坐标（x 横向，z 沿码头往外）。 */
export function toJettyLocal(jetty: ArchipelagoJetty, x: number, z: number): [number, number] {
  const dx = x - jetty.x,
    dz = z - jetty.z
  const c = Math.cos(jetty.rotationY),
    s = Math.sin(jetty.rotationY)
  return [dx * c - dz * s, dx * s + dz * c]
}

/**
 * 这一点离任何码头甲板是否在 `margin` 以内。按到矩形的真实距离算（拐角是圆的）：
 * 方角外扩时，巡游寻路按 0.3 的步长采样会擦着 T 形平台的拐角过去，船却每一小步都
 * 撞在方角里，停死在那儿。
 */
export function nearJetty(layout: ArchipelagoLayout, x: number, z: number, margin = 0): boolean {
  for (const jetty of archipelagoJetties(layout)) {
    const [lx, lz] = toJettyLocal(jetty, x, z)
    for (const [half, start, end] of JETTY_RECTS[jetty.variant]) {
      const outX = Math.max(0, Math.abs(lx) - half),
        outZ = Math.max(0, start - lz, lz - end)
      if (Math.hypot(outX, outZ) < margin || (outX === 0 && outZ === 0)) return true
    }
  }
  return false
}

export function jettyFor(
  layout: ArchipelagoLayout,
  islandId: ArchipelagoIslandId,
): ArchipelagoJetty | undefined {
  return archipelagoJetties(layout).find((jetty) => jetty.islandId === islandId)
}
