import * as THREE from 'three'

import type { FacilityModelParts, NightGlow } from './facilityModelTypes'

/**
 * Construction helpers threaded through facility model builders, mirroring
 * `decorationModels/DecorationModelCtx.ts` on the decoration side: every
 * resource a builder creates is registered on the parts record so it can be
 * released deterministically by `disposeFacilityModelParts`.
 *
 * These are the former private methods of `PlacedFacilityRenderer`, moved
 * out verbatim with `rendered` renamed to `parts` — the migration of the 12
 * inline builders depends on this staying a mechanical rename, so resist
 * "improving" anything here.
 * See docs/planning/milestones/L2-设施模型注册表化-实施计划.md §2.2.
 */

export function createFacilityModelParts(name: string): FacilityModelParts {
  const group = new THREE.Group()
  group.name = name
  return {
    group,
    geometries: [],
    materials: [],
    runningLights: [],
    spinningParts: [],
    animatedRoot: null,
    animation: null,
    animationTime: 0,
    nightGlow: null,
    clockDials: [],
    followTarget: null,
  }
}

export function addMesh(
  parts: FacilityModelParts,
  geometry: THREE.BufferGeometry,
  material: THREE.MeshStandardMaterial,
  x: number,
  y: number,
  z: number,
  parent: THREE.Group = parts.group,
  rotation: THREE.Euler | null = null,
): void {
  parts.geometries.push(geometry)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  if (rotation) mesh.rotation.copy(rotation)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
}

export function createMaterial(
  parts: FacilityModelParts,
  color: number,
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.7 })
  parts.materials.push(material)
  return material
}

/**
 * A named sub-group for one visual feature, so a model's tree reads as parts
 * rather than a flat pile of meshes.
 *
 * `parent` defaults to the static model root, which is right for the ground
 * features most callers build. Pass the moving parent explicitly for anything
 * that has to ride an `animatedRoot` — a group left on the root stays behind
 * on the ground when the ride takes off.
 */
export function createFeatureGroup(
  parts: FacilityModelParts,
  name: string,
  parent: THREE.Group = parts.group,
): THREE.Group {
  const group = new THREE.Group()
  group.name = name
  parent.add(group)
  return group
}

/**
 * 主升力／推进旋翼的统一角速度（弧度/秒）。直升机主旋翼和双翼机螺旋桨共用这一个值。
 *
 * **为什么必须共用一个常量**：两架飞行器只是航线不同（`heli-tour` 对 `runway-flight`），
 * 动力输出的观感应当一致。此前主旋翼写死 9、螺旋桨写死 26，同屏放在一起时直升机像是
 * 在滑翔而不是在飞——旋翼慢到能数清叶片。
 *
 * **为什么是 22 而不是更快**：叶片是旋转对称的，采样频率决定了转速上限。主旋翼 4 叶，
 * 对称周期 90°（1.571 弧度）；要让眼睛判定出正确的转向，每帧转过的角度必须小于对称
 * 周期的一半（0.785 弧度）。22 rad/s 在 60fps 下每帧 0.37 弧度、30fps 下 0.73 弧度，
 * 两档都留有余量。再快就会出现"车轮倒转"错觉，读起来是坏了而不是快。
 */
export const ROTOR_SPIN_SPEED = 22

/**
 * 尾桨角速度。真机上尾桨远快于主旋翼，这里取 2 倍——它只有 2 叶、对称周期 180°，
 * 容得下这个倍数（30fps 下每帧 1.47 弧度 < 1.571）。
 */
export const TAIL_ROTOR_SPIN_SPEED = ROTOR_SPIN_SPEED * 2

/**
 * A pivot that `tickFacilityModel` spins about one of its own axes while the
 * facility runs — a rotor mast, a propeller hub (see `SpinningPart`).
 *
 * Returns the group rather than building a mesh, because a spinning assembly
 * is almost never one piece: the caller hangs a hub plus N blades off it with
 * `addMesh(parts, …, group)`. Those blades' geometries and materials are
 * registered on `parts` by those calls as usual, so the group itself owns no
 * GPU resources.
 *
 * `x/y/z` position the pivot in `parent`'s space; put it exactly where the
 * axle is, since everything added to the group turns around the group origin.
 */
export function createSpinningGroup(
  parts: FacilityModelParts,
  name: string,
  axis: 'x' | 'y' | 'z',
  speed: number,
  x: number,
  y: number,
  z: number,
  parent: THREE.Group = parts.group,
): THREE.Group {
  const group = new THREE.Group()
  group.name = name
  group.position.set(x, y, z)
  parent.add(group)
  parts.spinningParts.push({ object: group, axis, speed })
  return group
}

/**
 * A mesh whose glow brightens only while the facility is running (see
 * `RunningLight`). Its material is tracked in `parts.runningLights` instead
 * of `parts.materials` on purpose: selection highlighting zeroes every
 * material in `parts.materials`' emissive colour on deselect with no way
 * back, which would permanently blacken a beacon's own hue the first time
 * its facility was deselected. `disposeFacilityModelParts` disposes these
 * via `runningLights` instead.
 */
export function addRunningLight(
  parts: FacilityModelParts,
  geometry: THREE.BufferGeometry,
  color: number,
  litIntensity: number,
  x: number,
  y: number,
  z: number,
  parent: THREE.Group = parts.group,
  rotation: THREE.Euler | null = null,
  dimIntensity = 0.08,
): THREE.Mesh {
  parts.geometries.push(geometry)
  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: dimIntensity,
    roughness: 0.4,
  })
  parts.runningLights.push({ material, litIntensity, dimIntensity })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  if (rotation) mesh.rotation.copy(rotation)
  mesh.castShadow = false
  mesh.receiveShadow = false
  parent.add(mesh)
  return mesh
}

/**
 * A flat wall segment standing on the ground between two horizontal points,
 * oriented by the straight line between them rather than a hand-picked
 * rotation — used to build a curved wall (e.g. the water ride's channel)
 * from short straight pieces without per-segment trig.
 */
export function addWallSegment(
  parts: FacilityModelParts,
  start: THREE.Vector3,
  end: THREE.Vector3,
  height: number,
  thickness: number,
  material: THREE.MeshStandardMaterial,
  parent: THREE.Group = parts.group,
): void {
  const direction = end.clone().sub(start)
  const geometry = new THREE.BoxGeometry(direction.length(), height, thickness)
  parts.geometries.push(geometry)
  const segment = new THREE.Mesh(geometry, material)
  segment.position.copy(start).add(end).multiplyScalar(0.5)
  segment.position.y += height / 2
  segment.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), direction.normalize())
  segment.castShadow = true
  segment.receiveShadow = true
  parent.add(segment)
}

/**
 * Shared "设施周边套件" piece: a short straight queue/dock railing along
 * local X at a fixed Z — evenly spaced posts plus one top rail. The
 * observation tower's queue railing and the water ride's dock railing
 * used to hand-roll this same loop with slightly different numbers each
 * time; this is that loop pulled out once so the next ride's railing is
 * one call instead of a copy-pasted post loop.
 */
export function addQueueRailing(
  parts: FacilityModelParts,
  centerX: number,
  z: number,
  width: number,
  postHeight: number,
  material: THREE.MeshStandardMaterial,
  postCount = 4,
  parent: THREE.Group = parts.group,
  baseY = 0,
): void {
  for (let index = 0; index < postCount; index += 1) {
    const x = centerX + (postCount === 1 ? 0 : (index / (postCount - 1) - 0.5) * width)
    addMesh(
      parts,
      new THREE.CylinderGeometry(0.03, 0.03, postHeight, 6),
      material,
      x,
      baseY + postHeight / 2,
      z,
      parent,
    )
  }
  addMesh(
    parts,
    new THREE.BoxGeometry(width, 0.06, 0.06),
    material,
    centerX,
    baseY + postHeight * 0.93,
    z,
    parent,
  )
}

let sharedFacilityGlowTexture: THREE.Texture | null = null

/**
 * Soft radial falloff for additive glow sprites — the same recipe as
 * `StreetlightGlowController`'s private texture, duplicated rather than
 * imported so this layer does not reach into the environment layer for a
 * 15-line canvas gradient. Returns null under Vitest's node environment
 * (no `document`), where `map: null` is a perfectly valid SpriteMaterial.
 *
 * Module-level and intentionally never disposed: it is shared by every
 * facility glow in the park.
 */
export function getFacilityGlowTexture(): THREE.Texture | null {
  if (sharedFacilityGlowTexture) return sharedFacilityGlowTexture
  if (typeof document === 'undefined') return null
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  }
  sharedFacilityGlowTexture = new THREE.CanvasTexture(canvas)
  return sharedFacilityGlowTexture
}

/**
 * Releases every GPU resource the parts record owns.
 *
 * `nightGlow`'s two materials live outside `parts.materials` (see
 * `NightGlow`), so the sweep below misses them — the sprite material
 * especially, which isn't even a `MeshStandardMaterial`. The shared glow
 * texture is module-level and intentionally not disposed here.
 *
 * `spinningParts` needs no sweep of its own and its absence below is not an
 * oversight: a spinning group is a bare pivot holding no GPU resources, and
 * the blades hung off it registered their geometries and materials on
 * `parts.geometries`/`parts.materials` through `addMesh`/`createMaterial`.
 */
const disposedParts = new WeakSet<FacilityModelParts>()

export function disposeFacilityModelParts(parts: FacilityModelParts): void {
  if (disposedParts.has(parts)) return
  disposedParts.add(parts)
  parts.instancedMeshes?.forEach((mesh) => mesh.dispose())
  parts.textures?.forEach((texture) => texture.dispose())
  parts.geometries.forEach((geometry) => geometry.dispose())
  parts.materials.forEach((material) => material.dispose())
  parts.runningLights.forEach((light) => light.material.dispose())
  disposeNightGlow(parts)
}

export function disposeNightGlow(parts: { nightGlow: NightGlow | null }): void {
  if (!parts.nightGlow) return
  parts.nightGlow.sprite.removeFromParent()
  parts.nightGlow.spriteMaterial.dispose()
  parts.nightGlow.lanternMaterial?.dispose()
  parts.nightGlow = null
}
