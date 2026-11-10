import { describe, expect, it } from 'vitest'
import { containsPoint, distanceToSegment } from '../../../shared/polygonField'
import { ISLANDS } from '../../cliffFortressLand'
import { CLIFF_LAYOUT } from '../../cliffFortressTerrain'
import { CORRIDOR_CLEARANCE, RING_OFFSET, buildSeaMap, seaMap } from './seaMap'

const map = seaMap()

describe('海防海图（1.18.0 A0.2）', () => {
  it('母船环线闭合、把三座岛都圈在里面，处处离障碍 ≥ RING_OFFSET', () => {
    const ring = map.ring.points.map((p) => [p.x, p.z] as const)
    for (const island of ISLANDS)
      for (const v of island.outline)
        expect(containsPoint(v[0]!, v[v.length - 1]!, ring), island.id).toBe(true)
    for (const p of map.ring.points)
      expect(map.clearance(p.x, p.z)).toBeGreaterThanOrEqual(RING_OFFSET - 0.5)
    const a = map.ringPoint(0),
      b = map.ringPoint(map.ring.length)
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1e-6)
  })

  it('两个登陆口（海湾沙滩、要塞岸）都在浅水上，没有一个落在桥墩或桥下', () => {
    const at = Object.fromEntries(map.gates.map((g) => [g.id, g]))
    expect(Object.keys(at).sort()).toEqual(['beach', 'fortGate'])
    const bridge = CLIFF_LAYOUT.bridge
    for (const g of map.gates)
      for (let i = 0; i < bridge.length - 1; i++)
        expect(
          distanceToSegment(g.x, g.z, bridge[i]!, bridge[i + 1]!),
          `${g.id} 离桥太近`,
        ).toBeGreaterThan(6)
    for (const g of map.gates) {
      expect(map.clearance(g.x, g.z), g.id).toBeGreaterThanOrEqual(2.5)
      expect(map.clearance(g.x, g.z), g.id).toBeLessThan(6)
    }
    const end = CLIFF_LAYOUT.bridge.at(-1)!
    expect(Math.hypot(at.fortGate!.x - end[0]!, at.fortGate!.z - end[1]!)).toBeLessThan(12)
    expect(at.beach!.act).toBe(1)
    expect(at.fortGate!.act).toBe(2)
    // 要塞岸与海湾沙滩分得开（一个是主攻、一个是直插总部的奇袭）。
    expect(Math.hypot(at.fortGate!.x - at.beach!.x, at.fortGate!.z - at.beach!.z)).toBeGreaterThan(15)
  })

  it('每个登陆口至少 3 条走廊：起点在环线上、终点是登陆口、整条离障碍够远、入口方向分得开', () => {
    for (const gate of map.gates) {
      const own = map.corridors.filter((c) => c.gate === gate.id)
      expect(own.length, gate.id).toBeGreaterThanOrEqual(3)
      for (const c of own) {
        const first = c.points[0]!,
          last = c.points.at(-1)!
        const onRing = map.ringPoint(c.ringS)
        expect(Math.hypot(first[0] - onRing.x, first[1] - onRing.z), c.id).toBeLessThan(0.5)
        expect([last[0], last[1]]).toEqual([gate.x, gate.z])
        for (let i = 1; i < c.points.length; i++) {
          const a = c.points[i - 1]!,
            b = c.points[i]!
          const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5)
          for (let k = 0; k <= n; k++) {
            const x = a[0] + ((b[0] - a[0]) * k) / n,
              z = a[1] + ((b[1] - a[1]) * k) / n
            // 末段最后几米允许贴近（登陆口本身就在崖脚）。
            if (Math.hypot(x - gate.x, z - gate.z) < 3) continue
            expect(map.clearance(x, z), `${c.id}@${i}`).toBeGreaterThanOrEqual(
              CORRIDOR_CLEARANCE - 0.01,
            )
          }
        }
      }
    }
  })

  it('确定性：重算一遍结果完全相同', () => {
    const again = buildSeaMap()
    expect(again.corridors).toEqual(map.corridors)
    expect(again.gates).toEqual(map.gates)
    expect(again.ring.length).toBe(map.ring.length)
  })
})
