import * as THREE from 'three'
import { createGlacierHelicopterModel } from '../../../rendering/facilities/facilityModels/glacierHelicopterModel'
import { MeshKit } from '../blindBox/meshKit'

/**
 * 钻井平台上的直升机（规划 1.16.0 H1）：**直接用模型库里的冰川直升机**，不另画一架。
 *
 * 运行时把原模型建一次，按网格拆成三份顶点色网格——机身、主旋翼、尾旋翼——再缩放到适合停机坪
 * 的大小。旋翼单独一份，因为它们要绕自己的轴转；机身和旋翼都画进货轮那张每帧重写顶点的共用网格，
 * 不多绘制。原模型自带的停机坪不要（平台自己有）。
 */

/** 原模型机身长约 4.5、旋翼直径 4.4；2026-11-08 用户嫌 0.5 偏小（和游乐场里的直升机比），改 0.8：机身约 3.6、旋翼直径 3.5，停机坪同步放大到半径 3.4。 */
export const HELI_SCALE = 0.8

export interface HeliRotorKit {
  /** 旋翼自己的局部坐标（转轴过原点）。 */
  kit: MeshKit
  /** 转轴在机身坐标里的位置（已缩放）。 */
  pivot: readonly [number, number, number]
  axis: 'x' | 'y' | 'z'
  /** 满速弧度 / 秒（和双翼机螺旋桨共用的那个常量，转得再快就会出现倒转的错觉）。 */
  speed: number
}

export interface HeliKits {
  body: MeshKit
  main: HeliRotorKit
  tail: HeliRotorKit
  /** 机身最低点（起落架底）到机身原点的距离：停在甲板上时，机身原点要抬高这么多。 */
  skidDrop: number
}

/** 把一个物体底下所有网格的三角面（套上相对 `frame` 的变换、乘 `scale`）收进 `kit`。 */
function collect(root: THREE.Object3D, frame: THREE.Object3D, kit: MeshKit, skip: ReadonlySet<THREE.Object3D>): void {
  const toFrame = new THREE.Matrix4().copy(frame.matrixWorld).invert()
  const matrix = new THREE.Matrix4()
  const point = new THREE.Vector3()
  root.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) return
    for (let up: THREE.Object3D | null = mesh; up && up !== root; up = up.parent) if (skip.has(up)) return
    const material = mesh.material as THREE.MeshStandardMaterial
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry
    const position = geometry.getAttribute('position')
    matrix.multiplyMatrices(toFrame, mesh.matrixWorld)
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(matrix).multiplyScalar(HELI_SCALE)
      kit.positions.push(point.x, point.y, point.z)
      kit.colors.push(material.color.r, material.color.g, material.color.b)
    }
    if (geometry !== mesh.geometry) geometry.dispose()
  })
}

export function createHeliKits(): HeliKits {
  const parts = createGlacierHelicopterModel({ worldWidth: 4, worldDepth: 4, flightRange: 0 })
  const heli = parts.animatedRoot ?? parts.group
  parts.group.updateMatrixWorld(true)
  const spinning = new Set(parts.spinningParts.map((part) => part.object))
  const body = new MeshKit()
  collect(heli, heli, body, spinning)
  const rotor = (name: string): HeliRotorKit => {
    const part = parts.spinningParts.find((one) => one.object.name === name)
    if (!part) throw new Error(`直升机模型里找不到 ${name}`)
    const kit = new MeshKit()
    collect(part.object, part.object, kit, new Set())
    const pivot = new THREE.Vector3()
    const toHeli = new THREE.Matrix4().copy(heli.matrixWorld).invert().multiply(part.object.matrixWorld)
    pivot.setFromMatrixPosition(toHeli).multiplyScalar(HELI_SCALE)
    return { kit, pivot: [pivot.x, pivot.y, pivot.z], axis: part.axis, speed: part.speed }
  }
  const main = rotor('Main Rotor')
  const tail = rotor('Tail Rotor')
  let lowest = Infinity
  for (let i = 1; i < body.positions.length; i += 3) lowest = Math.min(lowest, body.positions[i]!)
  parts.geometries.forEach((geometry) => geometry.dispose())
  parts.materials.forEach((material) => material.dispose())
  return { body, main, tail, skidDrop: -lowest }
}

let cached: HeliKits | null = null
/** 全局只建一次（世界和画面都要它；网格是只读的）。 */
export function getHeliKits(): HeliKits {
  return (cached ??= createHeliKits())
}
