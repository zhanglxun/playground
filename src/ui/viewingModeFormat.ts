// 观赏模式工具条用到的纯函数，单独成文件以满足 React Fast Refresh 的「组件文件只导出组件」。

/** 滑块初始停在下午 5 点半：黄昏暖光，是多数主题最上相的时刻。 */
export const DEFAULT_VIEWING_HOUR = 17.5

export function formatViewingHour(hour: number): string {
  const total = Math.round((((hour % 24) + 24) % 24) * 60) % (24 * 60)
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** 照片文件名：`奇境乐园-珊瑚秘湾-20261124-173000.png`，不含任何账号信息。 */
export function photoFileName(cityName: string, now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours(),
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  const safeCity = cityName.replace(/[\\/:*?"<>|\s]+/g, '')
  return `奇境乐园-${safeCity || '乐园'}-${stamp}.png`
}
