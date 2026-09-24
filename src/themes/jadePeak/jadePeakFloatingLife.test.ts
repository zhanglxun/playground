import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { LowPolyModelContext } from '../shared/lowPolyModelContext'
import { coveCruisePose } from '../coralCove/coveCruise'
import {
  JADE_BOAT_SCALE,
  JADE_BUOYS,
  buildJadeFloatingLife,
  jadeBoatPose,
} from './jadePeakFloatingLife'
import { jadeOverwaterLayout } from './jadePeakOverwater'
import { jadePeakHeight } from './jadePeakTerrain'

describe('jade lagoon floating life', () => {
  it('keeps the whole boat loop in open water, clear of buoys and the waterhouse complex', () => {
    const { route, houses } = jadeOverwaterLayout()
    const clearance = (x: number, z: number) => {
      const p = new THREE.Vector2(x, z)
      let best = Infinity
      for (let i = 0; i < route.length - 1; i++) {
        const a = route[i]!,
          d = route[i + 1]!.clone().sub(a)
        const k = THREE.MathUtils.clamp(p.clone().sub(a).dot(d) / d.lengthSq(), 0, 1)
        best = Math.min(best, p.distanceTo(a.clone().addScaledVector(d, k)))
      }
      for (const house of houses) best = Math.min(best, house.center.distanceTo(p))
      return best
    }
    for (let time = 0; time < 80; time += 0.2) {
      const pose = jadeBoatPose(time)
      expect(jadePeakHeight(pose.x, pose.z)).toBeLessThan(-1)
      expect(clearance(pose.x, pose.z)).toBeGreaterThan(15)
      for (const [x, z] of JADE_BUOYS)
        expect(Math.hypot(pose.x - x, pose.z - z)).toBeGreaterThan(10)
    }
    for (const [x, z] of JADE_BUOYS) expect(jadePeakHeight(x, z)).toBeLessThan(-0.5)
  })

  it('sails at Coral Cove speed measured in hull lengths, so wake, spray and flag match', () => {
    let min = Infinity,
      max = 0
    for (let time = 0; time < 80; time += 0.1) {
      const hullSpeed = jadeBoatPose(time).speed / JADE_BOAT_SCALE
      min = Math.min(min, hullSpeed)
      max = Math.max(max, hullSpeed)
    }
    let coveMin = Infinity,
      coveMax = 0
    for (let time = 0; time < 140; time += 0.1) {
      coveMin = Math.min(coveMin, coveCruisePose(time).speed)
      coveMax = Math.max(coveMax, coveCruisePose(time).speed)
    }
    expect(min).toBeGreaterThan(coveMin * 0.85)
    expect(max).toBeLessThan(coveMax * 1.15)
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
    const spray = root.getObjectByName('Speed-driven bow droplets') as THREE.InstancedMesh
    const wake = root.getObjectByName('World-space broken stern foam') as THREE.InstancedMesh
    expect(spray.count).toBeGreaterThan(0)
    expect(wake.count).toBeGreaterThan(40)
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
