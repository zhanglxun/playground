/**
 * 测试环境里把 `public/` 当成静态服务器。
 *
 * 运行时可以按根相对路径取 `public/` 下的资产（音频等）。测试跑在 Node 里没有 dev server，
 * undici 的 `fetch` 又不认根相对路径，所以这里按开发服务器的行为直接读磁盘。
 * （崖岛要塞曾经从这里取 `/models/cliff-fortress.glb`，0.9.0 起改为代码生成，那份网格已撤。）
 *
 * 放在全局 setup 而不是各测试自己打桩：遍历所有主题建世界的跨主题测试
 * （`swayGroupNesting` / `sceneLandmarkAlignment`）本来就不该知道某个主题的资产怎么来。
 */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { beforeAll } from 'vitest'

const PUBLIC_DIR = new URL('../public/', import.meta.url)

beforeAll(() => {
  const upstream = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith('/')) return upstream(input as RequestInfo, init)
    let file: Buffer
    try {
      file = await readFile(fileURLToPath(new URL(`.${url}`, PUBLIC_DIR)))
    } catch {
      return new Response(null, { status: 404, statusText: `Not in public/: ${url}` })
    }
    // 只兑现被用到的那部分 Response 契约——`arrayBuffer()` 和状态位。
    return {
      ok: true,
      status: 200,
      url,
      arrayBuffer: async () =>
        file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer,
      text: async () => file.toString('utf8'),
    } as unknown as Response
  }) as typeof globalThis.fetch
})
