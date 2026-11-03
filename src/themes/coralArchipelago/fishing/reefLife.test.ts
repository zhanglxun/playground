import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { LowPolyModelContext } from '../../shared/lowPolyModelContext'
import { ARCHIPELAGO_LAYOUT as layout, archipelagoHeight } from '../archipelagoGeometry'
import { FISH_SPECIES } from './fishingRules'
import { createReefLife } from './reefLife'
import { fishingSpotCandidates } from './fishingSpots'

const FRAME = 1 / 30
const heightAt = (x: number, z: number) => archipelagoHeight(layout, x, z)
const DAY = { night: false, rain: false }

function world() {
  const ctx = new LowPolyModelContext(heightAt)
  const life = createReefLife(ctx, new THREE.Group(), layout)
  return { ctx, life }
}

function drawn(life: ReturnType<typeof createReefLife>) {
  return life.group.children.reduce((sum, mesh) => sum + (mesh as THREE.InstancedMesh).count, 0)
}

describe('水里的鱼（10 种，每条鱼自己转向）', () => {
  it('puts every species in the water, the lionfish only at night and the sunfish only in rain', () => {
    const { life } = world()
    const present = new Set(life.fish.map((one) => one.species.id))
    expect(present).toEqual(new Set(FISH_SPECIES.map((species) => species.id)))
    life.update(1, null, DAY)
    const day = drawn(life)
    life.update(1.1, null, { night: true, rain: true })
    const all = drawn(life)
    // 没给钓点时，跟着钓点的那几群不画；其余固定鱼群全在。
    const resident = life.fish.filter((one) => !one.hidden)
    const conditional = resident.filter((one) => one.species.condition).length
    expect(all).toBe(resident.length - 10)
    expect(day).toBe(resident.length - conditional - 10)
  })

  it('keeps every fish in water deep enough for it for a whole minute', () => {
    const { life } = world()
    for (let t = 1; t < 61; t += FRAME) {
      life.update(t, null, DAY)
      for (const one of life.fish) expect(heightAt(one.x, one.z)).toBeLessThan(-one.depth - 0.2)
    }
  })

  it('swims in loose little groups, not a tight ball and not all facing the same way', () => {
    const { life } = world()
    let spacingSamples = 0,
      spacingTotal = 0,
      spreads = 0,
      spreadSamples = 0
    for (let t = 1; t < 41; t += FRAME) {
      life.update(t, null, DAY)
      if (t < 10) continue
      const groups = new Map<number, (typeof life.fish)[number][]>()
      for (const one of life.fish) groups.set(one.group, [...(groups.get(one.group) ?? []), one])
      for (const members of groups.values()) {
        if (members.length < 3) continue
        for (const one of members) {
          let nearest = Infinity
          for (const other of members)
            if (other !== one)
              nearest = Math.min(nearest, Math.hypot(one.x - other.x, one.z - other.z))
          spacingTotal += nearest / one.scale
          spacingSamples++
        }
        // 朝向的离散程度：单位向量平均长度越接近 1 越一致。
        const sx = members.reduce((sum, one) => sum + Math.sin(one.heading), 0) / members.length
        const sz = members.reduce((sum, one) => sum + Math.cos(one.heading), 0) / members.length
        spreads += 1 - Math.hypot(sx, sz)
        spreadSamples++
      }
    }
    const spacing = spacingTotal / spacingSamples
    // 最近的同伴平均隔开 0.6～5 个身长（参考视频：一两个身长）。
    expect(spacing).toBeGreaterThan(0.6)
    expect(spacing).toBeLessThan(5)
    // 方向大体一致但不完全一样。
    const spread = spreads / spreadSamples
    expect(spread).toBeGreaterThan(0.003)
    expect(spread).toBeLessThan(0.5)
  })

  it('scatters away from a boat that sails right up to a fish', () => {
    const { life } = world()
    for (let t = 1; t < 5; t += FRAME) life.update(t, null, DAY)
    const target = life.fish.find((one) => one.species.id === 'blue-tang')!
    const boat = { x: target.x + 1, z: target.z, heading: 0, speed: 0 }
    const before = Math.hypot(target.x - boat.x, target.z - boat.z)
    for (let t = 5; t < 6.2; t += FRAME) life.update(t, boat, DAY)
    expect(Math.hypot(target.x - boat.x, target.z - boat.z)).toBeGreaterThan(before + 1)
  })

  it('keeps a little school of that zone’s fish around every active fishing spot', () => {
    const { life } = world()
    const spots = fishingSpotCandidates(layout)
      .filter((_, i) => i % 9 === 0)
      .slice(0, 4)
      .map((candidate, id) => ({ ...candidate, id }))
    for (let t = 1; t < 21; t += FRAME) life.update(t, null, DAY, spots)
    for (const spot of spots) {
      const near = life.fish.filter(
        (one) => !one.hidden && Math.hypot(one.x - spot.x, one.z - spot.z) < 6,
      )
      // 鱼群 4～6 条，游速快的鱼种（鬼头刀）会游出 6 格圈外几条，所以下限给 3。
      expect(near.length, `${spot.zone} 钓点`).toBeGreaterThanOrEqual(3)
      // 圈边上游的就是这片水域能钓到的鱼。
      expect(near.some((one) => one.species.zones[spot.zone] > 0)).toBe(true)
    }
    // 钓点换了地方：那群鱼跟过去。
    const moved = spots.map((spot, i) => (i === 0 ? { ...spots[3]!, id: 99 } : spot))
    life.update(21, null, DAY, moved)
    life.update(21.1, null, DAY, moved)
    const followers = life.fish.filter(
      (one) => !one.hidden && Math.hypot(one.x - moved[0]!.x, one.z - moved[0]!.z) < 6,
    )
    expect(followers.length).toBeGreaterThanOrEqual(8)
  })
})
