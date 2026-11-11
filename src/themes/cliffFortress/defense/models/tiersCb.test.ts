import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { TIER_LIST } from '../defenseData'
import { getTierModel } from '../tierModels'
import { TIER_MODELS } from './index'
import { CB_BUILDERS, type CbTierId } from './tiersCb'

/** 重击/防空/侦察/工事四条链归 Cb；后勤两条链的模型在 tiersCc / logistics.test 里验证。 */
const ORIGINAL = TIER_LIST.filter((t) => !['supply', 'harbor'].includes(t.chain))
// 1.18.3 R2（Claude 集成时改）：对空排铳 volley 是 M-R2 的模型（airRemote.ts / airRemote.test.ts），不属于 Cb。
const expected = ORIGINAL.filter(
  (t) => ['heavy', 'air', 'recon', 'works'].includes(t.chain) && t.id !== 'volley',
)
const firing = new Set(expected.filter((t) => t.weapon !== null).map((t) => t.id))

function inspect(g: THREE.BufferGeometry) {
  expect(g.index).toBeNull()
  expect(Object.keys(g.attributes).sort()).toEqual(['color', 'normal', 'position'])
  const p = g.getAttribute('position')
  expect(p.count).toBeGreaterThan(0)
  expect(p.count % 3).toBe(0)
  for (const attr of Object.values(g.attributes)) {
    expect(attr.count).toBe(p.count)
    for (const n of attr.array) expect(Number.isFinite(n)).toBe(true)
  }
  g.computeBoundingBox()
  return g.boundingBox!
}

describe('Cb 重击防空侦察工事链', () => {
  it('补齐 TIER_LIST 全部各级（含后勤 6 级）的注册，防空链不虚构二级', () => {
    expect(expected).toHaveLength(15)
    expect(Object.keys(CB_BUILDERS).sort()).toEqual(expected.map((t) => t.id).sort())
    expect(Object.keys(TIER_MODELS)).toEqual(expect.arrayContaining(TIER_LIST.map((t) => t.id)))
    expect(expected.filter((t) => t.chain === 'air').map((t) => t.tier)).toEqual([1, 3, 4])
  })

  it.each(expected)('$id $name：契约、底面、角楼占地、炮口与预算', (def) => {
    const m = TIER_MODELS[def.id as CbTierId](),
      base = inspect(m.base)
    expect(base.min.y).toBeGreaterThanOrEqual(-1e-5)
    expect(Math.abs(base.min.y)).toBeLessThan(1e-5)
    expect(m.footprint).toBeGreaterThan(0)
    expect(m.footprint).toBeLessThanOrEqual(2.2)
    expect(m.footprint * 0.62).toBeLessThan(1.75)
    const p = m.base.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getZ(i))
      expect(r).toBeLessThanOrEqual(m.footprint + 1e-5)
      expect(r * 0.62).toBeLessThan(1.75)
    }
    let triangles = p.count / 3
    const bounds = base.clone()
    if (firing.has(def.id) || def.id === 'watch') {
      expect(m.head).not.toBeNull()
      expect(m.muzzle).not.toBeNull()
      expect(m.headY).toBeGreaterThan(0)
      const h = inspect(m.head!)
      bounds.union(h.clone().translate(new THREE.Vector3(0, m.headY, 0)))
      triangles += m.head!.getAttribute('position').count / 3
      const muzzle = new THREE.Vector3(...m.muzzle!)
      expect(muzzle.x).toBeGreaterThan(0)
      expect(h.clone().expandByScalar(1e-4).containsPoint(muzzle)).toBe(true)
      // A tilted wide mouth is not the maximum x vertex. Compare along its barrel axis.
      const axis = new THREE.Vector3(...(m.head!.userData.barrelAxis as [number, number, number]))
      expect(axis.length()).toBeCloseTo(1)
      let front = -Infinity
      const vertices = m.head!.getAttribute('position')
      for (let i = 0; i < vertices.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(vertices, i)
        front = Math.max(front, v.dot(axis))
        // Turret yaw preserves this radius: even the full head clears the merlons.
        expect(Math.hypot(v.x, v.z) * 0.62).toBeLessThan(1.75)
      }
      expect(Math.abs(front - muzzle.dot(axis))).toBeLessThan(0.08)
      if (def.id === 'flak' || def.id === 'sam')
        expect(Math.atan2(axis.y, axis.x)).toBeGreaterThan(Math.PI / 3 - 0.01)
    } else {
      expect(m.head).toBeNull()
      expect(m.muzzle).toBeNull()
    }
    expect(triangles).toBeLessThanOrEqual(1500)
    console.info(
      'CB_MODEL_REPORT',
      JSON.stringify({
        id: def.id,
        name: def.name,
        triangles,
        bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() },
        footprint: m.footprint,
        headY: m.headY,
        muzzle: m.muzzle,
      }),
    )
    m.base.dispose()
    m.head?.dispose()
  })

  it('Claude 现有取用口直接返回注册模型而非灰盒，无需修改接线', () => {
    for (const def of expected) {
      const registered = TIER_MODELS[def.id as CbTierId](),
        used = getTierModel(def.id)
      expect(used.base.getAttribute('position').array).toEqual(
        registered.base.getAttribute('position').array,
      )
      expect(used.muzzle).toEqual(registered.muzzle)
      for (const m of [registered, used]) {
        m.base.dispose()
        m.head?.dispose()
      }
    }
  })

  it('雷达保留无武器契约，天线旋转范围与描述可供渲染方使用', () => {
    const m = TIER_MODELS.radar()
    expect(m.head).toBeNull()
    expect(m.muzzle).toBeNull()
    expect(m.spin?.axis).toBe('y')
    expect(m.spin!.speed).toBeGreaterThan(0)
    expect(m.spin!.speed).toBeLessThan(1)
    const { start, count } = m.base.userData.spinRange
    expect(start % 3).toBe(0)
    expect(count % 3).toBe(0)
    expect(count).toBeGreaterThan(0)
    expect(start + count).toBe(m.base.getAttribute('position').count)
    const p = m.base.getAttribute('position')
    for (let i = start; i < start + count; i++)
      expect(p.getY(i)).toBeGreaterThanOrEqual(m.spin!.pivot[1] - 0.12)
    m.base.dispose()
  })

  it('升级增加底座体量，支援塔与低矮拦截墙保留不同轮廓', () => {
    const measurements = (id: CbTierId) => {
      const m = TIER_MODELS[id](),
        b = inspect(m.base)
      if (m.head)
        b.union(
          inspect(m.head)
            .clone()
            .translate(new THREE.Vector3(0, m.headY, 0)),
        )
      const size = b.getSize(new THREE.Vector3())
      const result = { height: size.y, volume: size.x * size.y * size.z, footprint: m.footprint }
      m.base.dispose()
      m.head?.dispose()
      return result
    }
    for (const chain of [
      ['ballista', 'mortar', 'coastal', 'asm'],
      ['flak', 'sam'],
      ['beacon', 'lamp', 'signal', 'radar'],
      ['palisade', 'stonewall', 'bunker', 'fortress'],
    ] as const) {
      const sizes = chain.map(measurements)
      for (let i = 1; i < sizes.length; i++)
        expect(sizes[i]!.height).toBeGreaterThan(sizes[i - 1]!.height)
    }
    const p = measurements('palisade'),
      s = measurements('stonewall'),
      w = measurements('watch')
    expect(p.height).toBeLessThan(2.2)
    expect(s.height).toBeLessThan(2.3)
    expect(w.height).toBeGreaterThan(4.5)
  })
})
