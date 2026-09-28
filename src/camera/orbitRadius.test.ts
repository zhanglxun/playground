import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { JADE_PEAK_THEME } from '../themes/jadePeak/jadePeakTheme'
import { jadePeakHeight } from '../themes/jadePeak/jadePeakTerrain'
import { restoreOrbitRadius } from './orbitRadius'

/**
 * 复现「镜头沉进地形、山体被切出一道拱门」那个 bug，并锁住修法。
 *
 * 测试跑在 Node 里没有 DOM，起不了 `OrbitControls`，所以这里按它的实际行为手工走
 * 一轮循环。关键是第二步——`screenSpacePanning = false` 时 OrbitControls **不是**
 * 保持半径，而是把 target 重新取成「相机前向射线与 target 所在水平面的交点」。
 * 相机被压低之后，同一条前向射线打到水平面的落点就更近，半径于是一轮轮缩短。
 */

const CAMERA = JADE_PEAK_THEME.world.camera

/** 相机前向：OrbitControls 在这次缩放期间不改朝向，用的是上一帧 `lookAt` 的结果。 */
function forwardOf(position: THREE.Vector3, target: THREE.Vector3): THREE.Vector3 {
  return target.clone().sub(position).normalize()
}

/** OrbitControls 正交 `zoomToCursor` 的位移：沿相机自己的上/右轴，带世界 Y 分量。 */
function zoomTowardsCursor(position: THREE.Vector3, forward: THREE.Vector3, step: number): void {
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize()
  const up = new THREE.Vector3().crossVectors(right, forward).normalize()
  // 光标停在画面下半部（往近处的海岸缩放）——这正是把相机往下拽的方向。
  position.addScaledVector(up, -step)
}

/** `screenSpacePanning = false` 下 OrbitControls 对 target 的重算：前向射线打水平面。 */
function retargetOntoGroundPlane(
  position: THREE.Vector3,
  forward: THREE.Vector3,
  target: THREE.Vector3,
): void {
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), target)
  new THREE.Ray(position.clone(), forward).intersectPlane(plane, target)
}

/** 自由镜头的目标夹取：`ParkCameraController.clampTarget` 的前半段。 */
function clampTarget(target: THREE.Vector3): void {
  const b = CAMERA.boundary
  target.x = THREE.MathUtils.clamp(target.x, -b, b)
  target.y = 0
  target.z = THREE.MathUtils.clamp(target.z, -b, b)
}

function runZoomLoop(withFix: boolean, rounds = 10) {
  const position = new THREE.Vector3(...CAMERA.initialPosition)
  const target = new THREE.Vector3(...CAMERA.initialTarget)
  const radius = position.distanceTo(target)
  for (let i = 0; i < rounds; i++) {
    const forward = forwardOf(position, target)
    zoomTowardsCursor(position, forward, 12)
    retargetOntoGroundPlane(position, forward, target)
    clampTarget(target)
    if (withFix) restoreOrbitRadius(position, target, radius)
  }
  return { position, target, startRadius: radius, endRadius: position.distanceTo(target) }
}

describe('正交镜头的轨道半径', () => {
  it('不钉半径时，zoomToCursor 会让相机一轮轮沉下去', () => {
    const { position, startRadius, endRadius } = runZoomLoop(false)
    // 记录 bug 的实际速度：十轮滚轮半径就掉一半（350.6 → 173.9），相机从 197 掉到 97.7。
    // 照这个速度再滚十几下就低于峰顶 48，相机进山体，画面上出现那道"拱门"。
    // 阈值取相对值：默认机位/焦点调过一次后，绝对高度 100 就擦线失败了。
    expect(endRadius).toBeLessThan(startRadius * 0.55)
    expect(position.y).toBeLessThan(CAMERA.initialPosition[1] * 0.55)
  })

  it('钉住半径后，相机高度与半径都不随缩放漂移', () => {
    const { position, startRadius, endRadius } = runZoomLoop(true)
    expect(endRadius).toBeCloseTo(startRadius, 6)
    // 俯仰上限 76° ⇒ 相机高度至少是 R·cos(76°)，远高于峰顶 48。
    expect(position.y).toBeGreaterThan(
      startRadius * Math.cos(THREE.MathUtils.degToRad(CAMERA.maxPolarAngleDegrees)) - 1e-6,
    )
  })

  it('钉住半径后，相机在任何俯仰角下都待在地形之上', () => {
    const radius = new THREE.Vector3(...CAMERA.initialPosition).distanceTo(
      new THREE.Vector3(...CAMERA.initialTarget),
    )
    const target = new THREE.Vector3(...CAMERA.initialTarget)
    for (let deg = CAMERA.minPolarAngleDegrees; deg <= CAMERA.maxPolarAngleDegrees; deg += 2) {
      for (let azimuth = 0; azimuth < Math.PI * 2; azimuth += Math.PI / 6) {
        const position = new THREE.Vector3().setFromSpherical(
          new THREE.Spherical(radius, THREE.MathUtils.degToRad(deg), azimuth),
        )
        position.add(target)
        expect(position.y, `俯仰 ${deg}°`).toBeGreaterThan(jadePeakHeight(position.x, position.z))
      }
    }
  })

  it('半径归一是幂等的，重复夹取不会累积漂移', () => {
    const target = new THREE.Vector3(3, 0, -7)
    const position = new THREE.Vector3(120, 180, 210)
    restoreOrbitRadius(position, target, 350)
    const once = position.clone()
    restoreOrbitRadius(position, target, 350)
    expect(position.distanceTo(once)).toBeLessThan(1e-9)
  })

  it('相机与目标重合时不产生 NaN', () => {
    const target = new THREE.Vector3(5, 0, 5)
    const position = target.clone()
    restoreOrbitRadius(position, target, 350)
    expect(Number.isFinite(position.x) && Number.isFinite(position.y)).toBe(true)
  })
})
