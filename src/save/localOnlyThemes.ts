/**
 * 只存本机、永不上云的主题——**刻意不 import 任何东西**（存档层不依赖主题层）。
 *
 * 在建主题需要在本地开发环境里真正进游戏试玩（开船、钓鱼的手感只能亲手调），
 * 但半成品一旦进云同步，每个登录的开发会话都会把它写进云端。所以这里的主题：
 * 本地存档照常可用；`SaveSyncService` 的三个碰云端的入口（同步存档、拉取云端列表、
 * 刷新元数据）一律跳过它们。主题本身只在 `import.meta.env.DEV` 下注册
 * （见 `themes/index.ts`），线上构建里根本不存在。
 *
 * 主题毕业（正式上线）时从这里移除。
 */
export const LOCAL_ONLY_THEME_IDS: ReadonlySet<string> = new Set<string>([
  // 珊瑚群岛 2026-10-27 正式接入，已移出。
  // 崖岛要塞 2026-11 转型海防塔防（1.17.0 计划），MVP 阶段只在开发环境、只存本机。
  'cliff-fortress',
])

export function isLocalOnlyTheme(themeId: string): boolean {
  return LOCAL_ONLY_THEME_IDS.has(themeId)
}
