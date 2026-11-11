import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { BOAT_MODELS, TIER_MODELS, TOWER_MODELS, getBoatModel, getTowerModel } from './index'

const ids = [
  'arrow',
  'repeater',
  'musket',
  'machinegun',
  'trebuchet',
  'bronze',
  'cannon',
  'rocket',
] as const

describe('Ca 链级模型契约', () => {
  it('新增 8 个链级工厂，旧表和灰盒仍可用', () => {
    expect(Object.keys(TIER_MODELS)).toEqual(expect.arrayContaining([...ids]))
    expect(Object.keys(TOWER_MODELS).sort()).toEqual(['arrow', 'ballista', 'cannon', 'machinegun'])
    expect(Object.keys(BOAT_MODELS).sort()).toEqual([
      'bombketch',
      'fireship',
      'guardboat',
      'gunboat',
      'gunsloop',
      'jamship',
      'lander',
      'longboat',
      'patrolboat',
      'raider',
      'ram',
      'rocketboat',
      'sapper',
      'skiff',
      'smokeboat',
      'submarine',
      'torpedoboat',
      'transport',
    ])
    const tower = getTowerModel('missing'),
      boat = getBoatModel('missing')
    expect(tower.levels).toHaveLength(3)
    expect(boat.geometry.getAttribute('position').count).toBeGreaterThan(0)
    tower.levels.forEach((l) => {
      l.base.dispose()
      l.head.dispose()
    })
    boat.geometry.dispose()
  })
  it('同链逐级增高，射击链以高塔区分炮击链的低矮火力阵地', () => {
    const heights = (chain: readonly (typeof ids)[number][]) =>
      chain.map((id) => {
        const m = TIER_MODELS[id]()
        m.base.computeBoundingBox()
        m.head!.computeBoundingBox()
        const y = Math.max(m.base.boundingBox!.max.y, m.headY + m.head!.boundingBox!.max.y)
        m.base.dispose()
        m.head!.dispose()
        return y
      })
    const shooting = heights(['arrow', 'repeater', 'musket', 'machinegun'])
    const artillery = heights(['trebuchet', 'bronze', 'cannon', 'rocket'])
    for (const chain of [shooting, artillery])
      for (let i = 1; i < chain.length; i++) expect(chain[i]).toBeGreaterThan(chain[i - 1]!)
    expect(shooting[3]).toBeGreaterThan(artillery[3]! * 1.5)
  })
  it.each(ids)('%s：几何、底座占地、炮口与三角形预算', (id) => {
    const m = TIER_MODELS[id]()
    expect(m.head).not.toBeNull()
    expect(m.muzzle).not.toBeNull()
    expect(m.footprint).toBeLessThanOrEqual(2.2)
    expect(m.footprint * 0.62).toBeLessThan(1.75)
    expect(m.headY).toBeGreaterThan(0)
    const all = [m.base, m.head!]
    let triangles = 0
    for (const g of all) {
      expect(g.index).toBeNull()
      expect(Object.keys(g.attributes).sort()).toEqual(['color', 'normal', 'position'])
      const p = g.getAttribute('position')
      expect(p.count).toBeGreaterThan(0)
      expect(p.count % 3).toBe(0)
      triangles += p.count / 3
      for (const attr of Object.values(g.attributes)) {
        expect(attr.count).toBe(p.count)
        for (const v of attr.array) expect(Number.isFinite(v)).toBe(true)
      }
    }
    expect(triangles).toBeLessThanOrEqual(1500)
    m.base.computeBoundingBox()
    m.head!.computeBoundingBox()
    const base = m.base.boundingBox!,
      head = m.head!.boundingBox!
    expect(base.min.y).toBeGreaterThanOrEqual(-1e-5)
    const positions = m.base.getAttribute('position')
    for (let i = 0; i < positions.count; i++)
      expect(Math.hypot(positions.getX(i), positions.getZ(i))).toBeLessThanOrEqual(
        m.footprint + 1e-5,
      )
    const muzzle = new THREE.Vector3(...m.muzzle!)
    expect(muzzle.x).toBeGreaterThan(0)
    expect(
      head.clone().expandByScalar(1e-5).containsPoint(muzzle),
      `muzzle ${m.muzzle} head ${head.min.toArray()}–${head.max.toArray()}`,
    ).toBe(true)
    expect(head.max.x - muzzle.x).toBeLessThan(0.15)
    const bounds = base.clone().union(head.clone().translate(new THREE.Vector3(0, m.headY, 0)))
    console.info(
      'CA_MODEL_REPORT',
      JSON.stringify({
        id,
        triangles,
        bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() },
        footprint: m.footprint,
        muzzle: m.muzzle,
      }),
    )
    all.forEach((g) => g.dispose())
  })
})
