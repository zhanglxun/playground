import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ViewingModeBar } from './ViewingModeBar'
import { formatViewingHour, photoFileName } from './viewingModeFormat'

describe('观赏模式工具条', () => {
  it('钟点格式化：四舍五入到分钟，跨午夜回卷', () => {
    expect(formatViewingHour(17.5)).toBe('17:30')
    expect(formatViewingHour(0)).toBe('00:00')
    expect(formatViewingHour(23.75)).toBe('23:45')
    expect(formatViewingHour(24)).toBe('00:00')
    expect(formatViewingHour(-0.5)).toBe('23:30')
  })

  it('照片文件名带世界名与时间戳，去掉文件系统不允许的字符', () => {
    const name = photoFileName('珊瑚 秘湾/A', new Date(2026, 10, 24, 17, 5, 9))
    expect(name).toBe('奇境乐园-珊瑚秘湾A-20261124-170509.png')
    expect(photoFileName('', new Date(2026, 0, 1, 0, 0, 0))).toBe(
      '奇境乐园-乐园-20260101-000000.png',
    )
  })

  it('默认跟随时间，提供光照滑块、拍照与退出', () => {
    const html = renderToStaticMarkup(
      <ViewingModeBar
        cityName="悉尼"
        onHourChange={() => undefined}
        onCapture={async () => null}
        onExit={() => undefined}
      />,
    )
    expect(html).toContain('aria-label="光照时刻"')
    expect(html).toContain('跟随时间')
    expect(html).toContain('📷 拍照')
    expect(html).toContain('退出观赏')
  })
})
