/**
 * 礁环沙洲（motu）：潟湖里刚露出水面的小沙岛，以及上面的倒伏椰树。
 *
 * 整片礁环里只有**一个**自然露出的沙洲（礁斑噪声抬出来的，(−112, −87)，约 200 单位²）。
 * 0.6.1 第一版曾在礁面上再抬两个、每个种 4～5 棵直立树，用户评价"太多了、太规矩"，
 * 这一版全部撤回：**不新增沙洲**，只在这一个上面种**两棵形态各异的倒伏椰树**。
 * 撤回的还有沙洲抬升本身（`jadeMotuRaise`）——它曾经连累礁面坡度和水上设施的远足航线。
 *
 * 纯几何，不 import 地形：椰树布点需要地形高度，所以 {@link jadeMotuPalmLayout} 接收一个高度采样函数。
 */

export interface MotuSite {
  id: string
  x: number
  z: number
  /** 椭圆半轴（世界单位）与偏转。 */
  rx: number
  rz: number
  yaw: number
}

export const JADE_MOTU_SITES: readonly MotuSite[] = [
  { id: 'motu-natural', x: -112, z: -87, rx: 9, rz: 7.5, yaw: 0 },
]

export type MotuPalmKind = 'prone' | 'sprawl'

export interface MotuPalm {
  x: number
  z: number
  scale: number
  /** 绕 y：局部 +x（倒伏方向）指向 `lean`。 */
  yaw: number
  /** 绕 x 的滚转：让两棵翘起的方向也不一样。 */
  roll: number
  /** 倒伏方向（世界，弧度，atan2(z, x)）。 */
  lean: number
  kind: MotuPalmKind
  siteId: string
}

/**
 * 默认镜头自 (+x, −z) 看过来，从沙洲望向相机的水平方位约 −0.235 rad。倒伏方向取**与视线垂直**：
 * 朝镜头倒的树，弧线会被透视压没（斜倒椰树第一版就踩过这个坑，见记忆里的"摆位要避开朝镜头倒"）。
 */
const TOWARD_CAMERA = Math.atan2(-170 - -87, 235 - -112)

/** 两棵的个性设定：形态、大小、倒伏方向（相对垂直于视线的方向再偏一点）、滚转。 */
const PALM_SPECS: readonly {
  kind: MotuPalmKind
  scale: number
  leanOffset: number
  roll: number
}[] = [
  // 伏卧弯：大一些，横着爬出去一大段再翘起，朝画面右侧（+z 方向）倒。
  { kind: 'prone', scale: 0.98, leanOffset: Math.PI / 2 - 0.15, roll: 0.04 },
  // 横斜蛇行：小一些，低而长的 S 形，朝相反的一侧倒，并略滚转。
  { kind: 'sprawl', scale: 0.78, leanOffset: -Math.PI / 2 + 0.55, roll: -0.11 },
]

/**
 * 沙洲上的椰树位置：只种在**实际露出水面的内陆**（顶面 ≥ 0.4 且周围 1.6 内也不入水）。
 * 每棵取"与它倒伏方向相反的那一侧"的内陆点，这样躯干是横着爬过沙洲、树冠伸到水上，
 * 而不是根部就扎在沙洲边缘。两棵相距 ≥ 6。确定性。
 */
export function jadeMotuPalmLayout(heightAt: (x: number, z: number) => number): MotuPalm[] {
  const palms: MotuPalm[] = []
  for (const site of JADE_MOTU_SITES) {
    const reach = Math.max(site.rx, site.rz) * 1.2
    const inland: { x: number; z: number }[] = []
    for (let dx = -reach; dx <= reach; dx += 1.5)
      for (let dz = -reach; dz <= reach; dz += 1.5) {
        const x = site.x + dx
        const z = site.z + dz
        if (heightAt(x, z) < 0.4) continue
        const dry = [
          [1.6, 0],
          [-1.6, 0],
          [0, 1.6],
          [0, -1.6],
        ].every(([ox, oz]) => heightAt(x + ox!, z + oz!) >= 0.15)
        if (dry) inland.push({ x, z })
      }
    for (const spec of PALM_SPECS) {
      if (inland.length === 0) break
      const lean = TOWARD_CAMERA + spec.leanOffset
      // 与倒伏方向相反的一侧：沿 −lean 方向最靠外的内陆点。
      const score = (p: { x: number; z: number }) =>
        -((p.x - site.x) * Math.cos(lean) + (p.z - site.z) * Math.sin(lean))
      const chosen = inland
        .filter((p) => palms.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= 6))
        .sort((a, b) => score(b) - score(a))[0]
      if (!chosen) continue
      palms.push({
        x: chosen.x,
        z: chosen.z,
        scale: spec.scale,
        yaw: -lean,
        roll: spec.roll,
        lean,
        kind: spec.kind,
        siteId: site.id,
      })
    }
  }
  return palms
}
