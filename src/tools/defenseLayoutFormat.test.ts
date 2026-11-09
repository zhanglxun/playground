import { describe, expect, it } from 'vitest'

import { DEFENSE_LAYOUT } from '../themes/cliffFortress/defense/defenseLayout'
import defenseLayoutSource from '../themes/cliffFortress/defense/defenseLayout.ts?raw'
import { DEFENSE_LAYOUT_FILE_MARKER, defenseLayoutHeader, formatDefenseLayout } from './defenseLayoutFormat'

describe('海防布局文件格式', () => {
  it('编辑器生成的内容与仓库里的文件逐字节一致（保存后 diff 里只有真正动过的数字）', () => {
    expect(formatDefenseLayout(DEFENSE_LAYOUT, defenseLayoutHeader(defenseLayoutSource))).toBe(
      defenseLayoutSource,
    )
  })

  it('首行带保存端点校验用的标记', () => {
    expect(defenseLayoutSource.startsWith(DEFENSE_LAYOUT_FILE_MARKER)).toBe(true)
  })

  it('手摆环线会被完整写出', () => {
    const ring = [
      [1, 2],
      [3.5, -4],
      [5, 6],
    ] as const
    const out = formatDefenseLayout({ ...DEFENSE_LAYOUT, ring }, defenseLayoutHeader(defenseLayoutSource))
    expect(out).toContain('[3.5, -4],')
    expect(out).not.toContain('ring: null')
  })
})
