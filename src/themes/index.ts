import { ThemeRegistry } from './ThemeRegistry'
import { SYDNEY_THEME } from './sydney/sydneyTheme'
import { GUANGZHOU_THEME } from './guangzhou/guangzhouTheme'
import { PARIS_THEME } from './paris/parisTheme'

export const themeRegistry = new ThemeRegistry([SYDNEY_THEME, GUANGZHOU_THEME, PARIS_THEME])
export { GUANGZHOU_THEME, PARIS_THEME, SYDNEY_THEME }
export type { ThemeId, ThemePack } from './types'
