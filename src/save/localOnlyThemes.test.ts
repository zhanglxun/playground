import { describe, expect, it } from 'vitest'

import { isLocalOnlyTheme, skipsCloudSync } from './localOnlyThemes'

describe('只存本机名单与试同步名单', () => {
  it('崖岛要塞 2026-11-10 已毕业：不再只存本机，存档照常上云', () => {
    expect(isLocalOnlyTheme('cliff-fortress')).toBe(false)
    expect(skipsCloudSync('cliff-fortress')).toBe(false)
  })
  it('已毕业的主题不跳过', () => {
    expect(skipsCloudSync('coral-archipelago')).toBe(false)
  })
})
