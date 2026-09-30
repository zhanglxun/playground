import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ParkRatingCard } from './ParkRatingCard'
import { formatStars } from './parkRatingFormat'

const view = (stars: number, parts = { variety: 0.5, zones: 0.25, happiness: 1 }) => ({
  stars,
  score: 40,
  parts,
  nextStarScore: 55,
})

describe('乐园星级页', () => {
  it('formatStars 总是五颗，越界会被钳住', () => {
    expect(formatStars(0)).toBe('☆☆☆☆☆')
    expect(formatStars(3)).toBe('★★★☆☆')
    expect(formatStars(5)).toBe('★★★★★')
    expect(formatStars(9)).toBe('★★★★★')
    expect(formatStars(-2)).toBe('☆☆☆☆☆')
  })

  it('显示已达成的星级、下一星奖励和三项分数条', () => {
    const html = renderToStaticMarkup(<ParkRatingCard rating={view(2)} />)
    expect(html).toContain('★★☆☆☆')
    expect(html).toContain('升到 3 星')
    expect(html).toContain('⭐×3')
    expect(html).toContain('设施种类')
    expect(html).toContain('主题区')
    expect(html).toContain('游客心情')
    expect(html).toContain('width:50%')
    expect(html).toContain('width:25%')
    expect(html).toContain('width:100%')
  })

  it('满星时不再提示升星', () => {
    const html = renderToStaticMarkup(
      <ParkRatingCard rating={{ ...view(5), nextStarScore: null }} />,
    )
    expect(html).toContain('★★★★★')
    expect(html).toContain('最高认证')
    expect(html).not.toContain('升到')
  })
})
