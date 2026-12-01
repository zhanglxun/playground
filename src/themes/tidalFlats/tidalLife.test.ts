import { describe, expect, it } from 'vitest'

import { boatMoorings, boatPose } from './tidalBoats'
import { createTidalLife, crabPositions } from './tidalLife'
import { createTideState, updateTideState } from './tidalTide'
import { HIGH_TIDE, LOW_TIDE, baseHeight, creekCarve, tidalHeight } from './tidalTerrain'

function stateAt(hour: number) {
  return updateTideState(createTideState(), {
    dayFraction: hour / 24,
    daylight: 0.8,
    fog: 0,
    rain: 0,
  })
}

describe('沿水线觅食的鸟', () => {
  it('跟着潮水走：白鹭站在浅水里，鹬站在水线上方的湿泥上', () => {
    const life = createTidalLife()
    for (const hour of [9, 15, 18]) {
      const state = stateAt(hour)
      life.update(state, 30)
      const visible = life.birdPositions().filter((b) => b.visible)
      expect(visible.length).toBeGreaterThan(30)
      for (const bird of visible) {
        const depth = state.level - bird.y
        if (bird.kind === 'egret') expect(depth).toBeGreaterThan(-0.4)
        else expect(depth).toBeLessThan(0.06)
        // 离水线不远：地面（不含潮沟）与潮位之差小于 0.5 米（缓坡上约十几个单位）。
        expect(Math.abs(baseHeight(bird.x, bird.z) - state.level)).toBeLessThan(0.5)
      }
    }
    life.dispose()
  })

  it('涨潮时鸟群往岸边退', () => {
    const life = createTidalLife()
    life.update(stateAt(18), 0)
    const low = life.birdPositions().reduce((sum, b) => sum + b.z, 0)
    life.update(stateAt(12), 0)
    const high = life.birdPositions().reduce((sum, b) => sum + b.z, 0)
    expect(high).toBeLessThan(low)
    life.dispose()
  })
})

describe('招潮蟹', () => {
  it('住在上段泥滩、不住潮沟', () => {
    const crabs = crabPositions()
    expect(crabs.length).toBeGreaterThan(250)
    for (const c of crabs) expect(creekCarve(c.x, c.z)).toBeLessThan(0.04)
  })

  it('高潮时全部躲进洞里，低潮时出来', () => {
    const life = createTidalLife()
    const count = (hour: number) => {
      life.update(stateAt(hour), 10)
      const bodies = life.group.getObjectByName('招潮蟹') as import('three').InstancedMesh
      const m = new (bodies.instanceMatrix.array.constructor as Float32ArrayConstructor)(16)
      let out = 0
      for (let i = 0; i < bodies.count; i++) {
        for (let k = 0; k < 16; k++) m[k] = bodies.instanceMatrix.array[i * 16 + k]!
        if (Math.hypot(m[0]!, m[1]!, m[2]!) > 0.5) out++
      }
      return out / bodies.count
    }
    expect(count(12)).toBeLessThan(0.05)
    expect(count(18)).toBeGreaterThan(0.85)
    life.dispose()
  })
})

describe('搁浅的船', () => {
  it('低潮时船底贴着泥，歪向一侧；高潮时浮在水上', () => {
    for (const mooring of boatMoorings()) {
      const ground = tidalHeight(mooring.x, mooring.z)
      const low = boatPose(mooring, LOW_TIDE, 0)
      expect(low.grounded).toBeGreaterThan(0.95)
      expect(low.y).toBeLessThanOrEqual(ground + 0.01)
      expect(low.y).toBeGreaterThan(ground - 0.6)
      expect(low.roll).toBeGreaterThan(0.15)
      const high = boatPose(mooring, HIGH_TIDE, 0)
      expect(high.grounded).toBeLessThan(0.05)
      expect(high.y).toBeCloseTo(HIGH_TIDE - mooring.spec.draft, 1)
      expect(Math.abs(high.roll)).toBeLessThan(0.05)
    }
  })

  it('小渔船泊在潮沟里，划艇在平泥上', () => {
    const [rowboat, fishing] = boatMoorings()
    expect(rowboat!.spec.id).toBe('rowboat')
    expect(creekCarve(rowboat!.x, rowboat!.z)).toBeLessThan(0.02)
    expect(fishing!.spec.id).toBe('fishing-boat')
    expect(creekCarve(fishing!.x, fishing!.z)).toBeGreaterThan(0.5)
  })
})
