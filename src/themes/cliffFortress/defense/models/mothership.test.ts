import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { MOTHERSHIP_MODEL, TOWER_MODELS, BOAT_MODELS, getTowerModel, getBoatModel } from './index'
import type { Point } from './contract'

describe('B0 海盗母船模型契约', () => {
  it('三桅母船的独立几何、锚点、方向、预算与甲板可用', () => {
    const ship = MOTHERSHIP_MODEL()
    const geometries = [ship.hull, ship.rig, ship.flag]
    let triangles = 0
    for (const g of geometries) {
      expect(g.index).toBeNull()
      expect(Object.keys(g.attributes).sort()).toEqual(['color', 'normal', 'position'])
      const p = g.getAttribute('position')
      expect(p.count).toBeGreaterThan(0)
      expect(p.count % 3).toBe(0)
      triangles += p.count / 3
      for (const attr of Object.values(g.attributes)) {
        expect(attr.count).toBe(p.count)
        for (const value of attr.array) expect(Number.isFinite(value)).toBe(true)
      }
    }
    expect(triangles).toBeLessThanOrEqual(6000)
    const bounds = new THREE.Box3().setFromBufferAttribute(
      ship.hull.getAttribute('position') as THREE.BufferAttribute,
    )
    const rigBounds = new THREE.Box3().setFromBufferAttribute(
      ship.rig.getAttribute('position') as THREE.BufferAttribute,
    )
    const flagBounds = new THREE.Box3()
      .setFromBufferAttribute(ship.flag.getAttribute('position') as THREE.BufferAttribute)
      .translate(new THREE.Vector3(...ship.flagPivot))
    bounds.union(rigBounds).union(flagBounds)
    const size = bounds.getSize(new THREE.Vector3())
    expect(ship.length).toBeCloseTo(36)
    expect(ship.width).toBeCloseTo(8)
    expect(ship.deckY).toBeCloseTo(2.4)
    expect(size.x).toBeGreaterThanOrEqual(32.4)
    expect(size.x).toBeLessThanOrEqual(39.6)
    expect(size.z).toBeGreaterThanOrEqual(7.2)
    expect(size.z).toBeLessThanOrEqual(8.8)
    expect(bounds.max.x).toBeGreaterThan(17.9)
    expect(bounds.min.x).toBeLessThan(-17.9)
    expect(bounds.min.y).toBeLessThan(0)
    expect(ship.addons).toEqual([null, null, null])
    expect(ship.deckSlots.length).toBeGreaterThanOrEqual(12)
    expect(ship.davits.length).toBeGreaterThanOrEqual(2)
    expect(ship.broadside.filter((p) => p[2] < 0).length).toBeGreaterThanOrEqual(4)
    expect(ship.broadside.filter((p) => p[2] > 0).length).toBeGreaterThanOrEqual(4)
    const anchors: Point[] = [
      ship.flagPivot,
      ship.bossDeck,
      ...ship.deckSlots,
      ...ship.broadside,
      ...ship.davits.flatMap((d) => [d.pivot, d.drop]),
    ]
    for (const anchor of anchors)
      expect(
        bounds
          .clone()
          .expandByScalar(1e-4)
          .containsPoint(new THREE.Vector3(...anchor)),
        JSON.stringify(anchor),
      ).toBe(true)
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    const mesh = new THREE.Mesh(ship.hull, material)
    mesh.updateMatrixWorld(true)
    for (const [x, y, z] of ship.deckSlots) {
      expect(y - ship.deckY).toBeGreaterThanOrEqual(0)
      // A raised forecastle/quarterdeck is valid: measure clearance from its actual face.
      expect(y).toBeLessThanOrEqual(bounds.max.y)
      const hits = new THREE.Raycaster(
        new THREE.Vector3(x, y + 0.5, z),
        new THREE.Vector3(0, -1, 0),
        0,
        1,
      ).intersectObject(mesh)
      expect(hits.length, `deck ${x},${z}`).toBeGreaterThan(0)
      expect(y - hits[0]!.point.y).toBeGreaterThanOrEqual(0)
      expect(y - hits[0]!.point.y).toBeLessThanOrEqual(0.3)
    }
    material.dispose()
    // Inspect submerged faces only; near-horizontal faces must face down.
    const p = ship.hull.getAttribute('position')
    let bottomFaces = 0
    for (let i = 0; i < p.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(p, i)
      const b = new THREE.Vector3().fromBufferAttribute(p, i + 1)
      const c = new THREE.Vector3().fromBufferAttribute(p, i + 2)
      const y = (a.y + b.y + c.y) / 3
      const normal = b.clone().sub(a).cross(c.clone().sub(a))
      if (y < -0.4 && normal.length() > 1e-6 && Math.abs(normal.clone().normalize().y) > 0.5) {
        bottomFaces++
        expect(normal.y).toBeLessThan(0)
      }
    }
    expect(bottomFaces).toBeGreaterThan(0)
    console.info(
      'B0_MODEL_REPORT',
      JSON.stringify({
        triangles,
        bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() },
        parts: geometries.map((g) => g.getAttribute('position').count / 3),
      }),
    )
    geometries.forEach((g) => g.dispose())
  })
  it('旧模型表与未知 id 灰盒保持可用', () => {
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
    const tower = getTowerModel('future'),
      boat = getBoatModel('future')
    expect(tower.levels).toHaveLength(3)
    expect(boat.geometry.getAttribute('position').count).toBeGreaterThan(0)
    tower.levels.forEach((l) => {
      l.base.dispose()
      l.head.dispose()
    })
    boat.geometry.dispose()
  })
})
