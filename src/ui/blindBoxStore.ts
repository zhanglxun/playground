/**
 * 盲盒的本机存档（规划 1.15.0 第二轮）：货轮的库存、阶段、水里的箱子、保底、冷却存在本机
 * `localStorage`（按账号 + 乐园槽一份），刷新页面接着走。**不进游戏存档、不上云**，所以不动
 * `CURRENT_GAME_SAVE_VERSION`、不动云端表；读不到 / 坏了 / 被禁用就当全新的。
 */
const key = (ownerScope: string, slotId: string) => `coral-blindbox:v1:${ownerScope}:${slotId}`

export function loadBlindBox(ownerScope: string, slotId: string): unknown {
  try {
    const text = globalThis.localStorage?.getItem(key(ownerScope, slotId))
    return text ? (JSON.parse(text) as unknown) : null
  } catch {
    return null
  }
}

export function saveBlindBox(ownerScope: string, slotId: string, state: unknown): void {
  if (state === null || state === undefined) return
  try {
    globalThis.localStorage?.setItem(key(ownerScope, slotId), JSON.stringify(state))
  } catch {
    // 存不下也没关系：这次会话里照样在内存里走。
  }
}
