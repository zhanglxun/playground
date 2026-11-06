import { describe, expect, it } from 'vitest'
import { TOYS } from './toyCatalog'
import { toyKit } from './toyModels'

describe('恐龙玩具的近景轮廓', () => {
  const model = (kind: string) => {
    const toy = TOYS.find((item) => item.dino?.kind === kind)!
    return toyKit(toy).build()
  }
  it('翼龙的翼展宽于身体长度，腕龙保持高大的长颈轮廓', () => {
    const wing = model('pterosaur'), neck = model('brachiosaurus')
    const wingspan = wing.boundingBox!.max.x - wing.boundingBox!.min.x
    const length = wing.boundingBox!.max.z - wing.boundingBox!.min.z
    const height = neck.boundingBox!.max.y - neck.boundingBox!.min.y
    const width = neck.boundingBox!.max.x - neck.boundingBox!.min.x
    expect(wingspan).toBeGreaterThan(length * 1.2)
    expect(height).toBeGreaterThan(width * 2)
    wing.dispose()
    neck.dispose()
  })
  it('十种恐龙都能以稳定的有限尺寸生成，且遵守近景面数预算', () => {
    const dinosaurs = TOYS.filter((item) => item.dino)
    expect(dinosaurs).toHaveLength(10)
    for (const toy of dinosaurs) {
      const kit = toyKit(toy)
      const geometry = kit.build()
      expect(kit.triangles, toy.id).toBeLessThan(2500)
      expect(geometry.boundingBox!.min.y, toy.id).toBeGreaterThanOrEqual(-0.001)
      expect(geometry.boundingBox!.max.y, toy.id).toBeLessThan(1.1)
      expect(kit.positions.every(Number.isFinite), toy.id).toBe(true)
      geometry.dispose()
    }
  })
})
