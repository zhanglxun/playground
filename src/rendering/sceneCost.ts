import * as THREE from 'three'

/**
 * 场景渲染成本的静态解析。
 *
 * **为什么是估算而不是真实 `renderer.info`**：测试跑在 vitest 的 node 环境里，没有
 * WebGL 上下文，`new THREE.WebGLRenderer()` 直接抛错。所以这里从场景图**推算**
 * draw call，作为可回归的守门指标；真实数字由开发环境 HUD 面板上的
 * `renderer.info` 给出（见 `Game.updateDebugState`）。
 *
 * 两者是互补关系，不是替代：
 * - 本模块：确定性、无依赖、进 CI。防的是「某次改动把 draw call 从 40 干到 400」。
 * - HUD 面板：地面真相，含驱动层的实际合批与剔除。用来校准本模块的估算是否失真。
 *
 * **估算口径**（刻意保持简单，简单才稳定）：
 * - 只算主颜色通道。投影物在阴影通道里会再画一遍，这里不计入——把阴影也建模进来
 *   就得跟踪 `castShadow` 与光源数量，反而让阈值随光照配置漂移。
 * - 一个可见渲染对象 = 1 个 draw call；材质数组按组拆分，每组一次。
 * - `InstancedMesh` 无论多少实例都只算 1 次——这正是实例化要买的东西。`BatchedMesh`
 *   同理（一次绘制），面数只算可见实例。
 * - 不模拟视锥剔除。正交镜头下玩家随时可能把整张图拉进画面，按全量算才是上界。
 *
 * **实测校准（2026-09-05，悉尼，教程开局）**：本模块对世界子树估出 297 次 draw call，
 * 同场景在浏览器里 `renderer.info` 报 479 次。差值来自两处，都是预期内的：投影物在
 * 阴影通道里要再画一遍，且真实场景还含设施、道路、游客、建造网格与天气粒子——这些不在
 * `WorldRuntime.root` 里。所以本模块的数字是**世界布景的下界**，用于横向比较主题、纵向
 * 防止回归；要判断"这台机器上到底提交了多少次"，看 HUD 面板。
 */
export interface SceneCostSummary {
  /** 场景图里的对象总数，含 Group 等非渲染节点。口径与各主题性能测试原有的
   * `traverse` 计数一致。 */
  objects: number
  /** 可见的普通 `Mesh`（不含 `InstancedMesh`）。 */
  meshes: number
  /** 可见的 `InstancedMesh`。 */
  instancedMeshes: number
  /** 所有 `InstancedMesh` 的实例总数——衡量「实例化替我们省掉了多少 draw call」。 */
  instances: number
  /** 估算的主通道 draw call 数。见上文口径说明。 */
  drawCalls: number
  /** 估算的三角面数，实例化对象按 `count` 展开。 */
  triangles: number
  /** 去重后的材质数。同种树/路灯/围栏若各自 new 一个材质，这个数会跟着 mesh 数涨——
   * 那是 `建模视觉升级实施计划` §8.2 明令禁止的。 */
  materials: number
  /** 去重后的几何体数。 */
  geometries: number
}

/** 三角面数。索引化几何体按 index 计，否则按顶点计；线与点没有面。 */
function countTriangles(object: THREE.Object3D): number {
  const geometry = (object as Partial<THREE.Mesh>).geometry
  if (!geometry) return 0
  const position = geometry.attributes.position
  if (!position) return 0
  return (geometry.index?.count ?? position.count) / 3
}

function isRenderable(object: THREE.Object3D): boolean {
  const flags = object as unknown as Record<string, boolean | undefined>
  return Boolean(flags.isMesh ?? flags.isPoints ?? flags.isLine ?? flags.isSprite)
}

/**
 * 解析一棵场景子树的渲染成本。
 *
 * 对象总数走完整 `traverse`（保持与既有性能测试相同的口径），成本指标只统计
 * **可见**子树——`traverseVisible` 会跳过 `visible === false` 的节点及其后代，
 * 隐藏的建造预览、未解锁分区不该计入预算。
 */
export function summarizeSceneCost(root: THREE.Object3D): SceneCostSummary {
  let objects = 0
  root.traverse(() => {
    objects += 1
  })

  let meshes = 0
  let instancedMeshes = 0
  let instances = 0
  let drawCalls = 0
  let triangles = 0
  const materialIds = new Set<string>()
  const geometryIds = new Set<string>()

  root.traverseVisible((object) => {
    if (!isRenderable(object)) return

    const material = (object as Partial<THREE.Mesh>).material
    const materials = Array.isArray(material) ? material : material ? [material] : []
    materials.forEach((entry) => materialIds.add(entry.uuid))
    // 材质数组 = 按几何体分组多次提交；空材质（理论上不该出现）保底算一次。
    drawCalls += Math.max(materials.length, 1)

    const geometry = (object as Partial<THREE.Mesh>).geometry
    if (geometry) geometryIds.add(geometry.uuid)

    if (object instanceof THREE.BatchedMesh) {
      // 批次网格一次绘制画多种几何体：面数按「可见实例 × 各自几何体」展开，和实例网格
      // 按 `count` 展开同一个口径（藏起来的实例不画）。
      instancedMeshes += 1
      for (let id = 0; id < object.maxInstanceCount; id++) {
        let visible: boolean
        try {
          visible = object.getVisibleAt(id)
        } catch {
          continue // 还没分配或已删除的实例
        }
        if (!visible) continue
        instances += 1
        triangles += (object.getGeometryRangeAt(object.getGeometryIdAt(id))?.count ?? 0) / 3
      }
      return
    }

    if (object instanceof THREE.InstancedMesh) {
      instancedMeshes += 1
      instances += object.count
      triangles += countTriangles(object) * object.count
      return
    }

    // 点与线各占一次提交，但画的不是三角面——它们的 geometry 同样有 position
    // 属性，所以必须在这里挡掉，否则会凭空多算出面数。
    if (!(object as unknown as { isMesh?: boolean }).isMesh) return
    meshes += 1
    triangles += countTriangles(object)
  })

  return {
    objects,
    meshes,
    instancedMeshes,
    instances,
    drawCalls,
    triangles,
    materials: materialIds.size,
    geometries: geometryIds.size,
  }
}

/** 一行紧凑摘要，给测试失败信息和基线记录用。 */
export function formatSceneCost(summary: SceneCostSummary): string {
  return [
    `draw call ${summary.drawCalls}`,
    `三角面 ${summary.triangles.toLocaleString('en-US')}`,
    `对象 ${summary.objects}`,
    `Mesh ${summary.meshes}`,
    `Instanced ${summary.instancedMeshes}(${summary.instances} 实例)`,
    `材质 ${summary.materials}`,
    `几何体 ${summary.geometries}`,
  ].join(' · ')
}
