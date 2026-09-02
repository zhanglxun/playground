import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

import { LANDMARK_MODULE_MARKER, LANDMARK_MODULE_PATHS } from '../src/tools/landmarkModuleTargets'

/** 一份地标模块撑死几 KB；给到 64KB 已经很宽松，超出必然是出错了。 */
const MAX_BYTES = 64 * 1024

/**
 * 让「场景编辑器」把地标改动直接写回主题文件的开发期端点。
 *
 * **`apply: 'serve'` 意味着它只在 `npm run dev` 下存在**——生产构建里没有这段
 * 代码，线上没有任何写文件的入口。这也是为什么编辑器可以放心提供「保存」按钮：
 * 权限边界不是靠登录态，而是靠"这个端点在生产环境里压根不存在"。
 *
 * 三条约束：
 * - **路径来自服务端白名单** `LANDMARK_MODULE_PATHS`，只按主题 id 查表，绝不接受
 *   客户端传来的路径；
 * - 写入内容必须以生成器的首行标记开头，且不超过 64KB；
 * - 只整文件覆盖，不做任何解析或局部改写——这正是把地标数据拆成独立文件的原因。
 *
 * 保存后 Vite 会热更新，`sceneLandmarkAlignment.test.ts` 与
 * `landmarkModuleFormat.test.ts` 照常拦截，改动落在 git 工作区里等 code review。
 * 见 docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §6 阶段二 A。
 */
export function sceneEditorSavePlugin(): Plugin {
  return {
    name: 'scene-editor-save',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__scene-editor/landmarks', (request, response) => {
        const send = (status: number, body: unknown) => {
          response.statusCode = status
          response.setHeader('content-type', 'application/json; charset=utf-8')
          response.end(JSON.stringify(body))
        }

        // 编辑器启动时探测这个端点，据此决定显示「保存到主题文件」还是只显示「复制片段」。
        if (request.method === 'GET') {
          send(200, { available: true, themes: Object.keys(LANDMARK_MODULE_PATHS) })
          return
        }
        if (request.method !== 'POST') {
          send(405, { error: '只支持 GET 与 POST' })
          return
        }

        const chunks: Buffer[] = []
        let size = 0
        let aborted = false
        request.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > MAX_BYTES) {
            aborted = true
            send(413, { error: `内容超过 ${MAX_BYTES} 字节` })
            request.destroy()
            return
          }
          chunks.push(chunk)
        })
        request.on('end', () => {
          if (aborted) return
          void (async () => {
            try {
              const payload: unknown = JSON.parse(Buffer.concat(chunks).toString('utf-8'))
              if (typeof payload !== 'object' || payload === null) throw new Error('请求体不是对象')
              const { themeId, source } = payload as { themeId?: unknown; source?: unknown }
              if (typeof themeId !== 'string' || typeof source !== 'string') {
                send(400, { error: '缺少 themeId 或 source' })
                return
              }
              const relative = LANDMARK_MODULE_PATHS[themeId]
              if (!relative) {
                send(400, { error: `未登记的主题: ${themeId}` })
                return
              }
              if (!source.startsWith(LANDMARK_MODULE_MARKER)) {
                send(400, { error: '内容不是场景编辑器生成的地标模块' })
                return
              }
              const absolute = resolve(server.config.root, relative)
              await writeFile(absolute, source, 'utf-8')
              server.config.logger.info(`[场景编辑器] 已写入 ${relative}`)
              send(200, { saved: relative })
            } catch (caught) {
              send(500, { error: caught instanceof Error ? caught.message : String(caught) })
            }
          })()
        })
      })
    },
  }
}
