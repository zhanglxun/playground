import type { EnemyKind, TierId, WeaponKind } from '../defenseData'
import {
  biquad,
  makeSeamless,
  rng,
  type BubblesLayer,
  type GrainsLayer,
  type Layer,
  type LoopSource,
  type ModesLayer,
  type NoiseLayer,
  type SampleLayer,
  type ToneLayer,
  type VoiceSpec,
} from './defenseSounds'

/**
 * 崖岛海防的声音设计表：游戏和复审台（cliff-fortress-audio-review.html）读的是同一份。
 *
 * 每条声音：`level` 是默认音效音量（0.5）、听者正中时的目标峰值 dBFS；`ideal` 是这件事
 * 理想上该听到什么；`method` 是当前怎么做出来的（录音素材 / 程序合成）。
 */
export interface VoiceDef extends VoiceSpec {
  level: number
  ideal: string
  method: string
}

const DIR = '/audio/effects/cliff-defense'
export const SAMPLES = {
  gunHeavy: `${DIR}/gun-heavy.mp3`,
  metalExplosion: `${DIR}/metal-explosion.mp3`,
  waterBlast: [1, 2, 3, 4].map((i) => `${DIR}/water-blast-${i}.mp3`),
  mothershipLoop: `${DIR}/mothership-loop.wav`,
} as const
export const ALL_SAMPLES: readonly string[] = [
  SAMPLES.gunHeavy,
  SAMPLES.metalExplosion,
  ...SAMPLES.waterBlast,
  SAMPLES.mothershipLoop,
]
const QUBODUP = 'qubodup《Tiny Naval Battle Sounds Set》v2（CC0）'

// ---- 层的简写 ----
type O<T> = Partial<Omit<T, 'kind' | 'gain'>>
const noise = (gain: number, decay: number, o: O<NoiseLayer> = {}): NoiseLayer => ({ kind: 'noise', gain, decay, ...o })
const tone = (gain: number, freq: number, decay: number, o: O<ToneLayer> = {}): ToneLayer => ({ kind: 'tone', gain, freq, decay, ...o })
const pluck = (gain: number, freq: number, decay: number, bright = 0.5, at = 0): Layer => ({ kind: 'pluck', gain, freq, decay, bright, at })
const modes = (gain: number, m: ModesLayer['modes'], o: O<ModesLayer> = {}): ModesLayer => ({ kind: 'modes', gain, modes: m, ...o })
const bubbles = (gain: number, count: number, spread: number, freq: readonly [number, number], o: O<BubblesLayer> = {}): BubblesLayer => ({ kind: 'bubbles', gain, count, spread, freq, ...o })
const grains = (gain: number, count: number, spread: number, freq: readonly [number, number], length: number, o: O<GrainsLayer> = {}): GrainsLayer => ({ kind: 'grains', gain, count, spread, freq, length, ...o })
const sample = (src: SampleLayer['src'], gain: number, o: O<SampleLayer> = {}): SampleLayer => ({ kind: 'sample', src, gain, ...o })

/** 材质的模态频率组：[Hz, 衰减秒数, 幅度]。 */
const scaleDecay = (m: ModesLayer['modes'], k: number): ModesLayer['modes'] => m.map(([f, d, a]) => [f, d * k, a] as const)
const WOOD = [[420, 0.09, 1], [1130, 0.05, 0.6], [2350, 0.03, 0.35], [3700, 0.02, 0.2]] as const
const WOOD_HEAVY = [[110, 0.25, 1], [260, 0.18, 0.7], [590, 0.1, 0.45], [1240, 0.06, 0.25]] as const
const STONE = [[180, 0.12, 1], [470, 0.08, 0.6], [1300, 0.04, 0.4], [3100, 0.02, 0.3]] as const
const CONCRETE = [[140, 0.08, 1], [390, 0.05, 0.6], [980, 0.03, 0.4]] as const
const METAL = [[340, 0.7, 0.6], [910, 0.5, 1], [1830, 0.35, 0.7], [2870, 0.25, 0.5], [4410, 0.15, 0.3]] as const
const METAL_SMALL = [[2300, 0.25, 1], [5200, 0.15, 0.6], [7900, 0.08, 0.3]] as const

export type Material = 'wood' | 'stone' | 'concrete' | 'metal' | 'flesh'
/** 工事材质：决定受击与倒塌声。 */
export const TIER_MATERIAL: Record<TierId, Exclude<Material, 'flesh' | 'metal'>> = {
  arrow: 'wood', repeater: 'wood', trebuchet: 'wood', ballista: 'wood', watch: 'wood', beacon: 'wood',
  palisade: 'wood', shed: 'wood', pier: 'wood', shipyard: 'wood',
  musket: 'stone', volley: 'stone', bronze: 'stone', cannon: 'stone', mortar: 'stone', coastal: 'stone', lamp: 'stone',
  signal: 'stone', stonewall: 'stone', warehouse: 'stone', portoffice: 'stone',
  machinegun: 'concrete', rocket: 'concrete', asm: 'concrete', flak: 'concrete', sam: 'concrete',
  radar: 'concrete', bunker: 'concrete', fortress: 'concrete', logistics: 'concrete',
  // 1.18.3 R3：火攻链（铁与火）。
  firearrow: 'wood', naphtha: 'wood', hotshot: 'stone', incendiary: 'concrete',
  // 1.18.3 R5：守备队营地、修理所。
  militia: 'wood', musketeers: 'stone', mgsquad: 'concrete', workshop: 'wood', engineers: 'stone', sappercamp: 'concrete',
  // 1.18.3 R6：航空队。
  airstrip: 'concrete', helipad: 'concrete',
  horn: 'wood', commandpost: 'stone', opscenter: 'concrete',
}
/** 敌方单位材质：决定被命中的声音。 */
export const ENEMY_MATERIAL: Record<EnemyKind, Material> = {
  skiff: 'wood', longboat: 'wood', fireship: 'wood', raider: 'metal', transport: 'metal', gunboat: 'metal', marine: 'flesh',
  // 1.18.3 R2：风筝、气球、臼炮船都是木与帆布（暂用木质受击声，待听评）。
  kite: 'wood', bomballoon: 'wood', bombketch: 'wood',
  // 1.18.3 R3：撞角船包铜、破障艇与烟幕船是木壳小艇。
  ram: 'metal', sapper: 'wood', smokeboat: 'wood',
  // 1.18.3 R5：登陆兵变种（盾兵、重装兵的受击暂借普通登陆兵的声音，待听评）。
  shieldman: 'flesh', engineer: 'flesh', heavy: 'flesh',
  // 1.18.3 R6：直升机、轰炸机是金属机身。
  gunheli: 'metal', seabomber: 'metal',
  lander: 'metal', rocketboat: 'metal',
}

// ---- 开火 ----
const mgRound = (at: number, heavy: number): Layer[] => [
  noise(0.8, 0.025, { at, filter: 'highpass', freq: 1600 - heavy * 300 }),
  noise(1, 0.07 + heavy * 0.03, { at, filter: 'lowpass', freq: 3500 - heavy * 900, freqEnd: 700 - heavy * 150 }),
  tone(0.6 + heavy * 0.2, 120 - heavy * 35, 0.07 + heavy * 0.03, { at, freqEnd: 55 - heavy * 10 }),
  modes(0.15, scaleDecay(METAL_SMALL, 0.16), { at: at + 0.03 }),
]

export const FIRE: Partial<Record<TierId, VoiceDef>> = {
  arrow: {
    level: -17,
    ideal: '弓弦释放的低沉"嘣"、弓臂轻磕，随即羽箭离弦的短促破空；干、短，不该有火药感。',
    method: '程序合成：Karplus–Strong 拨弦（92 Hz）+ 弦击腕噪声 + 带通扫频破空 + 木质模态。',
    layers: [
      pluck(0.8, 92, 0.18, 0.35),
      noise(0.5, 0.03, { filter: 'bandpass', freq: 1800, q: 1.2, attack: 0.001 }),
      noise(0.35, 0.25, { at: 0.02, filter: 'bandpass', freq: 900, freqEnd: 2600, q: 2, attack: 0.05 }),
      modes(0.25, scaleDecay(WOOD, 0.5)),
    ],
  },
  repeater: {
    level: -12,
    ideal: '连弩杠杆上弦的木机括"咔哒"、短棘轮声，接一次较亮的弩弦与破空。每发一个弹体只响一次。',
    method: '程序合成：木质模态 + 规则棘轮颗粒 + 拨弦（120 Hz）+ 破空。旧版每次 3 连音头与 1 发弹体不符，已改。',
    layers: [
      modes(0.7, WOOD, { strike: 0.004 }),
      grains(0.3, 3, 0.05, [1800, 3200], 0.01, { period: 0.018, q: 6 }),
      pluck(0.7, 120, 0.12, 0.45, 0.03),
      noise(0.3, 0.18, { at: 0.04, filter: 'bandpass', freq: 1100, freqEnd: 3000, q: 2, attack: 0.03 }),
    ],
  },
  ballista: {
    level: -13,
    ideal: '粗弩弦释放的沉重"嗡—嘣"、木架受冲击，重矢低沉破空。',
    method: '程序合成：低频拨弦（55 Hz）+ 重木模态 + 低通拍击 + 低频破空。',
    layers: [
      pluck(1, 55, 0.35, 0.3),
      modes(0.7, WOOD_HEAVY, { strike: 0.006 }),
      noise(0.5, 0.06, { filter: 'lowpass', freq: 900 }),
      noise(0.45, 0.45, { at: 0.03, filter: 'bandpass', freq: 400, freqEnd: 1300, q: 1.5, attack: 0.06 }),
    ],
  },
  trebuchet: {
    level: -12,
    ideal: '绳索甩出的呼啸、木梁吱嘎，抛臂撞上挡梁的沉闷巨响，巨石低频破空远去。',
    method: '程序合成：带通绳啸 + 粘滑颗粒（吱嘎）+ 低频重木模态（抛臂撞击）+ 暗噪破空。',
    layers: [
      noise(0.4, 0.3, { filter: 'bandpass', freq: 600, freqEnd: 1800, q: 1.5, attack: 0.08 }),
      grains(0.25, 25, 0.3, [500, 900], 0.008, { period: 0.012, q: 8 }),
      modes(1, [[70, 0.4, 1], [160, 0.3, 0.7], [330, 0.2, 0.4], [720, 0.1, 0.25]], { at: 0.12, strike: 0.01 }),
      noise(0.4, 0.6, { at: 0.15, filter: 'lowpass', freq: 500, attack: 0.15, color: 'brown' }),
    ],
  },
  musket: {
    level: -11,
    ideal: '燧发机"咔"、药池闪燃的嘶声，几十毫秒后黑火药主爆响，带崖壁回声与烟尾。',
    method: '程序合成：金属小模态（击锤）+ 带通闪燃 + 宽带爆响低通下扫 + 低频 + 延迟回声。无实录。',
    layers: [
      modes(0.35, scaleDecay(METAL_SMALL, 0.12), { strike: 0.002 }),
      noise(0.35, 0.04, { at: 0.015, filter: 'bandpass', freq: 2500, q: 1 }),
      noise(1, 0.28, { at: 0.045, filter: 'lowpass', freq: 7000, freqEnd: 900, attack: 0.0008 }),
      tone(0.7, 95, 0.18, { at: 0.045, freqEnd: 45 }),
      noise(0.22, 0.9, { at: 0.09, filter: 'lowpass', freq: 700, attack: 0.02 }),
      noise(0.18, 0.25, { at: 0.33, filter: 'lowpass', freq: 1600, freqEnd: 600, attack: 0.004 }),
    ],
  },
  machinegun: {
    level: -16,
    ideal: '近现代机枪的短点射：每发清脆枪口爆裂 + 胸腔低频，枪机金属撞击，点射尾响。连续开火时成稳定节奏。',
    method: '程序合成：每个事件 2 发（间隔 0.1 s；塔 0.2 s 一个事件 → 连续 10 发/秒），每发高通爆裂 + 低通爆响 + 低频 + 枪机金属。',
    layers: [...mgRound(0, 0), ...mgRound(0.1, 0), noise(0.25, 0.45, { at: 0.02, filter: 'lowpass', freq: 600, attack: 0.02 })],
  },
  bunker: {
    level: -14,
    ideal: '射孔里的步枪单发：清脆爆裂、短低频，混凝土小室的闷响共鸣。',
    method: '程序合成：高通爆裂 + 低通爆响 + 低频 + 混凝土模态（射孔共鸣）。旧版碉堡开火完全无声，已补上。',
    layers: [
      noise(0.9, 0.03, { filter: 'highpass', freq: 2000 }),
      noise(1, 0.2, { filter: 'lowpass', freq: 6000, freqEnd: 1000, attack: 0.0008 }),
      tone(0.6, 110, 0.12, { freqEnd: 50 }),
      modes(0.2, scaleDecay(CONCRETE, 0.8)),
      noise(0.2, 0.7, { at: 0.05, filter: 'lowpass', freq: 800, attack: 0.02 }),
    ],
  },
  fortress: {
    level: -15,
    ideal: '重机枪三连发：比机枪更低沉、更有份量，每发清晰。',
    method: '程序合成：每事件 3 发（间隔 0.085 s），加重版机枪发声单元。旧版堡垒开火完全无声，已补上。',
    layers: [...mgRound(0, 1), ...mgRound(0.085, 1), ...mgRound(0.17, 1), noise(0.3, 0.5, { at: 0.02, filter: 'lowpass', freq: 600, attack: 0.02 })],
  },
  bronze: {
    level: -9,
    ideal: '古代青铜炮：火门嘶声后黑火药闷爆，口径较小，硝烟低频尾音。',
    method: `录音 + 合成：${QUBODUP} 的炮声（变速 1.15，口径小一号）+ 火门嘶声 + 火药爆裂 + 低频 + 烟尾。`,
    layers: [
      noise(0.15, 0.05, { filter: 'highpass', freq: 3000, attack: 0.01 }),
      sample(SAMPLES.gunHeavy, 0.8, { at: 0.03, rate: 1.15 }),
      noise(0.6, 0.25, { at: 0.03, filter: 'lowpass', freq: 5000, freqEnd: 800 }),
      tone(0.5, 70, 0.3, { at: 0.03, freqEnd: 40 }),
      noise(0.25, 1.2, { at: 0.05, filter: 'lowpass', freq: 500, color: 'brown' }),
    ],
  },
  cannon: {
    level: -7,
    ideal: '火药岸防炮：强烈炮口爆响、地面震动的低频、沿崖壁的长回响。',
    method: `录音 + 合成：${QUBODUP} 的炮声（原速）+ 爆裂层 + 低频 + 暗噪尾音。`,
    layers: [
      noise(0.55, 0.3, { filter: 'lowpass', freq: 6000, freqEnd: 900 }),
      sample(SAMPLES.gunHeavy, 1),
      tone(0.6, 55, 0.45, { freqEnd: 35 }),
      noise(0.25, 1.6, { at: 0.05, filter: 'lowpass', freq: 400, color: 'brown' }),
    ],
  },
  mortar: {
    level: -9,
    ideal: '臼炮的"嗵"：短促深沉的发射闷响，几乎没有尖锐爆裂，炮管金属嗡鸣。',
    method: `合成为主：低频下扫 + 暗噪 + ${QUBODUP} 炮声（低通 700 Hz、只取 0.8 s）+ 管体模态。`,
    layers: [
      tone(1, 140, 0.28, { freqEnd: 48, attack: 0.003 }),
      noise(0.7, 0.35, { filter: 'lowpass', freq: 1200, freqEnd: 300, color: 'brown' }),
      sample(SAMPLES.gunHeavy, 0.5, { rate: 1.25, filter: 'lowpass', freq: 700, length: 0.8 }),
      modes(0.15, [[310, 0.5, 1], [760, 0.35, 0.4]]),
    ],
  },
  coastal: {
    level: -7,
    ideal: '长管重炮：全场最重的一声，强烈冲击与次低频，越过海面的回声长达两秒。',
    method: `录音 + 合成：${QUBODUP} 炮声（变速 0.86）+ 爆裂 + 42 Hz 次低频 + 长尾 + 0.45 s 后低通回声。`,
    layers: [
      sample(SAMPLES.gunHeavy, 1, { rate: 0.86 }),
      noise(0.6, 0.4, { filter: 'lowpass', freq: 5000, freqEnd: 700 }),
      tone(0.8, 42, 0.7, { freqEnd: 28 }),
      noise(0.3, 2.4, { at: 0.1, filter: 'lowpass', freq: 300, color: 'brown' }),
      sample(SAMPLES.gunHeavy, 0.22, { at: 0.45, rate: 0.8, filter: 'lowpass', freq: 500 }),
    ],
  },
  rocket: {
    level: -10,
    ideal: '火箭点火的爆裂，紧接持续的推进器轰鸣与嘶声，迅速远去变闷。',
    method: '程序合成：点火爆裂 + 带通推进器轰鸣（中心频率下滑模拟远去）+ 高频嘶声 + 低频隆隆。',
    layers: [
      noise(0.6, 0.05, { filter: 'bandpass', freq: 1500, q: 0.8 }),
      noise(1, 0.9, { filter: 'bandpass', freq: 1100, freqEnd: 700, q: 0.7, attack: 0.02, hold: 0.15 }),
      noise(0.35, 0.7, { filter: 'highpass', freq: 3500, freqEnd: 2000, attack: 0.02, hold: 0.1 }),
      noise(0.4, 1, { filter: 'lowpass', freq: 250, color: 'brown', attack: 0.03 }),
    ],
  },
  asm: {
    level: -9,
    ideal: '反舰导弹：助推器爆燃的重击，然后长时间的推进器轰鸣远去。',
    method: '程序合成：助推爆燃（低通噪声 + 低频）+ 长推进轰鸣 + 嘶声。',
    layers: [
      noise(0.8, 0.35, { filter: 'lowpass', freq: 3000, freqEnd: 500 }),
      tone(0.6, 80, 0.3, { freqEnd: 40 }),
      noise(1, 1.4, { filter: 'bandpass', freq: 900, freqEnd: 500, q: 0.6, attack: 0.05, hold: 0.4 }),
      noise(0.3, 1.2, { filter: 'highpass', freq: 3000, freqEnd: 1500, hold: 0.3 }),
    ],
  },
  flak: {
    level: -13,
    ideal: '高射炮单发：比机枪重的爆响，自动装填机构的金属撞击。',
    method: '程序合成：爆裂 + 爆响 + 低频 + 金属板模态（装填）。旧版 4 连音头与 1 发弹体不符，已改为 1 发。',
    layers: [
      noise(0.8, 0.04, { filter: 'highpass', freq: 1500 }),
      noise(1, 0.16, { filter: 'lowpass', freq: 4000, freqEnd: 700 }),
      tone(0.7, 90, 0.12, { freqEnd: 45 }),
      modes(0.25, scaleDecay(METAL, 0.2), { at: 0.12 }),
      noise(0.2, 0.6, { at: 0.02, filter: 'lowpass', freq: 600 }),
    ],
  },
  sam: {
    level: -11,
    ideal: '防空导弹：点火"砰"后高亢尖锐的推进嘶吼，迅速升空远去。',
    method: '程序合成：点火 + 上扫带通推进 + 高频嘶声。',
    layers: [
      noise(0.6, 0.04, { filter: 'bandpass', freq: 2000 }),
      noise(1, 0.7, { filter: 'bandpass', freq: 1600, freqEnd: 2400, q: 0.8, attack: 0.01, hold: 0.1 }),
      noise(0.4, 0.6, { filter: 'highpass', freq: 4000, hold: 0.1 }),
    ],
  },
}

/** 敌方开火（都在海上，比我方远，偏闷）。 */
export const ENEMY_FIRE: Record<WeaponKind, VoiceDef> = {
  arrow: {
    level: -19,
    ideal: '划艇弓手放箭：远处弱弦声，飞来的箭破空最显著。',
    method: '程序合成：拨弦 + 破空。',
    layers: [pluck(0.6, 100, 0.14, 0.35), noise(0.6, 0.3, { at: 0.02, filter: 'bandpass', freq: 1000, freqEnd: 2400, q: 2, attack: 0.08 })],
  },
  bolt: {
    level: -17,
    ideal: '盾牌弓船的弩：比箭更沉的弦响与破空。',
    method: '程序合成：低频拨弦 + 低频破空。',
    layers: [pluck(0.8, 70, 0.2, 0.35), noise(0.5, 0.35, { at: 0.02, filter: 'bandpass', freq: 600, freqEnd: 1500, q: 1.5, attack: 0.06 })],
  },
  bullet: {
    level: -16,
    ideal: '快艇上的机枪点射：远处偏闷的两连发。',
    method: '程序合成：两发机枪发声单元（间隔 0.09 s）。',
    layers: [...mgRound(0, 0.3), ...mgRound(0.09, 0.3)],
  },
  shell: {
    level: -11,
    ideal: '武装渔船 / 运输船甲板炮：海上传来的炮声，比岸炮小、更闷。',
    method: `录音 + 合成：${QUBODUP} 炮声（变速 1.08、低通 1.8 kHz）+ 低频。`,
    layers: [sample(SAMPLES.gunHeavy, 1, { rate: 1.08, filter: 'lowpass', freq: 1800 }), tone(0.5, 60, 0.4, { freqEnd: 35 })],
  },
}

// ---- 弹着（splash）：武器 × 目标材质 / 落水 / 落地 ----
export type ImpactTarget = Material | 'water' | 'ground'
const shellBoom = (big: number): Layer[] => [
  noise(0.9, 0.8 + big * 0.3, { filter: 'lowpass', freq: 3000, freqEnd: 400 }),
  tone(0.8, 60, 0.5 + big * 0.2, { freqEnd: 30 }),
]
export const IMPACT: Record<WeaponKind, Partial<Record<ImpactTarget, VoiceDef>>> = {
  arrow: {
    wood: { level: -17, ideal: '箭扎进木船舷："笃"的一声。', method: '程序合成：木质模态 + 短低频。', layers: [modes(1, WOOD, { strike: 0.003 }), tone(0.4, 180, 0.06, { freqEnd: 120 })] },
    metal: { level: -19, ideal: '箭撞上铁皮：短促"叮"。', method: '程序合成：小金属模态。', layers: [modes(0.8, scaleDecay(METAL_SMALL, 0.5), { strike: 0.002 })] },
    flesh: { level: -20, ideal: '箭命中登陆兵：闷钝短促，不带血腥音效。', method: '程序合成：低通噪声 + 低频。', layers: [noise(1, 0.06, { filter: 'lowpass', freq: 600 }), tone(0.5, 140, 0.05, { freqEnd: 90 })] },
    water: { level: -20, ideal: '箭落水：小而清的"扑通"与水沫。', method: '程序合成：气泡模型（3 个）+ 高频水沫。', layers: [bubbles(0.8, 3, 0.05, [500, 1100]), noise(0.5, 0.12, { filter: 'highpass', freq: 2500, freqEnd: 1500 })] },
    ground: { level: -21, ideal: '箭扎进泥土：短闷"噗"。', method: '程序合成：低通噪声 + 细颗粒。', layers: [noise(1, 0.05, { filter: 'lowpass', freq: 1500 }), grains(0.4, 4, 0.04, [1500, 3500], 0.01)] },
  },
  bolt: {
    wood: { level: -14, ideal: '重矢砸穿船舷：沉重"咚"加木屑碎裂。', method: '程序合成：重木模态 + 木屑颗粒。', layers: [modes(1, WOOD_HEAVY, { strike: 0.006 }), grains(0.4, 6, 0.08, [1500, 4000], 0.012)] },
    metal: { level: -15, ideal: '重矢撞铁甲：沉"铛"。', method: '程序合成：金属板模态（短）。', layers: [modes(0.8, scaleDecay(METAL, 0.4), { strike: 0.004 })] },
    flesh: { level: -18, ideal: '重矢命中登陆兵：闷重一击。', method: '程序合成：低通噪声 + 低频。', layers: [noise(1, 0.08, { filter: 'lowpass', freq: 500 }), tone(0.6, 110, 0.07, { freqEnd: 70 })] },
    water: { level: -17, ideal: '重矢落水：较大的"嗵"、气泡与水花。', method: '程序合成：气泡（5 个）+ 水沫 + 低频入水。', layers: [bubbles(0.8, 5, 0.08, [300, 800]), noise(0.5, 0.25, { filter: 'highpass', freq: 1800 }), noise(0.5, 0.15, { filter: 'lowpass', freq: 500 })] },
    ground: { level: -18, ideal: '重矢扎地：闷响与土屑。', method: '程序合成：低通噪声 + 颗粒。', layers: [noise(1, 0.08, { filter: 'lowpass', freq: 1000 }), grains(0.4, 8, 0.1, [800, 2500], 0.015)] },
  },
  bullet: {
    wood: { level: -18, ideal: '子弹打进木头：尖细碎裂"啪"。', method: '程序合成：木屑颗粒 + 短木质模态。', layers: [grains(0.7, 3, 0.02, [2000, 5000], 0.008), modes(0.6, scaleDecay(WOOD, 0.5))] },
    metal: { level: -18, ideal: '子弹打在钢板上：跳弹"叮——啾"。', method: '程序合成：小金属模态 + 下滑哨音。', layers: [modes(0.6, METAL_SMALL, { strike: 0.002 }), tone(0.35, 3200, 0.25, { at: 0.01, freqEnd: 1800 })] },
    flesh: { level: -22, ideal: '子弹命中登陆兵：短闷声。', method: '程序合成：低通噪声。', layers: [noise(1, 0.05, { filter: 'lowpass', freq: 1200 }), grains(0.3, 3, 0.03, [1500, 3000], 0.01)] },
    water: { level: -21, ideal: '子弹入水："嗤"一声细水柱。', method: '程序合成：高通水沫 + 2 个小气泡。', layers: [noise(0.8, 0.08, { filter: 'highpass', freq: 3000, freqEnd: 2000 }), bubbles(0.4, 2, 0.03, [900, 1600])] },
    ground: { level: -22, ideal: '子弹打地：泥土飞溅的短"噗"。', method: '程序合成：低通噪声 + 颗粒。', layers: [noise(1, 0.05, { filter: 'lowpass', freq: 1200 }), grains(0.4, 4, 0.05, [1000, 3000], 0.01)] },
  },
  shell: {
    wood: {
      level: -12,
      eq: [[500, -6, 1]],
      ideal: '炮弹命中木船：爆炸、船板碎裂、木屑落水声。',
      method: '程序合成：爆炸（低通噪声下扫 + 低频）+ 重木模态 + 木屑颗粒 + 碎片落水。（2026-11-10 用户听评：太响、500 Hz 附近过多 → 整体 −4 dB，500 Hz −6 dB 峰值衰减。）',
      layers: [...shellBoom(0), modes(0.5, WOOD_HEAVY, { strike: 0.01 }), grains(0.45, 28, 0.6, [700, 3500], 0.02, { q: 3, front: 2.5 }), noise(0.25, 0.9, { at: 0.25, filter: 'bandpass', freq: 2000, q: 0.8, attack: 0.15 })],
    },
    metal: {
      level: -12,
      eq: [[500, -6, 1]],
      ideal: '炮弹命中铁甲船：金属爆炸、钢板变形、金属碎片。',
      method: `录音 + 合成：${QUBODUP} 金属爆炸 + 低频 + 金属碎片颗粒。（2026-11-10 用户听评：太响、500 Hz 附近过多 → 整体 −4 dB，500 Hz −6 dB 峰值衰减。）`,
      layers: [sample(SAMPLES.metalExplosion, 1), tone(0.6, 55, 0.5, { freqEnd: 30 }), grains(0.3, 14, 0.7, [1800, 5000], 0.05, { q: 10, front: 2 })],
    },
    flesh: {
      level: -9,
      ideal: '炮弹落在登陆兵中间：地面爆炸与泥土碎石落下。',
      method: '程序合成：爆炸 + 泥土颗粒。',
      layers: [...shellBoom(0.3), grains(0.35, 30, 1, [400, 2500], 0.02, { q: 2, front: 2 })],
    },
    water: {
      level: -9,
      ideal: '炮弹落水：水下闷响后水柱冲起又落回的哗啦声。',
      method: `录音：${QUBODUP} 水面爆炸（4 条不同录音轮换）+ 入水低频。`,
      layers: [sample(SAMPLES.waterBlast, 1), tone(0.5, 70, 0.25, { freqEnd: 35 })],
    },
    ground: {
      level: -9,
      ideal: '炮弹落在岸上：地面爆炸与泥土碎石落下。',
      method: '程序合成：爆炸 + 泥土颗粒。',
      layers: [...shellBoom(0.3), grains(0.35, 30, 1, [400, 2500], 0.02, { q: 2, front: 2 })],
    },
  },
}
/** 投石机的石弹不爆炸：撞击 / 入水。 */
export const STONE_IMPACT: Partial<Record<ImpactTarget, VoiceDef>> = {
  wood: { level: -9, ideal: '巨石砸碎船体：木结构断裂的巨响与碎屑。', method: '程序合成：低频重木模态 + 大量木屑颗粒 + 碎片落水。', layers: [modes(1, [[70, 0.4, 1], [150, 0.3, 0.8], [380, 0.2, 0.5], [900, 0.1, 0.3]], { strike: 0.015 }), grains(0.6, 40, 0.7, [500, 3000], 0.025, { q: 3, front: 2 }), noise(0.3, 0.9, { at: 0.2, filter: 'bandpass', freq: 2000, q: 0.8, attack: 0.15 })] },
  metal: { level: -10, ideal: '巨石砸在铁甲上：沉闷金属撞击。', method: '程序合成：金属板模态 + 低频。', layers: [modes(1, METAL, { strike: 0.012 }), tone(0.6, 60, 0.3, { freqEnd: 40 })] },
  water: { level: -10, ideal: '巨石入水：深沉"咕咚"、大水花与回落。', method: '程序合成：低频入水 + 大气泡群 + 水花噪声。', layers: [tone(0.8, 90, 0.25, { freqEnd: 45 }), noise(0.8, 0.5, { filter: 'lowpass', freq: 900, attack: 0.01 }), bubbles(0.6, 25, 0.5, [150, 600]), noise(0.4, 1, { at: 0.15, filter: 'bandpass', freq: 1800, q: 0.8, attack: 0.2 })] },
  ground: { level: -10, ideal: '巨石砸地：地面闷响与碎石。', method: '程序合成：低频 + 碎石颗粒。', layers: [tone(0.8, 70, 0.3, { freqEnd: 40 }), noise(0.8, 0.3, { filter: 'lowpass', freq: 800 }), grains(0.5, 25, 0.6, [300, 2000], 0.03)] },
}

// ---- 工事受击 / 倒塌 ----
type TowerMaterial = (typeof TIER_MATERIAL)[TierId]
const MATERIAL_MODES: Record<TowerMaterial, ModesLayer['modes']> = { wood: WOOD_HEAVY, stone: STONE, concrete: CONCRETE }
export type HitCause = WeaponKind | 'blast'
const towerHitCache = new Map<string, VoiceDef>()
/** 工事受击声（按材质 × 来袭弹种缓存，同一组合永远是同一个对象）。 */
export function towerHitVoice(material: TowerMaterial, cause: HitCause): VoiceDef {
  const key = `${material}:${cause}`
  let v = towerHitCache.get(key)
  if (!v) towerHitCache.set(key, (v = buildTowerHit(material, cause)))
  return v
}
function buildTowerHit(material: TowerMaterial, cause: HitCause): VoiceDef {
  const m = MATERIAL_MODES[material]
  const debris: readonly [number, number] = material === 'wood' ? [700, 3500] : [300, 2500]
  const name = { wood: '木结构', stone: '石砌', concrete: '混凝土' }[material]
  if (cause === 'arrow' || cause === 'bolt')
    return { level: cause === 'bolt' ? -15 : -18, ideal: `${cause === 'bolt' ? '重矢' : '箭'}打在${name}工事上：${material === 'wood' ? '扎进木头的"笃"' : '箭头撞石折断的脆响'}。`, method: '程序合成：材质模态 + 少量碎屑。', layers: [modes(1, scaleDecay(material === 'wood' ? WOOD : m, 0.6), { strike: 0.003 }), grains(0.3, 3, 0.05, [1500, 4000], 0.01)] }
  if (cause === 'bullet')
    return { level: -18, ideal: `子弹打在${name}工事上：${material === 'wood' ? '木屑飞溅' : '碎屑崩落、偶有跳弹'}。`, method: '程序合成：碎屑颗粒 + 短模态。', layers: [grains(0.8, 4, 0.03, debris, 0.01), modes(0.4, scaleDecay(m, 0.4))] }
  if (cause === 'blast')
    return { level: -14, ideal: `${name}工事被火船爆炸波及：结构受冲击的碎裂声（爆炸本身由火船声负责）。`, method: '程序合成：材质模态 + 碎屑颗粒。', layers: [modes(1, m, { strike: 0.01 }), grains(0.5, 20, 0.5, debris, 0.02, { front: 2 })] }
  return {
    level: -10,
    ideal: `炮弹命中${name}工事：爆炸加${material === 'wood' ? '木梁断裂' : '碎石崩落'}。`,
    method: '程序合成：爆炸 + 材质模态 + 碎屑颗粒。',
    layers: [...shellBoom(0), modes(0.6, m, { strike: 0.01 }), grains(0.45, 25, 0.7, debris, 0.02, { q: 3, front: 2 })],
  }
}
export const TOWER_DOWN: Record<TowerMaterial, VoiceDef> = {
  wood: { level: -9, ideal: '木结构工事倒塌：主梁断裂、吱嘎、木料接连砸地、尘土。', method: '程序合成：重木模态 + 粘滑吱嘎 + 低频木料撞击颗粒 + 木屑 + 尘土噪声。', layers: [modes(0.8, WOOD_HEAVY, { strike: 0.01 }), grains(0.3, 30, 0.4, [400, 900], 0.008, { period: 0.013, q: 8 }), grains(0.9, 10, 1.2, [90, 400], 0.08, { q: 3, front: 1.2 }), grains(0.4, 30, 1.4, [800, 3000], 0.02), noise(0.3, 1.5, { filter: 'lowpass', freq: 800, attack: 0.3 })] },
  stone: { level: -8, ideal: '石砌工事坍塌：开裂、低频轰隆、碎石大量滚落。', method: '程序合成：开裂噪声 + 暗噪轰隆 + 碎石颗粒 + 大石块颗粒。', layers: [noise(0.7, 0.4, { filter: 'lowpass', freq: 3000, freqEnd: 500 }), noise(0.9, 1.5, { filter: 'lowpass', freq: 200, color: 'brown', attack: 0.1, hold: 0.5 }), grains(0.5, 60, 1.6, [300, 2500], 0.03, { q: 2 }), grains(0.6, 8, 1.2, [80, 250], 0.12, { q: 2 })] },
  concrete: { level: -8, ideal: '混凝土工事崩塌：沉闷碎裂、大块混凝土砸地、钢筋金属声。', method: '程序合成：开裂噪声 + 暗噪轰隆 + 碎块颗粒 + 钢筋小金属模态。', layers: [noise(0.7, 0.35, { filter: 'lowpass', freq: 2200, freqEnd: 400 }), noise(1, 1.6, { filter: 'lowpass', freq: 180, color: 'brown', attack: 0.1, hold: 0.5 }), grains(0.5, 45, 1.5, [200, 1800], 0.03, { q: 2 }), modes(0.15, METAL_SMALL, { at: 0.6 })] },
}

// ---- 击沉（与 1.2 秒下沉动画同步）----
export const SINK: Record<'small' | 'light' | 'large' | 'marine', VoiceDef> = {
  small: { level: -9, ideal: '木船被击沉：船体断裂、木屑、灌水、气泡咕嘟，约 1.2 秒内沉没。', method: '程序合成：重木模态 + 木屑 + 水花 + 40 个气泡 + 低频水涌。', layers: [modes(0.7, WOOD_HEAVY, { strike: 0.008 }), grains(0.4, 14, 0.3, [800, 3000], 0.02), noise(0.6, 0.8, { at: 0.1, filter: 'highpass', freq: 1200, freqEnd: 600, attack: 0.03 }), bubbles(0.6, 40, 1.2, [150, 700], { front: 1.3 }), noise(0.4, 0.8, { filter: 'lowpass', freq: 500, color: 'brown', attack: 0.2, hold: 0.4 })] },
  light: { level: -8, ideal: '快艇被击沉：轻金属壳变形、翻覆、灌水。', method: '程序合成：短金属板模态 + 水花 + 气泡 + 水涌。', layers: [modes(0.6, scaleDecay(METAL, 0.35), { strike: 0.006 }), noise(0.6, 0.7, { at: 0.08, filter: 'highpass', freq: 1200, attack: 0.03 }), bubbles(0.6, 35, 1.2, [150, 600], { front: 1.3 }), noise(0.4, 0.8, { filter: 'lowpass', freq: 450, color: 'brown', attack: 0.2, hold: 0.4 })] },
  large: { level: -11, ideal: '铁船沉没：船体金属呻吟、大量水涌与气泡，比小船更长更沉。', method: '程序合成：低频粘滑颗粒（金属呻吟）+ 低频水涌 + 60 个大气泡 + 带通水流。', layers: [grains(0.5, 40, 0.8, [120, 300], 0.03, { period: 0.02, q: 12 }), noise(1, 1.6, { filter: 'lowpass', freq: 350, color: 'brown', attack: 0.15, hold: 0.8 }), bubbles(0.6, 60, 1.8, [80, 400], { front: 1.2 }), noise(0.4, 1, { filter: 'bandpass', freq: 700, q: 0.7, attack: 0.3, hold: 0.6 })] },
  marine: { level: -18, ideal: '登陆兵被击倒：倒地闷响和装备碰撞，不用人声。', method: '程序合成：低通倒地声 + 低频 + 装备金属颗粒。', layers: [noise(1, 0.1, { at: 0.05, filter: 'lowpass', freq: 400 }), tone(0.6, 90, 0.08, { at: 0.05, freqEnd: 60 }), grains(0.3, 6, 0.15, [2000, 4500], 0.02, { q: 8 })] },
}
export const SINK_CLASS: Record<EnemyKind, keyof typeof SINK> = {
  skiff: 'small', longboat: 'small', fireship: 'small', raider: 'light', transport: 'large', gunboat: 'large', marine: 'marine',
  kite: 'small', bomballoon: 'light', bombketch: 'large',
  // 1.18.3 R3：撞角船是铁壳大艇，破障艇与烟幕船是小木艇。
  ram: 'large', sapper: 'small', smokeboat: 'small',
  shieldman: 'marine', engineer: 'marine', heavy: 'marine',
  // 1.18.3 R6：被击落的飞机栽进海里，按轻金属快艇沉没（待听评）。
  gunheli: 'light', seabomber: 'light',
  lander: 'large', rocketboat: 'light',
}

// ---- 其他战斗事件 ----
export const EVENT_VOICES = {
  blast: { level: -13, eq: [[300, -6, 1]], ideal: '火船自爆：爆燃火球、冲击低频、船体碎片四溅、水面爆开，余火呼呼。', method: `录音 + 合成：${QUBODUP} 金属爆炸 + 水面爆炸 + 爆炸噪声 + 次低频 + 木屑 + 火焰呼啸。（2026-11-10 用户听评：太响、300 Hz 附近过多 → 整体 −4 dB，300 Hz −6 dB 峰值衰减。）`, layers: [sample(SAMPLES.metalExplosion, 0.7), sample(SAMPLES.waterBlast[1]!, 0.7, { at: 0.02 }), noise(0.8, 1.2, { filter: 'lowpass', freq: 2500, freqEnd: 250 }), tone(1, 45, 0.9, { freqEnd: 25 }), grains(0.4, 40, 1.3, [600, 3500], 0.02, { front: 2 }), noise(0.3, 1, { filter: 'bandpass', freq: 400, freqEnd: 1200, attack: 0.15 })] },
  broadside: { level: -8, ideal: '母船舷炮：海上传来的一声重炮，越过水面的回声。每次事件一发（与画面一团炮口火光、一发炮弹对应）。', method: `录音 + 合成：${QUBODUP} 炮声（变速 0.92、低通 2.5 kHz）+ 次低频 + 0.38 s 后水面回声。旧版 4 连音头与 1 发炮弹不符，已改。`, layers: [sample(SAMPLES.gunHeavy, 1, { rate: 0.92, filter: 'lowpass', freq: 2500 }), tone(0.7, 48, 0.6, { freqEnd: 30 }), sample(SAMPLES.gunHeavy, 0.25, { at: 0.38, rate: 0.88, filter: 'lowpass', freq: 500 })] },
  launchAssault: { level: -15, ideal: '母船放下进攻小船：绞盘棘轮、船体拍水、水花。', method: '程序合成：规则棘轮颗粒 + 拍水 + 气泡 + 水沫。', layers: [grains(0.4, 8, 0.4, [1500, 2800], 0.015, { period: 0.045, q: 10 }), noise(1, 0.15, { at: 0.4, filter: 'lowpass', freq: 900 }), bubbles(0.5, 12, 0.3, [250, 900], { at: 0.4 }), noise(0.4, 0.4, { at: 0.4, filter: 'highpass', freq: 1500 })] },
  launchScout: { level: -18, ideal: '放下侦察小艇：更轻更快的绞盘与入水。', method: '程序合成：短棘轮 + 轻拍水 + 气泡。', layers: [grains(0.4, 5, 0.25, [1800, 3200], 0.012, { period: 0.04, q: 10 }), noise(0.8, 0.1, { at: 0.25, filter: 'lowpass', freq: 1200 }), bubbles(0.5, 6, 0.2, [400, 1100], { at: 0.25 })] },
  landed: { level: -13, ideal: '船冲上滩：船底擦过砂石的摩擦、木船体闷响。', method: '程序合成：密集砂石颗粒 + 暗噪摩擦 + 重木模态。', layers: [grains(0.7, 50, 0.6, [250, 1200], 0.03, { q: 1.5 }), noise(0.6, 0.4, { filter: 'lowpass', freq: 700, color: 'brown', attack: 0.05, hold: 0.25 }), modes(0.5, WOOD_HEAVY, { at: 0.05 })] },
  raid: { level: -16, ideal: '海盗在滩头洗劫：撬箱的木头碎裂、钱币哗啦。', method: '程序合成：小木模态（撬箱）+ 高 Q 金属颗粒（钱币）。', layers: [modes(0.6, WOOD, { strike: 0.004 }), grains(0.6, 8, 0.4, [3500, 6500], 0.05, { q: 25, at: 0.08 })] },
  raidHq: { level: -12, ideal: '登陆兵攻击总部：撞门的沉重木头闷响与金属门闩撞击。', method: '程序合成：两次重木模态 + 金属板模态。', layers: [modes(1, WOOD_HEAVY, { strike: 0.01 }), modes(0.4, scaleDecay(METAL, 0.6), { at: 0.15 }), modes(0.9, WOOD_HEAVY, { at: 0.32, strike: 0.01 })] },
} satisfies Record<string, VoiceDef>

const hornBreath = (f: number): Layer => noise(0.15, 0.5, { filter: 'bandpass', freq: f, q: 2, attack: 0.1, hold: 0.7 })
export const HORN: Record<1 | 2 | 3, VoiceDef> = {
  1: { level: -12, ideal: '第一幕：海盗吹响海螺，古朴的气声长音。', method: '程序合成：233 Hz 正弦 + 2、3 次谐波 + 颤音 + 带通气声。', layers: [tone(1, 233, 0.5, { attack: 0.12, hold: 0.7, vibrato: [5, 0.006] }), tone(0.35, 466, 0.5, { attack: 0.12, hold: 0.7, vibrato: [5, 0.006] }), tone(0.12, 699, 0.5, { attack: 0.12, hold: 0.7 }), hornBreath(1400)] },
  2: { level: -12, ideal: '第二幕：铜质战号，更粗更有威胁感。', method: '程序合成：147 + 220 Hz 锯齿波五度和声，低通 1.4 kHz，缓起。', layers: [tone(1, 147, 0.45, { wave: 'sawtooth', attack: 0.15, hold: 0.7, filter: 'lowpass', cutoff: 1400 }), tone(0.5, 220, 0.45, { wave: 'sawtooth', attack: 0.15, hold: 0.7, filter: 'lowpass', cutoff: 1400 }), hornBreath(900)] },
  3: { level: -16, ideal: '第三幕：母船汽笛，三音和弦的蒸汽长鸣。', method: '程序合成：185/233/277 Hz 锯齿和弦低通 2.5 kHz + 蒸汽带通噪声。', layers: [tone(1, 185, 0.4, { wave: 'sawtooth', attack: 0.08, hold: 0.9, filter: 'lowpass', cutoff: 2500 }), tone(0.8, 233, 0.4, { wave: 'sawtooth', attack: 0.08, hold: 0.9, filter: 'lowpass', cutoff: 2500 }), tone(0.6, 277, 0.4, { wave: 'sawtooth', attack: 0.08, hold: 0.9, filter: 'lowpass', cutoff: 2500 }), noise(0.3, 0.4, { filter: 'bandpass', freq: 2500, attack: 0.08, hold: 0.9 })] },
}

const chime = (notes: readonly number[], gap: number): Layer[] => notes.map((f, i) => tone(1, f, 0.35, { at: i * gap, attack: 0.005 }))
export const UI_VOICES = {
  scoutBack: { level: -20, ideal: '侦察船返航：简短上行提示。', method: '程序合成：两个正弦音上行。', layers: chime([660, 880], 0.12) },
  scoutLost: { level: -20, ideal: '侦察船被击沉：简短下行提示。', method: '程序合成：两个正弦音下行。', layers: chime([520, 390], 0.12) },
  victory: { level: -16, ideal: '最终胜利：明亮上行和弦。', method: '程序合成：大三和弦琶音。', layers: chime([523, 659, 784, 1047], 0.11) },
  over: { level: -16, ideal: '失败：低沉下行。', method: '程序合成：下行三音。', layers: chime([392, 330, 262], 0.18) },
  select: { level: -24, ideal: '选择炮位：轻点。', method: '程序合成：短正弦。', layers: [tone(1, 760, 0.06)] },
  sail: { level: -22, ideal: '点“启航”开始本幕：短促提示加一点水声。', method: '程序合成：短正弦 + 气泡。', layers: [tone(1, 520, 0.08), bubbles(0.5, 4, 0.15, [400, 900])] },
  boatCollect: { level: -19, ideal: '巡逻艇捞起战利品：木箱磕船舷、出水哗啦。', method: '程序合成：木质模态 + 水沫 + 气泡。', layers: [modes(0.8, WOOD, { strike: 0.003 }), noise(0.5, 0.35, { at: 0.05, filter: 'highpass', freq: 1500 }), bubbles(0.4, 6, 0.25, [300, 900])] },
  salvageWater: { level: -22, ideal: '打捞进账附带的水声。', method: '程序合成：水沫 + 气泡。', layers: [noise(0.6, 0.35, { filter: 'highpass', freq: 1500 }), bubbles(0.5, 6, 0.25, [300, 900])] },
  radar: { level: -30, ideal: '雷达扫描：轻微电子提示。', method: '程序合成：正弦上扫。', layers: [tone(1, 840, 0.13, { freqEnd: 900 })] },
  gull: { level: -26, ideal: '远处海鸥两声叫。', method: '程序合成：带通锯齿波快速下滑 + 颤音，两声。', layers: [0, 0.35].map((at) => tone(1, 2400, 0.25, { at, wave: 'sawtooth', freqEnd: 1500, attack: 0.02, hold: 0.05, vibrato: [30, 0.02], filter: 'bandpass', cutoff: 1800, q: 2 })) },
} satisfies Record<string, VoiceDef>

// ---- 持续声 ----
export type LoopId = 'surf' | 'hull' | 'outboard' | 'diesel' | 'mothership' | 'engine' | 'march'
export interface LoopDef {
  source: LoopSource
  /** 速度为满值时、默认音量下的目标峰值 dBFS。 */
  level: number
  /** 速度满值（世界单位/秒）。 */
  ref: number
  /** 变速范围 [慢, 快]。 */
  rate: readonly [number, number]
  /** 低通范围 [慢, 快]。 */
  cutoff: readonly [number, number]
  ideal: string
  method: string
}

function pulseTrain(sr: number, seconds: number, hz: number, cutoff: number, seed: number): Float32Array {
  const x = new Float32Array(Math.round(sr * seconds))
  const rand = rng(seed)
  const step = sr / hz
  for (let p = 0; p < x.length; p += step * (0.96 + rand() * 0.08)) {
    const amp = 0.6 + rand() * 0.4
    const s0 = Math.floor(p)
    for (let i = 0; i < sr * 0.012 && s0 + i < x.length; i++) x[s0 + i] = x[s0 + i]! + amp * (rand() * 2 - 1) * Math.exp(-i / (sr * 0.003))
  }
  return biquad(x, sr, 'lowpass', cutoff, undefined, 1.2)
}
function noiseBed(sr: number, seconds: number, filter: 'lowpass' | 'highpass' | 'bandpass', freq: number, seed: number): Float32Array {
  const rand = rng(seed)
  const x = new Float32Array(Math.round(sr * seconds))
  for (let i = 0; i < x.length; i++) x[i] = rand() * 2 - 1
  return biquad(x, sr, filter, freq)
}
function mixNorm(parts: readonly (readonly [Float32Array, number])[], sr: number): Float32Array {
  const len = Math.min(...parts.map(([p]) => p.length))
  const out = new Float32Array(len)
  for (const [p, g] of parts) {
    let peak = 1e-9
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(p[i]!))
    for (let i = 0; i < len; i++) out[i] = out[i]! + (p[i]! / peak) * g
  }
  const seamless = makeSeamless(out, sr, 0.4)
  let peak = 1e-9
  for (const v of seamless) peak = Math.max(peak, Math.abs(v))
  for (let i = 0; i < seamless.length; i++) seamless[i] = seamless[i]! / peak
  return seamless
}
/** 慢速起伏（多个不相干的正弦叠加，0–1）。 */
function swell(len: number, sr: number, rates: readonly number[], seed: number): Float32Array {
  const rand = rng(seed)
  const phases = rates.map(() => rand() * Math.PI * 2)
  const e = new Float32Array(len)
  for (let i = 0; i < len; i++) {
    let v = 0
    rates.forEach((r, k) => (v += Math.sin((2 * Math.PI * r * i) / sr + phases[k]!)))
    e[i] = 0.5 + 0.5 * (v / rates.length)
  }
  return e
}
const shaped = (x: Float32Array, env: Float32Array, power = 1): Float32Array => x.map((v, i) => v * Math.pow(env[i]!, power))

export const LOOPS: Record<LoopId, LoopDef> = {
  surf: {
    level: -25, ref: 1, rate: [1, 1], cutoff: [9000, 9000],
    ideal: '岛周海浪：持续的低频涌动，浪峰处泡沫嘶声，起伏 5–10 秒，不应有明显循环点。',
    method: '程序合成（12 秒无缝循环）：暗噪床 + 随慢速起伏调制的低通涌浪 + 浪峰高频泡沫。旧版是每 1.1 秒重触发的短片段。',
    source: {
      pcm: (sr) => {
        const s = 12.4, len = Math.round(sr * s)
        const env = swell(len, sr, [1 / 6.2, 1 / 8.1, 1 / 12.4], 11)
        return mixNorm([[noiseBed(sr, s, 'lowpass', 180, 1), 0.35], [shaped(noiseBed(sr, s, 'lowpass', 700, 2), env, 2), 0.8], [shaped(noiseBed(sr, s, 'highpass', 2500, 3), env, 4), 0.35]], sr)
      },
    },
  },
  hull: {
    level: -20, ref: 6, rate: [0.9, 1.1], cutoff: [700, 2600],
    ideal: '敌方木船（划艇、弓船、火船）航行：船头破水与船舷拍水的持续声，越快越亮越响。',
    method: '程序合成（6 秒无缝循环）：低通水声随不规则拍水节奏起伏 + 带通船头破浪。',
    source: { pcm: (sr) => { const s = 6.4, len = Math.round(sr * s); const env = swell(len, sr, [0.7, 1.13, 1.9], 21); return mixNorm([[shaped(noiseBed(sr, s, 'lowpass', 600, 4), env, 1.5), 1], [shaped(noiseBed(sr, s, 'bandpass', 1200, 5), env, 3), 0.4]], sr) } },
  },
  outboard: {
    level: -19, ref: 8, rate: [0.8, 1.15], cutoff: [1200, 3500],
    ideal: '快艇 / 巡逻艇的舷外机：中频"嗡嗡"的单缸脉动，转速随航速变化，加船尾水声。',
    method: '程序合成（3 秒无缝循环）：42 Hz 点火脉冲串低通 1.2 kHz + 高通水声；变速 = 转速。',
    source: { pcm: (sr) => mixNorm([[pulseTrain(sr, 3.4, 42, 1200, 31), 1], [noiseBed(sr, 3.4, 'highpass', 1500, 6), 0.25]], sr) },
  },
  diesel: {
    level: -18, ref: 5, rate: [0.85, 1.1], cutoff: [500, 1400],
    ideal: '武装渔船 / 运输船 / 护卫舰：低沉的柴油机"突突"声与船体破浪。',
    method: '程序合成（4 秒无缝循环）：18 Hz 脉冲串低通 350 Hz + 低通水声。',
    source: { pcm: (sr) => mixNorm([[pulseTrain(sr, 4.4, 18, 350, 41), 1], [noiseBed(sr, 4.4, 'lowpass', 700, 7), 0.4]], sr) },
  },
  mothership: {
    level: -18, ref: 3, rate: [0.95, 1.02], cutoff: [1500, 6000],
    ideal: '海盗母船移动：大船机舱低频轰鸣与船体破浪，存在感强但不压过炮声。',
    method: `录音：${QUBODUP} 战舰航行环境声（交叉淡化为 9.4 秒无缝循环）。`,
    source: { src: SAMPLES.mothershipLoop },
  },
  engine: {
    level: -21, ref: 4, rate: [0.8, 1.2], cutoff: [500, 1200],
    ideal: '巡逻车：小型汽油机怠速到行驶的引擎声 + 轮胎碾过碎石。',
    method: '程序合成（3 秒无缝循环）：30 Hz 脉冲串低通 500 Hz + 暗噪胎噪。',
    source: { pcm: (sr) => mixNorm([[pulseTrain(sr, 3.4, 30, 500, 51), 1], [noiseBed(sr, 3.4, 'lowpass', 300, 8), 0.35]], sr) },
  },
  march: {
    level: -23, ref: 2, rate: [0.9, 1.1], cutoff: [2500, 5000],
    ideal: '登陆兵行军：一队人的杂沓脚步与装备轻碰。',
    method: '程序合成（4.4 秒无缝循环）：按 0.55 秒步伐节奏的低通脚步颗粒 + 高频装备颗粒。',
    source: {
      pcm: (sr) => {
        const s = 4.4 + 0.4, len = Math.round(sr * s), rand = rng(61)
        const steps = new Float32Array(len), gear = new Float32Array(len)
        for (let man = 0; man < 5; man++) {
          const off = rand() * 0.55
          for (let t = off; t < s; t += 0.55 * (0.97 + rand() * 0.06)) {
            const s0 = Math.floor(t * sr)
            for (let i = 0; i < sr * 0.05 && s0 + i < len; i++) steps[s0 + i] = steps[s0 + i]! + (rand() * 2 - 1) * Math.exp(-i / (sr * 0.012))
            if (rand() < 0.5) for (let i = 0; i < sr * 0.02 && s0 + i < len; i++) gear[s0 + i] = gear[s0 + i]! + (rand() * 2 - 1) * Math.exp(-i / (sr * 0.004))
          }
        }
        return mixNorm([[biquad(steps, sr, 'lowpass', 700), 1], [biquad(gear, sr, 'highpass', 3500), 0.25]], sr)
      },
    },
  },
}

/** 所有一次性声音（预热缓存用）。 */
export function allVoices(): VoiceDef[] {
  const list: VoiceDef[] = [
    ...Object.values(FIRE),
    ...Object.values(ENEMY_FIRE),
    ...Object.values(IMPACT).flatMap((t) => Object.values(t)),
    ...Object.values(STONE_IMPACT),
    ...Object.values(TOWER_DOWN),
    ...Object.values(SINK),
    ...Object.values(EVENT_VOICES),
    ...Object.values(HORN),
    ...Object.values(UI_VOICES),
  ].filter((v): v is VoiceDef => !!v)
  for (const material of ['wood', 'stone', 'concrete'] as const)
    for (const cause of ['arrow', 'bolt', 'bullet', 'shell', 'blast'] as const) list.push(towerHitVoice(material, cause))
  return list
}
