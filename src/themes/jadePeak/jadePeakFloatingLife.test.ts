import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { JADE_BUOYS, buildJadeFloatingLife, jadeBoatPose } from './jadePeakFloatingLife'
import { jadePeakHeight } from './jadePeakTerrain'

describe('jade lagoon floating life', () => {
  it('keeps the whole boat patrol in open water and clear of fixed buoys', () => {
    let farthest = 0
    for (let time = 0; time < 90; time += 0.2) {
      const pose = jadeBoatPose(time)
      expect(jadePeakHeight(pose.x, pose.z)).toBeLessThan(-1)
      for (const [x, z] of JADE_BUOYS)
        expect(Math.hypot(pose.x - x, pose.z - z)).toBeGreaterThan(10)
      farthest = Math.max(farthest, Math.hypot(pose.x - 135, pose.z + 25))
    }
    expect(farthest).toBeGreaterThan(20)
  })

  it('animates the reused boat and keeps its depth shadows on the seabed', () => {
    const ctx = new LowPolyModelContext(jadePeakHeight)
    const root = new THREE.Group()
    const update = buildJadeFloatingLife(ctx, root)
    ctx.flush()
    const boat = root.getObjectByName('潟湖巡游小艇 · 秘湾同款')!
    const shadows = root.getObjectByName('漂浮物 · 海床柔影') as THREE.InstancedMesh
    update(0)
    const start = boat.position.clone()
    update(12)
    expect(boat.position.distanceTo(start)).toBeGreaterThan(5)
    const matrix = new THREE.Matrix4()
    const point = new THREE.Vector3()
    for (let i = 0; i < shadows.count; i++) {
      shadows.getMatrixAt(i, matrix)
      point.setFromMatrixPosition(matrix)
      expect(point.y).toBeCloseTo(jadePeakHeight(point.x, point.z) + 0.055, 5)
      expect(point.y).toBeLessThan(0)
    }
    ctx.dispose()
  })
})
