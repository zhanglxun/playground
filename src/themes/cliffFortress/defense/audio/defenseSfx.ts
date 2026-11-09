import { AUDIO_EFFECTS } from '../../../../audio/themeAudioCatalog'
import type { SynthEffect } from '../../../../audio/synthEffects'
import type { ActId, TierId, WeaponKind } from '../defenseData'
import type { DefenseEvent } from '../defenseSim'
import { synthSound, type SoundSpec } from './defenseSounds'

// Relative gain budget (before AudioManager's effects volume): shots .022–.030,
// impact .024, sinking .026, horn .024, blast .035, ambience .008–.012,
// economy/UI .010–.018. Twelve voices * .035 * 1.1 variation * 1.6 manager
// gain < 0.74, provided every synthesized voice and sample is peak-normalized <= 1.
// This budget is local to this bus; unrelated game audio can still mix with it.
export interface DefenseSfxHost {
  playSynth(effect: SynthEffect, gain?: number): boolean
  playEffect(src: string, gain?: number, rate?: number): boolean
}
export interface SfxPoint {
  x: number
  z: number
}
export interface SfxContext {
  camera: SfxPoint
  /** World-space camera-right unit vector and audible range in world units. */
  right: SfxPoint
  range: number
  act: ActId
  /** Tower lookup includes positions for events that contain only padId. */
  towers: Readonly<Record<string, { tier: TierId; x: number; z: number }>>
}
export interface SfxUnit extends SfxPoint {
  id: string
  kind: 'enemy' | 'mothership' | 'escort' | 'patrolboat' | 'patrolcar'
  speed: number
}
export interface SfxFrame extends SfxContext {
  units: readonly SfxUnit[]
  /** True during attacks; false during preparation/cruise. */
  combat: boolean
}
export interface DefenseSfx {
  onEvent(event: DefenseEvent, context: SfxContext): void
  /** dt is unscaled real seconds, including while the game is paused. */
  update(frame: SfxFrame, dt: number): void
  /** Optional player actions, which are not DefenseEvent. */
  onAction(
    action: 'build' | 'upgrade' | 'repair' | 'demolish' | 'select' | 'sail' | 'boatCollect',
    context: SfxContext,
    position?: SfxPoint,
  ): void
  dispose(): void
}

const tone = (
  frequency: number,
  duration: number,
  noise = 0,
  pulses = 1,
  wave: OscillatorType = 'triangle',
  endFrequency?: number,
): SoundSpec => ({ frequency, duration, noise, pulses, wave, endFrequency })
/** Null means the model has no firing sound; changing TierId requires updating this map. */
export const TIER_SFX: Record<TierId, SoundSpec | null> = {
  arrow: tone(440, 0.2, 0.12),
  repeater: tone(510, 0.3, 0.12, 3),
  musket: tone(180, 0.33, 0.65),
  machinegun: tone(250, 0.24, 0.55, 3, 'square'),
  trebuchet: tone(110, 0.65, 0.25, 2),
  bronze: tone(90, 0.52, 0.65),
  cannon: tone(125, 0.5, 0.75),
  rocket: tone(210, 0.72, 0.48, 1, 'sawtooth', 470),
  ballista: tone(160, 0.38, 0.25),
  mortar: tone(75, 0.7, 0.6),
  coastal: tone(64, 0.72, 0.75),
  asm: tone(260, 0.85, 0.45, 1, 'sawtooth', 650),
  watch: null,
  flak: tone(310, 0.33, 0.55, 4, 'square'),
  sam: tone(420, 0.62, 0.4, 1, 'sawtooth', 780),
  beacon: null,
  lamp: null,
  signal: null,
  radar: null,
  palisade: null,
  stonewall: null,
  bunker: null,
  fortress: null,
  shed: null,
  warehouse: null,
  logistics: null,
  pier: null,
  shipyard: null,
  portoffice: null,
}
const FALLBACK: Record<WeaponKind, SoundSpec> = {
  arrow: TIER_SFX.arrow!,
  bolt: TIER_SFX.ballista!,
  shell: TIER_SFX.cannon!,
  bullet: TIER_SFX.machinegun!,
}
const horn: Record<ActId, SoundSpec> = {
  1: tone(190, 1.1, 0.03, 1, 'sine', 230),
  2: tone(150, 1.1, 0.12, 2, 'sawtooth', 185),
  3: tone(95, 1.25, 0.03, 1, 'sawtooth', 100),
}
interface Cue {
  key: string
  gain: number
  duration: number
  position?: SfxPoint
  spec?: SoundSpec
  sample?: string
  rate?: number
}
const cue = (key: string, spec: SoundSpec, gain: number, position?: SfxPoint): Cue => ({
  key,
  spec,
  gain,
  duration: spec.duration + 0.04,
  position,
})
const sample = (key: string, src: string, gain: number, rate = 1, position?: SfxPoint): Cue => ({
  key,
  sample: src,
  gain,
  duration: 1.5,
  rate,
  position,
})

/** Exhaustive discriminated-union switch: a new sim event makes this file fail typecheck. */
export function eventCue(e: DefenseEvent, ctx: SfxContext): Cue | null {
  const at =
    'x' in e && typeof e.x === 'number' && 'z' in e && typeof e.z === 'number'
      ? { x: e.x, z: e.z }
      : undefined
  switch (e.type) {
    case 'shot': {
      const tier = ctx.towers[e.padId]?.tier
      const sound = tier ? TIER_SFX[tier] : undefined
      if (sound === null) return null
      return cue(`shot:${tier ?? e.weapon}`, sound ?? FALLBACK[e.weapon], 0.024, at)
    }
    case 'splash':
      return cue(
        `impact:${e.weapon}:${e.hit}`,
        tone(e.hit ? 300 : 160, e.weapon === 'shell' ? 0.5 : 0.22, e.hit ? 0.48 : 0.3),
        0.022,
        at,
      )
    case 'enemyShot':
      return cue(`enemy:${e.weapon}`, FALLBACK[e.weapon], 0.02, at)
    case 'kill': {
      const big = e.kind === 'gunboat' || e.kind === 'transport' || e.kind === 'raider'
      return cue(`sink:${e.kind}`, tone(big ? 75 : 150, big ? 1.15 : 0.65, 0.42, 2), 0.025, at)
    }
    case 'landed':
      return cue('landed', tone(170, 0.45, 0.35, 2), 0.018, at)
    case 'raid':
      return cue('raid', tone(580, 0.48, 0.25, 4), 0.018, at)
    case 'towerHit': {
      const t = ctx.towers[e.padId]
      return cue(
        `towerHit:${t?.tier ?? 'unknown'}`,
        tone(t?.tier === 'bunker' || t?.tier === 'fortress' ? 210 : 135, 0.28, 0.45),
        0.022,
        t,
      )
    }
    case 'towerDown':
      return cue('towerDown', tone(85, 0.85, 0.65, 3), 0.027, ctx.towers[e.padId])
    case 'commander':
      return cue(`horn:${e.act}`, horn[e.act], 0.024)
    case 'launch':
      return cue(
        `launch:${e.role}`,
        tone(e.role === 'scout' ? 460 : 230, 0.45, 0.25, 2),
        e.role === 'scout' ? 0.013 : 0.02,
        at,
      )
    case 'tactic':
      return null
    case 'blast':
      return cue('blast', tone(55, 1.15, 0.85, 2), 0.035, at)
    case 'broadside':
      return cue('broadside', tone(95, 0.85, 0.68, 4), 0.029, at)
    case 'scout':
      return cue(`scout:${e.result}`, tone(e.result === 'back' ? 680 : 240, 0.3, 0.04, 2), 0.012)
    case 'assaultClear':
      return sample('assaultClear', AUDIO_EFFECTS.missionComplete, 0.017, 1)
    case 'actClear':
      return sample('actClear', AUDIO_EFFECTS.missionComplete, 0.02, 0.9)
    case 'victory':
      return cue('victory', tone(660, 0.8, 0.02, 3, 'sine', 990), 0.02)
    case 'over':
      return cue('over', tone(220, 0.9, 0.02, 2, 'sine', 110), 0.02)
    case 'income':
      return sample(
        `income:${e.source}`,
        AUDIO_EFFECTS.coin,
        e.source === 'passive' ? 0.004 : e.source === 'pack' ? 0.01 : 0.015,
        e.source === 'salvage' ? 0.85 : 1,
        at,
      )
    default: {
      const exhaustive: never = e
      return exhaustive
    }
  }
}
function hash(s: string): number {
  let h = 2166136261
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}
export function spatial(
  position: SfxPoint | undefined,
  ctx: SfxContext,
): { gain: number; pan: number } {
  if (!position) return { gain: 1, pan: 0 }
  const x = position.x - ctx.camera.x,
    z = position.z - ctx.camera.z
  const range = Math.max(1, ctx.range)
  const length = Math.hypot(ctx.right.x, ctx.right.z) || 1
  return {
    gain: Math.max(0, 1 - Math.hypot(x, z) / range),
    pan: Math.max(-1, Math.min(1, (x * ctx.right.x + z * ctx.right.z) / (length * range))),
  }
}
/**
 * AudioManager 的增益刻度：合成音 = 效果音量 × gain × 1.6（再乘合成器内部 ≈0.23 的峰值），
 * 文件音 = 效果音量 × gain 直接当 volume。项目里别处合成音取 0.75–1、文件音取 0.5–0.72，
 * 所以本文件里 .004–.035 这套"相对增益表"要放大后才进 host，否则几乎听不见。
 */
export const SYNTH_GAIN_SCALE = 30
export const FILE_GAIN_SCALE = 40

export function createDefenseSfx(rawHost: DefenseSfxHost): DefenseSfx {
  const host: DefenseSfxHost = {
    playSynth: (effect, gain = 1) =>
      rawHost.playSynth(effect, Math.min(1, gain * SYNTH_GAIN_SCALE)),
    playEffect: (src, gain = 1, rate = 1) =>
      rawHost.playEffect(src, Math.min(1, gain * FILE_GAIN_SCALE), rate),
  }
  let now = 0,
    serial = 0,
    disposed = false,
    ambience = 0,
    unitsTimer = 0,
    gullTimer = 0,
    radarTimer = 0
  let pending: { cue: Cue; context: SfxContext }[] = []
  const last = new Map<string, number>()
  const voices: number[] = []
  const queue = (c: Cue | null, context: SfxContext) => {
    if (!disposed && c) pending.push({ cue: c, context })
  }
  return {
    onEvent(e, context) {
      queue(eventCue(e, context), context)
      if (e.type === 'income' && e.source === 'salvage') {
        const position = e.x !== undefined && e.z !== undefined ? { x: e.x, z: e.z } : undefined
        queue(cue('salvage-water', tone(160, 0.42, 0.4), 0.009, position), context)
      }
    },
    onAction(action, context, position) {
      if (action === 'boatCollect')
        queue(cue('boatCollect', tone(145, 0.4, 0.4), 0.014, position), context)
      else if (action === 'select' || action === 'sail')
        queue(cue(action, tone(action === 'select' ? 760 : 520, 0.12), 0.01, position), context)
      else
        queue(
          sample(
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
      now += Number.isFinite(dt) ? Math.max(0, dt) : 0
      for (let i = voices.length - 1; i >= 0; i--) if (voices[i]! <= now) voices.splice(i, 1)
      const elapsed = Number.isFinite(dt) ? Math.max(0, dt) : 0
      ambience -= elapsed
      unitsTimer -= elapsed
      gullTimer -= elapsed
      radarTimer -= elapsed
      if (ambience <= 0) {
        queue(cue('waves', tone(90, 1.2, 0.55), frame.combat ? 0.006 : 0.012), frame)
        ambience = 1.1
      }
      if (gullTimer <= 0) {
        queue(
          cue('gull', tone(920, 0.65, 0.02, 2, 'sine', 600), frame.combat ? 0.004 : 0.009),
          frame,
        )
        gullTimer = 8
      }
      if (radarTimer <= 0) {
        const radar = Object.values(frame.towers).find((tower) => tower.tier === 'radar')
        if (radar) queue(cue('radar', tone(840, 0.13, 0, 1, 'sine', 900), 0.005, radar), frame)
        radarTimer = 4
      }
      if (unitsTimer <= 0) {
        const nearest = [...frame.units]
          .filter((u) => u.speed > 0.05)
          .sort(
            (a, b) =>
              Math.hypot(a.x - frame.camera.x, a.z - frame.camera.z) -
              Math.hypot(b.x - frame.camera.x, b.z - frame.camera.z),
          )
          .slice(0, 4)
        for (const u of nearest)
          queue(
            cue(
              `moving:${u.kind}`,
              tone(u.kind === 'mothership' ? 55 : u.kind === 'patrolcar' ? 95 : 150, 0.55, 0.25, 2),
              0.006 + Math.min(1, u.speed / 10) * 0.005,
              u,
            ),
            frame,
          )
        unitsTimer = 0.55
      }
      const batch = pending
      pending = []
      batch.sort(
        (a, b) =>
          b.cue.gain * spatial(b.cue.position, b.context).gain -
          a.cue.gain * spatial(a.cue.position, a.context).gain,
      )
      for (const item of batch) {
        const c = item.cue,
          loc = spatial(c.position, item.context)
        if (voices.length >= 12 || loc.gain <= 0 || now - (last.get(c.key) ?? -Infinity) < 0.08)
          continue
        const h = hash(`${c.key}:${serial++}`),
          rate = 0.94 + (h % 1201) / 10000,
          variation = 0.9 + ((h >>> 12) % 2001) / 10000
        const gain = c.gain * loc.gain * variation
        const played = c.spec
          ? host.playSynth(synthSound(c.spec, rate, loc.pan, h), gain)
          : host.playEffect(c.sample!, gain, (c.rate ?? 1) * rate)
        if (played) {
          last.set(c.key, now)
          voices.push(now + c.duration)
        }
      }
    },
    dispose() {
      disposed = true
      pending = []
      voices.length = 0
      last.clear()
    },
  }
}
