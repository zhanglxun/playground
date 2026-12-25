/**
 * 同一份资源只加载一次：进行中的请求共用，成功后一直复用；**失败不缓存**，下次调用重新取。
 * （`React.lazy` 会把失败永久记住。Chrome 自己也会记住失败的模块，那一层要靠刷新页面，
 * 见 `app/parkResume.ts`。）
 */
export function createRetryableLoader<T>(load: () => Promise<T>): () => Promise<T> {
  let current: Promise<T> | null = null
  return () => {
    if (current) return current
    const attempt = load()
    current = attempt
    attempt.catch(() => {
      if (current === attempt) current = null
    })
    return attempt
  }
}
