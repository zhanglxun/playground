import type { TidalSoundscape } from './tidalSoundscape'

/**
 * 滩涂世界 → 声景的桥（同崖岛海防的 `defenseAudioBus`）。
 *
 * `AudioManager` 活在 React 的 `AudioControls` 里，滩涂世界活在 three.js 里，两边互不相识。
 * `AudioControls` 创建好 `createTidalSoundscape` 后登记进来，世界每帧来取；没人登记
 * （测试、预览页）时全部是空操作。
 */
let sink: TidalSoundscape | null = null

export function setTidalAudioSink(next: TidalSoundscape | null): void {
  sink = next
}

export function getTidalAudioSink(): TidalSoundscape | null {
  return sink
}
