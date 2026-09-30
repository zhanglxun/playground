import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { FACILITY_DEFINITIONS } from '../../data/facilities'
import type { FacilityInstance } from '../../domain/facilities/Facility'
import { MapGrid } from '../../domain/world/MapGrid'
import { PlacedFacilityRenderer } from './PlacedFacilityRenderer'

/**
 * 飞行设施的离地间隙（0.6.1，用户截图：直升机飞到山上穿模）。
 *
 * 直升机的巡航高度是相对停机坪定的，环线会扫到 2 倍半径之外；翡翠孤峰的山高 48，扫过山腰
 * 机身就在岩壁里。`WorldDefinition.terrainHeightAt` 配了的主题，渲染器会在飞行动画之后把
 * 机身抬到"周围最高地面 + 5"之上。
 */
const grid = new MapGrid({
  width: 120,
  height: 120,
  cellSize: 2,
  originWorldX: -120,
  originWorldZ: -120,
  buildableRadius: 110,
})

const heli: FacilityInstance = {
  id: 'heli-clear',
  definitionId: 'glacier-helicopter',
  gridPosition: { x: 60, y: 60 },
  rotation: 0,
  status: 'running',
  level: 1,
  durability: 1,
  queueVisitorIds: [],
  ridingVisitorIds: [],
  totalRevenue: 0,
}

/** 停机坪一带（|x|<8）是平地，往 −x 方向升起成一座 60 高的坡，模拟山脚。 */
const ramp = (x: number, z: number) => {
  void z
  return THREE.MathUtils.clamp((-x - 8) * 1.4, 0, 60)
}

/** 跑满一个完整周期，记录机身世界坐标。 */
function flyOneCycle(terrainHeightAt?: (x: number, z: number) => number) {
  const scene = new THREE.Scene()
  const renderer = new PlacedFacilityRenderer(
    scene,
    grid,
    FACILITY_DEFINITIONS,
    0,
    {},
    0,
    false,
    [],
    terrainHeightAt,
  )
  renderer.sync([heli])
  const rendered = [
    ...(renderer as unknown as { rendered: Map<string, unknown> }).rendered.values(),
  ][0] as {
    parts: { animatedRoot: THREE.Object3D; group: THREE.Group }
  }
  const samples: { x: number; y: number; z: number }[] = []
  const world = new THREE.Vector3()
  for (let t = 0; t < 400; t += 0.1) {
    renderer.update(0.1)
    rendered.parts.group.updateMatrixWorld(true)
    rendered.parts.animatedRoot.getWorldPosition(world)
    samples.push({ x: world.x, y: world.y, z: world.z })
  }
  renderer.dispose()
  return samples
}

describe('flying facilities keep clear of the terrain', () => {
  it('without a terrain sampler the helicopter flies into the slope (the control: the fix has something to fix)', () => {
    const samples = flyOneCycle()
    // 只看飞到坡上的帧：停在停机坪上（离地 0.14）本来就是对的。
    const overSlope = samples.filter((s) => ramp(s.x, s.z) > 3)
    expect(overSlope.length).toBeGreaterThan(50)
    expect(Math.min(...overSlope.map((s) => s.y - ramp(s.x, s.z)))).toBeLessThan(0)
  })

  it('with one, the whole tour stays above the ground around it', () => {
    const samples = flyOneCycle(ramp)
    // 抬升有响应时间（上升 0.3 秒），坡度 1.4 比较陡，所以留 1.5 的容差；目标间隙是 5。
    const overSlope = samples.filter((s) => ramp(s.x, s.z) > 3)
    expect(overSlope.length).toBeGreaterThan(50)
    for (const s of overSlope) expect(s.y - ramp(s.x, s.z)).toBeGreaterThan(5 - 1.5)
    // 也确实飞到了坡上（不是靠"根本没飞过去"通过）。
    expect(Math.min(...samples.map((s) => s.x))).toBeLessThan(-20)
  })

  it('leaves the take-off, the landing and a parked machine on the flat pad alone', () => {
    const withSampler = flyOneCycle(() => 0)
    const without = flyOneCycle()
    expect(withSampler).toHaveLength(without.length)
    withSampler.forEach((s, i) => {
      expect(s.y).toBeCloseTo(without[i]!.y, 9)
      expect(s.x).toBeCloseTo(without[i]!.x, 9)
    })
  })

  it('returns to exactly the same pad height after the lap', () => {
    const samples = flyOneCycle(ramp)
    const parked = flyOneCycle()
    // 一圈飞完停回停机坪：与不配采样器时停机高度一致（没有带着残余抬升）。
    expect(samples[samples.length - 1]!.y).toBeCloseTo(parked[parked.length - 1]!.y, 6)
  })
})
