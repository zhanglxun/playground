import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { seededRandom } from '../fishing/fishingSpots'
import { BLIND_BOX_TUNING, drawBox, drawCapsule, drawTier, type BoxLuck } from './blindBoxRules'
import { boxesToCollect, quantile, simulateCollection } from './blindBoxSimulation'
import {
  BOX_EGGS,
  BOX_TOYS,
  EGG_COLLECTION,
  FACTION_EMBLEMS,
  MECHA_PARTS,
  MECHA_ROBOTS,
  TOYS,
  TOY_COLLECTION,
} from './toyCatalog'
import { eggKit, toyKit, vehicleKit, VEHICLE_FORM_BUILDERS } from './toyModels'
import { CAR_NAMES, DINO_NAMES, ROBOT_NAMES } from './toyNames'

const hue = (hex: string) => {
  const hsl = { h: 0, s: 0, l: 0 }
  new THREE.Color(hex).getHSL(hsl)
  return hsl.h * 360
}

describe('玩具表（规划 1.15.0 B1 + 角色扩充）', () => {
  it('is built at full size: 84 transformer parts, 12 cars, 10 dinosaurs = 106 from boxes, plus 8 space toys from capsules', () => {
    expect(BOX_TOYS).toHaveLength(106)
    expect(TOYS).toHaveLength(114)
    const count = (series: string, tier?: string) =>
      TOYS.filter((toy) => toy.series === series && (!tier || toy.tier === tier)).length
    expect(count('mecha')).toBe(84)
    expect([count('car', 'common'), count('car', 'rare'), count('car', 'hidden')]).toEqual([6, 4, 2])
    expect([count('dino', 'common'), count('dino', 'rare'), count('dino', 'hidden')]).toEqual([5, 4, 1])
    expect(count('mecha', 'hidden')).toBe(0)
    expect([count('space', 'common'), count('space', 'rare'), count('space', 'hidden')]).toEqual([4, 3, 1])
  })

  it('never gives a space toy from an ordinary box, and a capsule always gives one', () => {
    const random = seededRandom(21)
    for (let i = 0; i < 3000; i++) {
      const draw = drawBox(random, { emptyStreak: 0 }, new Set())
      if (draw.kind === 'toy') expect(draw.toy.series).not.toBe('space')
    }
    const seen = new Set<string>()
    for (let i = 0; i < 3000; i++) {
      const draw = drawCapsule(random, seen)
      expect(draw.kind).toBe('toy')
      if (draw.kind === 'toy') {
        expect(draw.toy.series).toBe('space')
        seen.add(draw.toy.id)
      }
    }
    expect(seen.size).toBe(8)
  })

  it('uses stable, storable ids (collection_entries entry_id) that never repeat', () => {
    const ids = [...TOYS, ...BOX_EGGS].map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9-]{0,63}$/)
    expect(TOYS.map((toy) => toy.id)).toEqual(
      expect.arrayContaining(['mecha-1-head', 'mecha-6-legs', 'car-07', 'car-11-gold', 'dino-03', 'dino-10-gold']),
    )
    for (const toy of TOYS.filter((one) => one.tier === 'hidden')) expect(toy.id).toMatch(/-gold$/)
    for (const collection of [TOY_COLLECTION, EGG_COLLECTION])
      expect(collection).toMatch(/^[a-z][a-z0-9-]{0,31}$/)
    expect(BOX_EGGS.length).toBeGreaterThanOrEqual(4)
    expect(BOX_EGGS.length).toBeLessThanOrEqual(6)
  })

  it('gives every toy and egg a different name', () => {
    const names = [...TOYS, ...BOX_EGGS].map((item) => item.name)
    expect(new Set(names).size).toBe(names.length)
    expect(CAR_NAMES).toHaveLength(12)
    expect(DINO_NAMES).toHaveLength(10)
  })
})

describe('变形金刚：名字、阵营、配色、变形形态对得上（2026-11-06 用户硬要求）', () => {
  it('has 12 Autobots and 9 Decepticons, each with 4 parts and a unique name', () => {
    expect(MECHA_ROBOTS.filter((robot) => robot.faction === 'autobot')).toHaveLength(12)
    expect(MECHA_ROBOTS.filter((robot) => robot.faction === 'decepticon')).toHaveLength(9)
    expect(new Set(MECHA_ROBOTS.map((robot) => robot.robotName)).size).toBe(21)
    for (const robot of MECHA_ROBOTS)
      expect(TOYS.filter((toy) => toy.mecha?.robot === robot).map((toy) => toy.mecha!.part)).toEqual(
        MECHA_PARTS,
      )
  })

  it('matches each character to its classic faction and vehicle form', () => {
    const table = Object.fromEntries(
      MECHA_ROBOTS.map((robot) => [robot.robotName, [robot.faction, robot.vehicleForm]]),
    )
    expect(table).toEqual({
      擎天柱: ['autobot', 'truck'],
      大黄蜂: ['autobot', 'compact-car'],
      救护车: ['autobot', 'ambulance'],
      威震天: ['decepticon', 'tank'],
      红蜘蛛: ['decepticon', 'jet'],
      声波: ['decepticon', 'cassette'],
      闹翻天: ['decepticon', 'jet'],
      惊天雷: ['decepticon', 'jet'],
      震荡波: ['decepticon', 'laser-cannon'],
      粉碎: ['decepticon', 'muscle-car'],
      反弹球: ['decepticon', 'helicopter'],
      横炮: ['autobot', 'sports-car'],
      飞毛腿: ['autobot', 'super-car'],
      飞过山: ['autobot', 'hatchback'],
      钢索: ['autobot', 'mecha-trex'],
      闪电: ['decepticon', 'heavy-jet'],
      补天士: ['autobot', 'future-truck'],
      擎天圣: ['autobot', 'gorilla'],
      天火: ['autobot', 'space-jet'],
      铁渣: ['autobot', 'mecha-triceratops'],
      淤泥: ['autobot', 'mecha-bronto'],
    })
  })

  it('builds every vehicle form from the vehicleForm table, and different forms look different', () => {
    const sizes = new Map<string, string>()
    for (const robot of MECHA_ROBOTS) {
      expect(VEHICLE_FORM_BUILDERS[robot.vehicleForm], robot.robotName).toBeTypeOf('function')
      const geometry = vehicleKit(robot).build()
      expect(geometry.getAttribute('position').count).toBeGreaterThan(30)
      const size = geometry.boundingBox!.getSize(new THREE.Vector3())
      sizes.set(robot.vehicleForm, size.toArray().map((v) => v.toFixed(2)).join(','))
    }
    // 19 种变形形态的外形尺寸各不一样（不会是同一个模型换色）。
    expect(new Set(sizes.values()).size).toBe(19)
    // 战机比卡车扁而宽（翼展），机械雷龙比机械三角龙高：抽查两对。
    const jet = vehicleKit(MECHA_ROBOTS.find((robot) => robot.vehicleForm === 'jet')!).build()
    const truck = vehicleKit(MECHA_ROBOTS.find((robot) => robot.vehicleForm === 'truck')!).build()
    const jetSize = jet.boundingBox!.getSize(new THREE.Vector3())
    const truckSize = truck.boundingBox!.getSize(new THREE.Vector3())
    expect(jetSize.x).toBeGreaterThan(truckSize.x)
    expect(jetSize.y).toBeLessThan(truckSize.y)
    const bronto = vehicleKit(MECHA_ROBOTS.find((robot) => robot.vehicleForm === 'mecha-bronto')!).build()
    const trike = vehicleKit(MECHA_ROBOTS.find((robot) => robot.vehicleForm === 'mecha-triceratops')!).build()
    expect(bronto.boundingBox!.getSize(new THREE.Vector3()).y).toBeGreaterThan(
      trike.boundingBox!.getSize(new THREE.Vector3()).y,
    )
  })

  it('keeps faction emblems in faction colours: Autobots red, Decepticons purple', () => {
    const autobot = hue(FACTION_EMBLEMS.autobot)
    expect(autobot < 20 || autobot > 340).toBe(true)
    const decepticon = hue(FACTION_EMBLEMS.decepticon)
    expect(decepticon).toBeGreaterThan(250)
    expect(decepticon).toBeLessThan(300)
    // 每个零件模型上都有本阵营的徽记颜色，没有对方阵营的。
    const has = (geometry: THREE.BufferGeometry, hex: string) => {
      const target = new THREE.Color(hex)
      const colors = geometry.getAttribute('color')
      for (let i = 0; i < colors.count; i++)
        if (
          Math.abs(colors.getX(i) - target.r) + Math.abs(colors.getY(i) - target.g) + Math.abs(colors.getZ(i) - target.b) <
          1e-4
        )
          return true
      return false
    }
    for (const toy of TOYS.filter((one) => one.mecha && one.mecha.part !== 'arms' && one.mecha.part !== 'legs')) {
      const geometry = toyKit(toy).build()
      const own = FACTION_EMBLEMS[toy.mecha!.robot.faction]
      const other = FACTION_EMBLEMS[toy.mecha!.robot.faction === 'autobot' ? 'decepticon' : 'autobot']
      expect(has(geometry, own), toy.id).toBe(true)
      expect(has(geometry, other), toy.id).toBe(false)
    }
  })

  it('paints each character in its signature colours', () => {
    const named = (name: string) => MECHA_ROBOTS.find((robot) => robot.robotName === name)!.palette
    const near = (h: number, target: number, tolerance = 25) =>
      Math.min(Math.abs(h - target), 360 - Math.abs(h - target)) < tolerance
    expect(near(hue(named('擎天柱').primary), 0)).toBe(true) // 红
    expect(near(hue(named('擎天柱').secondary), 222)).toBe(true) // 蓝
    expect(near(hue(named('大黄蜂').primary), 50)).toBe(true) // 黄
    expect(new THREE.Color(named('大黄蜂').secondary).getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(0.2) // 黑
    expect(new THREE.Color(named('救护车').primary).getHSL({ h: 0, s: 0, l: 0 }).l).toBeGreaterThan(0.85) // 白
    expect(near(hue(named('救护车').secondary), 0)).toBe(true) // 红
    expect(near(hue(named('威震天').secondary), 270)).toBe(true) // 紫
    expect(near(hue(named('红蜘蛛').secondary), 0)).toBe(true) // 红
    expect(near(hue(named('声波').primary), 228)).toBe(true) // 深蓝
    expect(new THREE.Color(named('闹翻天').primary).getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(0.2) // 黑
    expect(near(hue(named('闹翻天').secondary), 270)).toBe(true) // 紫
    expect(near(hue(named('惊天雷').primary), 215)).toBe(true) // 蓝
    expect(near(hue(named('震荡波').primary), 270)).toBe(true) // 紫
    expect(near(hue(named('震荡波').trim), 50)).toBe(true) // 黄独眼
    expect(near(hue(named('粉碎').primary), 0)).toBe(true) // 红
    expect(near(hue(named('反弹球').primary), 215)).toBe(true) // 蓝
    expect(near(hue(named('横炮').primary), 0)).toBe(true) // 红
    expect(near(hue(named('飞毛腿').primary), 47)).toBe(true) // 黄
    expect(near(hue(named('飞过山').primary), 0)).toBe(true) // 红
    expect(near(hue(named('钢索').secondary), 45)).toBe(true) // 金胸
    expect(near(hue(named('闪电').secondary), 270)).toBe(true) // 紫
    expect(near(hue(named('补天士').primary), 0)).toBe(true) // 红
    expect(near(hue(named('补天士').accent), 46)).toBe(true) // 金尾翼
    expect(new THREE.Color(named('擎天圣').primary).getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(0.22) // 黑
    expect(new THREE.Color(named('天火').primary).getHSL({ h: 0, s: 0, l: 0 }).l).toBeGreaterThan(0.9) // 白
    expect(near(hue(named('铁渣').secondary), 0)).toBe(true) // 红胸
    expect(near(hue(named('淤泥').secondary), 45)).toBe(true) // 金胸颈
  })

  it('keeps every player-visible character name inside toyNames.ts only', () => {
    const collect = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) return collect(full)
        return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') && entry.name !== 'toyNames.ts'
          ? [full]
          : []
      })
    for (const file of collect(__dirname)) {
      const text = readFileSync(file, 'utf8')
      for (const name of [...ROBOT_NAMES, '变形金刚', '汽车人', '霸天虎'])
        expect(text.includes(name), `${file} 写死了「${name}」`).toBe(false)
    }
  })
})

describe('占位模型', () => {
  it('builds a small vertex-coloured model for every toy and egg', () => {
    for (const toy of TOYS) {
      const kit = toyKit(toy)
      expect(kit.triangles, toy.id).toBeGreaterThan(20)
      // 恐龙有专门的近景特征，最多同时展示一只；其余系列保持原有低模预算。
      expect(kit.triangles, toy.id).toBeLessThan(toy.dino ? 2500 : 900)
    }
    for (const egg of BOX_EGGS) expect(eggKit(egg).triangles, egg.id).toBeGreaterThan(10)
  })

  it('paints hidden toys gold', () => {
    for (const toy of TOYS.filter((one) => one.tier === 'hidden')) {
      const color = new THREE.Color(toy.palette.primary).getHSL({ h: 0, s: 0, l: 0 })
      expect(color.h * 360).toBeGreaterThan(35)
      expect(color.h * 360).toBeLessThan(55)
    }
  })
})

describe('开箱抽取（规划 §3.4）', () => {
  it('hits the configured odds over many boxes', () => {
    const random = seededRandom(7)
    const counts = { empty: 0, common: 0, rare: 0, hidden: 0 }
    const luck: BoxLuck = { emptyStreak: 0 }
    const n = 40_000
    for (let i = 0; i < n; i++) counts[drawTier(random(), { emptyStreak: 0 })]++
    expect(counts.empty / n).toBeCloseTo(0.3, 1)
    expect(counts.common / n).toBeCloseTo(0.4, 1)
    expect(counts.rare / n).toBeCloseTo(0.25, 1)
    expect(counts.hidden / n).toBeCloseTo(0.05, 1)
    expect(luck.emptyStreak).toBe(0)
  })

  it('never gives three empty boxes in a row', () => {
    const random = seededRandom(11)
    const luck: BoxLuck = { emptyStreak: 0 }
    let streak = 0,
      worst = 0
    for (let i = 0; i < 20_000; i++) {
      const draw = drawBox(random, luck, new Set())
      streak = draw.kind === 'empty' ? streak + 1 : 0
      worst = Math.max(worst, streak)
    }
    expect(worst).toBe(BLIND_BOX_TUNING.pityEmpty)
    // 保底到了：档位只在非空里抽。
    expect(drawTier(0, { emptyStreak: 2 })).toBe('common')
    expect(drawTier(0, { emptyStreak: 1 })).toBe('empty')
  })

  it('only hides gold versions in the car and dinosaur series', () => {
    const random = seededRandom(3)
    const series = new Set<string>()
    for (let i = 0; i < 20_000; i++) {
      const draw = drawBox(random, { emptyStreak: 0 }, new Set())
      if (draw.kind === 'toy' && draw.toy.tier === 'hidden') series.add(draw.toy.series)
    }
    expect([...series].sort()).toEqual(['car', 'dino'])
  })

  it('boosts toys the child does not have yet', () => {
    const owned = new Set(TOYS.filter((toy) => toy.series === 'car' && toy.tier === 'common').slice(1).map((toy) => toy.id))
    const missing = TOYS.find((toy) => toy.series === 'car' && toy.tier === 'common' && !owned.has(toy.id))!
    const random = seededRandom(5)
    let hits = 0,
      commonCars = 0
    for (let i = 0; i < 60_000; i++) {
      const draw = drawBox(random, { emptyStreak: 0 }, owned)
      if (draw.kind === 'toy' && draw.toy.series === 'car' && draw.toy.tier === 'common') {
        commonCars++
        if (draw.toy === missing) hits++
      }
    }
    // 6 辆普通赛车里 5 辆拿过：没拿过的那辆权重 ×3，占 3 / (5 + 3)。
    expect(hits / commonCars).toBeCloseTo(3 / 8, 1)
  })

  it('records toys in `toys` and eggs in `boxeggs`', () => {
    expect(TOY_COLLECTION).toBe('toys')
    expect(EGG_COLLECTION).toBe('boxeggs')
  })
})

describe('S0：集齐 106 件要多久（规划 §12.1）', () => {
  it('needs on the order of several hundred boxes with the freighter throttle', () => {
    const runs = Array.from({ length: 200 }, (_, i) => simulateCollection(seededRandom(1000 + i)))
    const boxes = runs.map((run) => run.boxes)
    const minutes = runs.map((run) => run.minutes)
    const unlimited = Array.from({ length: 400 }, (_, i) => boxesToCollect(seededRandom(5000 + i)))
    const summary = {
      boxesMedian: quantile(boxes, 0.5),
      boxesP10: quantile(boxes, 0.1),
      boxesP90: quantile(boxes, 0.9),
      minutesMedian: Math.round(quantile(minutes, 0.5)),
      minutesP10: Math.round(quantile(minutes, 0.1)),
      minutesP90: Math.round(quantile(minutes, 0.9)),
      restocksMedian: quantile(runs.map((run) => run.restocks), 0.5),
      unlimitedMedian: quantile(unlimited, 0.5),
    }
    console.info('S0', JSON.stringify(summary))
    // 约 15 只一趟（3 + 12），一趟约 29 分钟：箱数和分钟数的比例就该在 0.4～0.6 只/分钟。
    expect(summary.boxesMedian / summary.minutesMedian).toBeGreaterThan(0.4)
    expect(summary.boxesMedian / summary.minutesMedian).toBeLessThan(0.65)
    // 角色扩充到 21 台（106 件货轮盲盒）后，保持原随机规则下在数百至一千多只箱子内可集齐。
    expect(summary.boxesMedian).toBeGreaterThan(400)
    expect(summary.boxesMedian).toBeLessThan(1500)
  })

  it('an airdrop crate is never empty and leaves the empty-streak untouched', () => {
    for (const streak of [0, 1, 3]) {
      for (let i = 0; i < 400; i++) {
        const luck = { emptyStreak: streak }
        const draw = drawBox(seededRandom(i + 1), luck, new Set(), BLIND_BOX_TUNING, true)
        expect(draw.kind).toBe('toy')
        expect(luck.emptyStreak).toBe(streak)
      }
    }
  })
})
