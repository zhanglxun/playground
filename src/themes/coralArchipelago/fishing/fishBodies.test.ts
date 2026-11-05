import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { BODY_OVERRIDES, bodyAnatomy } from './fishBodies'
import { createFishBatch } from './fishModels'
import { LowPolyModelContext } from '../../shared/lowPolyModelContext'

const size = (variant: string, shape: 'fish' | 'tuna' = 'fish') => {
  const ctx = new LowPolyModelContext(() => 0)
  const batch = createFishBatch(ctx, shape, 1, { underwater: false, variant })
  batch.mesh.geometry.computeBoundingBox()
  const out = batch.mesh.geometry.boundingBox!.getSize(new THREE.Vector3())
  ctx.dispose()
  return out
}

describe('鱼身解剖表（规划 1.14.0 B1a）', () => {
  afterEach(() => {
    delete BODY_OVERRIDES['test-grouper']
  })

  it('keeps the numbers the shared fish meshes always had', () => {
    expect(bodyAnatomy('fish')).toMatchObject({ height: 0.2, width: 0.09 })
    expect(bodyAnatomy('shark')).toMatchObject({ height: 0.13, width: 0.2 })
    expect(bodyAnatomy('lantern')).toMatchObject({ height: 0.2, width: 0.16 })
    for (const shape of ['tuna', 'bluefin', 'yellowfin'] as const)
      expect(bodyAnatomy(shape)).toMatchObject({ height: 0.23, width: 0.15 })
    // 三种金枪鱼同一张截面；鳕鱼与三文鱼同一张。
    expect(bodyAnatomy('bluefin').rings).toBe(bodyAnatomy('tuna').rings)
    expect(bodyAnatomy('cod').rings).toBe(bodyAnatomy('salmon').rings)
    // 每张表都是从鼻尖到尾柄、z 递减。
    for (const shape of ['fish', 'shark', 'blue-shark', 'tuna', 'salmon', 'lantern'] as const) {
      const zs = bodyAnatomy(shape).rings.map(([z]) => z)
      expect(zs).toEqual([...zs].sort((a, b) => b - a))
    }
  })

  it('lets a new fish bring its own body by naming a variant, without touching anyone else', () => {
    const plain = size('')
    BODY_OVERRIDES['test-grouper'] = {
      rings: [
        [0.38, 0.6, 0.7],
        [0.15, 1, 1],
        [-0.12, 0.9, 0.9],
        [-0.32, 0.5, 0.55],
        [-0.42, 0.25, 0.3],
      ],
      height: 0.3,
      width: 0.14,
    }
    const grouper = size('test-grouper')
    expect(grouper.y).toBeGreaterThan(plain.y * 1.2)
    expect(grouper.x).toBeGreaterThan(plain.x)
    // 别的变体、别的形状不受影响。
    expect(size('').y).toBeCloseTo(plain.y)
    expect(size('test-grouper', 'tuna').y).toBeCloseTo(size('', 'tuna').y)
  })
})
