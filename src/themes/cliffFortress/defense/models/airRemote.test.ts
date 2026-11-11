import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { AIR_MODELS, BOAT_MODELS, TIER_MODELS } from './index'

function inspect(g: THREE.BufferGeometry, max: number) {
  expect(g.index).toBeNull()
  expect(Object.keys(g.attributes).sort()).toEqual(['color','normal','position'])
  for (const a of Object.values(g.attributes)) for (const n of a.array) expect(Number.isFinite(n)).toBe(true)
  const triangles = g.getAttribute('position').count / 3
  expect(triangles).toBeLessThanOrEqual(max)
  g.computeBoundingBox()
  return triangles
}
describe('M-R2 models', () => {
  it.each([['kite',200],['bomballoon',700]] as const)('%s air contract', (id, max) => {
    const m = AIR_MODELS[id]!()
    const triangles=inspect(m.body,max)
    const size=m.body.boundingBox!.getSize(new THREE.Vector3())
    expect([m.length,m.height,m.width]).toEqual([size.x,size.y,size.z])
    expect(m.rotor).toBeNull(); expect(m.rotorPivot).toBeNull()
    expect(m.hardpoint.every(Number.isFinite)).toBe(true)
    console.info('DEFENSE_MR2_COST', id, triangles)
    m.body.dispose()
  })
  it('bombketch gun and budget', () => {
    const m=BOAT_MODELS.bombketch!(); const n=inspect(m.geometry,900)
    expect(m.guns).toHaveLength(1)
    expect(m.geometry.boundingBox!.containsPoint(new THREE.Vector3(...m.guns![0]!))).toBe(true)
    console.info('DEFENSE_MR2_COST','bombketch',n); m.geometry.dispose()
  })
  it.each(['volley','barrage','watch'] as const)('%s tier contract', id => {
    const m=TIER_MODELS[id](); let n=inspect(m.base,1500)
    if(m.head) n+=inspect(m.head,1500)
    expect(n).toBeLessThanOrEqual(1500)
    expect(m.footprint).toBeLessThanOrEqual(id==='barrage'?2.6:2.2)
    if(id==='barrage') expect(m.muzzle).toBeNull()
    else { expect(m.muzzle).not.toBeNull(); expect(m.head!.boundingBox!.clone().expandByScalar(0.001).containsPoint(new THREE.Vector3(...m.muzzle!))).toBe(true) }
    console.info('DEFENSE_MR2_COST',id,n); m.base.dispose(); m.head?.dispose()
  })
})
