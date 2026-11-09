import type { SynthEffect } from '../../../../audio/synthEffects'

/** A bounded, self-cleaning procedural voice. All partials share a <=1 peak budget. */
export interface SoundSpec {
  frequency: number
  endFrequency?: number
  duration: number
  wave?: OscillatorType
  noise?: number
  pulses?: number
}

export function synthSound(spec: SoundSpec, rate: number, pan: number, seed: number): SynthEffect {
  return (ctx, out) => {
    const start = ctx.currentTime + 0.005
    const duration = spec.duration
    const mixer = ctx.createGain()
    mixer.gain.value = 0.42
    const stereo = ctx.createStereoPanner()
    stereo.pan.value = pan
    mixer.connect(stereo).connect(out)
    const parts = Math.max(1, spec.pulses ?? 1)
    for (let i = 0; i < parts; i++) {
      const t = start + (i * duration * 0.65) / parts
      const length = duration - (t - start)
      const osc = ctx.createOscillator()
      const envelope = ctx.createGain()
      osc.type = spec.wave ?? 'triangle'
      osc.frequency.setValueAtTime(spec.frequency * rate, t)
      osc.frequency.exponentialRampToValueAtTime(
        (spec.endFrequency ?? spec.frequency * 0.65) * rate,
        t + length,
      )
      envelope.gain.setValueAtTime(0.0001, t)
      envelope.gain.exponentialRampToValueAtTime(0.55 / parts, t + Math.min(0.02, length / 4))
      envelope.gain.exponentialRampToValueAtTime(0.0001, t + length)
      osc.connect(envelope).connect(mixer)
      osc.onended = () => {
        osc.disconnect()
        envelope.disconnect()
      }
      osc.start(t)
      osc.stop(t + length + 0.01)
    }
    if (spec.noise) {
      const buffer = ctx.createBuffer(
        1,
        Math.max(1, Math.ceil(ctx.sampleRate * duration)),
        ctx.sampleRate,
      )
      const data = buffer.getChannelData(0)
      let state = seed | 0
      for (let i = 0; i < data.length; i++) {
        state = (Math.imul(state, 1664525) + 1013904223) | 0
        data[i] = ((state >>> 0) / 2147483648 - 1) * spec.noise
      }
      const source = ctx.createBufferSource()
      const gain = ctx.createGain()
      source.buffer = buffer
      gain.gain.setValueAtTime(0.5, start)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
      source.connect(gain).connect(mixer)
      source.onended = () => {
        source.disconnect()
        gain.disconnect()
        mixer.disconnect()
        stereo.disconnect()
      }
      source.start(start)
      source.stop(start + duration + 0.01)
    } else {
      // All oscillators end no later than this last source.
      const cleanup = ctx.createOscillator()
      const silent = ctx.createGain()
      silent.gain.value = 0
      cleanup.connect(silent).connect(out)
      cleanup.onended = () => {
        cleanup.disconnect()
        silent.disconnect()
        mixer.disconnect()
        stereo.disconnect()
      }
      cleanup.start(start)
      cleanup.stop(start + duration + 0.02)
    }
  }
}
