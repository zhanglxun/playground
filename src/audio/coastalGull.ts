/** 远处银鸥。随机量由调用方注入，海防复审台可重现同一变体。 */
export const GULL_SECONDS = 1.45

export function renderCoastalGull(sr: number, random: () => number): Float32Array {
  const out = new Float32Array(Math.ceil(sr * GULL_SECONDS))
  const pitch = 930 + random() * 230
  const calls = random() < 0.28 ? 1 : 2
  let start = 0
  for (let call = 0; call < calls; call++) {
    const duration = (call ? 0.29 : 0.47) + random() * 0.16
    const top = pitch * (call ? 0.86 + random() * 0.15 : 1)
    const trill = 27 + random() * 12
    let phase = 0
    let breath = 0
    for (let i = 0; i < duration * sr; i++) {
      const t = i / sr
      const u = t / duration
      // 起音快速上扬，中段略停，末尾张口下滑。颤音随尾音加深。
      const rise = Math.min(1, u / 0.24)
      const fall = Math.max(0, (u - 0.34) / 0.66)
      const flutter = Math.sin(2 * Math.PI * trill * t + 1.2 * Math.sin(35 * t))
      breath = 0.84 * breath + 0.16 * (random() * 2 - 1)
      const contour = 1 - 0.29 * (1 - rise) ** 2 - 0.44 * fall ** 1.4
      phase += 2 * Math.PI * top / sr * (contour + flutter * (0.006 + u * 0.026) + breath * 0.04)
      const env = Math.min(1, u / 0.105) * (1 - u ** 1.6) * (1 + flutter * 0.12)
      const voice = 0.43 * Math.sin(phase) + (0.48 - 0.25 * u) * Math.sin(2 * phase)
        + 0.17 * Math.sin(3 * phase) + 0.09 * breath
      out[start + i] = voice * env * (call ? 0.68 : 1)
    }
    start += Math.round((duration + 0.12 + random() * 0.14) * sr)
  }
  return out
}
