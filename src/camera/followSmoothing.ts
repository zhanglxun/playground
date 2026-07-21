import * as THREE from 'three'

/**
 * Pure damped-tracking math for the camera follow feature. Kept separate
 * from ParkCameraController so the smoothing behaviour can be unit tested
 * without a Three.js scene/renderer. See docs/design/specs/相机跟随视角规范.md.
 *
 * Exponential smoothing: each call moves `current` a fraction of the way
 * toward `desired`, the fraction growing with `deltaSeconds` so the result
 * is frame-rate independent. `smoothingTimeSeconds` is roughly the time to
 * close ~95% of the remaining distance.
 */
export function smoothFollowPosition(
  current: THREE.Vector3,
  desired: THREE.Vector3,
  deltaSeconds: number,
  smoothingTimeSeconds = 0.3,
): THREE.Vector3 {
  if (deltaSeconds <= 0) return current.clone()
  if (smoothingTimeSeconds <= 0) return desired.clone()

  const factor = 1 - Math.exp(-deltaSeconds / smoothingTimeSeconds)
  return current.clone().lerp(desired, factor)
}
