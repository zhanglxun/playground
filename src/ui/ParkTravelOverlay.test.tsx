import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { describeParkLoadFailure } from '../app/parkBundle'
import { ParkTravelOverlay } from './ParkTravelOverlay'

const noop = () => undefined
const render = (failure: string | null) =>
  renderToStaticMarkup(
    <ParkTravelOverlay
      themeId="sydney"
      title="悉尼"
      failure={failure}
      onRetry={noop}
      onCancel={noop}
    />,
  )

describe('正在前往乐园', () => {
  it('加载中立刻有反馈，并且可以返回', () => {
    const html = render(null)
    expect(html).toContain('正在前往悉尼')
    expect(html).toContain('返回书架')
    expect(html).not.toContain('重试')
  })

  it('失败时说明原因，给出重试和返回', () => {
    const html = render(describeParkLoadFailure(true))
    expect(html).toContain('更新了版本')
    for (const action of ['重试', '返回书架']) expect(html).toContain(action)
  })

  it('断网与版本更新的说法不同', () => {
    expect(describeParkLoadFailure(false)).toContain('没有连上网络')
  })
})
