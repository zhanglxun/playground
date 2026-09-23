import * as THREE from 'three'

/**
 * 把相机推回固定半径，返回写入后的位置。
 *
 * **不做这一步，镜头会一路沉进地形。** `zoomToCursor` 在正交相机下的实现是沿**相机
 * 自己的视平面**平移 `camera.position`，让光标下那个点保持不动；视平面是倾斜的，
 * 所以这个平移带一个世界 Y 分量。而自由镜头只夹 `target`（按住 y=0 和边界），
 * 相机位置不管——于是每次滚轮都是：相机被压低 → target 被拽回 → 两点间距离变短 →
 * 下一帧 `OrbitControls.update()` 按这个更短的半径重建相机位置 → 再降一截。
 * 几轮之后相机钻进山体，近裁剪面把单面高度场切开，从断面直接看到背后的海面，
 * 画面上就是一道穿过山体的"拱门"。
 *
 * 正交相机沿视轴平移不改变成像，所以钉死半径既不影响画面，也不破坏 `zoomToCursor`
 * 的锚定：被保留的横向位移才是让光标点不动的那一部分。
 */
export function restoreOrbitRadius(
  position: THREE.Vector3,
  target: THREE.Vector3,
  radius: number,
): THREE.Vector3 {
  const offset = position.clone().sub(target)
  const length = offset.length()
  // 相机与目标重合时没有方向可言，保持原样交给下一帧。
  if (length < 1e-4) return position
  return position.copy(target).addScaledVector(offset.divideScalar(length), radius)
}
