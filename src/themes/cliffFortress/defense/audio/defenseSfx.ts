import { AUDIO_EFFECTS } from '../../../../audio/themeAudioCatalog'
import type { SynthEffect } from '../../../../audio/synthEffects'
import type { ActId, TierId, WeaponKind } from '../defenseData'
import type { DefenseEvent } from '../defenseSim'
import {
  hashString,
  loadSample,
  loopEffect,
  loopPcm,
  playVoice,
  VOICE_VARIANTS,
  voicePcm,
  voiceSeconds,
  type LoopHandle,
} from './defenseSounds'
import {
  allVoices,
  ALL_SAMPLES,
  ENEMY_FIRE,
  ENEMY_MATERIAL,
  EVENT_VOICES,
  FIRE,
  HORN,
  IMPACT,
  LOOPS,
  SINK,
  SINK_CLASS,
  STONE_IMPACT,
  TIER_MATERIAL,
  TOWER_DOWN,
  towerHitVoice,
  UI_VOICES,
  type ImpactTarget,
  type LoopId,
  type VoiceDef,
} from './defenseVoices'

/**
 * 崖岛海防的音效总线：模拟事件 → 声音（defenseVoices.ts 的设计表），逐帧驱动持续声。
 *
 * 电平：每条声音的 `level` 是默认音效音量（0.5）、听者正中时的目标峰值 dBFS；
 * AudioManager 合成通道的总音量 = 音效音量 × gain × 1.6，所以 gain = 10^(level/20) / 0.8。
 * 战斗音效走不加逐声压缩器的通道（保留爆裂与尾音的动态），由 AudioManager 的共享限幅器兜底。
 */
export interface SynthOptions {
  /** false：不经过逐声压缩器（仍经过共享限幅器）。 */
  compress?: boolean
}
export interface DefenseSfxHost {
  playSynth(effect: SynthEffect, gain?: number, options?: SynthOptions): boolean
  playEffect(src: string, gain?: number, rate?: number): boolean
  /** 当前音效音量（关掉音效时为 0）；持续声据此跟随音量设置。缺省视为 0.5。 */
  effectsLevel?(): number
}
export interface SfxPoint {
  x: number
  z: number
}
export interface SfxContext {
  /** 听者（镜头焦点）世界坐标。 */
  camera: SfxPoint
  /** World-space camera-right unit vector and audible range in world units. */
  right: SfxPoint
  range: number
  act: ActId
  /** Tower lookup includes positions for events that contain only padId. */
  towers: Readonly<Record<string, { tier: TierId; x: number; z: number }>>
}
export type SfxUnitKind =
  | 'rowboat'
  | 'motorboat'
  | 'steamship'
  | 'marine'
  | 'mothership'
  | 'escort'
  | 'patrolboat'
  | 'patrolcar'
export interface SfxUnit extends SfxPoint {
  id: string
  kind: SfxUnitKind
  /** 实际移动速度（世界单位/秒）；停着、靠岸、等待时为 0。 */
  speed: number
}
export interface SfxFrame extends SfxContext {
  units: readonly SfxUnit[]
  /** True during attacks; false during preparation/cruise. */
  combat: boolean
  /** 游戏暂停：移动声淡出。 */
  paused?: boolean
  /** false：不放海浪、海鸥、雷达（复审台单独试听用）。缺省 true。 */
  ambience?: boolean
}
export type SfxAction =
  'build' | 'upgrade' | 'repair' | 'demolish' | 'select' | 'sail' | 'boatCollect'
export interface DefenseSfx {
  onEvent(event: DefenseEvent, context: SfxContext): void
  /** dt is unscaled real seconds, including while the game is paused. */
  update(frame: SfxFrame, dt: number): void
  /** Optional player actions, which are not DefenseEvent. */
  onAction(action: SfxAction, context: SfxContext, position?: SfxPoint): void
  /** 停掉所有持续声（离开海防场景时调用；下一次 update 会按需重新起）。 */
  silence(): void
  dispose(): void
}

/** Null means the model has no firing sound; changing TierId requires updating this map. */
export const TIER_SFX: Record<TierId, VoiceDef | null> = {
  arrow: FIRE.arrow!,
  repeater: FIRE.repeater!,
  musket: FIRE.musket!,
  // 对空排铳：暂借火枪塔的枪声（1.18.3 R2 新增，待听评）。
  volley: FIRE.musket!,
  machinegun: FIRE.machinegun!,
  trebuchet: FIRE.trebuchet!,
  bronze: FIRE.bronze!,
  cannon: FIRE.cannon!,
  rocket: FIRE.rocket!,
  ballista: FIRE.ballista!,
  mortar: FIRE.mortar!,
  coastal: FIRE.coastal!,
  asm: FIRE.asm!,
  watch: FIRE.repeater!, // 瞭望弩台的对空弩：借连弩楼的弩机声（1.18.3 R2 起才有空中目标，届时再单独配）
  flak: FIRE.flak!,
  sam: FIRE.sam!,
  beacon: null,
  lamp: null,
  signal: null,
  radar: null,
  palisade: null,
  stonewall: null,
  bunker: FIRE.bunker!,
  fortress: FIRE.fortress!,
  shed: null,
  warehouse: null,
  logistics: null,
  pier: null,
  shipyard: null,
  portoffice: null,
  // 1.18.3 R3 火攻链：火矢台借弓弦声，猛火油柜借青铜炮，红热弹炉炮借岸防炮，燃烧火箭借火箭炮。
  // （待听评：这一组还没有专门的合成音。）
  firearrow: FIRE.arrow!,
  naphtha: FIRE.bronze!,
  hotshot: FIRE.cannon!,
  incendiary: FIRE.rocket!,
  // 1.18.3 R5：守备队营地与修理所本身不开火（士兵开火的声音按兵种走 `FIRE`，见 `eventCue` 的 shot）。
  militia: null,
  musketeers: null,
  mgsquad: null,
  workshop: null,
  engineers: null,
  sappercamp: null,
  // 1.18.3 R6：机场、直升机坪本身不开火（飞机开火走战斗艇同一套 shot 事件）。
  airstrip: null,
  helipad: null,
  // 指挥链不开火。
  horn: null,
  commandpost: null,
  opscenter: null,
}
const FALLBACK: Record<WeaponKind, VoiceDef> = {
  arrow: FIRE.arrow!,
  bolt: FIRE.ballista!,
  shell: FIRE.cannon!,
  bullet: FIRE.machinegun!,
}
/** 弹着按口径加减（dB）。 */
const CALIBER: Partial<Record<TierId, number>> = {
  bronze: -2,
  mortar: 1,
  coastal: 1,
  asm: 2,
  rocket: 0,
}

export interface Cue {
  key: string
  position?: SfxPoint
  voice?: VoiceDef
  /** 额外加减（dB）。 */
  boost?: number
  file?: string
  /** 文件音的相对增益（× FILE_GAIN_SCALE 交给 AudioManager.playEffect）。 */
  fileGain?: number
  fileRate?: number
}
const voice = (key: string, v: VoiceDef, position?: SfxPoint, boost = 0): Cue => ({
  key,
  voice: v,
  position,
  boost,
})
const file = (
  key: string,
  src: string,
  fileGain: number,
  fileRate = 1,
  position?: SfxPoint,
): Cue => ({ key, file: src, fileGain, fileRate, position })
export const FILE_GAIN_SCALE = 40

/** Exhaustive discriminated-union switch: a new sim event makes this file fail typecheck. */
export function eventCue(e: DefenseEvent, ctx: SfxContext): Cue | null {
  const at =
    'x' in e && typeof e.x === 'number' && 'z' in e && typeof e.z === 'number'
      ? { x: e.x, z: e.z }
      : undefined
  switch (e.type) {
    case 'shot': {
      // 1.18.3 R5：战斗艇开火的 padId 是它的码头（码头本身不开火，`TIER_SFX` 为 null）：按武器类别给声音。
      const tier = ctx.towers[e.padId]?.tier
      const sound = (tier ? TIER_SFX[tier] : null) ?? FALLBACK[e.weapon]
      return sound ? voice(`shot:${tier ?? e.weapon}`, sound, at) : null
    }
    case 'splash': {
      const target: ImpactTarget =
        e.target === 'water' || e.target === 'ground' ? e.target : ENEMY_MATERIAL[e.target]
      if (e.tier === 'trebuchet') {
        const t = target === 'flesh' ? 'ground' : target
        return voice(`stone:${t}`, STONE_IMPACT[t]!, at)
      }
      const table = IMPACT[e.weapon]
      const v = table[target] ?? table.water!
      return voice(`impact:${e.weapon}:${target}`, v, at, (e.tier && CALIBER[e.tier]) || 0)
    }
    case 'enemyShot':
      return voice(`enemy:${e.weapon}`, ENEMY_FIRE[e.weapon], at)
    case 'kill': {
      const cls = SINK_CLASS[e.kind]
      return voice(`sink:${cls}`, SINK[cls], at, e.kind === 'longboat' ? 1 : 0)
    }
    case 'landed':
      return voice('landed', EVENT_VOICES.landed, at)
    case 'raid':
      return e.hq ? voice('raidHq', EVENT_VOICES.raidHq, at) : voice('raid', EVENT_VOICES.raid, at)
    case 'towerHit': {
      const t = ctx.towers[e.padId]
      const material = t ? TIER_MATERIAL[t.tier] : 'stone'
      return voice(`towerHit:${material}:${e.cause}`, towerHitVoice(material, e.cause), t)
    }
    case 'towerDown': {
      const t = ctx.towers[e.padId]
      const material = t ? TIER_MATERIAL[t.tier] : 'stone'
      return voice(`towerDown:${material}`, TOWER_DOWN[material], t)
    }
    case 'commander':
      // 号角只在集结（进攻信号）时吹，与画面上的"海盗集结"提示同步。
      return e.phase === 'muster' ? voice(`horn:${e.act}`, HORN[e.act]) : null
    case 'launch':
      return e.role === 'scout'
        ? voice('launch:scout', EVENT_VOICES.launchScout, at)
        : voice('launch:assault', EVENT_VOICES.launchAssault, at)
    case 'tactic':
      return null
    // 1.18.3 R6 指挥链齐射：借本幕的号角声（待听评）。
    case 'salvo':
      return voice(`salvo:${ctx.act}`, HORN[ctx.act], at)
    case 'blast':
      return voice('blast', EVENT_VOICES.blast, at)
    // 1.18.3 R3：海障被砸坏——木头断裂与铁索崩开的闷响（暂借火船自爆声，待听评）。
    case 'obstacleBroken':
      return voice('obstacleBroken', EVENT_VOICES.blast, at, -4)
    // 1.18.3 R4：护卫舰的小舷炮轻一些，决战里母船的导弹借同一声（待听评）。
    case 'broadside':
      return voice(
        e.missile ? 'broadside:missile' : e.small ? 'broadside:small' : 'broadside',
        EVENT_VOICES.broadside,
        at,
        e.small ? -6 : e.missile ? -2 : 0,
      )
    // 1.18.3 R4.5：舷炮预备——借炮声的远处回声，压低 10 dB 当"装填、瞄准"（待听评）。
    case 'broadsideReady':
      return voice('broadsideReady', EVENT_VOICES.broadside, at, -10)
    // 1.18.3 R4.3：反舰导弹骚扰命中母船（借火船自爆声，待听评）。
    case 'harass':
      return voice('harass', EVENT_VOICES.blast, at, -3)
    // 1.18.3 R4：护卫舰 / 母船沉没（借大船沉没声，待听评）。
    // 1.18.3 R5：士兵阵亡借登陆兵倒地声、战斗艇被击沉借小船沉没声；自动重建借建造完成的提示音（都待听评）。
    case 'unitDown':
      return voice(`unitDown:${e.role}`, e.role === 'boat' ? SINK.light : SINK.marine, at, -2)
    case 'autoRebuild':
      return file('autoRebuild', AUDIO_EFFECTS.coin, 0.008, 0.8)
    case 'shipSunk':
      return voice(e.mother ? 'shipSunk:mother' : 'shipSunk', SINK.large, at, e.mother ? 3 : 0)
    case 'scout':
      return voice(
        `scout:${e.result}`,
        e.result === 'back' ? UI_VOICES.scoutBack : UI_VOICES.scoutLost,
      )
    case 'assaultClear':
      return file('assaultClear', AUDIO_EFFECTS.missionComplete, 0.017, 1)
    case 'actClear':
      return file('actClear', AUDIO_EFFECTS.missionComplete, 0.02, 0.9)
    case 'victory':
      return voice('victory', UI_VOICES.victory)
    case 'over':
      return voice('over', UI_VOICES.over)
    case 'income':
      return file(
        `income:${e.source}`,
        AUDIO_EFFECTS.coin,
        e.source === 'passive' ? 0.004 : e.source === 'pack' ? 0.01 : 0.015,
        e.source === 'salvage' ? 0.85 : 1,
        at,
      )
    case 'fled':
      // 临时借用出击的号子，压低 6 dB：海盗带着赃款掉头跑。等人耳评审再定专属音。
      return voice('fled', EVENT_VOICES.launchAssault, at, -6)
    case 'relief':
      // 村民集资开始时给一声轻轻的金币声；结束不响。
      return e.on ? file('relief', AUDIO_EFFECTS.coin, 0.008, 1) : null
    default: {
      const exhaustive: never = e
      return exhaustive
    }
  }
}

export function spatial(
  position: SfxPoint | undefined,
  ctx: SfxContext,
): { gain: number; pan: number; lowpass: number } {
  if (!position) return { gain: 1, pan: 0, lowpass: 20000 }
  const x = position.x - ctx.camera.x,
    z = position.z - ctx.camera.z
  const range = Math.max(1, ctx.range)
  const length = Math.hypot(ctx.right.x, ctx.right.z) || 1
  const d = Math.min(1, Math.hypot(x, z) / range)
  return {
    // 前 15% 半径内不衰减，之后按平方律到边缘归零。
    gain: d < 0.15 ? 1 : Math.pow(1 - (d - 0.15) / 0.85, 2),
    pan: Math.max(-1, Math.min(1, ((x * ctx.right.x + z * ctx.right.z) / (length * range)) * 1.6)),
    // 远处空气吸收高频：边缘约 1.5 kHz。
    lowpass: 1500 + 18500 * Math.pow(1 - d, 2),
  }
}

const UNIT_CHANNEL: Record<SfxUnitKind, { loop: LoopId; rate: number; channel: string }> = {
  rowboat: { loop: 'hull', rate: 1, channel: 'hull' },
  motorboat: { loop: 'outboard', rate: 1.12, channel: 'raider' },
  patrolboat: { loop: 'outboard', rate: 0.86, channel: 'patrol' },
  steamship: { loop: 'diesel', rate: 1, channel: 'diesel' },
  escort: { loop: 'diesel', rate: 0.92, channel: 'escort' },
  mothership: { loop: 'mothership', rate: 1, channel: 'mothership' },
  patrolcar: { loop: 'engine', rate: 1, channel: 'car' },
  marine: { loop: 'march', rate: 1, channel: 'march' },
}
const MAX_VOICES = 16
const dbToGain = (db: number) => Math.pow(10, db / 20) / 0.8
const wall = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

interface Channel {
  handle: LoopHandle | null
  startVolume: number
  retry: number
  idle: number
}

export function createDefenseSfx(host: DefenseSfxHost): DefenseSfx {
  let now = 0,
    serial = 0,
    disposed = false,
    preloaded = false,
    gullIndex = 0,
    gullTimer = 6,
    radarTimer = 0,
    lastUpdate = wall()
  let pending: { cue: Cue; context: SfxContext }[] = []
  const last = new Map<string, number>()
  const voices: number[] = []
  const channels = new Map<string, Channel>()
  const volume = () => (host.effectsLevel ? host.effectsLevel() : 0.5)
  // 预热：程序层第一次用到时要在主线程算 2–11 ms；平静期每帧花 ≤4 ms 把全部声音（含持续声）先算好，
  // 免得第一轮齐射时多条新声音挤在同一帧里卡顿。
  let sampleRate = 0
  const warmQueue: (() => void)[] = [
    ...Object.values(LOOPS).flatMap((d) =>
      'pcm' in d.source ? [() => void loopPcm(d.source as never, sampleRate)] : [],
    ),
    ...allVoices().flatMap((v) =>
      Array.from({ length: VOICE_VARIANTS }, (_, k) => () => void voicePcm(v, k, sampleRate)),
    ),
  ]
  const warm = () => {
    if (!sampleRate || !warmQueue.length) return
    const until = wall() + 4
    do warmQueue.shift()!()
    while (warmQueue.length && wall() < until)
  }

  const stopLoops = () => {
    for (const ch of channels.values()) ch.handle?.stop()
    channels.clear()
  }
  // 看门狗：控制器不再逐帧调用 update（切走场景、标签页隐藏、崩溃）时，持续声不能一直响。
  const watchdog =
    typeof setInterval !== 'undefined'
      ? setInterval(() => {
          if (wall() - lastUpdate > 500)
            for (const ch of channels.values()) ch.handle?.set(0, 0, 1, 2000)
        }, 250)
      : null

  const queue = (c: Cue | null, context: SfxContext) => {
    if (!disposed && c) pending.push({ cue: c, context })
  }
  const setChannel = (
    name: string,
    loop: LoopId,
    level: number,
    pan: number,
    rate: number,
    cutoff: number,
    dt: number,
  ) => {
    let ch = channels.get(name)
    if (!ch) {
      if (level <= 0) return
      channels.set(name, (ch = { handle: null, startVolume: 0, retry: 0, idle: 0 }))
    }
    ch.idle = level > 0 ? 0 : ch.idle + dt
    if (ch.idle > 4) {
      ch.handle?.stop()
      channels.delete(name)
      return
    }
    if (!ch.handle) {
      ch.retry -= dt
      if (ch.retry > 0 || level <= 0) return
      ch.retry = 1
      const v = volume()
      if (v <= 0) return
      const target = ch
      const ok = host.playSynth(
        loopEffect(`${name}:${loop}`, LOOPS[loop].source, (h) => {
          target.handle = h
          target.startVolume = v
        }),
        1,
        { compress: false },
      )
      if (!ok || !ch.handle) return
    }
    const v = volume()
    const amplitude = Math.pow(10, LOOPS[loop].level / 20) * level * (v / 0.5)
    ch.handle!.set(v > 0 ? amplitude / (ch.startVolume * 1.6) : 0, pan, rate, cutoff)
  }

  return {
    onEvent(e, context) {
      queue(eventCue(e, context), context)
      if (e.type === 'income' && e.source === 'salvage') {
        const position = e.x !== undefined && e.z !== undefined ? { x: e.x, z: e.z } : undefined
        queue(voice('salvage-water', UI_VOICES.salvageWater, position), context)
      }
    },
    onAction(action, context, position) {
      if (action === 'boatCollect')
        queue(voice('boatCollect', UI_VOICES.boatCollect, position), context)
      else if (action === 'select' || action === 'sail')
        queue(voice(action, UI_VOICES[action], position), context)
      else
        queue(
          file(
            `action:${action}`,
            AUDIO_EFFECTS.buildComplete,
            0.015,
            action === 'upgrade' ? 1.12 : action === 'demolish' ? 0.8 : 1,
            position,
          ),
          context,
        )
    },
    update(frame, dt) {
      if (disposed) return
      lastUpdate = wall()
      const elapsed = Number.isFinite(dt) ? Math.max(0, dt) : 0
      now += elapsed
      for (let i = voices.length - 1; i >= 0; i--) if (voices[i]! <= now) voices.splice(i, 1)
      if (!preloaded)
        preloaded = host.playSynth(
          (ctx) => {
            sampleRate = ctx.sampleRate
            for (const src of ALL_SAMPLES) loadSample(ctx, src)
          },
          0,
          { compress: false },
        )
      warm()

      // ---- 环境：海浪持续声、海鸥、雷达 ----
      const ambience = frame.ambience !== false
      setChannel('surf', 'surf', ambience ? (frame.combat ? 0.6 : 1) : 0, 0, 1, 9000, elapsed)
      gullTimer -= elapsed
      radarTimer -= elapsed
      if (!ambience) {
        // 不放环境声
      } else if (gullTimer <= 0) {
        if (!frame.combat) {
          const angle = 2.5 + gullIndex++ * 2.4
          queue(
            voice('gull', UI_VOICES.gull, {
              x: frame.camera.x + frame.range * 0.4 * Math.cos(angle),
              z: frame.camera.z + frame.range * 0.4 * Math.sin(angle),
            }),
            frame,
          )
        }
        gullTimer = 14 + (hashString(`gull${gullIndex}`) % 1300) / 100
      }
      if (ambience && radarTimer <= 0) {
        const radar = Object.values(frame.towers).find((tower) => tower.tier === 'radar')
        if (radar) queue(voice('radar', UI_VOICES.radar, radar), frame)
        radarTimer = 4
      }

      // ---- 移动：每类单位一条持续声，按距离加权合成音量 / 声像 / 速度 ----
      const acc = new Map<
        string,
        { loop: LoopId; rate: number; w: number; e: number; pan: number; speed: number; lp: number }
      >()
      for (const u of frame.units) {
        if (u.speed <= 0.05) continue
        const map = UNIT_CHANNEL[u.kind]
        const def = LOOPS[map.loop]
        const loc = spatial(u, frame)
        const s = Math.min(1, u.speed / def.ref)
        const g = loc.gain * Math.pow(s, 0.7)
        if (g <= 0) continue
        const a = acc.get(map.channel) ?? {
          loop: map.loop,
          rate: map.rate,
          w: 0,
          e: 0,
          pan: 0,
          speed: 0,
          lp: 0,
        }
        a.w += g
        a.e += g * g
        a.pan += g * loc.pan
        a.speed += g * s
        a.lp = Math.max(a.lp, loc.lowpass)
        acc.set(map.channel, a)
      }
      for (const name of [...new Set([...channels.keys(), ...acc.keys()])]) {
        if (name === 'surf') continue
        const a = acc.get(name)
        if (!a || frame.paused) {
          setChannel(name, 'hull', 0, 0, 1, 2000, elapsed)
          continue
        }
        const def = LOOPS[a.loop]
        const s = a.speed / a.w
        setChannel(
          name,
          a.loop,
          // 多个同类单位按能量叠加（√Σg²），上限 +3 dB。
          Math.min(1.4, Math.sqrt(a.e)),
          a.pan / a.w,
          a.rate * (def.rate[0] + (def.rate[1] - def.rate[0]) * s),
          Math.min(a.lp, def.cutoff[0] + (def.cutoff[1] - def.cutoff[0]) * s),
          elapsed,
        )
      }

      // ---- 一次性声音：按响度排序，限并发与同键 80ms 节流 ----
      const batch = pending
      pending = []
      const loudness = (c: Cue, ctx: SfxContext) =>
        (c.voice ? Math.pow(10, (c.voice.level + (c.boost ?? 0)) / 20) : c.fileGain! * 20) *
        spatial(c.position, ctx).gain
      batch.sort((a, b) => loudness(b.cue, b.context) - loudness(a.cue, a.context))
      for (const item of batch) {
        const c = item.cue,
          loc = spatial(c.position, item.context)
        if (
          voices.length >= MAX_VOICES ||
          loc.gain <= 0 ||
          now - (last.get(c.key) ?? -Infinity) < 0.08
        )
          continue
        const h = hashString(`${c.key}:${serial++}`),
          rate = 0.96 + (h % 801) / 10000,
          variation = 0.89 + ((h >>> 12) % 2301) / 10000
        let played: boolean, seconds: number
        if (c.voice) {
          seconds = voiceSeconds(c.voice)
          played = host.playSynth(
            playVoice(c.voice, {
              variant: (h >>> 20) % VOICE_VARIANTS,
              rate,
              pan: loc.pan,
              lowpass: loc.lowpass,
            }),
            Math.min(4, dbToGain(c.voice.level + (c.boost ?? 0)) * loc.gain * variation),
            { compress: false },
          )
        } else {
          seconds = 1.5
          played = host.playEffect(
            c.file!,
            Math.min(1, c.fileGain! * FILE_GAIN_SCALE * loc.gain * variation),
            c.fileRate! * rate,
          )
        }
        if (played) {
          last.set(c.key, now)
          // 长尾音只按前 1.2 秒占并发名额：尾巴可以叠，新开火不能被挡。
          voices.push(now + Math.min(seconds, 1.2))
        }
      }
    },
    silence() {
      stopLoops()
    },
    dispose() {
      disposed = true
      pending = []
      voices.length = 0
      last.clear()
      stopLoops()
      if (watchdog !== null) clearInterval(watchdog)
    },
  }
}
