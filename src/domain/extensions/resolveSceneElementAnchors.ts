import type { GridCoordinate, MapGrid } from '../world/MapGrid'

// 结构类型：与 `ThemeSceneDefinition`（主题层）形状兼容，但不从 themes 导入——
// 领域层不依赖主题层，themes/types.ts 的 landmarks/ambientElements 天然满足此形状。
interface SceneAnchorLandmark {
  id: string
  worldPosition: readonly [x: number, y: number, z: number]
  interactionAnchor?: GridCoordinate
}

interface SceneAnchorAmbientElement {
  id: string
  interactionAnchor?: GridCoordinate
}

interface SceneAnchorSource {
  landmarks: readonly SceneAnchorLandmark[]
  ambientElements: readonly SceneAnchorAmbientElement[]
}

/**
 * 把场景定义中的地标、环境元素解析为网格锚点坐标，供动物群栖息地、探索点等
 * 扩展运行时使用。优先使用元素自带的 `interactionAnchor`；地标缺省时退化为
 * 其 `worldPosition` 投影到网格。无法解析的元素不会出现在结果里。
 */
export function resolveSceneElementAnchors(
  scene: SceneAnchorSource,
  mapGrid: MapGrid,
): Record<string, GridCoordinate> {
  const anchors: Record<string, GridCoordinate> = {}
  for (const landmark of scene.landmarks) {
    const anchor =
      landmark.interactionAnchor ??
      mapGrid.worldToGrid({ x: landmark.worldPosition[0], z: landmark.worldPosition[2] })
    if (anchor) anchors[landmark.id] = anchor
  }
  for (const element of scene.ambientElements) {
    if (element.interactionAnchor) anchors[element.id] = element.interactionAnchor
  }
  return anchors
}
