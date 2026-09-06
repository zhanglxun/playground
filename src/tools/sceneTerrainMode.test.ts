import { describe, expect, it } from 'vitest'

import { terrainModuleSource } from './sceneTerrainMode'

/**
 * 导出的片段是**给人粘回 `xxxTheme.ts` 的**，缩进错一级就得手工重排。这里把格式钉住，
 * 顺带保证它是合法的 TS 字面量而不是靠肉眼看着像。
 */
describe('地形模式导出', () => {
  it('缩进对齐 world 的成员，区域行嵌在 regions 里', () => {
    const source = terrainModuleSource(
      [
        { id: 'mesa', level: 2, shape: { kind: 'rect', minX: 21, minY: 18, maxX: 35, maxY: 30 } },
        { id: 'valley', level: -1, shape: { kind: 'ellipse', cx: 28, cy: 24, rx: 7, ry: 6 } },
      ],
      0,
    )
    expect(source).toBe(
      [
        '    // 由场景编辑器「地形模式」导出。层号 0 = 主建设面 = groundSurfaceY。',
        '    terrain: {',
        '      regions: [',
        "        { id: 'mesa', level: 2, shape: { kind: 'rect', minX: 21, minY: 18, maxX: 35, maxY: 30 } },",
        "        { id: 'valley', level: -1, shape: { kind: 'ellipse', cx: 28, cy: 24, rx: 7, ry: 6 } },",
        '      ],',
        '    },',
      ].join('\n'),
    )
  })

  it('baseLevel 为 0 时不导出它——那是缺省值，写出来只是噪声', () => {
    expect(terrainModuleSource([], 0)).not.toContain('baseLevel')
    expect(terrainModuleSource([], -1)).toContain('      baseLevel: -1,')
  })

  it('多边形导出成可粘贴的点对数组', () => {
    const source = terrainModuleSource(
      [
        {
          id: '峡谷',
          level: -1,
          shape: {
            kind: 'polygon',
            points: [
              [1, 1],
              [4, 1],
              [4, 4],
            ],
          },
        },
      ],
      0,
    )
    expect(source).toContain("shape: { kind: 'polygon', points: [[1, 1], [4, 1], [4, 4]] }")
  })
})
