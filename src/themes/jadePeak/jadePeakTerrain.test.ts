import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { summarizeSceneCost } from '../../rendering/sceneCost'
import { validateThemePack } from '../validateThemePack'
import { JADE_PEAK_THEME } from './jadePeakTheme'
import {
  GROUND_Y,
  JADE_RADII,
  JADE_SUMMIT,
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
    expect(cost.triangles).toBeLessThan(356000)
    expect(cost.drawCalls).toBeLessThanOrEqual(133)
    expect(cost.materials).toBeLessThanOrEqual(17)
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
