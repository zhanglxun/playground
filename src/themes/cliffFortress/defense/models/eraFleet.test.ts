import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  BOAT_MODELS,
  ESCORT_MODELS,
  MOTHERSHIP_MODEL,
  MOTHERSHIP_MODELS,
  PIRATE_CREW,
  TIER_MODELS,
  TOWER_MODELS,
} from './index'
import type { Point } from './contract'

function geometry(g: THREE.BufferGeometry, budget: number) {
  expect(g.index).toBeNull()
  expect(Object.keys(g.attributes).sort()).toEqual(['color', 'normal', 'position'])
  const p = g.getAttribute('position')
  expect(p.count).toBeGreaterThan(0)
  expect(p.count % 3).toBe(0)
  expect(p.count / 3).toBeLessThanOrEqual(budget)
  for (const attr of Object.values(g.attributes)) {
    expect(attr.count).toBe(p.count)
    for (const value of attr.array) expect(Number.isFinite(value)).toBe(true)
  }
  g.computeBoundingBox()
  return g.boundingBox!
}
function bottomFaces(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position')
  let checked = 0
  for (let i = 0; i < p.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(p, i),
      b = new THREE.Vector3().fromBufferAttribute(p, i + 1),
      c = new THREE.Vector3().fromBufferAttribute(p, i + 2)
    const n = b.clone().sub(a).cross(c.clone().sub(a))
    if (
      (a.y + b.y + c.y) / 3 < -0.2 &&
      n.length() > 1e-6 &&
      Math.abs(n.clone().normalize().y) > 0.5
    ) {
      checked++
      expect(n.y).toBeLessThan(0)
    }
  }
  expect(checked).toBeGreaterThan(0)
}

describe('B0.1 三时代母船', () => {
  it.each([1, 2, 3] as const)('第 %i 幕：尺寸、面数、锚点、甲板站位与水线', (act) => {
    const ship = MOTHERSHIP_MODELS[act]()
    const hull = geometry(ship.hull, 6000),
      rig = geometry(ship.rig, 6000),
      flag = geometry(ship.flag, 6000)
    const tris = [ship.hull, ship.rig, ...(ship.sails ? [ship.sails] : []), ship.flag].reduce(
      (n, g) => n + g.getAttribute('position').count / 3,
      0,
    )
    expect(tris).toBeLessThanOrEqual(6000)
    expect(ship.length).toBe(36)
    expect(ship.width).toBe(8)
    expect(ship.deckY).toBe(2.4)
    expect(hull.min.y).toBeLessThanOrEqual(-0.6)
    const bounds = hull
      .clone()
      .union(rig)
      .union(flag.clone().translate(new THREE.Vector3(...ship.flagPivot)))
    if (ship.sails) bounds.union(geometry(ship.sails, 6000))
    const size = bounds.getSize(new THREE.Vector3())
    expect(size.x).toBeGreaterThanOrEqual(32.4)
    expect(size.x).toBeLessThanOrEqual(39.6)
    expect(size.z).toBeGreaterThanOrEqual(7.2)
    expect(size.z).toBeLessThanOrEqual(8.8)
    expect(bounds.max.x).toBeGreaterThan(17.9)
    expect(bounds.min.x).toBeLessThan(-17.9)
    expect(ship.addons).toEqual([null, null, null])
    expect(ship.deckSlots.length).toBeGreaterThanOrEqual(8)
    expect(ship.davits.length).toBeGreaterThanOrEqual(2)
    expect(ship.broadside.filter((p) => p[2] < 0).length).toBeGreaterThanOrEqual(4)
    expect(ship.broadside.filter((p) => p[2] > 0).length).toBeGreaterThanOrEqual(4)
    expect(ship.crewSlots!.length).toBeGreaterThanOrEqual(10)
    const points: Point[] = [
      ship.flagPivot,
      ship.bossDeck,
      ...ship.deckSlots,
      ...ship.broadside,
      ...ship.crewSlots!.map((s) => s.at),
      ...ship.davits.flatMap((d) => [d.pivot, d.drop]),
    ]
    for (const point of points)
      expect(
        bounds
          .clone()
          .expandByScalar(1e-4)
          .containsPoint(new THREE.Vector3(...point)),
        JSON.stringify(point),
      ).toBe(true)
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
      mesh = new THREE.Mesh(ship.hull, material)
    mesh.updateMatrixWorld(true)
    for (const slot of ship.crewSlots!) {
      expect([0, 1, 2]).toContain(slot.pose)
      expect(Number.isFinite(slot.facing)).toBe(true)
      const [x, y, z] = slot.at
      const hits = new THREE.Raycaster(
        new THREE.Vector3(x, y + 0.15, z),
        new THREE.Vector3(0, -1, 0),
        0,
        0.5,
      ).intersectObject(mesh)
      expect(hits.length, `crew ${act}: ${slot.at}`).toBeGreaterThan(0)
      expect(y - hits[0]!.point.y).toBeGreaterThanOrEqual(-1e-5)
      expect(y - hits[0]!.point.y).toBeLessThanOrEqual(0.3)
      for (const p of ship.deckSlots) expect(Math.hypot(x - p[0], z - p[2])).toBeGreaterThan(1.25)
      for (const d of ship.davits)
        expect(
          new THREE.Vector3(...slot.at).distanceTo(new THREE.Vector3(...d.pivot)),
        ).toBeGreaterThan(0.7)
    }
    material.dispose()
    bottomFaces(ship.hull)
    const positions = ship.hull.getAttribute('position'),
      seen = new Set<string>()
    for (let i = 0; i < positions.count; i += 3) {
      const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(positions, i + k))
      const area = v[1]!.clone().sub(v[0]!).cross(v[2]!.clone().sub(v[0]!)).length()
      expect(area, `degenerate hull triangle ${i / 3}`).toBeGreaterThan(1e-7)
      expect(v.every((p) => Math.abs(p.y) < 1e-7)).toBe(false)
      const key = v
        .map((p) =>
          p
            .toArray()
            .map((n) => n.toFixed(5))
            .join(','),
        )
        .sort()
        .join('|')
      expect(seen.has(key), `duplicate hull face ${key}`).toBe(false)
      seen.add(key)
    }
    console.info(
      'ERA_MOTHERSHIP',
      JSON.stringify({
        act,
        tris,
        bounds: [bounds.min.toArray(), bounds.max.toArray()],
        crew: ship.crewSlots!.length,
      }),
    )
    ship.hull.dispose()
    ship.rig.dispose()
    ship.sails?.dispose()
    ship.flag.dispose()
  })
  it('旧母船入口仍与第二幕一致；原注册表均保留', () => {
    const a = MOTHERSHIP_MODEL(),
      b = MOTHERSHIP_MODELS[2]()
    for (const name of ['hull', 'rig', 'flag'] as const)
      expect(a[name].getAttribute('position').array).toEqual(b[name].getAttribute('position').array)
    for (const id of ['arrow', 'cannon', 'machinegun', 'ballista'])
      expect(TOWER_MODELS[id]).toBeTypeOf('function')
    for (const id of ['skiff', 'gunboat', 'raider', 'transport', 'longboat'])
      expect(BOAT_MODELS[id]).toBeTypeOf('function')
    expect(TIER_MODELS.arrow).toBeTypeOf('function')
    for (const m of [a, b]) {
      m.hull.dispose()
      m.rig.dispose()
      m.flag.dispose()
    }
  })
})
describe('B0.1 船员与护卫舰', () => {
  it('船员 3 种姿势、≤160 面、脚底中心且朝 +x', () => {
    const crew = PIRATE_CREW()
    expect(crew.figures).toHaveLength(3)
    expect(crew.height).toBeGreaterThan(1.5)
    expect(crew.height).toBeLessThan(1.9)
    const points: number[] = []
    for (const [pose, g] of crew.figures.entries()) {
      const b = geometry(g, 160)
      expect(b.min.y).toBeCloseTo(0, 5)
      expect(Math.abs((b.min.z + b.max.z) / 2)).toBeLessThan(0.5)
      points.push(g.getAttribute('position').count)
      console.info(
        'ERA_CREW',
        JSON.stringify({
          pose,
          tris: g.getAttribute('position').count / 3,
          bounds: [b.min.toArray(), b.max.toArray()],
        }),
      )
      g.dispose()
    }
    expect(new Set(points).size).toBeGreaterThan(1)
  })
  it.each([1, 2, 3] as const)('第 %i 幕护卫舰：契约与占用预算', (act) => {
    const m = ESCORT_MODELS[act](),
      b = geometry(m.geometry, 1500)
    expect(m.length).toBeGreaterThanOrEqual(11)
    expect(m.length).toBeLessThanOrEqual(13)
    expect(b.min.y).toBeLessThan(0)
    expect(b.max.x).toBeGreaterThan(5)
    expect(b.min.x).toBeLessThan(-5)
    expect(m.mast[1]).toBeGreaterThan(b.max.y)
    expect(m.wakeAnchor[0]).toBe(b.min.x)
    expect(Math.max(Math.abs(b.min.z), Math.abs(b.max.z))).toBeLessThanOrEqual(m.width / 2 + 1e-5)
    bottomFaces(m.geometry)
    console.info(
      'ERA_ESCORT',
      JSON.stringify({
        act,
        tris: m.geometry.getAttribute('position').count / 3,
        bounds: [b.min.toArray(), b.max.toArray()],
        length: m.length,
        width: m.width,
      }),
    )
    m.geometry.dispose()
  })
})
