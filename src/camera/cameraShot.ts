import * as THREE from 'three'

export interface CameraShotPath {
  from: THREE.Vector3
  to: THREE.Vector3
  /** 开演那一刻相机相对注视点的偏移：整段演出朝向不变，全靠它。 */
  offset: THREE.Vector3
  zoomFrom: number
  zoomTo: number
  seconds: number
}

/**
 * 注视点一律压在地面上（y = 0）：自由镜头每次变化都会把 `target.y` 夹回 0，演出若给它
 * 一个高度，夹取和插值就会逐帧互相累加，把相机一点点抬成俯视。
 */
export function createShotPath(
  camera: { position: THREE.Vector3; zoom: number },
  target: THREE.Vector3,
  shot: { target: readonly [number, number, number]; zoom: number; seconds: number },
): CameraShotPath {
  return {
    from: new THREE.Vector3(target.x, 0, target.z),
    to: new THREE.Vector3(shot.target[0], 0, shot.target[2]),
    offset: camera.position.clone().sub(target),
    zoomFrom: camera.zoom,
    zoomTo: shot.zoom,
    seconds: Math.max(0.01, shot.seconds),
  }
}

/** 每帧都从开演时的偏移重算，不在上一帧的结果上累加。返回这一刻的缩放。 */
export function applyShot(
  path: CameraShotPath,
  elapsed: number,
  position: THREE.Vector3,
  target: THREE.Vector3,
): number {
  const k = THREE.MathUtils.smootherstep(elapsed / path.seconds, 0, 1)
  target.lerpVectors(path.from, path.to, k)
  position.copy(target).add(path.offset)
  // 缩放按倍数插值：拉远时看起来才是匀的。
  return path.zoomFrom * Math.pow(path.zoomTo / path.zoomFrom, k)
}
