import { describe, expect, it } from 'vitest'

// `?raw` 而不是 `node:fs`：应用侧的 tsconfig 刻意不带 node 类型。
import redRockCanyonSource from '../themes/redRockCanyon/redRockCanyonTerraceRegions.ts?raw'
import { themeRegistry } from '../themes'
import { listThemesForTools } from '../themes/drafts'
import {
  TERRACE_MODULE_PATHS,
  formatTerraceRegionModule,
  terraceRegionConstantName,
} from './terraceRegionModuleFormat'

const SOURCES: Readonly<Record<string, string>> = {
  'red-rock-canyon': redRockCanyonSource,
}

/**
 * 与地标模块同一条防线：仓库里现存的台地区域模块必须与 `formatTerraceRegionModule()`
 * 现在生成的结果**逐字节相同**。
 *
 * 没有它，第一次在编辑器里点保存就会把整个文件按新格式重排，产出一个淹没真实改动的
 * 噪声 diff。有了它，「手写的」和「编辑器写的」永远是同一种格式。
 */
describe('台地区域模块与生成器逐字节一致', () => {
  for (const theme of listThemesForTools(themeRegistry.list())) {
    const regions = theme.world.terrain?.regions
    if (!regions) continue
    it(`${theme.id} is up to date`, () => {
      expect(
        TERRACE_MODULE_PATHS[theme.id],
        `主题 ${theme.id} 带了地形却没登记台地区域模块路径`,
      ).toBeDefined()
      const onDisk = SOURCES[theme.id]
      expect(onDisk, `主题 ${theme.id} 没有对应的台地区域模块`).toBeDefined()
      expect(onDisk).toBe(formatTerraceRegionModule(theme.id, regions))
      expect(onDisk).toContain(`export const ${terraceRegionConstantName(theme.id)}`)
    })
  }
})

describe('生成的字面量', () => {
  it('三种形状都能写成可粘贴的 TS', () => {
    const source = formatTerraceRegionModule('demo-theme', [
      {
        id: 'a',
        name: '矩形',
        level: 2,
        shape: { kind: 'rect', minX: 1, minY: 2, maxX: 3, maxY: 4 },
      },
      {
        id: 'b',
        group: 'g',
        level: -1,
        shape: { kind: 'ellipse', cx: 5, cy: 6, rx: 7, ry: 8.5, rotation: 0.3 },
      },
      {
        id: 'c',
        level: 1,
        shape: {
          kind: 'polygon',
          points: [
            [0, 0],
            [2, 0],
            [1, 3],
          ],
        },
      },
    ])
    expect(source).toContain('export const DEMO_THEME_TERRACE_REGIONS')
    expect(source).toContain("shape: { kind: 'rect', minX: 1, minY: 2, maxX: 3, maxY: 4 },")
    expect(source).toContain(
      "shape: { kind: 'ellipse', cx: 5, cy: 6, rx: 7, ry: 8.5, rotation: 0.3 },",
    )
    expect(source).toContain("      kind: 'polygon',")
    expect(source).toContain('        [1, 3],')
  })

  it('name / group 缺省时不写出来——缺省值写进文件只是噪声', () => {
    const source = formatTerraceRegionModule('t', [
      { id: 'bare', level: 0, shape: { kind: 'rect', minX: 0, minY: 0, maxX: 1, maxY: 1 } },
    ])
    expect(source).not.toContain('name:')
    expect(source).not.toContain('group:')
  })

  it('首行标记与地标模块不同——两类内容不能写错文件', async () => {
    const { TERRACE_MODULE_MARKER } = await import('./sceneEditorSaveTargets')
    const { LANDMARK_MODULE_MARKER } = await import('./sceneEditorSaveTargets')
    expect(TERRACE_MODULE_MARKER).not.toBe(LANDMARK_MODULE_MARKER)
    expect(formatTerraceRegionModule('t', []).startsWith(TERRACE_MODULE_MARKER)).toBe(true)
  })
})
