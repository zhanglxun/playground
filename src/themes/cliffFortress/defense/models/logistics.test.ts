import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { TIER_LIST } from '../defenseData'
import { getTierModel } from '../tierModels'
import { BOAT_MODELS, TIER_MODELS, UNIT_MODELS, getBoatModel } from './index'
import type { TierModel } from './contract'

const buildings = ['shed', 'warehouse', 'logistics', 'pier', 'shipyard', 'portoffice'] as const
const units = ['patrolcar', 'pack', 'lootcrate', 'buoy'] as const
const docks = new Set<string>(['pier', 'shipyard', 'portoffice'])

function inspect(g: THREE.BufferGeometry, max: number) {
  expect(g.index).toBeNull()
  expect(Object.keys(g.attributes).sort()).toEqual(['color', 'normal', 'position'])
  const p = g.getAttribute('position')
  expect(p.count % 3).toBe(0)
  expect(p.count).toBeGreaterThan(0)
  expect(p.count / 3).toBeLessThanOrEqual(max)
  for (const a of Object.values(g.attributes)) {
    expect(a.count).toBe(p.count)
    for (const v of a.array) expect(Number.isFinite(v)).toBe(true)
  }
  g.computeBoundingBox()
  return g.boundingBox!
}

describe('Cc 后勤建筑与打捞单位', () => {
  it('任务单六级、四个单位和巡逻艇注册准确；旧级仍在', () => {
    expect(Object.keys(UNIT_MODELS).sort()).toEqual([...units, 'wreckage'].sort())
    expect(Object.keys(TIER_MODELS).sort()).toEqual(
      [...new Set([...TIER_LIST.map((t) => t.id), ...buildings, 'volley', 'barrage', 'firearrow', 'naphtha', 'hotshot', 'incendiary', 'militia', 'musketeers', 'mgsquad', 'workshop', 'engineers', 'sappercamp', 'horn', 'commandpost', 'opscenter', 'jammer', 'obsballoon', 'airstrip', 'helipad', 'autocannon', 'howitzer', 'torpedo'])].sort(),
    )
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
  })

  it.each(buildings)('%s：无武器、预算、真实陆上占地和伸水方向', (id) => {
    const m = TIER_MODELS[id](),
      bounds = inspect(m.base, 1500),
      p = m.base.getAttribute('position')
    expect(m.head).toBeNull()
    expect(m.muzzle).toBeNull()
    expect(m.footprint).toBeGreaterThan(0)
    expect(m.footprint).toBeLessThanOrEqual(2.6)
    const dock = m.base.userData.dock
    const count = docks.has(id) ? dock.landVertexCount : p.count
    expect(count % 3).toBe(0)
    for (let i = 0; i < count; i++) {
      expect(p.getY(i)).toBeGreaterThanOrEqual(-1e-5)
      expect(Math.hypot(p.getX(i), p.getZ(i))).toBeLessThanOrEqual(m.footprint + 1e-5)
    }
    if (docks.has(id)) {
      expect(count).toBeLessThan(p.count)
      expect(dock.launch[0]).toBeGreaterThanOrEqual(4)
      expect(dock.launch[0]).toBeLessThanOrEqual(6)
      expect(bounds.max.x).toBeGreaterThan(m.footprint)
      expect(dock.deckY).toBeGreaterThan(0)
      const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
        mesh = new THREE.Mesh(m.base, mat)
      mesh.updateMatrixWorld(true)
      const hits = new THREE.Raycaster(
        new THREE.Vector3(dock.launch[0] - 0.15, dock.deckY + 0.15, 0),
        new THREE.Vector3(0, -1, 0),
        0,
        0.3,
      ).intersectObject(mesh)
      expect(hits.length, `launch deck ${id}`).toBeGreaterThan(0)
      expect(hits[0]!.point.y).toBeCloseTo(dock.deckY, 4)
      mat.dispose()
    } else expect(bounds.min.y).toBeCloseTo(0, 5)
    // E1 may not yet have added these ids to defenseData's type; the runtime lookup is ready.
    const routed = (getTierModel as (key: string) => TierModel)(id)
    expect(routed.base.getAttribute('position').array).toEqual(p.array)
    routed.base.dispose()
    console.info(
      'CC_MODEL_REPORT',
      JSON.stringify({
        id,
        triangles: p.count / 3,
        bounds: [bounds.min.toArray(), bounds.max.toArray()],
        footprint: m.footprint,
      }),
    )
    m.base.dispose()
  })

  it('同链建筑逐级增加体量，码头逐级加长', () => {
    for (const chain of [buildings.slice(0, 3), buildings.slice(3)]) {
      const values = chain.map((id) => {
        const m = TIER_MODELS[id]()
        m.base.computeBoundingBox()
        const v = {
          r: m.footprint,
          h: m.base.boundingBox!.max.y,
          x: m.base.boundingBox!.max.x - m.base.boundingBox!.min.x,
        }
        m.base.dispose()
        return v
      })
      for (let i = 1; i < values.length; i++) {
        expect(values[i]!.r).toBeGreaterThan(values[i - 1]!.r)
        expect(values[i]!.h).toBeGreaterThan(values[i - 1]!.h)
        expect(values[i]!.x).toBeGreaterThan(values[i - 1]!.x)
      }
    }
  })

  it.each(units)('%s：小件预算、完整尺寸、接地或吃水', (id) => {
    const m = UNIT_MODELS[id](),
      b = inspect(m.geometry, id === 'patrolcar' ? 600 : id === 'pack' || id === 'lootcrate' ? 220 : 150)
    expect(m.length).toBeCloseTo(b.max.x - b.min.x, 5)
    expect(m.width).toBeCloseTo(b.max.z - b.min.z, 5)
    expect(m.height).toBeCloseTo(b.max.y - b.min.y, 5)
    if (id === 'patrolcar' || id === 'pack') expect(b.min.y).toBeCloseTo(0, 5)
    if (id === 'patrolcar') {
      expect(m.length).toBeGreaterThanOrEqual(3 * 0.85)
      expect(m.length).toBeLessThanOrEqual(3 * 1.15)
      expect(m.width).toBeGreaterThanOrEqual(1.6 * 0.85)
      expect(m.width).toBeLessThanOrEqual(1.6 * 1.15)
      expect(m.height).toBeGreaterThanOrEqual(1.4 * 0.85)
      expect(m.height).toBeLessThanOrEqual(1.4 * 1.15)
      const mat = new THREE.MeshBasicMaterial(),
        mesh = new THREE.Mesh(m.geometry, mat)
      mesh.updateMatrixWorld(true)
      for (const x of [-0.92, 0.92])
        for (const z of [-0.68, 0.68]) {
          const hit = new THREE.Raycaster(
            new THREE.Vector3(x, -0.5, z),
            new THREE.Vector3(0, 1, 0),
            0,
            1,
          ).intersectObject(mesh)[0]
          expect(hit, `wheel ${x},${z}`).toBeDefined()
          expect(hit!.point.y).toBeCloseTo(0, 5)
          expect(hit!.face!.normal.y).toBeLessThan(0)
        }
      mat.dispose()
    }
    if (id === 'pack') {
      expect(m.height).toBeGreaterThan(0.8)
      expect(m.height).toBeLessThan(1.05)
    }
    if (id === 'lootcrate') expect(b.min.y).toBeCloseTo(-0.3, 5)
    if (id === 'buoy') {
      expect(b.min.y).toBeCloseTo(-0.5, 5)
      expect(b.max.y).toBeGreaterThan(2.8)
      const light = m.geometry.userData.light
      expect(light.start + light.count).toBe(m.geometry.getAttribute('position').count)
      const p = m.geometry.getAttribute('position')
      for (let i = light.start; i < p.count; i++) expect(p.getY(i)).toBeGreaterThan(2.6)
    }
    console.info(
      'CC_MODEL_REPORT',
      JSON.stringify({
        id,
        triangles: m.geometry.getAttribute('position').count / 3,
        bounds: [b.min.toArray(), b.max.toArray()],
        length: m.length,
        width: m.width,
        height: m.height,
      }),
    )
    m.geometry.dispose()
  })

  it('巡逻艇预算、尖首朝前、船底绕序、尾迹与水线', () => {
    const m = getBoatModel('patrolboat'),
      b = inspect(m.geometry, 600),
      p = m.geometry.getAttribute('position')
    expect(m.length).toBeGreaterThan(5.1)
    expect(m.length).toBeLessThan(6.9)
    expect(m.width).toBeGreaterThan(1.7)
    expect(m.width).toBeLessThan(2.3)
    expect(b.min.y).toBeLessThan(-0.2)
    expect(m.wakeAnchor).toEqual([b.min.x, 0, 0])
    expect(m.mast[1]).toBeGreaterThan(b.max.y)
    let bottom = 0,
      bow = 0
    for (let i = 0; i < p.count; i++)
      if (p.getX(i) > 2.95) {
        bow++
        expect(Math.abs(p.getZ(i))).toBeLessThan(0.15)
      }
    expect(bow).toBeGreaterThan(0)
    for (let i = 0; i < p.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(p, i),
        bb = new THREE.Vector3().fromBufferAttribute(p, i + 1),
        c = new THREE.Vector3().fromBufferAttribute(p, i + 2)
      const n = bb.sub(a).cross(c.sub(a)).normalize()
      if ((p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3 < -0.15 && Math.abs(n.y) > 0.5) {
        bottom++
        expect(n.y).toBeLessThan(0)
      }
    }
    expect(bottom).toBeGreaterThan(0)
    console.info(
      'CC_MODEL_REPORT',
      JSON.stringify({
        id: 'patrolboat',
        triangles: p.count / 3,
        bounds: [b.min.toArray(), b.max.toArray()],
        length: m.length,
        width: m.width,
      }),
    )
    m.geometry.dispose()
  })
})
