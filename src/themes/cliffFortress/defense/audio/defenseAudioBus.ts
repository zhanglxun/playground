import type { DefenseSfx } from './defenseSfx'

/**
 * 海防控制器 → 音频的桥。
 *
 * `AudioManager` 活在 React 的 `AudioControls` 里，海防控制器活在世界对象里，两边互不相识。
 * 这里放一个模块级的"出口"：`AudioControls` 创建好 `createDefenseSfx` 后登记进来，
 * 控制器每个事件 / 每一帧去取；没人登记（比如测试、没有 `AudioControls`）时全部是空操作。
 */
let sink: DefenseSfx | null = null

export function setDefenseAudioSink(next: DefenseSfx | null): void {
  sink = next
}

export function getDefenseAudioSink(): DefenseSfx | null {
  return sink
}
