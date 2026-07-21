import { ThemeRegistry } from './ThemeRegistry'
import { SYDNEY_THEME } from './sydney/sydneyTheme'
import { GUANGZHOU_THEME } from './guangzhou/guangzhouTheme'

export const themeRegistry = new ThemeRegistry([SYDNEY_THEME, GUANGZHOU_THEME])
export { GUANGZHOU_THEME, SYDNEY_THEME }
export type { ThemeId, ThemePack } from './types'
