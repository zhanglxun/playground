import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { UNIT_MODELS } from './index'
describe('母船残骸', () => {
  it('非索引几何、尺寸、吃水线和面数符合 UnitModel', () => {
    const m=UNIT_MODELS.wreckage(),g=m.geometry
    expect(g.index).toBeNull();expect(Object.keys(g.attributes).sort()).toEqual(['color','normal','position'])
    for(const a of Object.values(g.attributes))for(const x of a.array)expect(Number.isFinite(x)).toBe(true)
    const n=g.getAttribute('position').count/3;expect(n).toBeLessThanOrEqual(220)
    g.computeBoundingBox();const b=g.boundingBox!,size=b.getSize(new THREE.Vector3())
    expect([m.length,m.height,m.width]).toEqual([size.x,size.y,size.z]);expect(b.min.y).toBeLessThan(0);expect(b.max.y).toBeGreaterThan(0)
    console.info('DEFENSE_WRECKAGE_COST',n);g.dispose()
  })
})
