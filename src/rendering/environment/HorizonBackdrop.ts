import * as THREE from 'three'

import type { WorldEnvironmentDefinition } from '../../themes/types'

/**
 * 边长。**不靠尺寸硬扛，靠每帧跟着视点走**——所以它只要覆盖住一屏就够。
 *
 * 最大的画幅是环礁的 `viewHeight` 200，最小缩放 0.5 时等效 400；1200 给了三倍富余，
 * 而代价是两个三角面。做成"一张盖住全图的巨板"反而更差：新西兰的 `boundary` 是 310，
 * 那种尺寸下顶点精度和阴影级联都要跟着受累。
 */
const SIZE = 1200

/** 省略 `horizon.y` 时的落位，与环礁 `createOuterOcean()` 的外海同一档位。 */
const DEFAULT_DEPTH_BELOW_WATER = 0.08

/**
 * 地平线底板：填满镜头压到最低时画面下沿的空白。
 *
 * 见 `WorldEnvironmentDefinition.horizon` 的说明——正交镜头压到离水平 10° 时，屏幕
 * 下半部分越过了各主题有限的地面，露出 `scene.background`。
 *
 * **刻意不投也不接阴影**：它在所有东西下面，接阴影只会让那 1024² 的阴影图分给一张
 * 永远看不出细节的大平面；投影更没有意义。
 *
 * 建造放置不受影响：`BuildPreviewController` 用的是数学平面
 * （`ray.intersectPlane`），不对场景物体做射线检测。
 */
export class HorizonBackdrop {
  private readonly mesh: THREE.Mesh | null

  constructor(
    private readonly scene: THREE.Scene,
    environment: Readonly<WorldEnvironmentDefinition>,
  ) {
    const horizon = environment.horizon
    if (!horizon) {
      this.mesh = null
      return
    }
    const geometry = new THREE.PlaneGeometry(SIZE, SIZE)
    geometry.rotateX(-Math.PI / 2)
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color: horizon.color, roughness: 0.95, metalness: 0 }),
    )
    mesh.position.y = horizon.y ?? environment.waterLevel - DEFAULT_DEPTH_BELOW_WATER
    mesh.castShadow = false
    mesh.receiveShadow = false
    // 最先绘制。它铺满整个下半屏，让它走默认排序等于每帧先画一遍满屏再被地形盖掉。
    mesh.renderOrder = -1
    this.mesh = mesh
    this.scene.add(mesh)
  }

  /**
   * 跟着视点走。只挪 X/Z——高度是固定的，跟着 Y 走会让它在镜头俯仰时上下浮动。
   */
  update(viewTarget: THREE.Vector3): void {
    if (!this.mesh) return
    this.mesh.position.x = viewTarget.x
    this.mesh.position.z = viewTarget.z
  }

  dispose(): void {
    if (!this.mesh) return
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    const materials = Array.isArray(this.mesh.material) ? this.mesh.material : [this.mesh.material]
    materials.forEach((material) => material.dispose())
  }
}
