import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { JADE_PEAK_THEME } from './jadePeakTheme'
import { JADE_PEAK_LANDMARKS } from './jadePeakLandmarks'
import {
  COTTAGE_MIST_CLEARANCE,
  JADE_MIST_MAX_OPACITY,
  jadeMistPresence,
  jadeMistPuffs,
} from './jadePeakMist'
import { GROUND_Y, jadeMountainSurface } from './jadePeakTerrain'

const at = (hour: number, extra: Partial<Parameters<typeof jadeMistPresence>[0]> = {}) =>
  jadeMistPresence({ dayFraction: hour / 24, daylight: 1, fog: 0, rain: 0, ...extra })

describe('jade peak mountain mist (0.6.1 B3)', () => {
  it('peaks in the morning, thins by noon, and is absent at night', () => {
    expect(at(7)).toBeGreaterThan(0.95)
    expect(at(5.5)).toBeGreaterThan(0.2)
    expect(at(5.5)).toBeLessThan(0.8)
    expect(at(12)).toBe(0)
    expect(at(14)).toBe(0)
    expect(at(0)).toBe(0)
    expect(at(23)).toBe(0)
    // 黄昏一缕：有，但远淡于清晨。
    expect(at(18)).toBeGreaterThan(0.1)
    expect(at(18)).toBeLessThan(0.35)
  })

  it('lets fog weather stay all day and rain give a middling haze', () => {
    expect(at(12, { fog: 1 })).toBeCloseTo(0.9, 5)
    expect(at(12, { rain: 1 })).toBeCloseTo(0.5, 5)
    // 渐变过渡中的一半强度成比例。
    expect(at(12, { fog: 0.5 })).toBeCloseTo(0.45, 5)
    // 已经是清晨浓雾时，雨不会把它压低。
    expect(at(7, { rain: 1 })).toBeGreaterThan(0.95)
    for (let h = 0; h <= 24; h += 0.25) {
      const p = at(h, { fog: 0.3, rain: 0.2 })
      expect(p).toBeGreaterThanOrEqual(0)
      expect(p).toBeLessThanOrEqual(1)
    }
  })

  it('places puffs deterministically in the ravines on the mountain flank, clear of the cottage', () => {
    const puffs = jadeMistPuffs()
    expect(jadeMistPuffs()).toEqual(puffs)
    const ordinary = puffs.filter((p) => !p.wisp)
    const wisps = puffs.filter((p) => p.wisp)
    expect(ordinary.length).toBeGreaterThanOrEqual(30)
    expect(wisps).toHaveLength(3)
    const cottage = JADE_PEAK_LANDMARKS.find((p) => p.id === 'jade-mountain-cottage')!.position
    for (const puff of ordinary) {
      const surface = jadeMountainSurface(puff.x, puff.z)
      expect(surface.height).toBeGreaterThanOrEqual(GROUND_Y + 7)
      expect(surface.height).toBeLessThanOrEqual(GROUND_Y + 30)
      expect(surface.valley).toBeGreaterThanOrEqual(0.35)
      // 浮在山面之上一点，不埋进山里。
      expect(puff.y).toBeGreaterThan(surface.height + 2)
      expect(Math.hypot(puff.x - cottage[0], puff.z - cottage[2])).toBeGreaterThanOrEqual(
        COTTAGE_MIST_CLEARANCE,
      )
    }
    for (const wisp of wisps) {
      // 小舍背后的薄雾贴地、离小舍不远也不压在它身上。
      const d = Math.hypot(wisp.x - cottage[0], wisp.z - cottage[2])
      expect(d).toBeGreaterThan(12)
      expect(d).toBeLessThan(30)
    }
  })

  const buildWorld = () => JADE_PEAK_THEME.createWorld(JADE_PEAK_THEME.world)
  const mistOf = (root: THREE.Object3D) => {
    let found: THREE.InstancedMesh | undefined
    root.traverse((o) => {
      if (o.name === '山腰晨雾') found = o as THREE.InstancedMesh
    })
    return found!
  }

  it('is one instanced batch that shows in the morning, hides at noon, and dims at night', () => {
    const world = buildWorld()
    const mist = mistOf(world.root)
    expect(mist).toBeInstanceOf(THREE.InstancedMesh)
    // 缺省（预览/画廊没写环境）等价于无雾的正午。
    world.update(1)
    expect(mist.visible).toBe(false)

    world.root.userData.worldAmbient = { dayFraction: 7 / 24, daylight: 0.7, fog: 0, rain: 0 }
    world.update(2)
    expect(mist.visible).toBe(true)
    const material = mist.material as THREE.MeshBasicMaterial
    expect(material.opacity).toBeGreaterThan(JADE_MIST_MAX_OPACITY * 0.9)
    expect(material.opacity).toBeLessThanOrEqual(JADE_MIST_MAX_OPACITY)
    const dayLuma = material.color.r + material.color.g + material.color.b

    world.root.userData.worldAmbient = { dayFraction: 0.99, daylight: 0, fog: 1, rain: 0 }
    world.update(3)
    expect(mist.visible).toBe(true) // 雾天气夜里也有
    expect(material.color.r + material.color.g + material.color.b).toBeLessThan(dayLuma * 0.6)

    world.root.userData.worldAmbient = { dayFraction: 0.5, daylight: 1, fog: 0, rain: 0 }
    world.update(4)
    expect(mist.visible).toBe(false)
    world.dispose()
  })

  it('keeps every instance transform finite while drifting, and releases its texture', () => {
    const world = buildWorld()
    const mist = mistOf(world.root)
    world.root.userData.worldAmbient = { dayFraction: 7 / 24, daylight: 0.7, fog: 0, rain: 0 }
    for (const time of [0, 10, 1234.5, 99999]) {
      world.update(time)
      expect(Array.from(mist.instanceMatrix.array).every(Number.isFinite)).toBe(true)
    }
    const texture = (mist.material as THREE.MeshBasicMaterial).map!
    let disposed = false
    texture.addEventListener('dispose', () => (disposed = true))
    world.dispose()
    expect(disposed).toBe(true)
  })
})
