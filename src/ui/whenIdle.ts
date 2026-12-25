/** 等浏览器空下来再做；返回取消函数。Safari 没有 `requestIdleCallback`，退回定时器。 */
export function whenIdle(task: () => void, delayMs = 0): () => void {
  let idle = 0
  const timer = window.setTimeout(() => {
    if (typeof window.requestIdleCallback === 'function')
      idle = window.requestIdleCallback(task, { timeout: 3000 })
    else task()
  }, delayMs)
  return () => {
    window.clearTimeout(timer)
    if (idle) window.cancelIdleCallback(idle)
  }
}
