import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Connect, Plugin, ViteDevServer } from 'vite'

import {
  DEFENSE_LAYOUT_FILE_MARKER,
  DEFENSE_LAYOUT_PATHS,
  LANDMARK_MODULE_MARKER,
  LANDMARK_MODULE_PATHS,
  TERRACE_MODULE_MARKER,
  TERRACE_MODULE_PATHS,
} from '../src/tools/sceneEditorSaveTargets'

/** 一份地标或台地区域模块撑死几 KB；给到 64KB 已经很宽松，超出必然是出错了。 */
const MAX_BYTES = 64 * 1024

/** 一类可保存的模块：白名单 + 首行标记 + 出错时说人话的名字。 */
interface SaveTarget {
  label: string
  paths: Readonly<Record<string, string>>
  marker: string
}

const TARGETS: Readonly<Record<string, SaveTarget>> = {
  landmarks: { label: '地标模块', paths: LANDMARK_MODULE_PATHS, marker: LANDMARK_MODULE_MARKER },
  terrain: { label: '台地区域模块', paths: TERRACE_MODULE_PATHS, marker: TERRACE_MODULE_MARKER },
  defense: { label: '海防布局', paths: DEFENSE_LAYOUT_PATHS, marker: DEFENSE_LAYOUT_FILE_MARKER },
}

function createHandler(server: ViteDevServer, target: SaveTarget): Connect.NextHandleFunction {
  return (request, response) => {
    const send = (status: number, body: unknown) => {
      response.statusCode = status
      response.setHeader('content-type', 'application/json; charset=utf-8')
      response.end(JSON.stringify(body))
    }

    // 编辑器启动时探测这个端点，据此决定显示「保存到主题文件」还是只显示「复制片段」。
    if (request.method === 'GET') {
      send(200, { available: true, themes: Object.keys(target.paths) })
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
          const relative = target.paths[themeId]
          if (!relative) {
            send(400, { error: `未登记${target.label}的主题: ${themeId}` })
            return
          }
          if (!source.startsWith(target.marker)) {
            send(400, { error: `内容不是场景编辑器生成的${target.label}` })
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
  }
}

/**
 * 让「场景编辑器」把改动直接写回主题文件的开发期端点。
 *
 * 覆盖两类模块：`/__scene-editor/landmarks`（地标摆放）与 `/__scene-editor/terrain`
 * （台地区域）。两者的形状完全一样——按主题 id 查白名单、校验首行标记、整文件覆盖——
 * 所以共用一套处理逻辑，只有白名单和标记不同。
 *
 * **`apply: 'serve'` 意味着它只在 `npm run dev` 下存在**——生产构建里没有这段
 * 代码，线上没有任何写文件的入口。这也是为什么编辑器可以放心提供「保存」按钮：
 * 权限边界不是靠登录态，而是靠"这个端点在生产环境里压根不存在"。
 *
 * 三条约束：
 * - **路径来自服务端白名单**，只按主题 id 查表，绝不接受客户端传来的路径；
 * - 写入内容必须以对应生成器的首行标记开头，且不超过 64KB。两类标记刻意不同，
 *   免得把地标内容写进台地文件；
 * - 只整文件覆盖，不做任何解析或局部改写——这正是把这两类数据各拆成独立文件的原因。
 *
 * 保存后 Vite 会热更新，`sceneLandmarkAlignment.test.ts`、`landmarkModuleFormat.test.ts`
 * 与 `terraceRegionModuleFormat.test.ts` 照常拦截，改动落在 git 工作区里等 code review。
 * 见 docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §6 阶段二 A。
 */
export function sceneEditorSavePlugin(): Plugin {
  return {
    name: 'scene-editor-save',
    apply: 'serve',
    configureServer(server) {
      for (const [kind, target] of Object.entries(TARGETS)) {
        server.middlewares.use(`/__scene-editor/${kind}`, createHandler(server, target))
      }
    },
  }
}
