import type { GridCoordinate, MapGrid } from '../world/MapGrid'

// 结构类型：与 `ThemeSceneDefinition`（主题层）形状兼容，但不从 themes 导入——
// 领域层不依赖主题层，themes/types.ts 的 landmarks/ambientElements 天然满足此形状。
interface SceneAnchorLandmark {
  id: string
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

// 与 `WorldDefinition.landmarks`（主题层）形状兼容；摆放坐标住在世界定义里，
// 语义元数据住在场景定义里，两者按 id 关联。
interface SceneAnchorPlacementSource {
  landmarks: readonly { id: string; position: readonly [x: number, y: number, z: number] }[]
}

/**
 * 把场景定义中的地标、环境元素解析为网格锚点坐标，供动物群栖息地、探索点等
 * 扩展运行时使用。优先使用元素自带的 `interactionAnchor`；地标缺省时退化为
 * 其在 `world.landmarks` 里的摆放坐标投影到网格。无法解析的元素（含投影落在
 * 网格外的远景地标）不会出现在结果里。
 */
export function resolveSceneElementAnchors(
  scene: SceneAnchorSource,
  world: SceneAnchorPlacementSource,
  mapGrid: MapGrid,
): Record<string, GridCoordinate> {
  const anchors: Record<string, GridCoordinate> = {}
  const placements = new Map(world.landmarks.map((placement) => [placement.id, placement]))
  for (const landmark of scene.landmarks) {
    const placement = placements.get(landmark.id)
    const anchor =
      landmark.interactionAnchor ??
      (placement
        ? mapGrid.worldToGrid({ x: placement.position[0], z: placement.position[2] })
        : undefined)
    if (anchor) anchors[landmark.id] = anchor
  }
  for (const element of scene.ambientElements) {
    if (element.interactionAnchor) anchors[element.id] = element.interactionAnchor
  }
  return anchors
}
