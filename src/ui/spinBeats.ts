/**
 * 中央仪式转箱子的拍子（秒、音调、音量）：间隔从 0.5 秒一拍越缩越短，音调一拍比一拍高——
 * 「咚—咚—咚咚咚咚」。最后一拍落在转停之前。
 */
export function spinBeats(duration: number): { at: number; rate: number; gain: number }[] {
  const beats: { at: number; rate: number; gain: number }[] = []
  let at = 0,
    gap = 0.5
  while (at < duration - 0.05) {
    beats.push({ at, rate: 0.7 + beats.length * 0.07, gain: Math.min(0.9, 0.5 + beats.length * 0.04) })
    at += gap
    gap = Math.max(0.08, gap * 0.78)
  }
  return beats
}
