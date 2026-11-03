import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ControlsHelpView } from './ControlsHelp'
import { controlGroups, padButtons } from './controlsHelpData'

const render = (device: 'keyboard' | 'gamepad', layout: 'xbox' | 'nintendo' = 'xbox') =>
  renderToStaticMarkup(<ControlsHelpView device={device} layout={layout} onClose={() => undefined} />)

describe('操作说明（键位表）', () => {
  it('lists boat, fishing and camera controls for keyboard and gamepad side by side', () => {
    const html = render('keyboard')
    for (const group of controlGroups('xbox')) expect(html).toContain(group.title)
    expect(html).toContain('按住 F')
    expect(html).toContain('A（下方键）')
    expect(html).toContain('菜单键 ☰')
    // 每一行键盘和手柄两栏都有内容（手柄没有对应操作的写「—」）。
    for (const group of controlGroups('xbox'))
      for (const row of group.rows) {
        expect(row.keyboard).not.toBe('')
        expect(row.gamepad).not.toBe('')
      }
  })

  it('highlights the column of the device in use', () => {
    const keyboard = render('keyboard')
    const gamepad = render('gamepad')
    expect(keyboard.match(/is-current/g)?.length).toBe(gamepad.match(/is-current/g)?.length)
    expect(keyboard).toContain('<th scope="col" class="is-current">⌨️ 键盘鼠标</th>')
    expect(gamepad).toContain('class="is-current">🎮 手柄')
  })

  it('names the buttons by where they sit on a Nintendo-layout pad', () => {
    expect(padButtons('nintendo')).toMatchObject({ action: 'A（右侧键）', cancel: 'B（下方键）' })
    expect(padButtons('nintendo').stop).toBe('Y（左侧键）')
    expect(padButtons('xbox').stop).toBe('X（左侧键）')
    expect(render('gamepad', 'nintendo')).toContain('任天堂式')
  })
})
