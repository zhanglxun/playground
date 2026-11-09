import { describe, expect, it } from 'vitest'

import { isLocalOnlyTheme, skipsCloudSync } from './localOnlyThemes'

describe('只存本机名单与试同步名单', () => {
  it('崖岛要塞仍算在建主题，但允许试同步云端（海防云存档依赖云端主存档）', () => {
    expect(isLocalOnlyTheme('cliff-fortress')).toBe(true)
    expect(skipsCloudSync('cliff-fortress')).toBe(false)
  })
  it('已毕业的主题不跳过', () => {
    expect(skipsCloudSync('coral-archipelago')).toBe(false)
  })
})
