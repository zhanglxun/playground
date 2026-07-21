import type { ThemeId, ThemePack } from './types'
import { validateThemePack } from './validateThemePack'

export class ThemeRegistry {
  private readonly themes = new Map<ThemeId, ThemePack>()

  constructor(themes: readonly ThemePack[] = []) {
    themes.forEach((theme) => this.register(theme))
  }

  register(theme: ThemePack): void {
    validateThemePack(theme)
    if (this.themes.has(theme.id)) throw new Error(`主题已经注册: ${theme.id}`)
    this.themes.set(theme.id, theme)
  }

  get(themeId: ThemeId): ThemePack {
    const theme = this.themes.get(themeId)
    if (!theme) throw new Error(`找不到主题: ${themeId}`)
    return theme
  }

  list(): ThemePack[] {
    return [...this.themes.values()]
  }
}
