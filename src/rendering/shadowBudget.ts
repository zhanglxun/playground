import * as THREE from 'three'

/**
 * 阴影投射预算 —— 把**投不出可见阴影的部件**从阴影通道里摘掉。
 *
 * ## 为什么需要它
 *
 * `renderer.info.render.calls` ≈ 主通道可见对象 + **每个 `castShadow` 对象再画一遍**。
 * 2026-09-05 在真实 GPU（headed Chromium / Metal）上逐主题实测，投影物占了总提交次数的
 * 将近一半：
 *
 * | 主题 | 浏览器 draw call | 投影物 |
 * |---|---|---|
 * | 金字塔绿洲 | 2,319 | 1,203 |
 * | 塞纳河艺术 | 2,113 | 918 |
 * | 南北岛牧场 | 1,858 | 1,182 |
 * | 海港小小 | 435 | 353 |
 *
 * 而这些投影物是**无差别标记**出来的：`facilityModelCtx.addMesh()` 与
 * `m3/LargeRideModels.mesh()` 给每一个建出来的部件都写死 `castShadow = true`，不管它是
 * 摩天轮的轮圈还是座舱上的一颗铆钉。
 *
 * ## 判据不是审美，是纹素
 *
 * 太阳的阴影图是 {@link SHADOW_MAP_SIZE}² 铺在 {@link SHADOW_EXTENT} × 2 的世界范围上，
 * 于是**一个阴影纹素 = {@link SHADOW_TEXEL_WORLD_SIZE} 世界单位**。比一个纹素还小的部件
 * 在阴影图里连一个完整采样点都占不满，再经 `PCFShadowMap` 的多点过滤，落到画面上是零。
 * 它画进阴影通道纯粹是白交一次 draw call。
 *
 * 实测尺寸分布（同一轮采样，按每个部件的**次小边**分桶）证实这不是边角料：
 *
 * | 主题 | < 1 纹素 | 1–2 纹素 | ≥ 2 纹素 |
 * |---|---|---|---|
 * | 金字塔绿洲 | 418 (35%) | 146 (12%) | 639 |
 * | 塞纳河艺术 | 347 (38%) | 105 (11%) | 466 |
 * | 南北岛牧场 | 427 (36%) | 125 (11%) | 630 |
 * | 海港小小 | 138 (39%) | 47 (13%) | 168 |
 *
 * **用次小边而不是最小边**：旗帜、栏杆、叶片这类薄片最小边接近 0，但它们在另外两个方向
 * 上很大，阴影是一条清楚的线，必须留着。次小边小才意味着这东西在任何方向上都只是一根
 * 签子或一颗豆子。
 *
 * 阈值取 **2 个纹素**（{@link MIN_SHADOW_CASTER_SIZE}）而不是 1 个：单纹素宽的阴影经
 * PCF 过滤后只剩一点若有若无的脏点，留着它既不好看也不便宜。
 *
 * ## 明确不碰的两类
 *
 * - **`InstancedMesh`**：整批只算一次 draw call，几百个实例共享一次阴影提交，是全场性价比
 *   最高的投影物。无论实例多小都不摘。
 * - **`receiveShadow`**：接收阴影不产生额外 draw call（它只是主通道着色时多采一次图），
 *   这里一个都不动。小部件照样能被大件的阴影盖住，这正是我们要保住的观感。
 */

/** 阴影图边长（纹素）。必须与 `SceneManager` 里 `sun.shadow.mapSize` 一致。 */
export const SHADOW_MAP_SIZE = 1024

/**
 * 太阳阴影视锥的半宽（世界单位），同时也是雨雪的生成半径。
 *
 * 刻意保持小，并且每帧重新对准镜头的注视点（见 `SceneManager.update`），而不是撑到能罩住
 * 整张图。一个宽到能盖住新西兰全图的静态视锥——四座小城市的地图曾经允许这么做——会把同一张
 * 1024×1024 摊到大得多的面积上，把玩家真正在看的每一道阴影都糊掉。取值对齐四座原始城市
 * 本来就装得下的那个盒子，所以它们的阴影锐度没有变化；只有比它更大的地图才享受到重新对中。
 */
export const SHADOW_EXTENT = 70

/** 一个阴影纹素覆盖的世界尺寸：140 / 1024 ≈ 0.137。 */
export const SHADOW_TEXEL_WORLD_SIZE = (SHADOW_EXTENT * 2) / SHADOW_MAP_SIZE

/** 低于这个尺寸的部件不再投影。见本文件顶部对"为什么是 2 个纹素"的说明。 */
export const MIN_SHADOW_CASTER_SIZE = SHADOW_TEXEL_WORLD_SIZE * 2

const boundingBoxSize = new THREE.Vector3()

/**
 * 某个渲染对象在世界尺度下的**次小边**长度。几何体没有包围盒时返回 `Infinity`
 * （视作"大到该投影"，宁可多画一次也不误摘）。
 */
function secondSmallestWorldExtent(object: THREE.Mesh): number {
  const geometry = object.geometry
  if (!geometry) return Number.POSITIVE_INFINITY
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const box = geometry.boundingBox
  if (!box) return Number.POSITIVE_INFINITY
  box.getSize(boundingBoxSize)

  // 世界缩放 = 变换矩阵前三列的长度。用它而不是 `object.scale`，因为父级的缩放要算进来。
  const e = object.matrixWorld.elements
  const dimensions = [
    boundingBoxSize.x * Math.hypot(e[0]!, e[1]!, e[2]!),
    boundingBoxSize.y * Math.hypot(e[4]!, e[5]!, e[6]!),
    boundingBoxSize.z * Math.hypot(e[8]!, e[9]!, e[10]!),
  ].sort((a, b) => a - b)
  return dimensions[1]!
}

/**
 * 摘掉 `root` 子树里投不出可见阴影的投影物，返回摘掉的个数。
 *
 * 调用前会自行 `updateWorldMatrix`，所以对刚建好、还没挂进场景的子树也成立——此时算出来的
 * 是相对 `root` 的尺度，而模型子树的整体缩放本来就由调用方在 `root` 上设置。
 */
export function pruneSubTexelShadowCasters(
  root: THREE.Object3D,
  minimumSize: number = MIN_SHADOW_CASTER_SIZE,
): number {
  root.updateWorldMatrix(true, true)
  let pruned = 0
  root.traverse((object) => {
    if (!object.castShadow) return
    // 实例化批次一次提交就够，无论实例多小都留着
    if ((object as THREE.InstancedMesh).isInstancedMesh) return
    if (!(object as THREE.Mesh).isMesh) return
    if (secondSmallestWorldExtent(object as THREE.Mesh) >= minimumSize) return
    object.castShadow = false
    pruned += 1
  })
  return pruned
}
