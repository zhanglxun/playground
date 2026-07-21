import type { ThemePack } from '../../types'
import { PARIS_THEME } from '../../paris/parisTheme'

/** Documentation-only adapter. The playable Paris theme is the single source of truth. */
export const PARIS_THEME_SAMPLE = {
  ...PARIS_THEME,
  id: 'paris-sample',
  branding: {
    ...PARIS_THEME.branding,
    cityName: '巴黎样例',
    sceneAriaLabel: '巴黎主题设计样例三维场景',
  },
  content: PARIS_THEME.content
    ? {
        ...PARIS_THEME.content,
        zonePacks: PARIS_THEME.content.zonePacks?.map((zone) => ({
          ...zone,
          scope: 'paris-sample',
        })),
      }
    : undefined,
} satisfies ThemePack
