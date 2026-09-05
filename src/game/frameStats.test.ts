import { describe, expect, it } from 'vitest'

import { percentile } from './frameStats'

describe('percentile', () => {
  it('空样本返回 0 而不是 NaN', () => {
    expect(percentile([], 0.95)).toBe(0)
  })

  it('取到 95 分位而不是平均值', () => {
    // 19 个 16ms 加 1 个 200ms：平均只有 25.2ms，p95 却能把那帧 200ms 暴露出来。
    const samples = [...Array<number>(19).fill(16), 200]
    expect(percentile([...samples], 0.95)).toBe(16)
    expect(percentile([...samples], 1)).toBe(200)
  })

  it('乱序样本先排序', () => {
    expect(percentile([5, 1, 4, 2, 3], 0.6)).toBe(3)
  })

  it('单个样本时任何分位都是它自己', () => {
    expect(percentile([42], 0)).toBe(42)
    expect(percentile([42], 0.5)).toBe(42)
    expect(percentile([42], 1)).toBe(42)
  })

  it('分位被夹到 0~1', () => {
    expect(percentile([1, 2, 3], -1)).toBe(1)
    expect(percentile([1, 2, 3], 5)).toBe(3)
  })

  it('拒绝非有限的分位', () => {
    expect(() => percentile([1], Number.NaN)).toThrow(RangeError)
  })
})
