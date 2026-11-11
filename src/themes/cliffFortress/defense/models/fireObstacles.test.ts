import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { BOAT_MODELS, OBSTACLE_MODELS, TIER_MODELS } from './index'
function inspect(g:THREE.BufferGeometry) {
  expect(g.index).toBeNull(); expect(Object.keys(g.attributes).sort()).toEqual(['color','normal','position'])
  for(const a of Object.values(g.attributes)) for(const n of a.array) expect(Number.isFinite(n)).toBe(true)
  g.computeBoundingBox(); return g.getAttribute('position').count/3
}
describe('M-R3',()=>{
  it.each(['firearrow','naphtha','hotshot','incendiary'] as const)('%s firing tier',id=>{
    const m=TIER_MODELS[id](); const n=inspect(m.base)+inspect(m.head!); expect(n).toBeLessThanOrEqual(1500)
    expect(m.footprint).toBeLessThanOrEqual(2.2); expect(m.footprint*0.62).toBeLessThan(1.75); expect(m.head).not.toBeNull(); expect(m.muzzle).not.toBeNull()
    const b=m.head!.boundingBox!.clone().expandByScalar(0.1); expect(b.containsPoint(new THREE.Vector3(...m.muzzle!))).toBe(true); expect(m.muzzle![0]).toBeGreaterThan(m.head!.boundingBox!.max.x-0.25)
    console.info('DEFENSE_MR3_COST',id,n);m.base.dispose();m.head!.dispose()
  })
  it.each(['stakes','chain','mine','smartmine'] as const)('%s obstacle',id=>{
    const m=OBSTACLE_MODELS[id]!();let n=inspect(m.geometry);if(m.broken)n+=inspect(m.broken)
    expect(n).toBeLessThanOrEqual(300);expect(m.length).toBe(6);expect(m.width).toBeGreaterThan(0);expect(m.height).toBeGreaterThan(0)
    const bounds=m.geometry.boundingBox!.clone(); if(m.broken)bounds.union(m.broken.boundingBox!)
    expect(bounds.max.x-bounds.min.x).toBeLessThanOrEqual(m.length+0.001); expect(bounds.max.z-bounds.min.z).toBeCloseTo(m.width); expect(Math.max(0,bounds.max.y)).toBeCloseTo(m.height)
    expect(m.broken===null).toBe(id==='mine'||id==='smartmine')
    console.info('DEFENSE_MR3_COST',id,n);m.geometry.dispose();m.broken?.dispose()
  })
  it.each(['ram','sapper','smokeboat'] as const)('%s boat',id=>{
    const m=BOAT_MODELS[id]!();const n=inspect(m.geometry);expect(n).toBeLessThanOrEqual(900)
    const b=m.geometry.boundingBox!;expect(b.min.y).toBeLessThan(0);expect(b.max.y).toBeGreaterThan(0);expect(Math.max(Math.abs(b.min.x),Math.abs(b.max.x))).toBeLessThanOrEqual(m.length/2+0.001);expect(b.max.z-b.min.z).toBeLessThanOrEqual(m.width+0.001);expect(m.mast[1]).toBeGreaterThan(b.max.y);expect(m.wakeAnchor[0]).toBe(b.min.x)
    if(id==='smokeboat')expect(m.emitter).toEqual([0.65,1.15,0])
    console.info('DEFENSE_MR3_COST',id,n);m.geometry.dispose()
  })
})
