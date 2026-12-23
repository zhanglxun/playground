import { describe, expect, it } from 'vitest'

import {
  BEATS,
  CRUISE_SPEED,
  PEEK_EVERY,
  SPOUT_EVERY,
  TAIL_EVERY,
  whaleActing,
} from './whaleDirector'
import {
  EYE,
  HEAD_ARC,
  HEAD_JOINT,
  RESTING_POSE,
  TAIL_JOINT,
  bodyHalfWidth,
  bodyTop,
  planToWorld,
  whalePoint,
  worldToPlan,
} from './whaleShape'

const distance = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(...a.map((v, i) => v - b[i]!))

describe('鲸的形体', () => {
  it('平面弯曲与反函数互逆', () => {
    for (const [s, n] of [
      [0, 0],
      [60, 38],
      [-70, -30],
      [120, 10],
    ] as const) {
      const [bs, bn] = worldToPlan(...planToWorld(s, n))
      expect(bs).toBeCloseTo(s, 6)
      expect(bn).toBeCloseTo(n, 6)
    }
  })

  it('不论什么姿势，两个关节之间纹丝不动——玩家建的东西都在这里', () => {
    const pose = { head: 0.5, tail: 1.4, fluke: 0.3, flap: 0.2, dip: 0 }
    for (let s = TAIL_JOINT; s <= HEAD_JOINT; s += 6)
      expect(whalePoint(s, 1, 12, pose)).toEqual(whalePoint(s, 1, 12, RESTING_POSE))
  })

  it('关节处与弧段末端连续，没有裂口', () => {
    const pose = { head: 0.46, tail: 1.36, fluke: 0.3, flap: 0, dip: 4.5 }
    for (const s of [
      HEAD_JOINT,
      HEAD_JOINT + HEAD_ARC,
      TAIL_JOINT,
      TAIL_JOINT - 42,
      TAIL_JOINT - 68,
    ])
      expect(
        distance(whalePoint(s - 0.01, -4, 5, pose), whalePoint(s + 0.01, -4, 5, pose)),
      ).toBeLessThan(0.06)
  })
})

describe('苏醒的演出', () => {
  it('沉睡时沙滩以外什么都不露：反转全靠这一条', () => {
    for (let time = 0; time < 24; time += 1.5) {
      const pose = whaleActing(0, time)
      for (let s = -118; s <= 132; s += 2) {
        if (s > -72 && s < 72) continue
        expect(whalePoint(s, bodyTop(s), 0, pose)[1], `s=${s}`).toBeLessThan(0)
      }
    }
  })

  it('抬头之后眼睛在水面上，尾鳍举得比灯塔底座高', () => {
    const up = whaleActing(BEATS.headTop + 1)
    expect(whalePoint(EYE.s, EYE.y, bodyHalfWidth(EYE.s), up)[1]).toBeGreaterThan(0.5)
    const tail = whaleActing(BEATS.tailTop + 0.6)
    expect(whalePoint(-120, -7, 0, tail)[1]).toBeGreaterThan(20)
  })

  it('动作连续：任何相邻两帧都不跳变', () => {
    let last = whaleActing(0.001)
    for (let t = 1 / 60; t < TAIL_EVERY + 40; t += 1 / 60) {
      const next = whaleActing(t)
      for (const key of ['head', 'tail', 'fluke', 'flap', 'dip', 'speed', 'raised'] as const)
        expect(Math.abs(next[key] - last[key]), `${key}@${t.toFixed(2)}`).toBeLessThan(0.08)
      expect(next.travel).toBeGreaterThanOrEqual(last.travel)
      last = next
    }
  })

  it('航程是航速的积分', () => {
    let travel = 0
    for (let t = 0; t < 40; t += 0.01) travel += whaleActing(t + 0.005).speed * CRUISE_SPEED * 0.01
    expect(whaleActing(40).travel).toBeCloseTo(travel, 1)
  })

  it('惊喜要省着用：一天（600 秒）喷水约十次、抬头两次、举尾一次', () => {
    const count = (hit: (t: number) => boolean) => {
      let n = 0,
        before = true
      // 从启航后低下头的那一刻起算一整天。
      for (let t = 40; t < 640; t += 0.1) {
        const now = hit(t)
        if (now && !before) n++
        before = now
      }
      return n
    }
    const spouts = count((t) => {
      const { spoutAge } = whaleActing(t)
      return spoutAge >= 0 && spoutAge < 1
    })
    expect(spouts).toBeGreaterThanOrEqual(600 / SPOUT_EVERY - 1)
    expect(spouts).toBeLessThanOrEqual(600 / SPOUT_EVERY + 1)
    expect(count((t) => whaleActing(t).raised > 0.5)).toBe(Math.floor(600 / PEEK_EVERY))
    expect(count((t) => whaleActing(t).tail > 0.6)).toBe(1)
  })

  it('拍尾的水花与尾巴落水同一刻开始', () => {
    expect(whaleActing(BEATS.tailSlap - 0.02).slapAge).toBe(-1)
    expect(whaleActing(BEATS.tailSlap + 0.02).slapAge).toBeCloseTo(0.02, 5)
    expect(whaleActing(BEATS.tailSlap).tail).toBeLessThan(0.05)
  })
})
