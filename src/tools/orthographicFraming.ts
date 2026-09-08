import * as THREE from 'three'

/**
 * 正交相机的"把这些东西装进画面"求解，供模型画廊与场景布局编辑器共用。
 *
 * 两个工具犯过同一个错：开局的相机是**猜**出来的——画廊按网格在地面上的跨度
 * 乘一个系数，编辑器直接抄主题的游戏内镜头。两种猜法都和"相机实际看到多少"没有
 * 关系，于是画廊开局过近（斜四十五度俯视时投影比地面跨度宽），编辑器则按主题的
 * `viewHeight` 大小随机地过近或过远——悉尼开局切掉三个地标，新西兰一个都不在画面里。
 *
 * 这里改成**测量**：把每个物件的世界包围盒投影进相机空间，取并集，直接解出 zoom
 * 和居中偏移。
 *
 * 两条容易被忽略、但决定成败的细节：
 *
 * 1. **逐个物件投影，不要先并成一个大包围盒。** 并集是一个和最高物件同高、和最宽
 *    物件同宽的长方体，它的角会投影到任何真实几何之外——画廊按整体 AABB 取景时白留
 *    了三分之一屏。
 * 2. **可用画幅不是整块画布。** 两侧浮层面板压着画面，按整宽取景会把最外圈的东西塞
 *    到面板底下（画廊的道路块就这么消失过）。
 *
 * 一条已知的固有误差，别当成 bug 去修：取景量的是**包围盒的角**，而不是可见几何。
 * 一个又高又空的盒子（悉尼塔、海港大桥）的角会投到没有任何东西被画出来的地方，于是
 * 画面重心会比"看上去的中心"偏一点。`orthographicFraming.test.ts` 断言的是包围盒的
 * 投影正中落在可用带的正中——那才是这个算式承诺的东西。
 */

/**
 * 取景需要控制器做的全部事情：读写它看向的点，以及把相机重新对准那个点。
 *
 * 刻意只声明这两样、而不是直接吃 `OrbitControls`——一来它就是这个算式真正依赖的
 * 全部，二来 `OrbitControls` 的构造函数要一个 DOM 元素，绑死它就等于要求这段纯数学
 * 只能在浏览器里测。
 */
export interface FramingControls {
  readonly target: THREE.Vector3
  update(): unknown
}

export interface OrthographicFramingOptions {
  readonly camera: THREE.OrthographicCamera
  readonly controls: FramingControls
  /** 要装进画面的世界包围盒，**逐个**给，不要先并集。空盒会被忽略。 */
  readonly boxes: readonly THREE.Box3[]
  /** 画布 CSS 像素宽度。 */
  readonly canvasWidth: number
  /** 左侧浮层面板占用的像素宽度（含外边距）。 */
  readonly insetLeftPx?: number
  /** 右侧浮层面板占用的像素宽度（含外边距）。 */
  readonly insetRightPx?: number
  /**
   * 内容占可用画幅的比例。小于 1，好让最外圈留出余白，也让内容长大一点时不至于
   * 立刻被裁掉。
   */
  readonly margin?: number
  /**
   * zoom 上限。内容很小时不至于贴到脸上——场景编辑器传 1，含义是"绝不比游戏内的
   * 默认取景更近"：地标摆得对不对，必须在玩家真会看到的画幅下判断。
   */
  readonly maxZoom?: number
}

/**
 * 重新取景。保留当前的视角方向与朝向，只动 zoom 和看向的点。
 *
 * @returns 是否真的取了景。没有任何非空包围盒时返回 false 且不动相机——比如筛选把
 *   一切都关掉了，这时把镜头弹回原点只会让人丢失位置。
 */
export function frameOrthographicView({
  camera,
  controls,
  boxes,
  canvasWidth,
  insetLeftPx = 0,
  insetRightPx = 0,
  margin = 0.9,
  maxZoom = Infinity,
}: OrthographicFramingOptions): boolean {
  const usable = boxes.filter((box) => !box.isEmpty())
  if (usable.length === 0 || !(canvasWidth > 0)) return false

  const union = new THREE.Box3()
  for (const box of usable) union.union(box)

  // 先瞄准内容，保留当前的环绕方向与距离：编辑者为了看屋顶转过的角度，切换主题
  // 或筛选之后应当还在。
  const offset = camera.position.clone().sub(controls.target)
  controls.target.copy(union.getCenter(new THREE.Vector3()))
  camera.position.copy(controls.target).add(offset)
  // 下面的测量读 `camera.matrixWorld`，而把相机对准目标的是 OrbitControls——所以它
  // 必须跑在测量**之前**，不是之后。
  controls.update()
  camera.updateMatrixWorld(true)

  const toCameraSpace = new THREE.Matrix4().copy(camera.matrixWorld).invert()
  const corner = new THREE.Vector3()
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const box of usable) {
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          corner.set(x, y, z).applyMatrix4(toCameraSpace)
          minX = Math.min(minX, corner.x)
          maxX = Math.max(maxX, corner.x)
          minY = Math.min(minY, corner.y)
          maxY = Math.max(maxY, corner.y)
        }
      }
    }
  }
  const halfWidth = (maxX - minX) / 2
  const halfHeight = (maxY - minY) / 2
  if (!(halfWidth > 0) || !(halfHeight > 0)) return false

  // 只有两块面板之间的那条带子是真正可用的。下限取画布的 40%，好让窗口窄到极限时
  // 退化成"太小"而不是退化成负宽度。
  const usableWidth = Math.max(canvasWidth - insetLeftPx - insetRightPx, canvasWidth * 0.4)
  const frustumHalfWidth = (camera.right - camera.left) / 2
  const frustumHalfHeight = (camera.top - camera.bottom) / 2
  camera.zoom = Math.min(
    maxZoom,
    Math.min(
      (frustumHalfWidth * (usableWidth / canvasWidth)) / halfWidth,
      frustumHalfHeight / halfHeight,
    ) * margin,
  )
  camera.updateProjectionMatrix()

  // 再居中。两项修正，都在相机自己的坐标系里做：
  //
  // 1. 内容投影后的中心不是瞄准点——包围盒的三维中心投到哪儿由视角斜度决定。
  // 2. 两块面板宽度不同时，可用带子的中心不是画布的中心。
  const bandCentreOffsetPx =
    insetLeftPx + (canvasWidth - insetLeftPx - insetRightPx) / 2 - canvasWidth / 2
  const worldPerPixel = (camera.right - camera.left) / camera.zoom / canvasWidth
  // 相机往右挪，内容在屏幕上就往左走，所以是这个符号：先挪到内容的中心，再按带子
  // 自己的偏移退回来。
  const shiftRight = (minX + maxX) / 2 - bandCentreOffsetPx * worldPerPixel
  const shiftUp = (minY + maxY) / 2
  const rightAxis = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
  const upAxis = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
  const nudge = rightAxis.multiplyScalar(shiftRight).addScaledVector(upAxis, shiftUp)
  controls.target.add(nudge)
  camera.position.add(nudge)
  controls.update()
  return true
}
