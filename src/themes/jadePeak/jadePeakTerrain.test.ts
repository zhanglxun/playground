import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { summarizeSceneCost } from '../../rendering/sceneCost'
import { validateThemePack } from '../validateThemePack'
import { JADE_PEAK_THEME } from './jadePeakTheme'
import {
  GROUND_Y,
  JADE_RADII,
  JADE_SUMMIT,
  jadeMountainFlutes,
  jadeMountainSurface,
  jadePeakHeight,
  reefEdgeAt,
  shapedRadius,
  shoreDrift,
} from './jadePeakTerrain'

describe('jade peak sculpted ridge and closed shoreline', () => {
  it('joins the mountain to the buildable coast without a height step', () => {
    let maximumJump = 0
    for (let i = 0; i < 720; i++) {
      const a = (i / 720) * Math.PI * 2
      const factor = 100 / shapedRadius(Math.cos(a) * 100, Math.sin(a) * 100)
      const sample = (r: number) =>
        jadePeakHeight(Math.cos(a) * r * factor, Math.sin(a) * r * factor)
      maximumJump = Math.max(
        maximumJump,
        Math.abs(sample(JADE_RADII.peakFoot - 0.001) - sample(JADE_RADII.peakFoot + 0.001)),
      )
      expect(sample(JADE_RADII.peakFoot + 1)).toBe(GROUND_Y)
    }
    // Regression: the old radial cutoff jumped 11.2555 world units here.
    expect(maximumJump).toBeLessThan(0.001)
  })

  it('closes shore and reef noise across the atan2 seam', () => {
    expect(shoreDrift(-Math.PI)).toBeCloseTo(shoreDrift(Math.PI), 10)
    expect(reefEdgeAt(-Math.PI)).toBeCloseTo(reefEdgeAt(Math.PI), 10)
    for (let x = -180; x < -70; x += 0.5) {
      expect(Math.abs(jadePeakHeight(x, -0.0001) - jadePeakHeight(x, 0.0001))).toBeLessThan(0.002)
    }
  })

  it('keeps the theme and summit anchor aligned with the sculpted surface', () => {
    expect(() => validateThemePack(JADE_PEAK_THEME)).not.toThrow()
    expect(JADE_PEAK_THEME.world.landmarks.find((p) => p.id === 'jade-summit')?.position).toEqual(
      JADE_SUMMIT,
    )
    expect(jadePeakHeight(JADE_SUMMIT[0], JADE_SUMMIT[2])).toBeCloseTo(JADE_SUMMIT[1], 5)
  })

  it('builds finite geometry within the editable-world budget and releases it', () => {
    const world = JADE_PEAK_THEME.createWorld(JADE_PEAK_THEME.world)
    // 山腰晨雾平时隐藏（成本统计不计隐藏物体），预算要按它出现的最坏情况算：写一个清晨环境再更新一帧。
    world.root.userData.worldAmbient = { dayFraction: 7 / 24, daylight: 0.7, fog: 0, rain: 0 }
    world.update(0)
    const cost = summarizeSceneCost(world.root)
    // 2026-09-24 海岸细节轮（潮线、落椰、倾斜椰树、漂木重做、秘湾船浪）从 320.9k 面 /
    // 100 批次涨到 341.7k / 117：潮线色带 5.4k 面 + 烘焙碎屑 11k 面（各 1 批）；每丛可移动
    // 椰林多一个落椰批次（10）；倾斜椰树各 2 批（4）；船浪由 1 个实例批次变成尾浪+飞沫 2 个。
    // 材质数没涨——烘焙件共用椰树材质。同日步行动线：木栈道并进浮桥批次，只有跟着小舍
    // 移动的火山石踏步多 1 批（118）。P6 渔民 +6（两个身体批次挂在各自地标组里，竿/线/
    // 浮漂/咬钩的鱼四个全局池）→ 124。P6-5～P6-9 渔家器物 +8（晒场 4：竹竿、方木、晒鱼、
    // 鱼笼；独木舟 2：船身、方木；贝壳堆 1；浮球串 1）→ 132，面数 352.9k。
    // 再往上涨要先看真机帧时，不要顺手抬这几个数。
    // 2026-09-28 阶段 D 顺带补 P3-3/P3-8：火山黑岩 7 簇 35 块（约 0.7k 面，并进海岸岩石
    // 批次），海岸岩石改用潮线材质（+1 批、+1 材质）。基线本已贴着 355k，这是抽样前唯一
    // 一次上调，只抬了这 0.7k；下一步先做中低端机抽样，再决定后续内容的预算。
    // 2026-09-29 0.6.1：133 批次 / 17 材质 / 355,285 面 → 136 / 18 / 359,111（面数 +1.1%，计划上限 +5%）。
    // 三个新批次都是有意的：山腰晨雾（B3，1 批 + 1 材质，37 个朝向相机的面片共 74 面）、礁环沙洲椰丛
    // （B4，静态椰树自成一批——海岸椰树都在各自可移动的椰林组里，没有现成的静态批次可并；14 棵约 +3.9k 面）、
    // 漂浮椰子与棕榈叶（B5，一个合并几何，复用椰树烘焙材质）。两个新沙洲抬高后，原来长在那片礁面上的
    // 珊瑚被跳过了（实例数 9662 → 9587），抵掉了一部分。再涨要先做中低端机抽样，不要顺手抬这几个数。
    expect(cost.triangles).toBeLessThan(360000)
    expect(cost.drawCalls).toBeLessThanOrEqual(136)
    expect(cost.materials).toBeLessThanOrEqual(18)
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    world.root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      geometries.add(object.geometry)
      for (const material of Array.isArray(object.material) ? object.material : [object.material])
        materials.add(material)
      const geometry: THREE.BufferGeometry = object.geometry
      for (const attribute of Object.values(geometry.attributes)) {
        expect(Array.from(attribute.array).every(Number.isFinite)).toBe(true)
      }
      if (object instanceof THREE.InstancedMesh)
        expect(Array.from(object.instanceMatrix.array).every(Number.isFinite)).toBe(true)
    })
    let disposedGeometries = 0,
      disposedMaterials = 0
    for (const g of geometries)
      g.addEventListener('dispose', () => {
        disposedGeometries++
      })
    for (const m of materials)
      m.addEventListener('dispose', () => {
        disposedMaterials++
      })
    world.dispose()
    world.dispose()
    expect(disposedGeometries).toBe(geometries.size)
    expect(disposedMaterials).toBe(materials.size)
    expect(world.root.children).toHaveLength(0)
  })
})

describe('jade peak mountain fluting (0.6.1 B1)', () => {
  /** 以峰顶为心、半径 rs 的一圈高度采样里，局部低点（沟底）的个数。 */
  const ringMinima = (rs: number) => {
    const n = 720
    const heights = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2
      return jadePeakHeight(JADE_SUMMIT[0] + Math.cos(a) * rs, JADE_SUMMIT[2] + Math.sin(a) * rs)
    })
    let minima = 0
    for (let i = 0; i < n; i++) {
      const h = heights[i]!
      if (h < heights[(i + n - 1) % n]! && h < heights[(i + 1) % n]! && h < heights[(i + 2) % n]!)
        minima++
    }
    return minima
  }

  it('carves radial ravines: the old smooth cone had at most a handful of ring minima', () => {
    // 原山面在 rs=28 的一圈上只有 2 个局部低点，读成光滑的锥。
    expect(ringMinima(28)).toBeGreaterThanOrEqual(8)
    expect(ringMinima(36)).toBeGreaterThanOrEqual(6)
  })

  it('does not alias into noise near the summit', () => {
    // 细沟间距要 ≥ 网格步长（1.95）的两倍；近峰顶周长短，低点数必须收敛。
    expect(ringMinima(12)).toBeLessThanOrEqual(20)
  })

  it('leaves the summit, the foot and the low ground untouched', () => {
    expect(jadeMountainFlutes(JADE_SUMMIT[0], JADE_SUMMIT[2], JADE_SUMMIT[1])).toBe(0)
    expect(jadeMountainFlutes(JADE_SUMMIT[0] + 3, JADE_SUMMIT[2], 40)).toBe(0)
    expect(jadeMountainFlutes(20, 20, GROUND_Y + 3)).toBe(0)
  })

  it('never cuts below the buildable plane, and slopes stay off cliff territory', () => {
    let lowest = Infinity
    let steepest = 0
    for (let x = -70; x <= 70; x += 1)
      for (let z = -70; z <= 70; z += 1) {
        if (shapedRadius(x, z) > JADE_RADII.peakFoot) continue
        lowest = Math.min(lowest, jadePeakHeight(x, z))
        const gradient =
          Math.hypot(
            jadePeakHeight(x + 1, z) - jadePeakHeight(x - 1, z),
            jadePeakHeight(x, z + 1) - jadePeakHeight(x, z - 1),
          ) / 2
        steepest = Math.max(steepest, gradient)
      }
    expect(lowest).toBeGreaterThanOrEqual(GROUND_Y - 0.1)
    // 实测 2026-09-29：5.48（原山面 5.14，在主脊临海侧）。上限留一点余量，防止沟把坡刻成悬崖。
    expect(steepest).toBeLessThan(6.5)
  })

  it('reports ravine bottoms and crests as exclusive, bounded tone factors', () => {
    let sawValley = false
    let sawCrest = false
    for (let x = -50; x <= 50; x += 1.5)
      for (let z = -50; z <= 50; z += 1.5) {
        const { valley, crest, rock } = jadeMountainSurface(x, z)
        expect(rock).toBeGreaterThanOrEqual(0)
        expect(rock).toBeLessThanOrEqual(1)
        expect(valley * crest).toBeLessThan(0.05)
        if (valley > 0.5) sawValley = true
        if (crest > 0.5) sawCrest = true
      }
    expect(sawValley && sawCrest).toBe(true)
  })
})
