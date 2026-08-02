import { ThemeRegistry } from './ThemeRegistry'
import { SYDNEY_THEME } from './sydney/sydneyTheme'
import { GUANGZHOU_THEME } from './guangzhou/guangzhouTheme'
import { PARIS_THEME } from './paris/parisTheme'
import { EGYPT_THEME } from './egypt/egyptTheme'
import { NEW_ZEALAND_THEME } from './newZealand/newZealandTheme'

export const themeRegistry = new ThemeRegistry([
  SYDNEY_THEME,
  GUANGZHOU_THEME,
  PARIS_THEME,
  EGYPT_THEME,
  NEW_ZEALAND_THEME,
])
export { EGYPT_THEME, GUANGZHOU_THEME, NEW_ZEALAND_THEME, PARIS_THEME, SYDNEY_THEME }
export type { ThemeId, ThemePack } from './types'
