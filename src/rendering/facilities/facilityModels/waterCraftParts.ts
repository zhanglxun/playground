import * as THREE from 'three'

import { addMesh, createMaterial } from './facilityModelCtx'
import type { FacilityModelParts } from './facilityModelTypes'

const sharedMaterials = new WeakMap<FacilityModelParts, Map<number, THREE.MeshStandardMaterial>>()

/**
 * 同一台设施里同色的材质只建一份：三台水上摩托的驾驶员、座垫、救生衣原本各建各的，
 * 一台设施就多出十来个一模一样的材质。按 `parts` 分桶，设施之间互不共享（各自释放）。
 */
export function sharedMaterial(
  parts: FacilityModelParts,
  color: number,
): THREE.MeshStandardMaterial {
  let byColor = sharedMaterials.get(parts)
  if (!byColor) {
    byColor = new Map()
    sharedMaterials.set(parts, byColor)
  }
  let material = byColor.get(color)
  if (!material) {
    material = createMaterial(parts, color)
    byColor.set(color, material)
  }
  return material
}

/**
 * 带尖船头的低多边形船体：艇身平面轮廓挤出成一块，船头 +Z，原点在吃水线中点，
 * 船底压在水面下 `draft`。快艇和水上摩托共用，只换长宽和颜色。
 */
export function addPointedHull(
  parts: FacilityModelParts,
  parent: THREE.Group,
  options: { length: number; beam: number; height: number; draft: number; color: number },
): THREE.MeshStandardMaterial {
  const { length, beam, height, draft } = options
  const half = beam / 2
  // 轮廓写在形状平面里：形状 y 在旋转后变成世界 -Z，所以船头写在 y 为负的一端。
  const shape = new THREE.Shape()
  shape.moveTo(-half * 0.86, length * 0.5)
  shape.lineTo(half * 0.86, length * 0.5)
  shape.lineTo(half, -length * 0.08)
  shape.lineTo(half * 0.42, -length * 0.4)
  shape.lineTo(0, -length * 0.5)
  shape.lineTo(-half * 0.42, -length * 0.4)
  shape.lineTo(-half, -length * 0.08)
  shape.closePath()
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
  geometry.rotateX(-Math.PI / 2)
  const material = sharedMaterial(parts, options.color)
  addMesh(parts, geometry, material, 0, -draft, 0, parent)
  return material
}

/** 一个坐着的小人：救生衣 + 头 + 手臂前伸扶把——船上"有游客"的最小表达。 */
export function addSeatedRider(
  parts: FacilityModelParts,
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  vestColor: number,
): void {
  const vest = sharedMaterial(parts, vestColor)
  const skin = sharedMaterial(parts, 0xf1b58a)
  addMesh(parts, new THREE.CapsuleGeometry(0.17, 0.3, 3, 8), vest, x, y + 0.3, z, parent)
  addMesh(parts, new THREE.SphereGeometry(0.17, 8, 6), skin, x, y + 0.72, z + 0.02, parent)
  addMesh(
    parts,
    new THREE.BoxGeometry(0.5, 0.1, 0.42),
    vest,
    x,
    y + 0.42,
    z + 0.22,
    parent,
    new THREE.Euler(0.35, 0, 0),
  )
}

/** 艇尾两道八字白浪，运行时按速度沿 Z 拉长。 */
export function addWakeFan(
  parts: FacilityModelParts,
  parent: THREE.Group,
  name: string,
  sternZ: number,
  spread: number,
): void {
  const wake = new THREE.Group()
  wake.name = name
  wake.position.set(0, 0.02, sternZ)
  parent.add(wake)
  const foam = sharedFoam(parts)
  for (const side of [-1, 1] as const) {
    addMesh(
      parts,
      new THREE.BoxGeometry(0.28, 0.04, 2.6),
      foam,
      side * spread * 0.5,
      0,
      -1.25,
      wake,
      new THREE.Euler(0, side * 0.32, 0),
    )
  }
  addMesh(parts, new THREE.BoxGeometry(spread * 0.5, 0.05, 1.4), foam, 0, 0, -0.6, wake)
}

const FOAM_KEY = -1

/** 尾浪泡沫：半透明、不写深度，同一台设施的几道尾浪共用一份。 */
function sharedFoam(parts: FacilityModelParts): THREE.MeshStandardMaterial {
  let byColor = sharedMaterials.get(parts)
  if (!byColor) {
    byColor = new Map()
    sharedMaterials.set(parts, byColor)
  }
  let foam = byColor.get(FOAM_KEY)
  if (!foam) {
    foam = new THREE.MeshStandardMaterial({
      color: 0xf2fbff,
      transparent: true,
      opacity: 0.6,
      roughness: 0.3,
      depthWrite: false,
    })
    parts.materials.push(foam)
    byColor.set(FOAM_KEY, foam)
  }
  return foam
}
