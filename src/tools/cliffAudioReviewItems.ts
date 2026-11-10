import type { DefenseSfx, SfxAction, SfxFrame, SfxUnitKind } from '../themes/cliffFortress/defense/audio/defenseSfx'
import { TIER_SFX } from '../themes/cliffFortress/defense/audio/defenseSfx'
import {
  ENEMY_FIRE,
  EVENT_VOICES,
  HORN,
  IMPACT,
  LOOPS,
  SINK,
  STONE_IMPACT,
  TOWER_DOWN,
  towerHitVoice,
  UI_VOICES,
  type ImpactTarget,
  type LoopId,
} from '../themes/cliffFortress/defense/audio/defenseVoices'
import { ENEMIES, TIERS, type EnemyKind, type TierId, type WeaponKind } from '../themes/cliffFortress/defense/defenseData'
import type { DefenseEvent } from '../themes/cliffFortress/defense/defenseSim'

/** 复审台与离线渲染共用的条目表：每条都经真实的 createDefenseSfx 发声。 */
export interface ReviewItem {
  id: string
  title: string
  ideal: string
  method: string
  /** 战斗核心（开火、弹着、敌船、爆炸、工事、移动）。 */
  core: boolean
  tier?: TierId
  events?: { at: number; event: DefenseEvent; tier?: TierId }[]
  action?: SfxAction
  /** 持续声：一个按 ref 速度移动的单位（或无单位 = 只有海浪）。 */
  loop?: { unit?: SfxUnitKind; seconds: number; loop: LoopId }
  seconds: number
}
export interface ReviewSection {
  title: string
  items: ReviewItem[]
}

const WEAPON_NAME: Record<WeaponKind, string> = { arrow: '箭', bolt: '弩矢', bullet: '子弹', shell: '炮弹' }
const TARGET_NAME: Partial<Record<ImpactTarget, string>> = { wood: '木船', metal: '铁船', flesh: '登陆兵', water: '落水', ground: '落在岸上' }
const TARGET_KIND: Partial<Record<ImpactTarget, EnemyKind | 'water' | 'ground'>> = {
  wood: 'skiff',
  metal: 'gunboat',
  flesh: 'marine',
  water: 'water',
  ground: 'ground',
}
const at0 = (event: DefenseEvent, tier?: TierId) => [{ at: 0, event, tier }]

export function reviewSections(): ReviewSection[] {
  const sections: ReviewSection[] = []
  sections.push({
    title: '防御武器 · 开火',
    items: (Object.keys(TIER_SFX) as TierId[])
      .filter((t) => TIER_SFX[t])
      .map((tier) => ({
        id: `shot-${tier}`,
        title: `${TIERS[tier].name} · 开火`,
        ideal: TIER_SFX[tier]!.ideal,
        method: TIER_SFX[tier]!.method,
        core: true,
        tier,
        events: at0({ type: 'shot', padId: 'p', x: 0, y: 0, z: 0, weapon: TIERS[tier].weapon! }, tier),
        seconds: 2.5,
      })),
  })
  const impacts: ReviewItem[] = []
  for (const weapon of ['arrow', 'bolt', 'bullet', 'shell'] as const)
    for (const target of Object.keys(TARGET_NAME) as ImpactTarget[]) {
      const v = IMPACT[weapon][target]
      if (!v) continue
      impacts.push({
        id: `impact-${weapon}-${target}`,
        title: `${WEAPON_NAME[weapon]} · ${TARGET_NAME[target]}`,
        ideal: v.ideal,
        method: v.method,
        core: true,
        events: at0({ type: 'splash', x: 0, z: 0, weapon, hit: target !== 'water' && target !== 'ground', target: TARGET_KIND[target]!, tier: weapon === 'shell' ? 'cannon' : undefined }),
        seconds: 2.8,
      })
    }
  for (const target of Object.keys(STONE_IMPACT) as ImpactTarget[]) {
    const v = STONE_IMPACT[target]!
    impacts.push({ id: `impact-stone-${target}`, title: `投石机石弹 · ${TARGET_NAME[target]}`, ideal: v.ideal, method: v.method, core: true, events: at0({ type: 'splash', x: 0, z: 0, weapon: 'shell', hit: target !== 'water' && target !== 'ground', target: TARGET_KIND[target]!, tier: 'trebuchet' }), seconds: 2 })
  }
  sections.push({ title: '弹着 · 按目标材质', items: impacts })

  const enemy: ReviewItem[] = (['arrow', 'bolt', 'bullet', 'shell'] as const).map((weapon) => ({
    id: `enemy-${weapon}`,
    title: `敌方开火 · ${WEAPON_NAME[weapon]}`,
    ideal: ENEMY_FIRE[weapon].ideal,
    method: ENEMY_FIRE[weapon].method,
    core: true,
    events: at0({ type: 'enemyShot', x: 0, z: 0, weapon }),
    seconds: 2,
  }))
  const sinkKinds: [keyof typeof SINK, EnemyKind][] = [['small', 'skiff'], ['light', 'raider'], ['large', 'gunboat'], ['marine', 'marine']]
  for (const [cls, kind] of sinkKinds)
    enemy.push({ id: `sink-${cls}`, title: `${kind === 'marine' ? '击倒' : '击沉'} · ${ENEMIES[kind].name}${cls === 'small' ? '（划艇 / 弓船 / 火船）' : cls === 'large' ? '（武装渔船 / 运输船）' : ''}`, ideal: SINK[cls].ideal, method: SINK[cls].method, core: true, events: at0({ type: 'kill', x: 0, z: 0, kind, bounty: 1 }), seconds: 2.5 })
  const ev = (id: string, title: string, v: { ideal: string; method: string }, event: DefenseEvent, core = true): ReviewItem => ({ id, title, ideal: v.ideal, method: v.method, core, events: at0(event), seconds: 3 })
  enemy.push(
    ev('blast', '火船自爆', EVENT_VOICES.blast, { type: 'blast', x: 0, z: 0, padId: null, radius: 12 }),
    ev('broadside', '母船舷炮', EVENT_VOICES.broadside, { type: 'broadside', x: 0, z: 0, padId: 'p' }),
    ev('launch-assault', '母船放下进攻小船', EVENT_VOICES.launchAssault, { type: 'launch', x: 0, z: 0, kind: 'skiff', role: 'assault' }),
    ev('launch-scout', '母船放下侦察小艇', EVENT_VOICES.launchScout, { type: 'launch', x: 0, z: 0, kind: 'skiff', role: 'scout' }),
    ev('landed', '敌船冲上滩', EVENT_VOICES.landed, { type: 'landed', kind: 'skiff', x: 0, z: 0 }),
    ev('raid', '滩头洗劫', EVENT_VOICES.raid, { type: 'raid', kind: 'skiff', x: 0, z: 0, damage: 0, stolen: 5 }),
    ev('raid-hq', '登陆兵攻击总部', EVENT_VOICES.raidHq, { type: 'raid', kind: 'marine', x: 0, z: 0, damage: 5, stolen: 0, hq: true }),
  )
  sections.push({ title: '敌方 · 开火、击沉与行动', items: enemy })

  const works: ReviewItem[] = []
  const materialTier = { wood: 'palisade', stone: 'stonewall', concrete: 'bunker' } as const
  const materialName = { wood: '木结构', stone: '石砌', concrete: '混凝土' } as const
  for (const material of ['wood', 'stone', 'concrete'] as const) {
    for (const cause of ['arrow', 'bullet', 'shell', 'blast'] as const) {
      const v = towerHitVoice(material, cause)
      works.push({ id: `hit-${material}-${cause}`, title: `${materialName[material]}工事受击 · ${cause === 'blast' ? '火船波及' : WEAPON_NAME[cause]}`, ideal: v.ideal, method: v.method, core: true, events: at0({ type: 'towerHit', padId: 'p', cause }, materialTier[material]), tier: materialTier[material], seconds: 2 })
    }
    works.push({ id: `down-${material}`, title: `${materialName[material]}工事倒塌`, ideal: TOWER_DOWN[material].ideal, method: TOWER_DOWN[material].method, core: true, events: at0({ type: 'towerDown', padId: 'p' }, materialTier[material]), tier: materialTier[material], seconds: 3 })
  }
  sections.push({ title: '工事 · 受击与倒塌', items: works })

  const moves: [SfxUnitKind, LoopId, string][] = [
    ['rowboat', 'hull', '敌方木船航行'],
    ['motorboat', 'outboard', '快艇突袭艇航行'],
    ['steamship', 'diesel', '武装渔船 / 运输船航行'],
    ['mothership', 'mothership', '海盗母船航行'],
    ['patrolboat', 'outboard', '我方巡逻艇航行'],
    ['patrolcar', 'engine', '我方巡逻车行驶'],
    ['marine', 'march', '登陆兵行军'],
  ]
  sections.push({
    title: '移动与环境 · 持续声',
    items: [
      ...moves.map(([unit, loop, title]) => ({ id: `move-${unit}`, title, ideal: LOOPS[loop].ideal, method: LOOPS[loop].method, core: true, loop: { unit, seconds: 5, loop }, seconds: 5 })),
      { id: 'surf', title: '海浪（平静期）', ideal: LOOPS.surf.ideal, method: LOOPS.surf.method, core: false, loop: { seconds: 12, loop: 'surf' as const }, seconds: 12 },
    ],
  })

  sections.push({
    title: '提示、操作与环境点缀',
    items: [
      ...([1, 2, 3] as const).map((act) => ev(`horn-${act}`, `第 ${act} 幕集结号`, HORN[act], { type: 'commander', phase: 'muster', gate: null, act }, false)),
      ev('scout-back', '侦察船返航', UI_VOICES.scoutBack, { type: 'scout', result: 'back', gate: null }, false),
      ev('scout-lost', '侦察船被击沉', UI_VOICES.scoutLost, { type: 'scout', result: 'lost', gate: null }, false),
      ev('victory', '最终胜利', UI_VOICES.victory, { type: 'victory' }, false),
      ev('over', '失败', UI_VOICES.over, { type: 'over', act: 1 }, false),
      ev('assault-clear', '打退一次进攻', { ideal: '阶段性胜利提示。', method: '复用项目已有 mission-complete.mp3（正弦波原型素材，待替换）。' }, { type: 'assaultClear', act: 1, climax: false, reward: 1 }, false),
      ev('income', '金币进账', { ideal: '短促钱币声，不抢战斗声。', method: '复用项目已有 coin.mp3（正弦波原型素材，待替换）。' }, { type: 'income', source: 'pack', amount: 1 }, false),
      ev('salvage', '打捞进账（含水声）', UI_VOICES.salvageWater, { type: 'income', source: 'salvage', amount: 1, x: 0, z: 0 }, false),
      { id: 'action-build', title: '建造 / 升级 / 维修 / 拆除', ideal: '工具与施工的短声，四种操作应有区别。', method: '复用 build-complete.mp3（正弦波原型素材，四种操作只变速，待替换）。', core: false, action: 'build', seconds: 2 },
      // 第 1 轮（2026-11-10）没有列出、但游戏里会响的三条：
      { id: 'action-select', title: '选择炮位（第 2 轮新增）', ideal: UI_VOICES.select.ideal, method: UI_VOICES.select.method, core: false, action: 'select', seconds: 1 },
      { id: 'action-sail', title: '启航 · 开始本幕（第 2 轮新增）', ideal: UI_VOICES.sail.ideal, method: UI_VOICES.sail.method, core: false, action: 'sail', seconds: 1.2 },
      { id: 'radar', title: '雷达扫描（建了雷达站时每 4 秒；第 2 轮新增）', ideal: UI_VOICES.radar.ideal, method: UI_VOICES.radar.method, core: false, tier: 'radar', events: [], seconds: 1.2 },
      { id: 'action-boatCollect', title: '巡逻艇捞起战利品', ideal: UI_VOICES.boatCollect.ideal, method: UI_VOICES.boatCollect.method, core: false, action: 'boatCollect', seconds: 1.5 },
      { id: 'gull', title: '海鸥', ideal: UI_VOICES.gull.ideal, method: UI_VOICES.gull.method, core: false, events: [], seconds: 1.5 },
    ],
  })

  // 混战：同一时刻多武器开火、弹着、击沉，检验混音辨识度与削波。
  const fight: { at: number; event: DefenseEvent; tier?: TierId }[] = []
  const shot = (at: number, tier: TierId, x: number) => fight.push({ at, tier, event: { type: 'shot', padId: tier, x, y: 0, z: 0, weapon: TIERS[tier].weapon! } })
  for (let k = 0; k < 20; k++) shot(k * 0.2, 'machinegun', -30)
  for (let k = 0; k < 5; k++) shot(0.1 + k * 0.85, 'arrow', -10)
  for (let k = 0; k < 3; k++) shot(0.3 + k * 1.6, 'cannon', 25)
  shot(1.2, 'coastal', 40)
  shot(2.2, 'rocket', 0)
  for (let k = 0; k < 3; k++) fight.push({ at: 1.2 + k * 1.6, event: { type: 'splash', x: 30 + k * 10, z: 30, weapon: 'shell', hit: k === 1, target: k === 1 ? 'skiff' : 'water', tier: 'cannon' } })
  for (let k = 0; k < 8; k++) fight.push({ at: 0.5 + k * 0.45, event: { type: 'splash', x: -20, z: 20, weapon: 'bullet', hit: k % 3 === 0, target: k % 3 === 0 ? 'raider' : 'water' } })
  for (let k = 0; k < 4; k++) fight.push({ at: 0.4 + k * 0.9, event: { type: 'enemyShot', x: 10, z: 50, weapon: 'arrow' } })
  fight.push({ at: 2.6, event: { type: 'kill', x: 40, z: 30, kind: 'skiff', bounty: 1 } })
  fight.push({ at: 3.0, event: { type: 'broadside', x: -50, z: 60, padId: 'cannon' } })
  fight.push({ at: 3.4, event: { type: 'blast', x: 5, z: 25, padId: null, radius: 12 } })
  fight.push({ at: 3.45, event: { type: 'towerHit', padId: 'arrow', cause: 'blast' } })
  sections.push({
    title: '混战片段',
    items: [{ id: 'melee', title: '4 秒混战（机枪 ×20、箭塔 ×5、岸防炮 ×3、加农岸炮、火箭、弹着、击沉、舷炮、火船自爆）', ideal: '各武器在同时开火时仍能分辨；重炮与爆炸不被机枪淹没；不削波、不丢失关键声音；左右方位对应位置。', method: '真实总线回放一段脚本事件（机枪在左、炮在右）；与游戏内同一套并发上限与节流。', core: true, events: fight, seconds: 7 }],
  })
  return sections
}

/** 复审台/离线渲染用的听者帧：听者在原点，半径 160，未进入战斗（环境声用平静期电平）。 */
export function reviewFrame(item: ReviewItem): SfxFrame {
  const towers: Record<string, { tier: TierId; x: number; z: number }> = { p: { tier: item.tier ?? 'arrow', x: 0, z: 0 } }
  for (const e of item.events ?? []) if (e.tier && e.event.type === 'shot') towers[e.event.padId] = { tier: e.tier, x: e.event.x, z: e.event.z }
  if (item.id === 'melee') {
    towers.arrow = { tier: 'arrow', x: -10, z: 0 }
    towers.cannon = { tier: 'cannon', x: 25, z: 0 }
  }
  const ambience = item.id === 'surf' || item.id === 'gull' || item.id === 'radar'
  return { camera: { x: 0, z: 0 }, right: { x: 1, z: 0 }, range: 160, act: 1, towers, units: [], combat: item.id === 'melee', paused: false, ambience }
}

/**
 * 把一条条目推进到时刻 `t`（秒）：发出 (prev, t] 之间的事件、更新持续声单位，再调一次 update。
 * 复审台按显示帧调用，离线渲染按固定步长调用；两边走的是同一段代码。
 */
export function stepItem(bus: DefenseSfx, item: ReviewItem, frame: SfxFrame, prev: number, t: number): void {
  if (prev < 0) {
    if (item.id === 'gull') bus.update(frame, 7.5)
    if (item.action) bus.onAction(item.action, frame, { x: 0, z: 0 })
  }
  for (const e of item.events ?? []) if (e.at > prev && e.at <= t) bus.onEvent(e.event, frame)
  if (item.loop?.unit) {
    const ref = LOOPS[item.loop.loop].ref
    const on = t < item.loop.seconds - 1
    frame.units = [{ id: 'review', kind: item.loop.unit, x: 0, z: 0, speed: on ? ref : 0 }]
  }
  if (item.id === 'surf') frame.ambience = t < item.loop!.seconds - 1
  bus.update(frame, Math.max(0, t - Math.max(0, prev)))
}
