import { describe, expect, it } from 'vitest'
import { ARCHIPELAGO_LAYOUT as layout } from '../archipelagoGeometry'
import { groundSites } from '../fishing/fishingGrounds'
import { seededRandom } from '../fishing/fishingSpots'
import { RIG_LAUNCH, rigBlocks } from '../fishing/rigGeometry'
import { ROCKET_HEIGHT, rocketKit } from './launchGeometry'
import { LAUNCH_TUNING as T, LaunchPad, type LaunchEvent } from './launchSequence'
import { CAPSULE_RANGE, LAUNCH_SCALE, launchSite } from './launchSite'

const sites = groundSites(layout)
const site = launchSite(sites)!

describe('海上发射台的位置和造型（规划 1.16.0 R0、R1）', () => {
  it('sits on the rig back deck: rig centre plus the mount offset, and the rig blocks boats there', () => {
    const rig = sites.find((one) => one.ground.id === 'rig')!
    expect(site).not.toBeNull()
    expect(site.x).toBeCloseTo(rig.x + RIG_LAUNCH.x, 5)
    expect(site.z).toBeCloseTo(rig.z + RIG_LAUNCH.z, 5)
    expect(rigBlocks(rig, site.x, site.z)).toBe(true)
    expect(rigBlocks(rig, site.x, site.z - RIG_LAUNCH.halfZ - 6)).toBe(false)
    expect(launchSite([])).toBeNull()
  })

  it('builds a rocket that is a bit taller than the service tower', () => {
    const rocket = rocketKit()
    expect(rocket.triangles).toBeGreaterThan(150)
    expect(rocket.triangles).toBeLessThan(900)
    let top = -Infinity
    for (let i = 1; i < rocket.positions.length; i += 3) top = Math.max(top, rocket.positions[i]!)
    expect(top).toBeCloseTo(ROCKET_HEIGHT, 0)
  })
})

describe('发射流程', () => {
  const run = (seconds: number, unlocked = true, water: (x: number, z: number) => boolean = () => true, seed = 3) => {
    const pad = new LaunchPad(site, seededRandom(seed))
    const events: { at: number; event: LaunchEvent }[] = []
    const phases: string[] = []
    for (let t = 0; t < seconds; t += 0.1) {
      for (const event of pad.update(0.1, { unlocked, water })) events.push({ at: t, event })
      if (phases[phases.length - 1] !== pad.phase) phases.push(pad.phase)
    }
    return { pad, events, phases }
  }

  it('stays still and invisible until it is unlocked', () => {
    const { pad, events, phases } = run(1200, false)
    expect(pad.visible).toBe(false)
    expect(events).toEqual([])
    expect(phases).toEqual(['idle'])
  })

  it('goes idle → countdown → ignition → ascent → reload → idle, with the events in order', () => {
    const { phases, events } = run(900)
    expect(phases.slice(0, 6)).toEqual(['idle', 'countdown', 'ignition', 'ascent', 'reload', 'idle'])
    // 倒计时最后十秒每秒一声「嘀」：10、9、…、1 各一次，且只响一次（T-20 是警报本身，不再报）。
    const ticks = events.filter((e) => e.event.type === 'tick').slice(0, 10)
    expect(ticks.map((e) => (e.event.type === 'tick' ? e.event.left : -1))).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1])
    expect(events.map((e) => e.event.type).filter((type) => type !== 'tick').slice(0, 5)).toEqual(['warn', 'rumble', 'ignite', 'liftoff', 'capsule'])
    const at = (type: string) => events.find((e) => e.event.type === type)!.at
    // T-20 警报 → T-3 点火 → T-0 离座：倒计时总长就是警报到离座。
    expect(at('liftoff') - at('warn')).toBeCloseTo(T.countdownSeconds, 0)
    expect(at('liftoff') - at('ignite')).toBeCloseTo(T.ignitionSeconds, 0)
    expect(at('ignite') - at('rumble')).toBeCloseTo(T.rumbleLead, 0)
    expect(at('capsule') - at('liftoff')).toBeGreaterThan(T.capsuleAfter - 0.3)
    // 最后三秒的「嘀」落在点火阶段里（点火的轰鸣里报 3、2、1）。
    const tickAt = (left: number) => events.find((e) => e.event.type === 'tick' && e.event.left === left)!.at
    expect(tickAt(3)).toBeGreaterThanOrEqual(at('ignite') - 0.01)
    expect(tickAt(1)).toBeLessThan(at('liftoff'))
  })

  it('the rocket accelerates away, tilts downrange, leaves the screen and a new one rises before the next countdown', () => {
    const pad = new LaunchPad(site, seededRandom(3))
    let last = -1,
      best = 0,
      seenHidden = false,
      rises = 0
    for (let t = 0; t < 700; t += 0.1) {
      pad.update(0.1, { unlocked: true, water: () => true })
      if (pad.phase === 'ascent') {
        expect(pad.rocketRise).toBeGreaterThanOrEqual(last)
        last = pad.rocketRise
        best = Math.max(best, last)
        expect(pad.tilt).toBeLessThanOrEqual(T.maxTilt)
      }
      if (pad.phase === 'reload') {
        if (!pad.rocketVisible) seenHidden = true
        else {
          rises++
          expect(pad.rocketGrow).toBeGreaterThan(0)
          expect(pad.rocketGrow).toBeLessThanOrEqual(1)
        }
      }
      if (pad.phase !== 'ascent') last = -1
      // 倒计时里火箭一定在发射座上。
      if (pad.phase === 'countdown' || pad.phase === 'ignition') expect(pad.rocketRise).toBe(0)
    }
    expect(best).toBeGreaterThan(100)
    expect(seenHidden).toBe(true)
    expect(rises).toBeGreaterThan(0)
  })

  it('drops one capsule per launch downrange on open water, high up and well away from the pad', () => {
    const { events } = run(1500)
    const capsules = events.filter((e) => e.event.type === 'capsule')
    expect(capsules.length).toBeGreaterThanOrEqual(2)
    for (const { event } of capsules) {
      if (event.type !== 'capsule') continue
      expect(event.from.y).toBe(T.capsuleHeight)
      const range = Math.hypot(event.land.x - site.x, event.land.z - site.z)
      expect(range).toBeGreaterThanOrEqual(CAPSULE_RANGE[0] - 0.01)
      expect(range).toBeLessThanOrEqual(CAPSULE_RANGE[1] + 0.01)
    }
    // 下游是陆地 / 不通的水，就不放回收舱（宁可少一个，也不落在岛上）。
    expect(run(1500, true, () => false).events.some((e) => e.event.type === 'capsule')).toBe(false)
  })

  it('lifts off strictly vertically and slowly, speeds up, and only then pitches over gently downrange', () => {
    const pad = new LaunchPad(site, seededRandom(3))
    while (pad.phase !== 'ascent') pad.update(0.1, { unlocked: true, water: () => true })
    const samples: { s: number; rise: number; down: number; tilt: number }[] = []
    for (let i = 0; i < 150; i++) {
      samples.push({ s: pad.seconds, rise: pad.rocketRise, down: pad.rocketDownrange, tilt: pad.tilt })
      pad.update(0.1, { unlocked: true, water: () => true })
    }
    // 前 verticalSeconds 秒：倾角、水平位移都是 0（严格垂直）。
    for (const one of samples.filter((x) => x.s < T.verticalSeconds)) {
      expect(one.tilt).toBe(0)
      expect(one.down).toBe(0)
    }
    // 先慢：离座第一秒升高不到一个单位；越过服务塔（约 18）之前不倾斜。
    const at = (s: number) => samples.reduce((best, x) => (Math.abs(x.s - s) < Math.abs(best.s - s) ? x : best))
    expect(at(1).rise).toBeLessThan(1)
    expect(at(T.verticalSeconds).rise).toBeGreaterThan(14)
    // 后快：每一段 0.1 秒升得比上一段多（加速度一直为正）。
    for (let i = 2; i < samples.length; i++) {
      const v1 = samples[i - 1]!.rise - samples[i - 2]!.rise
      const v2 = samples[i]!.rise - samples[i - 1]!.rise
      expect(v2).toBeGreaterThan(v1 - 1e-4)
    }
    // 倾角只增不减、不超过上限；倾斜后才开始往下游走。
    for (let i = 1; i < samples.length; i++) expect(samples[i]!.tilt).toBeGreaterThanOrEqual(samples[i - 1]!.tilt)
    expect(samples[samples.length - 1]!.tilt).toBeLessThanOrEqual(T.maxTilt)
    expect(samples[samples.length - 1]!.down).toBeGreaterThan(5)
    // 轨迹表的路程反查：走过某段路程的时刻，再查回来是同一段路程。
    const s = pad.flightAt(7).length
    expect(pad.flightAt(pad.timeAtLength(s)).length).toBeCloseTo(s, 2)
  })

  it('shakes only around ignition and liftoff, with the engine thrust ramping up on the pad', () => {
    const pad = new LaunchPad(site, seededRandom(3))
    let maxCountdownShake = 0
    const thrusts: number[] = []
    while (pad.phase !== 'ascent') {
      pad.update(0.1, { unlocked: true, water: () => true })
      if (pad.phase === 'countdown' || pad.phase === 'idle') maxCountdownShake = Math.max(maxCountdownShake, pad.shake)
      if (pad.phase === 'ignition') thrusts.push(pad.thrust)
    }
    expect(maxCountdownShake).toBe(0)
    expect(thrusts[thrusts.length - 1]!).toBeGreaterThan(thrusts[3]!)
    expect(pad.shake).toBeGreaterThan(0.5)
    for (let i = 0; i < 80; i++) pad.update(0.1, { unlocked: true, water: () => true })
    expect(pad.shake).toBe(0)
  })

  it('exposes a read-only status with the seconds to liftoff (an estimate while idle, null while locked)', () => {
    const pad = new LaunchPad(site, seededRandom(5))
    expect(pad.status.secondsToLaunch).toBeNull()
    pad.update(0.1, { unlocked: false, water: () => true })
    expect(pad.status).toEqual({ phase: 'idle', unlocked: false, secondsToLaunch: null, countdown: null })
    let previous: number | null = null
    let previousPhase = pad.phase
    let sawEstimateInReload = false
    for (let t = 0; t < 700; t += 0.1) {
      pad.update(0.1, { unlocked: true, water: () => true })
      const status = pad.status
      expect(status.unlocked).toBe(true)
      expect(status.secondsToLaunch).not.toBeNull()
      const seconds = status.secondsToLaunch!
      if (status.phase === 'ascent') expect(seconds).toBe(0)
      if (status.phase === 'countdown' || status.phase === 'ignition') {
        expect(status.countdown).toBe(Math.ceil(seconds))
        expect(seconds).toBeLessThanOrEqual(T.countdownSeconds)
      } else expect(status.countdown).toBeNull()
      if (status.phase === 'reload') {
        sawEstimateInReload = true
        expect(seconds).toBeGreaterThan(T.countdownSeconds + T.interval[0] - 1)
      }
      // 除了「升空 → 装填」那一下（下一次发射重新开始算）以外，剩余秒数按真实时间均匀往下走、不跳。
      if (previous !== null && !(previousPhase === 'ascent' && status.phase === 'reload') && status.phase !== 'ascent')
        expect(previous - seconds).toBeCloseTo(0.1, 1)
      previous = seconds
      previousPhase = status.phase
    }
    expect(sawEstimateInReload).toBe(true)
  })

  it('has the same scale as the oil rig', () => {
    expect(LAUNCH_SCALE).toBe(0.8)
  })
})
