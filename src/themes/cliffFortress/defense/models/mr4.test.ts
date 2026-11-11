import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { ESCORT_MODELS, MOTHERSHIP_MODELS } from './index'

describe('M-R4 舰队锚点和分段', () => {
  it.each([1,2,3] as const)('第 %i 幕护卫舰炮位', act => {
    const ship=ESCORT_MODELS[act](); ship.geometry.computeBoundingBox()
    expect(ship.geometry.getAttribute('position').count / 3).toBeLessThanOrEqual(900)
    expect(ship.guns).toHaveLength(2)
    for(const point of ship.guns!) {
      expect(point.every(Number.isFinite)).toBe(true)
      expect(ship.geometry.boundingBox!.clone().expandByScalar(0.01).containsPoint(new THREE.Vector3(...point))).toBe(true)
      expect(point[1]).toBeGreaterThan(0)
    }
    console.info('DEFENSE_MR4_COST','escort',act,ship.geometry.getAttribute('position').count/3)
    ship.geometry.dispose()
  })
  it('古代母船的帆与索具分开，近现代母船提供导弹点', () => {
    const ancient=MOTHERSHIP_MODELS[1](), modern=MOTHERSHIP_MODELS[3]()
    expect(ancient.sails).toBeDefined()
    const sails=ancient.sails!
    expect(sails.index).toBeNull();expect(Object.keys(sails.attributes).sort()).toEqual(['color','normal','position'])
    for(const attr of Object.values(sails.attributes))for(const x of attr.array)expect(Number.isFinite(x)).toBe(true)
    expect(modern.missiles).toHaveLength(2)
    for(const point of modern.missiles!)expect(point.every(Number.isFinite)).toBe(true)
    console.info('DEFENSE_MR4_COST','sails',sails.getAttribute('position').count/3)
    for(const m of [ancient,modern]) {m.hull.dispose();m.rig.dispose();m.sails?.dispose();m.flag.dispose()}
  })
})
