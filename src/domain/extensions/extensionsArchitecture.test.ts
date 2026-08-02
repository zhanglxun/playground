import { describe, expect, it } from 'vitest'

/**
 * 新增主题检查清单 §7：三套扩展运行时必须是通用的，不允许在共享领域系统里
 * 出现任何主题名称判断。这里用一份已知城市名单做黑名单扫描，防止未来有人
 * 为了"新西兰"抄近路在 domain/systems 里写 `if (themeId === 'new-zealand')`
 * 之类的分支。
 */
const KNOWN_THEME_NAMES = [
  'sydney',
  'guangzhou',
  'paris',
  'egypt',
  'new-zealand',
  'newZealand',
  '悉尼',
  '广州',
  '巴黎',
  '埃及',
  '新西兰',
]

describe('theme extension runtime has zero theme-name conditionals', () => {
  it('domain/extensions 与 domain/systems 源码不出现任何已知主题名称', () => {
    const sources = import.meta.glob<string>(['/src/domain/**/*.ts', '/src/systems/**/*.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    })

    for (const [path, source] of Object.entries(sources)) {
      if (path.endsWith('.test.ts')) continue
      for (const name of KNOWN_THEME_NAMES) {
        expect(source, `${path} 不应包含主题名称 "${name}"`).not.toMatch(new RegExp(name, 'i'))
      }
    }
  })
})
