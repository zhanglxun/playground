import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { LowPolyModelContext } from '../../shared/lowPolyModelContext'
import { ARCHIPELAGO_LAYOUT as layout, archipelagoHeight } from '../archipelagoGeometry'
import { FISH_SPECIES } from './fishingRules'
import { SILHOUETTES, createReefLife, silhouetteLook, silhouetteOf, swimMotion } from './reefLife'
import { fishingSpotCandidates } from './fishingSpots'

const FRAME = 1 / 30
const heightAt = (x: number, z: number) => archipelagoHeight(layout, x, z)
const DAY = { night: false, rain: false }
/** 夜里、雨天、清晨、黄昏全开：所有条件鱼都出来（内容扩充 5 加了清晨 / 黄昏）。 */
const EVERY_CONDITION = { night: true, rain: true, dawn: true, dusk: true }

function world() {
  const ctx = new LowPolyModelContext(heightAt)
  const life = createReefLife(ctx, new THREE.Group(), layout)
  return { ctx, life }
}

/** 画了几条鱼（灯笼鱼的小灯不算鱼）。 */
function drawn(life: ReturnType<typeof createReefLife>) {
  return life.group.children
    .filter((mesh) => !mesh.name.includes('glow lights'))
    .reduce((sum, mesh) => sum + (mesh as THREE.InstancedMesh).count, 0)
}

describe('水里的鱼（10 种，每条鱼自己转向）', () => {
  it('puts every species in the water, the lionfish only at night and the sunfish only in rain', () => {
    const { life } = world()
    const present = new Set(life.fish.map((one) => one.species.id))
    // 钓场独有的鱼不在平常的海里游，只在钓场的钓点旁出现。
    expect(present).toEqual(
      new Set(FISH_SPECIES.filter((species) => Object.values(species.zones).some((weight) => weight > 0)).map((species) => species.id)),
    )
    life.update(1, null, DAY)
    const day = drawn(life)
    life.update(1.1, null, EVERY_CONDITION)
    const all = drawn(life)
    // 没给钓点时，跟着钓点的那几群不画；其余固定鱼群全在。水下只画影子以后不再轮换上场，
    // 28 种同时都在（原来新加的 12 种每 30 秒只上两种，这里要减去 10 条）。
    const resident = life.fish.filter((one) => !one.hidden)
    const conditional = resident.filter((one) => one.species.condition).length
    expect(all).toBe(resident.length)
    expect(day).toBe(resident.length - conditional)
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
      // 小鱼 4～6 条、中等两三条、大家伙一两条；至少看得到一条影子。
      expect(near.length, `${spot.zone} 钓点`).toBeGreaterThanOrEqual(1)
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
    // 两群鱼（原来那个钓点的、跟过来的）都在新钓点上。
    expect(new Set(followers.map((one) => one.group)).size).toBe(2)
  })
})

describe('水下只画影子（2026-11-03 方案 B）', () => {
  it('draws all 33 ordinary species with the silhouette batches, so a handful of draws at most', () => {
    const { life } = world()
    expect(life.group.children.map((mesh) => mesh.name).sort()).toEqual(
      [
        'Reef life · fish',
        'Reef life · jellyfish',
        'Reef life · lamprey',
        'Reef life · ray',
        'Reef life · glow lights',
      ].sort(),
    )
    life.update(1, null, EVERY_CONDITION)
    const shown = new Set(life.fish.filter((one) => !one.hidden).map((one) => one.species.id))
    expect(shown.size).toBe(36)
  })

  it('maps every species to a silhouette that keeps its own size and a darkened own colour', () => {
    for (const species of FISH_SPECIES) {
      const look = silhouetteLook(species)
      expect(SILHOUETTES).toContain(look.shape)
      expect(look.pattern).toBe('none')
      expect(look.color).not.toBe(species.look.color)
    }
    expect(silhouetteOf(FISH_SPECIES.find((s) => s.id === 'manta-ray')!)).toBe('ray')
    expect(silhouetteOf(FISH_SPECIES.find((s) => s.id === 'sea-lamprey')!)).toBe('lamprey')
    // 鲸鲨的影子比小丑鱼的长得多：看影子大小就能猜。
    const length = (id: string) => silhouetteLook(FISH_SPECIES.find((s) => s.id === id)!).proportions[0]
    expect(length('whale-shark')).toBeGreaterThan(length('clownfish'))
  })

  it('lets big fish show at deep spots too, as one or two shadows instead of a crowd', () => {
    const { life } = world()
    const deep = fishingSpotCandidates(layout)
      .filter((candidate) => candidate.zone === 'open')
      .slice(0, 5)
      .map((candidate, id) => ({ ...candidate, id: id + 200 }))
    const kinds = new Set<string>()
    for (let round = 0; round < 6; round++) {
      const spots = deep.map((spot) => ({ ...spot, id: spot.id + round * 10 }))
      life.update(1 + round, null, DAY, spots)
      for (const one of life.fish)
        if (!one.hidden && life.fish.indexOf(one) >= life.fish.length - 30) kinds.add(one.species.id)
    }
    // 外海的钓点鱼群里出现过非普通鱼形的大鱼影子。
    const big = [...kinds].filter((id) => FISH_SPECIES.find((s) => s.id === id)!.look.shape !== 'fish')
    expect(big.length).toBeGreaterThan(0)
  })
})

describe('灯笼鱼的小灯', () => {
  const lures = (life: ReturnType<typeof createReefLife>) =>
    life.group.children.find((mesh) => mesh.name.includes('glow lights')) as THREE.InstancedMesh

  it('lights a lure in front of every lantern fish at night, and nothing by day', () => {
    const { life } = world()
    life.update(1, null, DAY)
    expect(lures(life).visible).toBe(false)
    life.update(1.1, null, { night: true, rain: false })
    const lanterns = life.fish.filter((one) => !one.hidden && one.species.id === 'lantern-fish')
    expect(lanterns.length).toBeGreaterThan(0)
    expect(lures(life).visible).toBe(true)
    expect(lures(life).count).toBe(lanterns.length)
    // 灯在鱼头前上方、离鱼身不远。
    const matrix = new THREE.Matrix4()
    const at = new THREE.Vector3()
    lures(life).getMatrixAt(0, matrix)
    at.setFromMatrixPosition(matrix)
    const nearest = Math.min(...lanterns.map((one) => Math.hypot(one.x - at.x, one.z - at.z)))
    expect(nearest).toBeLessThan(lanterns[0]!.scale)
    expect(at.y).toBeGreaterThan(-lanterns[0]!.depth * 1.5 - 0.01)
  })
})

describe('摆尾跟着体型走，不被影子的拉伸放大', () => {
  const lateral = (id: string, scale: number, relative: number) => {
    const species = FISH_SPECIES.find((one) => one.id === id)!
    const motion = swimMotion(species, scale, relative)
    const [length, , width] = silhouetteLook(species).proportions
    // 着色器里尾梢侧移 = 0.2 × 振幅 × 横向缩放；体长 = 1.16 × 纵向缩放。
    return { ...motion, ratio: (0.2 * motion.amplitude * width) / (1.16 * length) }
  }

  it('keeps the tail-tip sway within a fraction of the body length for every fish', () => {
    for (const life of [world().life]) {
      for (const one of life.fish) {
        if (one.shape !== 'fish') continue
        for (const relative of [0, 1, 2]) {
          const { ratio, sway, amplitude } = lateral(one.species.id, one.scale, relative)
          if (amplitude < 2.5) expect(ratio).toBeCloseTo(sway, 5)
          expect(ratio).toBeLessThanOrEqual(0.19)
        }
      }
    }
  })

  it('swings a whale shark far less and far slower than a clownfish', () => {
    const shark = lateral('whale-shark', 3.3, 1)
    const clown = lateral('clownfish', 0.45, 1)
    expect(shark.ratio).toBeLessThan(clown.ratio * 0.6)
    expect(shark.ratio).toBeLessThan(0.09)
    expect(shark.beat).toBeLessThan(clown.beat / 3)
  })

  it('barely wiggles the drifters', () => {
    expect(lateral('octopus', 0.65, 1).ratio).toBeLessThan(0.03)
    expect(lateral('seahorse', 0.6, 1).ratio).toBeLessThan(0.03)
  })
})

describe('大鱼沉在水下、体型压了一档', () => {
  it('keeps the biggest silhouettes under three boat-lengths and below the surface', () => {
    const { life } = world()
    for (const one of life.fish) {
      const [length] = silhouetteLook(one.species).proportions
      expect(one.scale * length * 1.16).toBeLessThan(2.75 * 2.5)
    }
    const whale = life.fish.find((one) => one.species.id === 'whale-shark')!
    expect(whale.depth).toBeGreaterThan(1.4)
  })
})

describe('绕着沉船游的常驻鱼群（规划 1.14.0 §16）', () => {
  const site = { x: 79.4, z: 72.8 }
  const setup = (open: { value: boolean }) => {
    const ctx = new LowPolyModelContext(heightAt)
    const life = createReefLife(ctx, new THREE.Group(), layout, [], {
      ...site,
      active: () => open.value,
    })
    return { ctx, life }
  }
  const nearWreck = (life: ReturnType<typeof createReefLife>) =>
    life.fish.filter(
      (one) =>
        !one.hidden && Math.hypot(one.x - site.x, one.z - site.z) < 20 && one.species.grounds?.wreck,
    )

  it('keeps them out of the water until the wreck is open', () => {
    const open = { value: false }
    const { life } = setup(open)
    for (let t = 0; t < 5; t += FRAME) life.update(t, null, DAY)
    expect(nearWreck(life)).toHaveLength(0)
    open.value = true
    life.update(5, null, DAY)
    expect(nearWreck(life).length).toBe(11)
  })

  it('swims them round the hull and keeps them off the ship', () => {
    const open = { value: true }
    const { life } = setup(open)
    let nearest = Infinity,
      farthest = 0
    for (let t = 0; t < 120; t += FRAME) {
      life.update(t, null, DAY)
      if (t < 20) continue
      for (const one of nearWreck(life)) {
        const d = Math.hypot(one.x - site.x, one.z - site.z)
        nearest = Math.min(nearest, d)
        farthest = Math.max(farthest, d)
      }
    }
    // 绕在船体（半长约 8.3）外面，也没有游散到钓点圈（13.5）很远的地方。
    expect(nearest).toBeGreaterThan(9)
    expect(farthest).toBeLessThan(20)
  })
})
