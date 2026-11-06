import { describe, expect, it } from 'vitest'
import type { FishingInput } from '../../shared/boatFishing'
import type { BoatPose } from '../../shared/boatNavigation'
import { ARCHIPELAGO_LAYOUT as layout } from '../archipelagoGeometry'
import { groundSites } from '../fishing/fishingGrounds'
import { FISH_SPECIES, FREIGHTER_FISH, FISHING_TUNING } from '../fishing/fishingRules'
import { FishingSession } from '../fishing/fishingSession'
import { seededRandom } from '../fishing/fishingSpots'
import { BLIND_BOX_TUNING as T } from './blindBoxRules'
import { Freighter } from './freighter'
import { freighterRoute } from './freighterRoute'
import { WATER_SLOTS, shipToWorld } from './freighterShape'

const route = freighterRoute(layout, groundSites(layout))
const IDLE: FishingInput = { action: false, actionPressed: false, cancelPressed: false }
const fifteenFish = FISH_SPECIES.slice(0, T.unlockFish).map((species) => species.id)

/** 一艘几乎不动的货轮（只在需要测漂移时用正常航速）。 */
function setup(options: { still?: boolean; candidates?: (f: Freighter) => { x: number; z: number }[] } = {}) {
  const freighter = new Freighter(
    route,
    seededRandom(2),
    options.still === false ? T : { ...T, loopSeconds: 1e9 },
  )
  // 先让货轮到场，再按它的位置摆钓点候选。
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

/** 浮箱位外侧 `out` 处（小艇停在这里，箱子在钩子够得着的地方）。 */
function besideSlot(freighter: Freighter, slot: number, out = 3.5): BoatPose {
  const local = WATER_SLOTS[slot]!
  const p = shipToWorld(freighter.pose, local.x + Math.sign(local.x) * out, local.z)
  return { x: p.x, z: p.z, heading: 0, speed: 0 }
}

function run(session: FishingSession, pose: BoatPose | (() => BoatPose), seconds: number, input: Partial<FishingInput> = {}) {
  for (let t = 0; t < seconds - 1e-9; t += 0.05)
    session.update(0.05, typeof pose === 'function' ? pose() : pose, { ...IDLE, ...input })
}
const press = (session: FishingSession, pose: BoatPose, input: Partial<FishingInput>) =>
  session.update(0.05, pose, { ...IDLE, ...input })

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

describe('开箱的状态机（规划 §12.4）', () => {
  it('casts the hook at the box, pulls it in, opens it, and records exactly one opening', () => {
    const { session, freighter } = setup()
    const pose = besideSlot(freighter, 0)
    run(session, pose, 0.2)
    expect(session.snapshot()).toMatchObject({ phase: 'box-ready', cooldown: 0, boxes: 3, deck: 12 })
    press(session, pose, { openPressed: true })
    expect(session.snapshot()).toMatchObject({ phase: 'box', stage: 'hook', reveal: null })
    expect(session.engaged).toBe(true)
    // 开箱时鱼线另一头在箱子上，没有浮标。
    expect(session.bobber).toBeNull()
    run(session, pose, T.stages.hook + 0.05)
    expect(session.snapshot()).toMatchObject({ phase: 'box', stage: 'pull' })
    expect(session.takeBoxOpenings()).toEqual([])
    run(session, pose, T.stages.pull)
    const opened = session.takeBoxOpenings()
    expect(opened).toHaveLength(1)
    // 开一只，水里就少一只。
    expect(freighter.cargo.boxes).toHaveLength(2)
    const snap = session.snapshot()
    expect(snap).toMatchObject({ phase: 'box', stage: 'shake', reveal: opened[0] })
    run(session, pose, T.stages.shake + T.stages.pop + T.stages.reveal + 0.1)
    expect(session.snapshot()).toMatchObject({ phase: 'box', stage: 'card' })
    expect(session.engaged).toBe(false)
    run(session, pose, T.stages.card + 0.2)
    expect(session.boxScene).toBeNull()
    expect(session.takeBoxOpenings()).toEqual([])
  })

  it('also opens with the fishing button when a box is in reach and no fishing spot is', () => {
    const { session, freighter } = setup()
    const pose = besideSlot(freighter, 0)
    run(session, pose, 0.1)
    press(session, pose, { actionPressed: true, action: true })
    expect(session.snapshot()).toMatchObject({ phase: 'box', stage: 'hook' })
  })

  it('does nothing when the open button is pressed during the cooldown, and never gets stuck', () => {
    const { session, freighter } = setup()
    const pose = besideSlot(freighter, 0)
    run(session, pose, 0.1)
    press(session, pose, { openPressed: true })
    run(session, pose, T.stages.hook + T.stages.pull + 0.1)
    expect(session.takeBoxOpenings()).toHaveLength(1)
    // 卡片阶段：冷却还没过，按开箱没反应。
    run(session, pose, T.stages.shake + T.stages.pop + T.stages.reveal + 0.1)
    expect(session.snapshot()).toMatchObject({ phase: 'box', stage: 'card' })
    expect((session.snapshot() as { boxReady?: boolean }).boxReady).toBeUndefined()
    // 卡片按 Q 不收（只是开船离开或者等它自己收）；开船离开 → 航行。
    run(session, { ...pose, speed: 2 }, 0.1)
    expect(session.snapshot()).toBeNull()
    // 冷却中停下来点开箱：面板显示倒计时，状态不动。
    const near = besideSlot(freighter, 1)
    run(session, near, 0.1)
    const waiting = session.snapshot()
    expect(waiting?.phase).toBe('box-ready')
    if (waiting?.phase === 'box-ready') {
      expect(waiting.cooldown).toBeGreaterThan(0)
      press(session, near, { openPressed: true })
      expect(session.snapshot()?.phase).toBe('box-ready')
      expect(session.engaged).toBe(false)
    }
    // 冷却一过，能开了。
    run(session, near, T.openCooldown)
    expect(session.snapshot()).toMatchObject({ phase: 'box-ready', cooldown: 0 })
    press(session, near, { openPressed: true })
    expect(session.snapshot()).toMatchObject({ phase: 'box', stage: 'hook' })
  })

  it('ignores the fishing button while the hook and box are on the line', () => {
    const { session, freighter } = setup()
    const pose = besideSlot(freighter, 0)
    run(session, pose, 0.1)
    press(session, pose, { openPressed: true })
    for (let i = 0; i < 10; i++) press(session, pose, { actionPressed: true, action: true, steer: 1 })
    expect(session.snapshot()).toMatchObject({ phase: 'box' })
    expect(session.takeCastRecords()).toEqual([])
    run(session, pose, T.stages.hook + T.stages.pull)
    expect(session.takeBoxOpenings()).toHaveLength(1)
  })

  it('gives the box back to the water when the boat is pushed away during the pull, or on Q', () => {
    for (const how of ['pushed', 'cancel', 'leave-game'] as const) {
      const { session, freighter } = setup()
      const pose = besideSlot(freighter, 0)
      run(session, pose, 0.1)
      press(session, pose, { openPressed: true })
      run(session, pose, T.stages.hook + 0.3)
      expect(session.snapshot()).toMatchObject({ phase: 'box', stage: 'pull' })
      if (how === 'pushed') run(session, { ...pose, x: pose.x + T.abortDistance + 1 }, 0.1)
      else if (how === 'cancel') press(session, pose, { cancelPressed: true })
      else session.cancel()
      expect(session.boxScene, how).toBeNull()
      expect(session.engaged, how).toBe(false)
      expect(session.takeBoxOpenings(), how).toEqual([])
      expect(freighter.cargo.boxes, how).toHaveLength(3)
      expect(freighter.cargo.available, how).toHaveLength(3)
      // 回来以后照样能开。
      run(session, pose, 0.1)
      press(session, pose, { openPressed: true })
      expect(session.snapshot(), how).toMatchObject({ phase: 'box', stage: 'hook' })
    }
  })

  it('reels the line in first when the open button is pressed while waiting for a bite', () => {
    // 钓点在第 4 个浮箱位（开局空着）外面：开始钓的时候旁边没有箱子。
    const { session, freighter } = setup({
      candidates: (f) => [besideSlot(f, 3)],
    })
    const pose = besideSlot(freighter, 3)
    run(session, pose, 0.1)
    expect(session.snapshot()?.phase).toBe('ready')
    press(session, pose, { actionPressed: true, action: true })
    expect(session.snapshot()?.phase).toBe('casting')
    press(session, pose, { actionPressed: true, action: true })
    expect(session.snapshot()?.phase).toBe('waiting')
    // 正等鱼的时候，甲板上掉下一只箱子，落在钩子够得着的地方。
    freighter.cargo.dropTimer = 0.01
    run(session, pose, 0.1)
    expect(freighter.cargo.boxes).toHaveLength(4)
    const waiting = session.snapshot()
    expect(waiting).toMatchObject({ phase: 'waiting', boxReady: true })
    // 等鱼时 F 是提竿，不会去开箱：这里按「开箱」。
    press(session, pose, { openPressed: true })
    expect(session.snapshot()).toMatchObject({ phase: 'box', stage: 'retract' })
    const records = session.takeCastRecords()
    expect(records).toHaveLength(1)
    expect(records[0]!.outcome).toBe('cancelled')
    // 收线时浮标已经不在了（不会残留在水里）。
    expect(session.bobber).toBeNull()
    run(session, pose, T.stages.retract + 0.05)
    expect(session.snapshot()).toMatchObject({ phase: 'box', stage: 'hook' })
  })

  it('does not interrupt a fish that is already on the line', () => {
    const { session, freighter } = setup({ candidates: (f) => [besideSlot(f, 3)] })
    const pose = besideSlot(freighter, 3)
    run(session, pose, 0.1)
    press(session, pose, { actionPressed: true, action: true })
    press(session, pose, { actionPressed: true, action: true })
    freighter.cargo.dropTimer = 0.01
    // 等到咬钩，提竿。
    for (let i = 0; i < 400 && !(session.snapshot() as { biting?: boolean }).biting; i++)
      press(session, pose, {})
    press(session, pose, { actionPressed: true, action: true })
    expect(session.snapshot()?.phase).toBe('reeling')
    press(session, pose, { openPressed: true, action: true })
    expect(session.snapshot()?.phase).toBe('reeling')
  })

  it('goes straight from the opened-box card to fishing with one press', () => {
    const { session, freighter } = setup({ candidates: (f) => [besideSlot(f, 0, 4)] })
    const pose = besideSlot(freighter, 0, 4)
    run(session, pose, 0.1)
    // 箱子和钓点都在：面板两个按钮都给。
    expect(session.snapshot()).toMatchObject({ phase: 'box-ready', cooldown: 0, spotLabel: '外海' })
    press(session, pose, { openPressed: true })
    run(session, pose, T.stages.hook + T.stages.pull + T.stages.shake + T.stages.pop + T.stages.reveal + 0.2)
    expect(session.snapshot()).toMatchObject({ phase: 'box', stage: 'card', spotLabel: '外海' })
    // 冷却中：F 就是抛竿。
    press(session, pose, { actionPressed: true, action: true })
    expect(session.snapshot()?.phase).toBe('casting')
    expect(session.boxScene).toBeNull()
  })
})

describe('货轮边的鱼与暂停（规划 §12.4）', () => {
  it('pauses the freighter while the child opens a box beside it; the drop timer keeps running', () => {
    const { session, freighter } = setup({ still: false })
    const follow = () => besideSlot(freighter, 0)
    run(session, follow, 3)
    expect(freighter.velocity).toBeGreaterThan(0)
    press(session, follow(), { openPressed: true })
    const anchor = follow()
    const timer = freighter.cargo.dropTimer
    run(session, anchor, T.stages.hook + T.stages.pull + T.stages.shake + T.stages.pop)
    expect(session.takeBoxOpenings()).toHaveLength(1)
    expect(freighter.velocity).toBeLessThan(0.15)
    expect(freighter.cargo.dropTimer).toBeLessThan(timer)
  })

  it('has fishing spots that follow the freighter, logged as zone `freighter`, with ship-following fish only', () => {
    const { session, freighter } = setup()
    run(session, { x: 0, z: 0, heading: 0, speed: 0 }, 0.1)
    const spots = session.visibleSpots.filter((spot) => spot.freighter)
    expect(spots.length).toBeGreaterThanOrEqual(2)
    // 挑一个旁边没有箱子的钓点（有箱子时 F 先开箱）。
    const spot = spots.find((one) =>
      freighter.cargo.boxes.every((box) => {
        const at = freighter.boxPosition(box)
        return Math.hypot(at.x - one.x, at.z - one.z) > T.boxReach + 1
      }),
    )!
    expect(spot).toBeDefined()
    const pose = { x: spot.x, z: spot.z, heading: 0, speed: 0 }
    expect(session.snapshot()).toBeNull()
    run(session, pose, 0.1)
    expect(session.snapshot()).toMatchObject({ phase: 'ready', spotLabel: '货轮边' })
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
    // 跟船钓点和货轮一起走：货轮挪了，钓点也挪。
    const index = spots.indexOf(spot)
    expect(freighter.spotPosition(index)).toEqual({ x: spot.x, z: spot.z })
    expect(FISHING_TUNING.readyDistance).toBeGreaterThan(0)
  })
})

describe('跟船鱼只用现有鱼种（规划 §12.4）', () => {
  it('draws only from existing species, so the R1 regression and the silhouettes already cover them', () => {
    for (const id of Object.keys(FREIGHTER_FISH)) {
      const species = FISH_SPECIES.find((one) => one.id === id)
      expect(species, id).toBeDefined()
      // 都是外海 / 断崖的鱼：水下剪影、举鱼模型都已经有了。
      expect(species!.zones.open + species!.zones.drop, id).toBeGreaterThan(0)
    }
  })
})
