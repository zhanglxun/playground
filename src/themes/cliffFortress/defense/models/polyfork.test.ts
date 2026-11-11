import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { createPolyforkMothership } from './polyforkMothership'
import { createPolyforkEscort } from './polyforkEscort'
import { createProceduralEraMothership } from './motherships'
import { createProceduralEscort } from './escorts'
import { BOAT_MODELS, PIRATE_CREW } from './index'
import galleon from './polyfork/galleon.json'
import fishing from './polyfork/fishing.json'

describe('Polyfork 离线资产适配', () => {
  it('资产保留署名和许可，创建几何不访问网络且实例独立', () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    try {
      const a = createPolyforkMothership(),
        b = createPolyforkMothership(),
        escort = createPolyforkEscort()
      expect(fetch).not.toHaveBeenCalled()
      expect(a.hull.userData.asset.credit).toContain('Pirate Galleon by Polyfork')
      expect(escort.geometry.userData.asset.credit).toContain('Hanga Roa Fishing Boat by Polyfork')
      for (const s of [galleon, fishing]) {
        expect(s.license).toBe('CC-BY-4.0')
        expect(s.credit).toContain('modified for Playground')
        expect(s.sha256).toMatch(/^[a-f0-9]{64}$/)
      }
      const before = b.hull.getAttribute('position').getX(0)
      a.hull.translate(20, 0, 0)
      expect(b.hull.getAttribute('position').getX(0)).toBe(before)
      a.hull.dispose()
      expect(b.hull.getAttribute('position').count).toBeGreaterThan(0)
      for (const m of [a, b]) {
        m.hull.dispose()
        m.rig.dispose()
        m.flag.dispose()
      }
      escort.geometry.dispose()
    } finally {
      fetch.mockRestore()
    }
  })

  it('甲板十二艘 0.8 倍携带艇彼此分开，船员不穿入携带艇包围盒', () => {
    const ship = createPolyforkMothership(),
      boat = BOAT_MODELS.skiff!(),
      crew = PIRATE_CREW()
    boat.geometry.computeBoundingBox()
    const boats = ship.deckSlots.map((p) =>
      boat.geometry
        .boundingBox!.clone()
        .applyMatrix4(
          new THREE.Matrix4().compose(
            new THREE.Vector3(...p),
            new THREE.Quaternion(),
            new THREE.Vector3(0.8, 0.8, 0.8),
          ),
        ),
    )
    expect(boats).toHaveLength(12)
    for (const [i, a] of boats.entries())
      for (const b of boats.slice(i + 1)) expect(a.intersectsBox(b)).toBe(false)
    for (const slot of ship.crewSlots!) {
      const figure = crew.figures[slot.pose]!
      figure.computeBoundingBox()
      const bounds = figure
        .boundingBox!.clone()
        .applyMatrix4(
          new THREE.Matrix4().compose(
            new THREE.Vector3(...slot.at),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), slot.facing),
            new THREE.Vector3(1, 1, 1),
          ),
        )
      for (const b of boats) expect(bounds.intersectsBox(b), `crew ${slot.at}`).toBe(false)
    }
    ship.hull.dispose()
    ship.rig.dispose()
    ship.flag.dispose()
    boat.geometry.dispose()
    crew.figures.forEach((g) => g.dispose())
  })

  it('护卫舰两侧船壳连续，低面数原版仍可创建', () => {
    const converted = createPolyforkEscort(),
      material = new THREE.MeshBasicMaterial()
    const mesh = new THREE.Mesh(converted.geometry, material)
    mesh.updateMatrixWorld(true)
    for (const x of [-4, -2, 0, 2, 3])
      for (const side of [-1, 1]) {
        const hits = new THREE.Raycaster(
          new THREE.Vector3(x, 0.5, side * 5),
          new THREE.Vector3(0, 0, -side),
          0,
          5,
        ).intersectObject(mesh)
        expect(hits.length, `hull ${x},${side}`).toBeGreaterThan(0)
        expect(hits[0]!.face!.normal.z * side).toBeGreaterThan(0)
      }
    converted.geometry.dispose()
    material.dispose()
    const mother = createProceduralEraMothership(2),
      escort = createProceduralEscort(3)
    expect(
      [mother.hull, mother.rig, mother.sails!, mother.flag].reduce(
        (sum, g) => sum + g.getAttribute('position').count / 3,
        0,
      ),
    ).toBe(1332)
    expect(escort.geometry.getAttribute('position').count / 3).toBe(316)
    mother.hull.dispose()
    mother.rig.dispose()
    mother.sails?.dispose()
    mother.flag.dispose()
    escort.geometry.dispose()
  })
})
