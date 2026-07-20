import { describe, expect, it } from 'vitest'

import { cloneVisitor, createVisitorInstance } from './Visitor'
import { VisitorPool } from './VisitorPool'

const options = (id: string) => ({
  id,
  name: `游客 ${id}`,
  entrance: { x: 2, y: 3 },
  enteredAtGameSeconds: 10,
})

describe('Visitor model and pool', () => {
  it('creates a serializable child visitor with bounded needs', () => {
    expect(createVisitorInstance(options('visitor-1'))).toEqual({
      id: 'visitor-1',
      name: '游客 visitor-1',
      type: 'child',
      happiness: 75,
      hunger: 15,
      energy: 90,
      budget: 80,
      target: null,
      state: 'entering',
      currentPath: [],
      pathIndex: 0,
      pathProgress: 0,
      currentGridPosition: { x: 2, y: 3 },
      visitedFacilityIds: [],
      enteredAtGameSeconds: 10,
      pathRoadVersion: -1,
    })
  })

  it('preallocates, grows to its limit and refuses overflow', () => {
    const pool = new VisitorPool({ initialSize: 1, maxSize: 2 })
    expect(pool.acquire(options('a'))).not.toBeNull()
    expect(pool.acquire(options('b'))).not.toBeNull()
    expect(pool.acquire(options('c'))).toBeNull()
    expect(pool.getStats()).toEqual({ active: 2, available: 0, allocated: 2, max: 2 })
  })

  it('reuses released objects and fully resets transient state', () => {
    const pool = new VisitorPool({ initialSize: 1, maxSize: 1 })
    const first = pool.acquire(options('first'))!
    first.happiness = 3
    first.currentPath.push({ x: 9, y: 9 })
    first.visitedFacilityIds.push('carousel-1')
    expect(pool.release('first')).toBe(true)
    const second = pool.acquire({ ...options('second'), name: '新游客', enteredAtGameSeconds: 30 })!
    expect(second).toBe(first)
    expect(second).toMatchObject({
      id: 'second',
      name: '新游客',
      happiness: 75,
      state: 'entering',
      enteredAtGameSeconds: 30,
    })
    expect(second.currentPath).toEqual([])
    expect(second.visitedFacilityIds).toEqual([])
  })

  it('returns defensive serializable snapshots', () => {
    const pool = new VisitorPool({ initialSize: 1 })
    const visitor = pool.acquire(options('snapshot'))!
    visitor.currentPath.push({ x: 3, y: 4 })
    const snapshot = pool.getSnapshot()
    snapshot[0]!.currentPath[0]!.x = 99
    expect(pool.getActive('snapshot')!.currentPath[0]!.x).toBe(3)
    expect(cloneVisitor(visitor)).not.toBe(visitor)
  })
})
