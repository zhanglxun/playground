import { describe, expect, it } from 'vitest'
import type { FishingInput } from '../../shared/boatFishing'
import type { BoatPose } from '../../shared/boatNavigation'
import { ARCHIPELAGO_LAYOUT as layout } from '../archipelagoGeometry'
import { groundSites } from '../fishing/fishingGrounds'
import { FISH_SPECIES, FREIGHTER_FISH } from '../fishing/fishingRules'
import { FishingSession } from '../fishing/fishingSession'
import { seededRandom } from '../fishing/fishingSpots'
import { BLIND_BOX_TUNING as T } from './blindBoxRules'
import { LAUNCH_TUNING } from '../launchPad/launchSequence'
import { Freighter, type FloatingBox } from './freighter'
import { BOX_TOYS } from './toyCatalog'
import { LaunchPad } from '../launchPad/launchSequence'
import { LAUNCH_UNLOCK_TOYS, launchSite } from '../launchPad/launchSite'
import { freighterRoute } from './freighterRoute'
import { HELI_TUNING, RigHelicopter } from '../rigHeli/heliFlight'
import { CHART_PIECES, TREASURES } from '../fishing/fishingRules'

const route = freighterRoute(layout, groundSites(layout))
const IDLE: FishingInput = { action: false, actionPressed: false, cancelPressed: false }
const fifteenFish = FISH_SPECIES.slice(0, T.unlockFish).map((species) => species.id)

/** 一艘几乎不动的货轮（只在需要测漂移时用正常航速）；到场后水里漂着 3 只。 */
function setup(options: { still?: boolean; candidates?: (f: Freighter) => { x: number; z: number }[] } = {}) {
  const freighter = new Freighter(
    route,
    seededRandom(2),
    options.still === false ? T : { ...T, loopSeconds: 1e9 },
  )
  freighter.appear()
  freighter.update(T.sailSeconds + 0.5, null, false)
  freighter.cargo.takeHorns()
  const session = new FishingSession(
    (options.candidates?.(freighter) ?? []).map((p) => ({ ...p, zone: 'open' as const })),
    seededRandom(1),
  )
  session.freighter = freighter
  session.setCollected(fifteenFish)
  return { session, freighter }
}

/** 离箱子 `distance` 远、在箱子背着货轮那一侧的位置（不挡货轮的路）。 */
function awayFrom(freighter: Freighter, box: FloatingBox, distance: number): BoatPose {
  let dx = box.x - freighter.pose.x,
    dz = box.z - freighter.pose.z
  const length = Math.hypot(dx, dz) || 1
  dx /= length
  dz /= length
  return { x: box.x + dx * distance, z: box.z + dz * distance, heading: 0, speed: 0 }
}

function run(
  session: FishingSession,
  pose: BoatPose | (() => BoatPose),
  seconds: number,
  input: Partial<FishingInput> = {},
) {
  for (let t = 0; t < seconds - 1e-9; t += 0.05)
    session.update(0.05, typeof pose === 'function' ? pose() : pose, { ...IDLE, ...input })
}
const press = (session: FishingSession, pose: BoatPose, input: Partial<FishingInput>) =>
  session.update(0.05, pose, { ...IDLE, ...input })
const stage = (session: FishingSession) => session.boxScene?.stage ?? null
/** 一直跑到箱子靠泊（进入仪式）为止。 */
function untilDocked(session: FishingSession, pose: BoatPose | (() => BoatPose), limit = 12) {
  for (let t = 0; t < limit && stage(session) !== 'spin'; t += 0.05)
    session.update(0.05, typeof pose === 'function' ? pose() : pose, IDLE)
}

describe('货轮出现（规划 Q2）', () => {
  it('stays away until the book has 15 fish, then sails in with a horn and a guide arrow', () => {
    const freighter = new Freighter(route, seededRandom(2))
    const session = new FishingSession([], seededRandom(1))
    session.freighter = freighter
    const pose = { x: 0, z: 0, heading: 0, speed: 0 }
    session.setCollected(fifteenFish.slice(0, 14))
    run(session, pose, 1)
    expect(freighter.visible).toBe(false)
    expect(session.takeHorns()).toEqual([])
    session.setCollected(fifteenFish)
    run(session, pose, 0.2)
    expect(freighter.visible).toBe(true)
    expect(session.takeHorns()).toEqual(['arrive'])
    expect(session.guideTarget()).toMatchObject({ kind: 'freighter', emoji: '🚢' })
  })
})

describe('抓钩捞箱：大圈 + 自动靠泊（第二轮）', () => {
  it('can hook any box inside the big ring, but not one outside it', () => {
    const { session, freighter } = setup()
    const box = freighter.cargo.boxes[0]!
    const inside = awayFrom(freighter, box, T.hookReach - 3)
    // 圈里只算这一只（别的离得更远）。
    run(session, inside, 0.1)
    expect(session.snapshot()).toMatchObject({ phase: 'box-ready', cooldown: 0 })
    expect(session.highlightedBox).toBe(box)
    const outside = awayFrom(freighter, box, T.hookReach + 15)
    run(session, outside, 0.1)
    expect(session.snapshot()).toBeNull()
    press(session, outside, { openPressed: true })
    expect(session.boxScene).toBeNull()
  })

  it('picks the nearest of several boxes in the ring', () => {
    const { session, freighter } = setup()
    const [a, b] = freighter.cargo.boxes
    // 小艇停在两只箱子之间、更靠近 b。
    const pose = { x: a!.x + (b!.x - a!.x) * 0.7, z: a!.z + (b!.z - a!.z) * 0.7, heading: 0, speed: 0 }
    run(session, pose, 0.1)
    press(session, pose, { openPressed: true })
    expect(session.boxScene?.box).toBe(b)
    expect(b!.hooked).toBe(true)
  })

  it('stows the rod, throws the grapple, tows the box to the dock beside the boat, then opens it once', () => {
    const { session, freighter } = setup()
    const box = freighter.cargo.boxes[0]!
    const pose = awayFrom(freighter, box, 15)
    run(session, pose, 0.1)
    press(session, pose, { openPressed: true })
    expect(stage(session)).toBe('stow')
    expect(session.engaged).toBe(true)
    expect(session.bobber).toBeNull()
    run(session, pose, T.stages.stow + 0.05)
    expect(stage(session)).toBe('hook')
    run(session, pose, T.stages.hook + 0.05)
    expect(stage(session)).toBe('pull')
    const start = Math.hypot(box.x - pose.x, box.z - pose.z)
    run(session, pose, 0.5)
    // 箱子沿水面朝小艇拖过来。
    expect(Math.hypot(box.x - pose.x, box.z - pose.z)).toBeLessThan(start)
    expect(session.takeBoxOpenings()).toEqual([])
    untilDocked(session, pose)
    expect(stage(session)).toBe('spin')
    const opened = session.takeBoxOpenings()
    expect(opened).toHaveLength(1)
    // 开一只，水里就少一只：开完的箱子不凭空消失，和没人捞的一样慢慢沉下去，沉完才去掉。
    expect(freighter.cargo.available).not.toContain(box)
    expect(box.sinking).toBeGreaterThan(0)
    run(session, pose, 0.1)
    expect(freighter.cargo.boxes).toContain(box)
    run(session, pose, T.sinkSeconds + 0.2)
    expect(freighter.cargo.boxes).not.toContain(box)
    expect(session.snapshot()).toMatchObject({ phase: 'box', stage: 'spin', reveal: opened[0] })
    // 仪式自己走完：转 → 炸开 → 升起 → 卡片，卡片等「收下」。
    run(session, pose, T.stages.spin + T.stages.burst + T.stages.reveal + 0.2)
    expect(stage(session)).toBe('card')
    expect(session.engaged).toBe(true)
    run(session, pose, 2)
    expect(stage(session)).toBe('card')
    press(session, pose, { openPressed: true })
    expect(session.boxScene).toBeNull()
    expect(session.engaged).toBe(false)
    expect(session.takeBoxOpenings()).toEqual([])
  })

  it('fast-forwards the ceremony to the card with one press, and the fishing button works too', () => {
    const { session, freighter } = setup()
    const pose = awayFrom(freighter, freighter.cargo.boxes[0]!, 10)
    run(session, pose, 0.1)
    press(session, pose, { actionPressed: true, action: true })
    expect(stage(session)).toBe('stow')
    untilDocked(session, pose)
    run(session, pose, 0.3)
    expect(stage(session)).toBe('spin')
    press(session, pose, { actionPressed: true, action: true })
    expect(stage(session)).toBe('card')
    press(session, pose, { actionPressed: true, action: true })
    expect(session.boxScene).toBeNull()
  })

  it('still docks when the boat moves during the tow (the dock point follows the boat)', () => {
    const { session, freighter } = setup()
    const box = freighter.cargo.boxes[0]!
    const pose = awayFrom(freighter, box, 14)
    run(session, pose, 0.1)
    press(session, pose, { openPressed: true })
    run(session, pose, T.stages.stow + T.stages.hook + 0.1)
    expect(stage(session)).toBe('pull')
    // 小艇被浪推着慢慢挪（每秒 1 单位，侧着走）。
    const moving = { ...pose }
    untilDocked(session, () => {
      moving.x += 0.05
      return moving
    })
    expect(stage(session)).toBe('spin')
    expect(session.takeBoxOpenings()).toHaveLength(1)
    // 靠泊在小艇右舷外 `dockOffset` 处（跟着小艇走）。
    const dock = session.boxScene!.side
    expect(Math.hypot(dock.x - moving.x, dock.z - moving.z)).toBeCloseTo(T.dockOffset, 1)
  })

  it('snaps the rope and gives the box back to the water when pulled too far, on Q, or when leaving the game', () => {
    for (const how of ['far', 'cancel', 'leave-game'] as const) {
      const { session, freighter } = setup()
      const box = freighter.cargo.boxes[0]!
      const pose = awayFrom(freighter, box, 20)
      run(session, pose, 0.1)
      press(session, pose, { openPressed: true })
      run(session, pose, T.stages.stow + T.stages.hook + 0.2)
      expect(stage(session), how).toBe('pull')
      if (how === 'far') run(session, { ...pose, x: pose.x + T.hookBreakDistance + 10 }, 0.1)
      else if (how === 'cancel') press(session, pose, { cancelPressed: true })
      else session.cancel()
      expect(session.boxScene, how).toBeNull()
      expect(session.engaged, how).toBe(false)
      expect(session.takeBoxOpenings(), how).toEqual([])
      expect(freighter.cargo.available, how).toContain(box)
      // 回来以后照样能捞。
      run(session, pose, 0.1)
      press(session, pose, { openPressed: true })
      expect(stage(session), how).toBe('stow')
    }
  })

  it('does not let the boat hook a box while going fast, and says so', () => {
    const { session, freighter } = setup()
    const pose = { ...awayFrom(freighter, freighter.cargo.boxes[0]!, 10), speed: T.hookMaxSpeed + 2 }
    run(session, pose, 0.1)
    expect(session.snapshot()).toMatchObject({ phase: 'box-ready', tooFast: true })
    press(session, pose, { openPressed: true })
    expect(session.boxScene).toBeNull()
    // 开慢一点（不用停稳）就能捞。
    const slow = { ...pose, speed: T.hookMaxSpeed - 0.5 }
    run(session, slow, 0.1)
    press(session, slow, { openPressed: true })
    expect(stage(session)).toBe('stow')
  })

  it('does nothing when the open button is pressed during the cooldown, and never gets stuck', () => {
    const { session, freighter } = setup()
    const box = freighter.cargo.boxes[0]!
    const pose = awayFrom(freighter, box, 8)
    run(session, pose, 0.1)
    press(session, pose, { openPressed: true })
    untilDocked(session, pose)
    press(session, pose, { openPressed: true })
    press(session, pose, { openPressed: true })
    expect(session.boxScene).toBeNull()
    // 冷却中：圈里还有箱子，提示条显示倒计时，按开箱没反应。
    run(session, pose, 0.1)
    const waiting = session.snapshot()
    expect(waiting?.phase).toBe('box-ready')
    if (waiting?.phase === 'box-ready') expect(waiting.cooldown).toBeGreaterThan(0)
    press(session, pose, { openPressed: true })
    expect(session.boxScene).toBeNull()
    expect(session.engaged).toBe(false)
    run(session, pose, T.openCooldown)
    expect(session.snapshot()).toMatchObject({ phase: 'box-ready', cooldown: 0 })
    press(session, pose, { openPressed: true })
    expect(stage(session)).toBe('stow')
  })

  it('reels the line in and stows the rod first when the open button is pressed while waiting for a bite', () => {
    // 钓点离箱子 12 远：抓钩圈里，但 F 是抛竿（在钓点里）。
    const { session, freighter } = setup({
      candidates: (f) => [awayFrom(f, f.cargo.boxes[0]!, 12)],
    })
    const pose = awayFrom(freighter, freighter.cargo.boxes[0]!, 12)
    run(session, pose, 0.1)
    expect(session.snapshot()).toMatchObject({ phase: 'box-ready', spotLabel: '外海' })
    press(session, pose, { actionPressed: true, action: true })
    expect(session.snapshot()?.phase).toBe('casting')
    press(session, pose, { actionPressed: true, action: true })
    expect(session.snapshot()).toMatchObject({ phase: 'waiting', boxReady: true })
    // 等鱼时 F 是提竿，不会去捞箱子：这里按空格 / Y。
    press(session, pose, { openPressed: true })
    expect(stage(session)).toBe('retract')
    const records = session.takeCastRecords()
    expect(records).toHaveLength(1)
    expect(records[0]!.outcome).toBe('cancelled')
    expect(session.bobber).toBeNull()
    run(session, pose, T.stages.retract + 0.05)
    expect(stage(session)).toBe('stow')
  })

  it('does not interrupt a fish that is already on the line', () => {
    const { session, freighter } = setup({ candidates: (f) => [awayFrom(f, f.cargo.boxes[0]!, 12)] })
    const pose = awayFrom(freighter, freighter.cargo.boxes[0]!, 12)
    run(session, pose, 0.1)
    press(session, pose, { actionPressed: true, action: true })
    press(session, pose, { actionPressed: true, action: true })
    for (let i = 0; i < 400 && !(session.snapshot() as { biting?: boolean }).biting; i++)
      press(session, pose, {})
    press(session, pose, { actionPressed: true, action: true })
    expect(session.snapshot()?.phase).toBe('reeling')
    press(session, pose, { openPressed: true, action: true })
    expect(session.snapshot()?.phase).toBe('reeling')
  })

  it('goes straight back to fishing after the card: one press of F casts with the rod', () => {
    const { session, freighter } = setup({ candidates: (f) => [awayFrom(f, f.cargo.boxes[0]!, 12)] })
    const pose = awayFrom(freighter, freighter.cargo.boxes[0]!, 12)
    run(session, pose, 0.1)
    press(session, pose, { openPressed: true })
    untilDocked(session, pose)
    press(session, pose, { openPressed: true })
    press(session, pose, { openPressed: true })
    expect(session.boxScene).toBeNull()
    press(session, pose, { actionPressed: true, action: true })
    expect(session.snapshot()?.phase).toBe('casting')
  })

  it('points the guide at the nearest box left in the water once the freighter has gone', () => {
    const { session, freighter } = setup()
    freighter.cargo.deck = 0
    const pose = { x: 0, z: -9, heading: 0, speed: 0 }
    run(session, pose, T.sailSeconds + 1)
    expect(freighter.visible).toBe(false)
    const target = session.guideTarget()
    expect(target).toMatchObject({ kind: 'freighter', emoji: '📦' })
    const nearest = [...freighter.cargo.available].sort(
      (a, b) => Math.hypot(a.x - pose.x, a.z - pose.z) - Math.hypot(b.x - pose.x, b.z - pose.z),
    )[0]!
    expect(target).toMatchObject({ x: nearest.x, z: nearest.z })
  })
})

describe('货轮边的鱼与暂停（规划 §12.4）', () => {
  it('pauses the freighter while the child fishes beside it, but not while hooking a box', () => {
    const { session, freighter } = setup({ still: false })
    const box = freighter.cargo.boxes[0]!
    const pose = awayFrom(freighter, box, 12)
    run(session, pose, 3)
    expect(freighter.velocity).toBeGreaterThan(0)
    press(session, pose, { openPressed: true })
    run(session, pose, T.stages.stow + T.stages.hook + 0.5)
    // 捞箱子不让货轮停（箱子已经和船分开了）。
    expect(freighter.velocity).toBeGreaterThan(0.5)
    session.cancel()
    // 在跟船钓点钓鱼：货轮停下来，掉箱计时照走。
    const spot = session.visibleSpots.find((one) => one.freighter)!
    const at = { x: spot.x, z: spot.z, heading: 0, speed: 0 }
    run(session, at, 0.1)
    // 钓点里 F 是抛竿。
    press(session, at, { actionPressed: true, action: true })
    press(session, at, { actionPressed: true, action: true })
    const timer = freighter.cargo.dropTimer
    run(session, at, 3)
    if (session.snapshot()?.phase === 'waiting' || session.snapshot()?.phase === 'reeling') {
      expect(freighter.velocity).toBeLessThan(0.3)
      expect(freighter.cargo.dropTimer).toBeLessThan(timer)
    }
  })

  it('has fishing spots that follow the freighter, logged as zone `freighter`, with ship-following fish only', () => {
    const { session, freighter } = setup()
    run(session, { x: 0, z: 0, heading: 0, speed: 0 }, 0.1)
    const spots = session.visibleSpots.filter((spot) => spot.freighter)
    expect(spots.length).toBeGreaterThanOrEqual(2)
    const spot = spots[0]!
    const pose = { x: spot.x, z: spot.z, heading: 0, speed: 0 }
    run(session, pose, 0.1)
    // 在钓点里：F 是抛竿（旁边的箱子用空格 / Y 捞）。
    expect(['ready', 'box-ready']).toContain(session.snapshot()?.phase)
    expect(session.snapshot()).toMatchObject({ spotLabel: '货轮边' })
    const seen = new Set<string>()
    for (let i = 0; i < 40; i++) {
      press(session, pose, { actionPressed: true, action: true })
      press(session, pose, { actionPressed: true, action: true })
      press(session, pose, { cancelPressed: true })
      const [record] = session.takeCastRecords()
      expect(record?.zone).toBe('freighter')
      if (record?.speciesId) seen.add(record.speciesId)
      run(session, pose, 0.1)
    }
    const fish = [...seen].filter((id) => FISH_SPECIES.some((species) => species.id === id))
    expect(fish.length).toBeGreaterThan(0)
    for (const id of fish) expect(FREIGHTER_FISH[id], id).toBeGreaterThan(0)
    expect(freighter.spotPosition(0)).toEqual({ x: spots[0]!.x, z: spots[0]!.z })
  })
})

describe('本机存档：刷新接着走（第二轮）', () => {
  it('restores the freighter stock, floating boxes, pity and cooldown, and ignores garbage', () => {
    const { session, freighter } = setup()
    freighter.cargo.deck = 7
    const pose = awayFrom(freighter, freighter.cargo.boxes[0]!, 8)
    run(session, pose, 0.1)
    press(session, pose, { openPressed: true })
    untilDocked(session, pose)
    const saved = JSON.parse(JSON.stringify(session.saveBlindBox()))
    // 新开一局（刷新页面）。
    const fresh = new FishingSession([], seededRandom(5))
    const ship = new Freighter(route, seededRandom(6))
    fresh.freighter = ship
    fresh.restoreBlindBox(saved)
    fresh.setCollected(fifteenFish)
    run(fresh, pose, 0.1)
    expect(ship.cargo.phase).toBe('present')
    expect(ship.cargo.deck).toBe(7)
    expect(ship.cargo.inWater).toBe(freighter.cargo.inWater)
    // 冷却也接着算：刚开完一只，还不能再开。
    const snap = fresh.snapshot()
    if (snap?.phase === 'box-ready') expect(snap.cooldown).toBeGreaterThan(0)
    // 没有汽笛（不是新来的）。
    expect(fresh.takeHorns()).toEqual([])
    const garbage = new FishingSession([], seededRandom(5))
    garbage.freighter = new Freighter(route, seededRandom(6))
    for (const bad of [null, 42, { version: 9 }, { version: 1 }]) garbage.restoreBlindBox(bad)
    expect(garbage.freighter.cargo.phase).toBe('hidden')
  })
})

describe('跟船鱼只用现有鱼种（规划 §12.4）', () => {
  it('draws only from existing species, so the R1 regression and the silhouettes already cover them', () => {
    for (const id of Object.keys(FREIGHTER_FISH)) {
      const species = FISH_SPECIES.find((one) => one.id === id)
      expect(species, id).toBeDefined()
      expect(species!.zones.open + species!.zones.drop, id).toBeGreaterThan(0)
    }
  })
})

describe('钻井平台的直升机空投（规划 1.16.0）', () => {
  it('flies two sorties, drops one parcel on the second, and the guide arrow points at it once it has landed', () => {
    const { session, freighter } = setup()
    session.setTreasureProgress(40, [...TREASURES, ...CHART_PIECES].map((item) => item.id))
    const rig = session.groundSites.length
      ? session.groundSites.find((site) => site.ground.id === 'rig')!
      : { x: 79, z: -60 }
    const site = { x: rig.x, z: rig.z }
    session.rigHeli = new RigHelicopter({
      pad: { x: site.x + 6, y: 7.6, z: site.z + 7.6 },
      rig: site,
      rigClear: 16,
      random: seededRandom(4),
      tuning: { ...HELI_TUNING, firstFlightDelay: [0.1, 0.2], flightInterval: [0.5, 1] },
    })
    const pose = { x: site.x + 70, z: site.z - 70, heading: 0, speed: 0 }
    let crate: FloatingBox | undefined
    for (let t = 0; t < 400 && !crate; t += 0.1) {
      session.update(0.1, pose, IDLE)
      crate = freighter.cargo.boxes.find((box) => box.airdrop)
    }
    expect(crate).toBeDefined()
    // 第二趟才空投；下降中不能捞，也不指路。
    expect(session.rigHeli.state.position.y).toBeGreaterThan(7.6)
    expect(freighter.cargo.available).not.toContain(crate!)
    // 落水以后：能捞，目标条指向它。
    run(session, pose, T.airdropSeconds + 0.5)
    expect(freighter.cargo.available).toContain(crate!)
    expect(session.guideTarget()).toMatchObject({ kind: 'freighter', emoji: '🪂', x: crate!.x, z: crate!.z })
    // 水里有空投箱的时候，直升机不再放第二只。
    run(session, pose, 60)
    expect(freighter.cargo.boxes.filter((box) => box.airdrop && box.sinking === 0)).toHaveLength(1)
  })

  it('does nothing while the rig is not open', () => {
    const { session, freighter } = setup()
    session.rigHeli = new RigHelicopter({
      pad: { x: 0, y: 7, z: 0 },
      rig: { x: 0, z: 0 },
      rigClear: 16,
      random: seededRandom(4),
      tuning: { ...HELI_TUNING, firstFlightDelay: [0.1, 0.2], flightInterval: [0.5, 1] },
    })
    run(session, { x: 0, z: 0, heading: 0, speed: 0 }, 120)
    expect(session.rigHeli.visible).toBe(false)
    expect(freighter.cargo.boxes.some((box) => box.airdrop)).toBe(false)
  })
})

describe('海上发射台与回收舱（规划 1.16.0 R2、R3）', () => {
  const sites = groundSites(layout)
  const where = launchSite(sites)!
  const tuned = { firstDelay: [0.1, 0.2], interval: [1, 2] } as const

  it('stays closed until fifteen box toys are collected, then launches and drops a capsule', () => {
    const { session, freighter } = setup()
    session.launchPad = new LaunchPad(where, seededRandom(6), { ...LAUNCH_TUNING, ...tuned, countdownSeconds: 4, reloadSeconds: 8 })
    const pose = { x: where.x + 60, z: where.z - 40, heading: 0, speed: 0 }
    session.setCollectedToys(BOX_TOYS.slice(0, LAUNCH_UNLOCK_TOYS - 1).map((toy) => toy.id))
    run(session, pose, 20)
    expect(session.launchPad.visible).toBe(false)
    expect(session.launchPad.phase).toBe('idle')
    // 航天玩具不算数。
    session.setCollectedToys(['space-01', 'space-02'])
    run(session, pose, 5)
    expect(session.launchPad.visible).toBe(false)
    // 第十五件：开放，开始倒计时（汽笛响，目标条指向发射台）。
    session.setCollectedToys([BOX_TOYS[LAUNCH_UNLOCK_TOYS - 1]!.id])
    run(session, pose, 1)
    expect(session.launchPad.visible).toBe(true)
    expect(session.launchPad.phase).toBe('countdown')
    expect(session.takeHorns()).toContain('launch-warn')
    expect(session.guideTarget()).toMatchObject({ kind: 'ground', emoji: '🚀', x: where.x, z: where.z })
    // 一直飞到放下回收舱。
    let capsule: FloatingBox | undefined
    for (let t = 0; t < 60 && !capsule; t += 0.1) {
      session.update(0.1, pose, IDLE)
      capsule = freighter.cargo.boxes.find((box) => box.capsule)
    }
    expect(capsule).toBeDefined()
    expect(capsule!.airdrop).toBe(true)
    expect(capsule!.descent?.seconds).toBe(LAUNCH_TUNING.capsuleSeconds)
    // 不挡直升机的空投。
    expect(freighter.cargo.airdropAfloat).toBe(false)
  })

  it('tells the HUD the launch status and plays the countdown sounds in order (§4.4)', () => {
    const { session } = setup()
    const pose = { x: where.x + 60, z: where.z - 40, heading: 0, speed: 0 }
    expect(session.launchStatus()).toBeNull()
    session.launchPad = new LaunchPad(where, seededRandom(6), { ...LAUNCH_TUNING, firstDelay: [30, 30] })
    run(session, pose, 1)
    // 没开放：null。
    expect(session.launchStatus()).toBeNull()
    session.setCollectedToys(BOX_TOYS.slice(0, LAUNCH_UNLOCK_TOYS).map((toy) => toy.id))
    run(session, pose, 1)
    const waiting = session.launchStatus()!
    expect(waiting.phase).toBe('waiting')
    // 下一次发射的预估 = 还要等的 + 倒计时。
    expect(waiting.seconds!).toBeGreaterThan(LAUNCH_TUNING.countdownSeconds + 25)
    expect(waiting.seconds!).toBeLessThanOrEqual(LAUNCH_TUNING.countdownSeconds + 30)
    session.takeHorns()
    const horns: string[] = []
    const seen = new Set<string>()
    for (let t = 0; t < 60; t += 0.05) {
      session.update(0.05, pose, IDLE)
      horns.push(...session.takeHorns())
      const status = session.launchStatus()!
      seen.add(status.phase)
      if (status.phase === 'countdown') expect(status.seconds!).toBeLessThanOrEqual(LAUNCH_TUNING.countdownSeconds)
      if (status.phase === 'ignition' || status.phase === 'ascent') expect(status.seconds).toBeNull()
    }
    expect([...seen]).toEqual(expect.arrayContaining(['waiting', 'countdown', 'ignition', 'ascent']))
    const launch = horns.filter((horn) => horn.startsWith('launch-'))
    // T-20 警报、T-10 报时、T-9/T-8 嘀、T-7 隆隆 + 嘀、T-6…T-4 嘀、T-3 点火 + 急嘀、T-2/T-1 急嘀、T-0 升空。
    expect(launch).toEqual([
      'launch-warn',
      'launch-mark',
      'launch-tick',
      'launch-tick',
      'launch-rumble',
      'launch-tick',
      'launch-tick',
      'launch-tick',
      'launch-tick',
      'launch-ignite',
      'launch-tick-final',
      'launch-tick-final',
      'launch-tick-final',
      'launch-liftoff',
    ])
  })

  it('opens a capsule into a space toy, never an empty box', () => {
    const { session, freighter } = setup()
    const drop = freighter.cargo.airdrop({ x: where.x, y: 55, z: where.z }, { x: where.x + 20, z: where.z + 10 }, { capsule: true, seconds: 2 })!
    const pose0 = { x: drop.x + 14, z: drop.z, heading: 0, speed: 0 }
    run(session, pose0, 2.5)
    expect(freighter.cargo.available).toContain(drop)
    press(session, pose0, { openPressed: true })
    expect(session.boxScene?.box).toBe(drop)
    untilDocked(session, () => pose0)
    const opened = session.takeBoxOpenings()
    expect(opened).toHaveLength(1)
    expect(opened[0]!.series).toBe('space')
    expect(opened[0]!.id).toMatch(/^space-0[1-8]/)
    expect(opened[0]!.tier).not.toBe('empty')
  })
})
