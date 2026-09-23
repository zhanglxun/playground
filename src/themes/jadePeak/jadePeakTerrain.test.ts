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
    // Three floating cues, one patrolling boat and their shared seabed shadows
    // add a small fixed cost while preserving the existing instancing budget.
    expect(cost.triangles).toBeLessThan(321000)
    expect(cost.drawCalls).toBeLessThanOrEqual(100)
    expect(cost.materials).toBeLessThanOrEqual(16)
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
