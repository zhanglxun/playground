/**
 * 帧时间统计。
 *
 * **为什么不只看平均 FPS**：调试面板原先只显示 0.5 秒窗口内的平均帧率。一秒里 29 帧
 * 各 16ms、1 帧 200ms，算出来仍是约 60 FPS，但玩家实实在在感到一次顿挫。平均值把
 * 卡顿抹平了，而卡顿恰恰是玩家唯一能察觉的性能问题。
 *
 * 所以窗口里同时报 95 分位与峰值：p95 说"绝大多数帧有多快"，峰值说"最糟的一帧有多
 * 糟"。两个数一起看才能区分"整体偏慢"和"偶发长帧"——它们的成因和修法完全不同。
 */

/**
 * 样本的 `fraction` 分位数（0~1），用最近秩法。样本会被就地排序，调用方若还要用原
 * 数组请自行拷贝；这里的调用方每个窗口都丢弃样本，所以省掉一次分配。
 */
export function percentile(samples: number[], fraction: number): number {
  if (samples.length === 0) return 0
  if (!Number.isFinite(fraction)) throw new RangeError('分位数必须是有限数')
  const clamped = Math.min(Math.max(fraction, 0), 1)
  samples.sort((a, b) => a - b)
  // 最近秩：ceil(p × N) 取第几个，再转成 0 基下标。p=0 时保底取首个。
  const rank = Math.max(Math.ceil(clamped * samples.length), 1)
  return samples[rank - 1]!
}
