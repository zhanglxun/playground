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

  it('手摆海位（1.18.3 R3）写进 sea 块，其余登陆口保持空数组（= 按走廊推导）', () => {
    const sea = { ...DEFENSE_LAYOUT.sea, beach: [[12.5, 30], [20, -1.25]] as const }
    const out = formatDefenseLayout({ ...DEFENSE_LAYOUT, sea }, defenseLayoutHeader(defenseLayoutSource))
    // 只看文件末尾的布局常量（文件头里的接口定义也有 `sea:` / `ring:` 字样）。
    const body = out.slice(out.indexOf('export const DEFENSE_LAYOUT'))
    const block = body.slice(body.indexOf('  sea: {'), body.indexOf('  ring:'))
    expect(block).toContain('    beach: [\n      [12.5, 30],\n      [20, -1.25],\n    ],')
    expect(block).toContain('    fortGate: [],')
    // 写出来的文件再交给格式化，结果不变（往返稳定）。
    expect(formatDefenseLayout({ ...DEFENSE_LAYOUT, sea }, defenseLayoutHeader(out))).toBe(out)
  })
})
