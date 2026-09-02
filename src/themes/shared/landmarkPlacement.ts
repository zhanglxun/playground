import type * as THREE from 'three'

import type { WorldDefinition } from '../types'

/**
 * 按 `WorldDefinition.landmarks` 摆放一个地标，并登记它的 `sceneElementId`。
 *
 * 摆放与登记合成一步，是为了让"摆了但没登记"或"登记了但坐标另写一份"在结构上
 * 难以发生——后者正是 2026-09-02 实测出 7 处漂移的成因。地标坐标的唯一真相在
 * 主题的 `world.landmarks` 里；世界文件只负责读，不再自己写 `position.set()`。
 *
 * 见 docs/planning/场景布局数据化与地图编辑器-评估与实施计划.md §2.3、§6。
 */
export function placeLandmark<T extends THREE.Object3D>(
  object: T,
  definition: Readonly<WorldDefinition>,
  landmarkId: string,
): T {
  const placement = definition.landmarks.find(({ id }) => id === landmarkId)
  // `validateThemePack()` 已保证每个地标都有摆放，这里兜底是给绕过校验的
  // 测试夹具与预览工具用的——静默摆到原点会比抛错难查得多。
  if (!placement) throw new Error(`世界定义里缺少地标摆放: ${landmarkId}`)
  object.position.set(placement.position[0], placement.position[1], placement.position[2])
  if (placement.rotationY !== undefined) object.rotation.y = placement.rotationY
  if (placement.scale !== undefined) object.scale.setScalar(placement.scale)
  object.userData.sceneElementId = landmarkId
  return object
}
