import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { AIR_MODELS, BOAT_MODELS, TOWER_MODELS, getBoatModel, getTowerModel } from './index'
import { TOWER_ANCHORS } from './anchors'
import { legacyBoatGeometry, towerBaseGeometry, towerHeadGeometry } from './legacy'
import { ENEMIES, TOWER_LIST } from '../defenseData'

function inspect(g: THREE.BufferGeometry, budget: number) {
  expect(g.index).toBeNull()
  expect(Object.keys(g.attributes).sort()).toEqual(['color', 'normal', 'position'])
  const p = g.getAttribute('position')
  expect(p.count).toBeGreaterThan(0)
  expect(p.count % 3).toBe(0)
  expect(p.count / 3).toBeLessThanOrEqual(budget)
  for (const attr of Object.values(g.attributes)) {
    expect(attr.count).toBe(p.count)
    for (const v of attr.array) expect(Number.isFinite(v)).toBe(true)
  }
  g.computeBoundingBox()
  return g.boundingBox!
}

describe('海防模型契约', () => {
  it('每个玩法 id 都有模型，灰盒仅给未交付的 id 使用', () => {
    for (const def of TOWER_LIST) expect(TOWER_MODELS[def.id]).toBeTypeOf('function')
    // 登陆兵（`ground`）不是船，用甲板船员小人绘制，没有船模型。
    // 1.18.3 R2（Claude 集成时改）：空中单位（风筝、气球）走 AIR_MODELS，不是船。
    for (const [id, def] of Object.entries(ENEMIES)) {
      if (def.domain === 'surface') expect(BOAT_MODELS[id]).toBeTypeOf('function')
      if (def.domain === 'air') expect(AIR_MODELS[id]).toBeTypeOf('function')
    }
  })
  it.each(Object.keys(TOWER_MODELS))(
    '%s：三级形态、局部炮口、炮座占地、有限顶点与三角形预算',
    (id) => {
      const model = getTowerModel(id)
      expect(model.levels).toHaveLength(3)
      const report: unknown[] = []
      for (const level of model.levels) {
        const b = inspect(level.base, 1500)
        const h = inspect(level.head, 1500)
        expect(
          (level.base.getAttribute('position').count + level.head.getAttribute('position').count) /
            3,
        ).toBeLessThanOrEqual(1500)
        expect(b.min.y).toBeGreaterThanOrEqual(-1e-6)
        const p = level.base.getAttribute('position')
        for (let i = 0; i < p.count; i++)
          expect(Math.hypot(p.getX(i), p.getZ(i))).toBeLessThanOrEqual(level.footprint + 1e-5)
        expect(level).toMatchObject(TOWER_ANCHORS[id as keyof typeof TOWER_ANCHORS])
        expect(level.muzzle[0]).toBeGreaterThan(0)
        expect(h.max.x).toBeGreaterThanOrEqual(level.muzzle[0] - 1e-4)
        expect(level.headY + level.muzzle[1]).toBeGreaterThan(1)
        report.push({
          triangles:
            (level.base.getAttribute('position').count +
              level.head.getAttribute('position').count) /
            3,
          base: [b.min.toArray(), b.max.toArray()],
          head: [h.min.toArray(), h.max.toArray()],
          headY: level.headY,
        })
        level.base.dispose()
        level.head.dispose()
      }
      console.info('DEFENSE_TOWER_COST', id, JSON.stringify(report))
    },
  )
  it.each(Object.keys(BOAT_MODELS))(
    '%s：水线中心、船首 +x、完整附件包围盒、血条与尾迹挂点',
    (id) => {
      const m = getBoatModel(id)
      const b = inspect(m.geometry, 900)
      expect(b.max.x).toBeGreaterThan(1)
      expect(b.min.x).toBeLessThan(-1)
      expect(b.min.y).toBeLessThan(0)
      expect(b.max.y).toBeGreaterThan(0)
      expect(Math.max(Math.abs(b.min.x), Math.abs(b.max.x))).toBeLessThanOrEqual(
        m.length / 2 + 1e-5,
      )
      expect(Math.max(Math.abs(b.min.z), Math.abs(b.max.z))).toBeLessThanOrEqual(m.width / 2 + 1e-5)
      expect(m.mast[1]).toBeGreaterThan(b.max.y)
      expect(m.wakeAnchor[0]).toBe(b.min.x)
      console.info(
        'DEFENSE_BOAT_COST',
        id,
        JSON.stringify({
          triangles: m.geometry.getAttribute('position').count / 3,
          bounds: [b.min.toArray(), b.max.toArray()],
          length: m.length,
          width: m.width,
        }),
      )
      m.geometry.dispose()
    },
  )
  it('M0 保留岸防炮 L1 和旧船的几何与顶点色', () => {
    const c = getTowerModel('cannon')
    const pairs = [
      [c.levels[0].base, towerBaseGeometry()],
      [c.levels[0].head, towerHeadGeometry()],
      [getBoatModel('skiff').geometry, legacyBoatGeometry('skiff', 3)],
      [getBoatModel('gunboat').geometry, legacyBoatGeometry('gunboat', 5)],
    ]
    for (const [a, b] of pairs) {
      for (const attribute of ['position', 'normal', 'color'])
        expect([...a!.getAttribute(attribute).array]).toEqual([...b!.getAttribute(attribute).array])
      a!.dispose()
      b!.dispose()
    }
    for (const level of c.levels.slice(1)) {
      level.base.dispose()
      level.head.dispose()
    }
  })
  it('缺模型时返回符合属性约定的灰盒', () => {
    const tower = getTowerModel('future-tower')
    for (const level of tower.levels) {
      inspect(level.base, 1500)
      inspect(level.head, 1500)
      level.base.dispose()
      level.head.dispose()
    }
    const boat = getBoatModel('future-boat')
    inspect(boat.geometry, 900)
    boat.geometry.dispose()
  })
})
