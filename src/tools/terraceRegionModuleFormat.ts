import type { TerraceRegion, TerraceShape } from '../themes/shared/terraceTerrain'

export { TERRACE_MODULE_MARKER, TERRACE_MODULE_PATHS } from './sceneEditorSaveTargets'

/**
 * 生成 `src/themes/<主题>/<主题>TerraceRegions.ts` 的**完整**文件内容。
 *
 * 与地标模块（`landmarkModuleFormat.ts`）是同一套办法，理由也一样：拆成独立文件之后
 * 「保存」就是整文件覆盖，零解析风险，`git diff` 只显示这一个文件。
 *
 * **这个文件只放数据，不放理由。** 地貌为什么长这样（峡谷为什么贴不到图边、孤峰为什么
 * 全压在北缘）写在手写的 `xxxTerrain.ts` 里——机器整文件覆盖会把注释一起冲掉。
 */
export function terraceRegionConstantName(themeId: string): string {
  return `${themeId.replace(/-/g, '_').toUpperCase()}_TERRACE_REGIONS`
}

function formatShape(shape: TerraceShape): string {
  switch (shape.kind) {
    case 'ellipse':
      return `{ kind: 'ellipse', cx: ${shape.cx}, cy: ${shape.cy}, rx: ${shape.rx}, ry: ${shape.ry}${
        shape.rotation === undefined ? '' : `, rotation: ${shape.rotation}`
      } }`
    case 'rect':
      return `{ kind: 'rect', minX: ${shape.minX}, minY: ${shape.minY}, maxX: ${shape.maxX}, maxY: ${shape.maxY} }`
    case 'polygon':
      // 缩进要和 prettier 的输出**逐字节一致**：这份文件是生成的，也要通过
      // `prettier --check`，两边对不上的话每次保存都会多出一个纯排版的 diff。
      return `{\n      kind: 'polygon',\n      points: [\n${shape.points
        .map(([x, y]) => `        [${x}, ${y}],`)
        .join('\n')}\n      ],\n    }`
  }
}

function formatRegion(region: TerraceRegion): string {
  const fields = [
    `id: '${region.id}'`,
    region.name === undefined ? null : `name: '${region.name}'`,
    region.group === undefined ? null : `group: '${region.group}'`,
    `level: ${region.level}`,
    `shape: ${formatShape(region.shape)}`,
  ].filter((field): field is string => field !== null)
  return `  {\n${fields.map((field) => `    ${field},`).join('\n')}\n  },`
}

export function formatTerraceRegionModule(
  themeId: string,
  regions: readonly TerraceRegion[],
): string {
  const constant = terraceRegionConstantName(themeId)
  return `// 台地区域：本文件由「场景编辑器」（管理员菜单 → 🗺 场景编辑器 → ⛰ 地形）整文件
// 生成，不要手工编辑。手改也不会坏——但下次在编辑器里点保存就会被覆盖。
//
// 这里**只有数据**。地貌为什么长这样（峡谷为什么不能贴图边、孤峰为什么全压在北缘）
// 写在同目录手写的地形文件里，那些理由机器覆盖不掉。
//
// 顺序即图层顺序：后写的区域覆盖先写的。同 \`group\` 的区域在编辑器里一起移动。
// 见 docs/planning/milestones/台地地形系统与红岩峡谷场景-实施计划.md §2.2。
import type { TerraceRegion } from '../shared/terraceTerrain'

export const ${constant} = [
${regions.map(formatRegion).join('\n')}
] as const satisfies readonly TerraceRegion[]
`
}
