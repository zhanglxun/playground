/**
 * 每个主题的封面：`scripts/bake-theme-covers.mjs` 烘焙的真实场景截图（同光照、主题默认机位）。
 * 新主题没有封面时返回 undefined，卡片退回渐变底色——不拿 emoji 凑数。
 */
const covers = import.meta.glob('../assets/theme-covers/*.jpg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

export function getThemeCover(themeId: string): string | undefined {
  return covers[`../assets/theme-covers/${themeId}.jpg`]
}
