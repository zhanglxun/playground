/**
 * 礁环沙洲（motu）：潟湖里刚露出水面的小沙岛，各带一丛椰子。
 *
 * 原本整片礁环里只有**一个**自然露出的沙洲（礁斑噪声抬出来的，(−112, −87)，约 200 单位²）。
 * 这里在礁面**本来就最浅**的两处（平均约 −0.5～−0.7，落差只有约 1.1，所以坡度小；最大抬升再限到 1.0）再抬两个：北侧 (31, −122) 在岛北、画面右上，西侧 (−131, 52) 在岛背面。
 * 选址是扫描出来的：先试过 (59,−115)、(132,−13)、(103,106)、(36,131)，落差大、坡度超限或挡了水上设施航线。
 *
 * **纯几何，不 import 地形**：地形要用 {@link jadeMotuRaise}，若这里再读地形高度就循环依赖了。
 * 椰树布点需要地形高度，所以 {@link jadeMotuPalmLayout} 接收一个高度采样函数。
 *
 * 选址约束（由 `jadePeakMotu.test.ts` 钉住）：离水屋/独木舟 ≥ 35、浮标 ≥ 20、海龟路线 ≥ 20、
 * 巡游船圈 ≥ 28。**另有一条隐性约束：不能挡水上设施的远足航线**——远足弧线会扫到 r≈118～154 的整条带，
 * 位置不对（试过 (103,106)、(36,131)）会让某些码头位置退不到最远一档；`jadePeakWaterfront.test.ts` 是这道闸门。
 */

export interface MotuSite {
  id: string
  x: number
  z: number
  /** 椭圆半轴（世界单位）与偏转。 */
  rx: number
  rz: number
  yaw: number
  /** 自然露出的（礁斑噪声）不需要抬升。 */
  natural: boolean
}

export const JADE_MOTU_SITES: readonly MotuSite[] = [
  { id: 'motu-natural', x: -112, z: -87, rx: 9, rz: 7.5, yaw: 0, natural: true },
  { id: 'motu-north', x: 31, z: -122, rx: 12, rz: 8.5, yaw: 0.4, natural: false },
  { id: 'motu-west', x: -131, z: 52, rx: 12, rz: 8.5, yaw: -0.3, natural: false },
]

/** 沙洲顶面的高度：刚出水，平缓，不做成小山。 */
export const MOTU_TOP = 0.5

/**
 * 单处最大抬升量。深处（盆地边缘 −2 以下）只抬这么多、仍留在水下：沙洲只在礁面本来就浅的地方露出，
 * 形状顺着礁面走；也不会因为椭圆边缘压在深水上而拉出陡坡（礁面测试要求最大坡度 < 0.7）。
 */
export const MOTU_MAX_LIFT = 1.0

const smoothstep = (value: number, edge0: number, edge1: number) => {
  const u = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)))
  return u * u * (3 - 2 * u)
}

/** 到沙洲中心的归一化椭圆距离（1 = 边缘）。 */
function ellipseDistance(site: MotuSite, x: number, z: number): number {
  const dx = x - site.x
  const dz = z - site.z
  const c = Math.cos(site.yaw)
  const s = Math.sin(site.yaw)
  return Math.hypot((dx * c + dz * s) / site.rx, (-dx * s + dz * c) / site.rz)
}

/**
 * 把水下地形高度 `height` 在沙洲范围内抬到 {@link MOTU_TOP}。
 * 边缘平滑过渡（中心 50% 内是平顶，露出水面的部分才够放椰丛；过渡带越宽礁面最大坡度越小（礁面测试要求 < 0.7），所以要靠放大椭圆摊平，不能只收窄平顶），所以不会在礁面上留下断层。
 */
export function jadeMotuRaise(x: number, z: number, height: number): number {
  let result = height
  for (const site of JADE_MOTU_SITES) {
    if (site.natural) continue
    const d = ellipseDistance(site, x, z)
    if (d >= 1) continue
    const weight = 1 - smoothstep(d, 0.5, 1)
    result = result + Math.min(Math.max(0, MOTU_TOP - result), MOTU_MAX_LIFT) * weight
  }
  return result
}

function hash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

export interface MotuPalm {
  x: number
  z: number
  scale: number
  yaw: number
  /** 靠边、朝外倒的那一棵。 */
  leaning: boolean
  siteId: string
}

/**
 * 每个沙洲的椰树位置：只种在**实际露出水面的内陆**（顶面 ≥ 0.4 且周围 1.6 内也不入水），
 * 疏密不一、大小不一，最外侧一棵朝海倾斜。确定性。
 */
export function jadeMotuPalmLayout(heightAt: (x: number, z: number) => number): MotuPalm[] {
  const palms: MotuPalm[] = []
  for (const [siteIndex, site] of JADE_MOTU_SITES.entries()) {
    const reach = Math.max(site.rx, site.rz) * 1.2
    const candidates: { x: number; z: number; score: number; edge: number }[] = []
    for (let dx = -reach; dx <= reach; dx += 1.5)
      for (let dz = -reach; dz <= reach; dz += 1.5) {
        const x = site.x + dx
        const z = site.z + dz
        if (heightAt(x, z) < 0.4) continue
        // 内陆：四周 1.6 处都不入水，免得树扎在沙洲边缘半悬水上。
        const inland = [
          [1.6, 0],
          [-1.6, 0],
          [0, 1.6],
          [0, -1.6],
        ].every(([ox, oz]) => heightAt(x + ox!, z + oz!) >= 0.15)
        if (!inland) continue
        const seed = siteIndex * 977 + x * 13.7 + z * 7.3
        candidates.push({ x, z, score: hash(seed), edge: Math.hypot(dx, dz) })
      }
    if (candidates.length === 0) continue
    // 面积决定棵数：4～5 棵。上限压得低是因为每棵椰树约 440 面，整岛面数预算贴线。
    const count = Math.max(4, Math.min(5, Math.floor(candidates.length / 6)))
    candidates.sort((a, b) => b.score - a.score)
    const picked: typeof candidates = []
    for (const candidate of candidates) {
      if (picked.length >= count) break
      if (picked.some((p) => Math.hypot(p.x - candidate.x, p.z - candidate.z) < 3.4)) continue
      picked.push(candidate)
    }
    // 离中心最远的一棵作为倾斜树，朝外倒。
    const outermost = picked.reduce((a, b) => (b.edge > a.edge ? b : a), picked[0]!)
    picked.forEach((p, i) => {
      const seed = siteIndex * 331 + i * 17.3
      palms.push({
        x: p.x,
        z: p.z,
        scale: 0.62 + hash(seed) * 0.28,
        yaw:
          p === outermost
            ? -Math.atan2(p.z - site.z, p.x - site.x)
            : hash(seed + 2.2) * Math.PI * 2,
        leaning: p === outermost,
        siteId: site.id,
      })
    })
  }
  return palms
}
